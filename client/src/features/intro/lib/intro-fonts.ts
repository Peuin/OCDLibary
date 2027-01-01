const FONT_LINK_ID = 'intro-page-fonts'
const FONT_HREF =
  'https://fonts.googleapis.com/css2?family=Merriweather:ital,wght@0,400;0,700;1,400&family=Noto+Serif:ital,wght@0,600;0,700;1,600&display=swap'

/**
 * Loads the mockup's Noto Serif (headings) and Merriweather (body) on first visit to the intro
 * page only, from the Google Fonts origin the CSP already allows. Until they arrive, and if they
 * never do, the page falls back to the app serif.
 */
export function ensureIntroFonts(): void {
  if (typeof document === 'undefined' || document.getElementById(FONT_LINK_ID)) return
  const link = document.createElement('link')
  link.id = FONT_LINK_ID
  link.rel = 'stylesheet'
  link.href = FONT_HREF
  document.head.appendChild(link)
}
