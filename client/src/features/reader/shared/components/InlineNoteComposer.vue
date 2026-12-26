<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowUp, Ellipsis, LoaderCircle } from '@lucide/vue'

const { t } = useI18n()

const props = defineProps<{
  modelValue: string
  /** Fixed: viewport coordinates (EPUB). Absolute: coordinates inside the positioned viewer surface (PDF). */
  placement: 'fixed' | 'absolute'
  position: { x: number; y: number }
  /** Fixed placement only: position.x is the centre, and the composer opens below or above position.y. */
  showBelow?: boolean
  saving?: boolean
  saveFailed?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
  /** Save request: Enter, the send button, Escape with a change, or a click outside the composer. */
  commit: [reason: 'submit' | 'escape' | 'outside']
  /** Copy shortcut pressed while the note is empty: copy the selected book text instead. */
  copySelection: []
  /** Touch devices have no right click, so the more button opens the same menu. */
  more: [anchor: { x: number; y: number }]
}>()

const rootRef = ref<HTMLElement | null>(null)
const textareaRef = ref<HTMLTextAreaElement | null>(null)
const isCoarsePointer = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
const MAX_TEXTAREA_HEIGHT = 160

defineExpose({ getElement: () => rootRef.value, focus: () => textareaRef.value?.focus() })

const hasText = computed(() => props.modelValue.trim().length > 0)

const rootStyle = computed(() => {
  if (props.placement === 'absolute') return { left: `${props.position.x}px`, top: `${props.position.y}px` }
  const half = 168
  const x = Math.max(half + 8, Math.min(props.position.x, window.innerWidth - half - 8))
  // The selection popup anchor sits 50px above the selection; the composer is taller, so pull it back down.
  return props.showBelow
    ? { left: `${x}px`, top: `${props.position.y}px`, transform: 'translateX(-50%)' }
    : { left: `${x}px`, top: `${props.position.y + 40}px`, transform: 'translateX(-50%) translateY(-100%)' }
})

function autosize() {
  const el = textareaRef.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT)}px`
}

function handleInput(event: Event) {
  emit('update:modelValue', (event.target as HTMLTextAreaElement).value)
  autosize()
}

function submit() {
  if (props.saving || !hasText.value) return
  emit('commit', 'submit')
}

function handleKeydown(event: KeyboardEvent) {
  // The readers listen for keys on window and document; typing a note must not turn pages.
  event.stopPropagation()
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    submit()
    return
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    if (!props.saving) emit('commit', 'escape')
    return
  }
  const target = event.target as HTMLTextAreaElement
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'c' && !props.modelValue && target.selectionStart === target.selectionEnd) {
    event.preventDefault()
    emit('copySelection')
  }
}

function handleMore(event: MouseEvent) {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  emit('more', { x: rect.left + rect.width / 2, y: rect.bottom })
}

// The right-click menu (and its backdrop) belongs to the composer: closing the menu is not leaving the note.
function isInside(target: EventTarget | null): boolean {
  if (!(target instanceof Node)) return false
  if (rootRef.value?.contains(target)) return true
  const element = target instanceof Element ? target : target.parentElement
  return Boolean(element?.closest('[data-reader-selection-menu]'))
}

// Clicks in the reader page itself (inside the book iframe or the PDF layers) are routed by the
// readers; this listener only sees the rest of the app, such as the header or the sidebar.
function handleDocumentPointerDown(event: PointerEvent) {
  if (event.button !== 0 || isInside(event.target)) return
  if (!props.saving) emit('commit', 'outside')
}

onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown, true)
  autosize()
  // Typing right away is the point of the composer; on touch it would pop the keyboard over the page.
  if (!isCoarsePointer) void nextTick(() => textareaRef.value?.focus({ preventScroll: true }))
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown, true)
})
</script>

<template>
  <div
    ref="rootRef"
    class="z-[60] w-[21rem] max-w-[calc(100vw-1rem)]"
    :class="placement === 'fixed' ? 'fixed' : 'absolute'"
    :style="rootStyle"
    data-testid="inline-note-composer"
    data-reader-note-composer
    @mousedown.stop
    @pointerdown.stop
    @click.stop
  >
    <div
      class="flex items-end gap-1 rounded-2xl border bg-card py-1.5 pr-1.5 pl-3 text-card-foreground shadow-xl transition-colors focus-within:border-primary"
      :class="saveFailed ? 'border-destructive' : 'border-border'"
      :aria-busy="saving || undefined"
    >
      <textarea
        ref="textareaRef"
        :value="modelValue"
        rows="1"
        :readonly="saving"
        :aria-label="t('reader.note.title')"
        :placeholder="t('reader.note.inlinePlaceholder')"
        class="max-h-40 min-h-8 flex-1 resize-none overflow-y-auto bg-transparent py-1.5 text-sm leading-5 outline-none placeholder:text-muted-foreground"
        data-testid="inline-note-input"
        @input="handleInput"
        @keydown="handleKeydown"
      />
      <button
        v-if="isCoarsePointer"
        type="button"
        class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        :aria-label="t('reader.note.moreActions')"
        data-testid="inline-note-more"
        @click="handleMore"
      >
        <Ellipsis :size="16" />
      </button>
      <button
        type="button"
        class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed"
        :class="hasText && !saving ? 'bg-primary text-primary-foreground hover:bg-primary/90' : 'bg-muted text-muted-foreground'"
        :disabled="!hasText || saving"
        :aria-label="saving ? t('reader.note.saving') : t('reader.note.send')"
        :title="saving ? t('reader.note.saving') : t('reader.note.send')"
        data-testid="inline-note-send"
        @click="submit"
      >
        <LoaderCircle v-if="saving" :size="15" class="animate-spin" />
        <ArrowUp v-else :size="16" />
      </button>
    </div>
    <p v-if="saveFailed" role="alert" class="mt-1 rounded-md bg-card px-2 py-1 text-xs text-destructive shadow" data-testid="inline-note-save-failed">
      {{ t('reader.note.saveFailed') }}
    </p>
    <p
      v-else-if="!isCoarsePointer"
      class="mt-1 inline-block rounded-md bg-card/90 px-2 py-0.5 text-[11px] text-muted-foreground shadow-sm"
      data-testid="inline-note-hint"
    >
      {{ t('reader.note.rightClickHint') }}
    </p>
  </div>
</template>
