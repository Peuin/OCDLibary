import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  CSP_META_ATTR,
  frameAllowsScripts,
  installSafeTransform,
  isSafeUrl,
  sanitizeCss,
  sanitizeMarkup,
  transformResource,
  TRANSLATION_CSP,
} from '../lib/epub-sanitizer'
import { flattenToc, isIsolatedDocument, makeSafeEpubBook, UnsafeBookError } from '../lib/foliate-safe-book'

const XHTML = 'application/xhtml+xml'

function xhtml(body: string, head = ''): string {
  return `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>t</title>${head}</head><body>${body}</body></html>`
}

function parse(markup: string, type: string = XHTML): Document {
  return new DOMParser().parseFromString(markup, type as DOMParserSupportedType)
}

describe('CSP', () => {
  it('blocks scripts, network and forms while allowing the book’s own blobs', () => {
    expect(TRANSLATION_CSP).toContain("default-src 'none'")
    expect(TRANSLATION_CSP).toContain("script-src 'none'")
    expect(TRANSLATION_CSP).toContain("connect-src 'none'")
    expect(TRANSLATION_CSP).toContain("style-src 'unsafe-inline' blob:")
    expect(TRANSLATION_CSP).toContain('img-src blob: data:')
    expect(TRANSLATION_CSP).toContain('font-src blob: data:')
    expect(TRANSLATION_CSP).toContain("base-uri 'none'")
    expect(TRANSLATION_CSP).toContain("form-action 'none'")
  })

  it('is injected as the first child of head, before stylesheets, and replaces any planted copy', () => {
    const out = sanitizeMarkup(
      xhtml(
        '<p>x</p>',
        `<link rel="stylesheet" href="blob:http://localhost/css"/><meta http-equiv="Content-Security-Policy" content="default-src *"/>`,
      ),
      XHTML,
    )
    const doc = parse(out)
    const head = doc.querySelector('head')!
    const first = head.firstElementChild!
    expect(first.localName).toBe('meta')
    expect(first.getAttribute('http-equiv')).toBe('Content-Security-Policy')
    expect(first.getAttribute('content')).toBe(TRANSLATION_CSP)
    expect(first.hasAttribute(CSP_META_ATTR)).toBe(true)
    expect(head.querySelectorAll('meta[http-equiv]')).toHaveLength(1)
    expect(head.querySelector('link[rel="stylesheet"]')).not.toBeNull()
  })

  it('creates a head when the document has none', () => {
    const doc = parse(sanitizeMarkup('<html xmlns="http://www.w3.org/1999/xhtml"><body><p>x</p></body></html>', XHTML))
    expect(doc.querySelector('head > meta[http-equiv="Content-Security-Policy"]')).not.toBeNull()
  })
})

describe('sanitizeMarkup', () => {
  it('removes scripts, frames, forms, base and refresh', () => {
    const out = sanitizeMarkup(
      xhtml(
        `<script>alert(1)</script><iframe src="https://evil.test"/><object data="x.swf"/><embed src="x"/><form action="https://evil.test"><input name="q"/><button>go</button></form><p>Giữ đoạn này</p>`,
        `<base href="https://evil.test/"/><meta http-equiv="refresh" content="0;url=https://evil.test"/>`,
      ),
      XHTML,
    )
    const doc = parse(out)
    for (const selector of ['script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'base', 'meta[http-equiv="refresh"]']) {
      expect({ selector, found: doc.querySelector(selector) !== null }).toEqual({ selector, found: false })
    }
    expect(doc.querySelector('p')?.textContent).toBe('Giữ đoạn này')
  })

  it('strips event handlers and active URLs but keeps the author’s markup and classes', () => {
    const out = sanitizeMarkup(
      xhtml(
        `<p class="calibre1" onclick="steal()" style="color: red; background: url(https://evil.test/p.png)">A</p>` +
          `<a href="javascript:alert(1)">js</a><a href=" JaVa&#x09;script:alert(1)">tab</a><a href="https://evil.test">ext</a>` +
          `<a href="chapter2.xhtml#s1">next</a><a href="#note1">note</a>` +
          `<img src="https://evil.test/track.gif"/><img src="blob:http://localhost/ok" srcset="https://evil.test/a.png 2x"/><img src="data:image/png;base64,AAAA"/>`,
      ),
      XHTML,
    )
    const doc = parse(out)
    const paragraph = doc.querySelector('p')!
    expect(paragraph.getAttribute('class')).toBe('calibre1')
    expect(paragraph.hasAttribute('onclick')).toBe(false)
    expect(paragraph.getAttribute('style')).toContain('color: red')
    expect(paragraph.getAttribute('style')).not.toContain('evil.test')

    const links = [...doc.querySelectorAll('a')].map((link) => link.getAttribute('href'))
    expect(links).toEqual([null, null, null, 'chapter2.xhtml#s1', '#note1'])

    const images = [...doc.querySelectorAll('img')]
    expect(images[0]!.hasAttribute('src')).toBe(false)
    expect(images[1]!.getAttribute('src')).toBe('blob:http://localhost/ok')
    expect(images[1]!.hasAttribute('srcset')).toBe(false)
    expect(images[2]!.getAttribute('src')).toBe('data:image/png;base64,AAAA')
  })

  it('drops non-stylesheet links and remote stylesheets, keeps blob stylesheets', () => {
    const out = sanitizeMarkup(
      xhtml(
        '<p/>',
        '<link rel="stylesheet" href="https://fonts.example/css"/><link rel="prefetch" href="blob:http://localhost/x"/><link rel="stylesheet" href="blob:http://localhost/ok"/>',
      ),
      XHTML,
    )
    const links = [...parse(out).querySelectorAll('link')].map((link) => link.getAttribute('href'))
    expect(links).toEqual(['blob:http://localhost/ok'])
  })

  it('cleans inline <style> blocks', () => {
    const out = sanitizeMarkup(
      xhtml('<p/>', '<style>@import url("https://evil.test/a.css"); p { background: url(https://evil.test/x.png); color: #333 }</style>'),
      XHTML,
    )
    const css = parse(out).querySelector('style')!.textContent ?? ''
    expect(css).not.toContain('evil.test')
    expect(css).toContain('color: #333')
  })

  it('keeps static SVG and removes its scripts, animation and remote references', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10">
      <script>alert(1)</script>
      <a xlink:href="javascript:alert(1)"><rect width="5" height="5" onload="x()"/></a>
      <set attributeName="href" to="javascript:alert(1)"/>
      <animate attributeName="x" from="0" to="1"/>
      <image xlink:href="https://evil.test/a.png" width="1" height="1"/>
      <use href="#shape"/>
      <foreignObject><div xmlns="http://www.w3.org/1999/xhtml"><script>alert(2)</script><p>ok</p></div></foreignObject>
    </svg>`
    const doc = parse(sanitizeMarkup(svg, 'image/svg+xml'), 'image/svg+xml')
    expect(doc.getElementsByTagName('script')).toHaveLength(0)
    expect(doc.getElementsByTagName('set')).toHaveLength(0)
    expect(doc.getElementsByTagName('animate')).toHaveLength(0)
    expect(doc.querySelector('rect')?.hasAttribute('onload')).toBe(false)
    expect(doc.querySelector('a')?.getAttributeNS('http://www.w3.org/1999/xlink', 'href')).toBeNull()
    expect(doc.querySelector('image')?.getAttributeNS('http://www.w3.org/1999/xlink', 'href')).toBeNull()
    expect(doc.querySelector('use')?.getAttribute('href')).toBe('#shape')
    expect(doc.querySelector('p')?.textContent).toBe('ok')
  })

  it('falls back to the HTML parser for broken XHTML, as Foliate does, and still cleans it', () => {
    const out = sanitizeMarkup('<html><body><p>unclosed<br><script>alert(1)</script><img src=x onerror=alert(1)></body></html>', XHTML)
    expect(out.startsWith('<!DOCTYPE html>')).toBe(true)
    const doc = parse(out, 'text/html')
    expect(doc.querySelector('script')).toBeNull()
    expect(doc.querySelector('img')?.hasAttribute('onerror')).toBe(false)
    expect(doc.querySelector('img')?.hasAttribute('src')).toBe(false)
    expect(doc.querySelector('meta[http-equiv="Content-Security-Policy"]')).not.toBeNull()
  })

  it('refuses SVG it cannot parse', () => {
    expect(() => sanitizeMarkup('<svg><g></svg', 'image/svg+xml')).toThrow('Invalid SVG document')
  })

  it('removes stylesheet processing instructions that point outside the book', () => {
    const out = sanitizeMarkup(
      `<?xml-stylesheet href="https://evil.test/a.css"?><svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>`,
      'image/svg+xml',
    )
    expect(out).not.toContain('evil.test')
  })
})

describe('isSafeUrl and sanitizeCss', () => {
  it('accepts only book-internal references', () => {
    expect(isSafeUrl('blob:http://localhost/abc', 'resource')).toBe(true)
    expect(isSafeUrl('data:font/woff2;base64,AA', 'resource')).toBe(true)
    expect(isSafeUrl('data:text/html,<script>', 'resource')).toBe(false)
    expect(isSafeUrl('data:image/svg+xml,<svg/>', 'link')).toBe(false)
    expect(isSafeUrl('//evil.test/a', 'link')).toBe(false)
    expect(isSafeUrl('text/ch1.xhtml', 'link')).toBe(true)
    expect(isSafeUrl('text/ch1.xhtml', 'resource')).toBe(false)
    expect(isSafeUrl('mailto:a@b.c', 'link')).toBe(false)
  })

  it('keeps blob fonts and drops legacy script hooks', () => {
    const css = sanitizeCss(
      '@font-face{src:url("blob:http://localhost/f")} p{width:expression(alert(1));-moz-binding:url(x.xml#a);behavior:url(x.htc)}',
    )
    expect(css).toContain('url("blob:http://localhost/f")')
    expect(css).not.toMatch(/expression\(|-moz-binding|behavior:/)
  })
})

describe('Foliate hooks', () => {
  it('blocks script resources and rewrites markup/CSS payloads', async () => {
    const target = new EventTarget()
    expect(installSafeTransform({ transformTarget: target })).toBe(true)

    const load = new CustomEvent('load', { detail: { type: 'application/javascript', isScript: true, allow: true } })
    target.dispatchEvent(load)
    expect(load.detail.allow).toBe(false)

    const data = new CustomEvent('data', { detail: { data: Promise.resolve(xhtml('<script>x()</script><p>hi</p>')), type: XHTML } })
    target.dispatchEvent(data)
    const cleaned = (await data.detail.data) as string
    expect(cleaned).not.toContain('<script')
    expect(cleaned).toContain('Content-Security-Policy')

    const css = new CustomEvent('data', { detail: { data: new Blob(['p{background:url(https://evil.test/x)}']), type: 'text/css' } })
    target.dispatchEvent(css)
    expect(await css.detail.data).not.toContain('evil.test')
  })

  it('passes images through untouched and empties scripts', async () => {
    const image = new Blob(['png'])
    expect(await transformResource(image, 'image/png')).toBe(image)
    expect(await transformResource('alert(1)', 'text/javascript')).toBe('')
  })

  it('reports whether a book exposes the loader hooks', () => {
    expect(installSafeTransform({})).toBe(false)
    expect(installSafeTransform(null)).toBe(false)
  })

  it('refuses to build a book that cannot be isolated', async () => {
    if (!customElements.get('foliate-view')) customElements.define('foliate-view', class extends HTMLElement {})
    const win = window as unknown as { makeBook?: unknown }
    win.makeBook = async () => ({ sections: [] })
    await expect(makeSafeEpubBook(new ArrayBuffer(4), 'x.epub')).rejects.toBeInstanceOf(UnsafeBookError)
    const target = new EventTarget()
    win.makeBook = async () => ({ sections: [{}], transformTarget: target })
    await expect(makeSafeEpubBook(new ArrayBuffer(4), 'x.epub')).resolves.toMatchObject({ transformTarget: target })
    delete win.makeBook
    await expect(makeSafeEpubBook(new ArrayBuffer(4), 'x.epub')).rejects.toBeInstanceOf(UnsafeBookError)
  })

  it('flags frames that may run scripts', () => {
    const frame = document.createElement('iframe')
    expect(frameAllowsScripts(frame)).toBe(true)
    frame.setAttribute('sandbox', 'allow-same-origin allow-scripts')
    expect(frameAllowsScripts(frame)).toBe(true)
    frame.setAttribute('sandbox', 'allow-same-origin')
    expect(frameAllowsScripts(frame)).toBe(false)
    expect(isIsolatedDocument(null)).toBe(false)
  })

  it('flattens the translation TOC with levels, skipping entries without a target', () => {
    expect(
      flattenToc([
        { label: ' Chương 1 ', href: 'c1.xhtml', subitems: [{ label: '1.1', href: 'c1.xhtml#a' }] },
        { label: 'Phụ lục', subitems: [{ label: 'A', href: 'a.xhtml' }] },
      ]),
    ).toEqual([
      { label: 'Chương 1', level: 0, href: 'c1.xhtml' },
      { label: '1.1', level: 1, href: 'c1.xhtml#a' },
      { label: 'A', level: 1, href: 'a.xhtml' },
    ])
  })
})

describe('Foliate safe-mode renderers', () => {
  const foliate = (name: string) => readFileSync(join(process.cwd(), 'public/assets/foliate', name), 'utf8')

  it.each(['paginator.js', 'fixed-layout.js'])('%s never grants allow-scripts in safe-mode', (name) => {
    const source = foliate(name)
    expect(source).toMatch(/hasAttribute\??\.?\(?'safe-mode'\)?[^\n]*\? 'allow-same-origin' : 'allow-same-origin allow-scripts'/)
  })

  it('view.js hands safe-mode to whichever renderer it creates and exposes makeBook', () => {
    const source = foliate('view.js')
    expect(source).toContain("if (this.hasAttribute('safe-mode')) this.renderer.setAttribute('safe-mode', '')")
    expect(source).toContain('window.makeBook = makeBook')
  })
})
