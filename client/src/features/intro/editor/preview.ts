import type { Component } from 'vue'
// The reader patch supplies both previews and scoped styles when installed.
const components = import.meta.glob<Component>(['../components/CommunityDialog.vue', '../components/IntroMediaSection.vue'], {
  eager: true,
  import: 'default',
})
import.meta.glob('../intro.css', { eager: true })
const fonts = import.meta.glob<() => void>('../lib/intro-fonts.ts', { eager: true, import: 'ensureIntroFonts' })
export const loadFonts = () => Object.values(fonts)[0]?.()
export const CommunityDialog = components['../components/CommunityDialog.vue']
export const IntroMediaSection = CommunityDialog && components['../components/IntroMediaSection.vue']
