<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { fetchTranslationFile, TranslationFileError } from '../api/translation-files.api'
import type { TranslationFile } from '../api/translation-files.types'
import { flattenToc, isIsolatedDocument, makeSafeEpubBook, UnsafeBookError, type SafeFoliateBook } from '../lib/foliate-safe-book'
import { resolveOutline, type SecondaryViewEmits, type SecondaryViewHandle } from '../lib/secondary-view'
import type { SecondaryTarget } from '../lib/translation-sync-coordinator'
import type { OutlineEntry } from '../lib/translation-sync'

/**
 * The attached EPUB in its own Foliate instance, rendered as the author made it: no app fonts,
 * colours, spacing or translation CSS. Frames run in `safe-mode` (no scripts) and every resource
 * goes through the sanitiser first.
 */
const props = defineProps<{
  bookId: number
  file: TranslationFile
  /** Where to open, as a whole-book fraction. */
  initialFraction?: number | null
}>()

const emit = defineEmits<SecondaryViewEmits & { loading: [value: boolean] }>()

interface FoliateView extends HTMLElement {
  open: (book: SafeFoliateBook) => Promise<void>
  goTo: (target: string | number) => Promise<unknown>
  goToFraction?: (fraction: number) => Promise<void> | void
  resolveNavigation?: (target: string | number) => { index?: number } | null | Promise<{ index?: number } | null>
  getSectionFractions?: () => number[]
  prev?: () => void
  next?: () => void
  destroy?: () => void
  renderer?: { setAttribute: (name: string, value: string) => void }
}

const container = ref<HTMLElement | null>(null)
const view = shallowRef<FoliateView | null>(null)
let controller: AbortController | null = null
let disposed = false

function fail(code: 'OPEN_FAILED' | 'UNSAFE' | 'NOT_FOUND' | 'FORBIDDEN') {
  teardown()
  emit('loading', false)
  emit('failed', code)
}

async function fractionFor(href: string): Promise<number | null> {
  const current = view.value
  const index = (await Promise.resolve(current?.resolveNavigation?.(href)))?.index
  if (typeof index !== 'number') return null
  const fraction = current?.getSectionFractions?.()[index]
  return typeof fraction === 'number' ? fraction : null
}

async function seek(target: SecondaryTarget) {
  const current = view.value
  if (!current || target.kind !== 'fraction') return
  await current.goToFraction?.(target.fraction)
}

const handle: SecondaryViewHandle = {
  seek,
  prev: () => view.value?.prev?.(),
  next: () => view.value?.next?.(),
  goToOutline: (entry: OutlineEntry) => {
    if (typeof entry.target === 'string' || typeof entry.target === 'number') void view.value?.goTo(entry.target).catch(() => undefined)
  },
}

function onRelocate(event: Event) {
  const detail = (event as CustomEvent<{ fraction?: number }>).detail
  if (typeof detail?.fraction === 'number') emit('relocate', { fraction: detail.fraction })
}

function onLoad(event: Event) {
  const doc = (event as CustomEvent<{ doc?: Document }>).detail?.doc
  // Belt and braces: if a frame could run scripts, the isolation promise is broken; refuse.
  if (doc && !isIsolatedDocument(doc)) fail('UNSAFE')
}

async function open() {
  controller = new AbortController()
  emit('loading', true)
  let bytes: ArrayBuffer
  try {
    bytes = await fetchTranslationFile(props.bookId, props.file.id, controller.signal)
  } catch (reason) {
    if (disposed || controller.signal.aborted) return
    const code = reason instanceof TranslationFileError ? reason.code : null
    fail(code === 'NOT_FOUND' ? 'NOT_FOUND' : code === 'FORBIDDEN' ? 'FORBIDDEN' : 'OPEN_FAILED')
    return
  }
  if (disposed || !container.value) return
  try {
    const book = await makeSafeEpubBook(bytes, `translation-${props.file.id}.epub`)
    if (disposed || !container.value) {
      book.destroy?.()
      return
    }
    const element = document.createElement('foliate-view') as FoliateView
    element.setAttribute('safe-mode', '')
    element.style.cssText = 'width:100%;height:100%;display:block;'
    element.addEventListener('relocate', onRelocate)
    element.addEventListener('load', onLoad)
    container.value.replaceChildren(element)
    view.value = element
    await element.open(book)
    if (disposed) return
    const start = props.initialFraction
    if (typeof start === 'number' && start > 0 && element.goToFraction) await element.goToFraction(start)
    else await element.goTo(0).catch(() => undefined)
    if (disposed) return
    emit('ready', handle)
    emit('loading', false)
    const entries = flattenToc(book.toc)
    if (entries.length) emit('outline', await resolveOutline(entries, fractionFor))
  } catch (reason) {
    if (disposed) return
    fail(reason instanceof UnsafeBookError ? 'UNSAFE' : 'OPEN_FAILED')
  }
}

/** Destroys the view so Foliate revokes every blob URL it minted for this book. */
function teardown() {
  controller?.abort()
  controller = null
  const current = view.value
  view.value = null
  if (current) {
    current.removeEventListener('relocate', onRelocate)
    current.removeEventListener('load', onLoad)
    try {
      current.destroy?.()
    } catch {
      // Already torn down.
    }
    current.remove()
  }
  emit('ready', null)
}

onMounted(() => {
  void open()
})

onBeforeUnmount(() => {
  disposed = true
  teardown()
})
</script>

<template>
  <!-- White page: the book's own colours apply, not the reader theme. -->
  <div ref="container" class="absolute inset-0 bg-white text-black" data-testid="epub-translation-view" />
</template>
