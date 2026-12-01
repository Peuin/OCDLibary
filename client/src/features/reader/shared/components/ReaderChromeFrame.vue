<script setup lang="ts">
/**
 * Layout shell for a reader: header, sidebar, content, footer and overlays.
 *
 * Clearance is decided once, by `pinned`, never by the transient `headerVisible` /
 * `footerVisible` flags. Pinned chrome sits in the flow, so the content box ends above the
 * footer and the last page is never covered. Unpinned chrome floats over the content, so
 * auto-hiding it does not resize the content box: a fit-width document is not re-measured
 * (and cannot loop) every time the bars fade in or out, and the engine is never remounted.
 *
 * Purely presentational: no fetching and no listeners.
 */
const props = withDefaults(
  defineProps<{
    pinned?: boolean
    headerVisible?: boolean
    footerVisible?: boolean
  }>(),
  { pinned: true, headerVisible: true, footerVisible: true },
)
</script>

<template>
  <div class="reader-chrome-frame relative flex h-full min-h-0 flex-col overflow-hidden" :data-chrome-pinned="props.pinned ? '' : undefined">
    <div
      v-if="$slots.header"
      v-show="props.pinned || props.headerVisible"
      data-chrome-header
      class="z-50 shrink-0"
      :class="props.pinned ? 'relative' : 'absolute inset-x-0 top-0'"
    >
      <slot name="header" />
    </div>

    <div class="relative flex min-h-0 flex-1 overflow-hidden" data-chrome-body>
      <slot name="sidebar" />
      <div class="relative flex min-w-0 flex-1 flex-col overflow-hidden" data-chrome-content>
        <slot />
      </div>
    </div>

    <div
      v-if="$slots.footer"
      v-show="props.pinned || props.footerVisible"
      data-chrome-footer
      class="z-50 shrink-0"
      :class="props.pinned ? 'relative' : 'absolute inset-x-0 bottom-0'"
    >
      <slot name="footer" />
    </div>

    <slot name="overlay" />
  </div>
</template>
