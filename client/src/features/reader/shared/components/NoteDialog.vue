<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const props = defineProps<{
  selectedText: string
  modelValue: string
  saving?: boolean
  saveFailed?: boolean
  /** The saved note to compare against; defaults to the value at open. Lets a draft carried in from the composer still ask before it is dropped. */
  baseline?: string
}>()
const emit = defineEmits<{
  save: [note: string]
  cancel: []
  'update:modelValue': [value: string]
}>()

const titleId = `note-dialog-title-${useId()}`
const confirmTitleId = `note-dialog-confirm-${useId()}`

// The dialog mounts each time it opens, so the value at mount is the note the user started from.
const initialValue = props.baseline ?? props.modelValue
const confirmingDiscard = ref(false)
const textareaRef = ref<HTMLTextAreaElement | null>(null)
const keepWritingRef = ref<HTMLButtonElement | null>(null)

function hasUnsavedChanges(): boolean {
  return props.modelValue !== initialValue
}

function focusTextarea() {
  void nextTick(() => textareaRef.value?.focus())
}

function keepWriting() {
  confirmingDiscard.value = false
  focusTextarea()
}

/** Shared close request for the backdrop, the Cancel button and Escape. */
function requestClose() {
  if (props.saving) return
  if (confirmingDiscard.value) {
    keepWriting()
    return
  }
  if (!hasUnsavedChanges()) {
    emit('cancel')
    return
  }
  confirmingDiscard.value = true
  void nextTick(() => keepWritingRef.value?.focus())
}

function confirmDiscard() {
  if (props.saving) return
  confirmingDiscard.value = false
  emit('cancel')
}

function handleInput(event: Event) {
  emit('update:modelValue', (event.target as HTMLTextAreaElement).value)
}

function handleSave() {
  if (props.saving || confirmingDiscard.value) return
  emit('save', props.modelValue)
}

// Capture phase on window runs before the readers' own window listeners, so Escape never
// reaches a reader panel while the note dialog is open.
function handleWindowKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  event.preventDefault()
  event.stopPropagation()
  requestClose()
}

onMounted(() => {
  window.addEventListener('keydown', handleWindowKeydown, true)
  focusTextarea()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleWindowKeydown, true)
})
</script>

<template>
  <Teleport to="body">
    <div class="fixed inset-0 z-[70] flex items-center justify-center bg-foreground/35 p-4" @click.self="requestClose">
      <div
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        :aria-busy="props.saving ? 'true' : undefined"
        class="bg-card text-card-foreground rounded-lg shadow-2xl w-full max-w-lg max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden"
      >
        <div class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4" data-testid="note-dialog-body">
          <p :id="titleId" class="text-sm font-medium">{{ t('reader.note.title') }}</p>
          <p class="text-xs text-muted-foreground line-clamp-2 italic">"{{ selectedText }}"</p>
          <textarea
            ref="textareaRef"
            :value="modelValue"
            :readonly="props.saving"
            :aria-labelledby="titleId"
            class="w-full min-h-32 max-h-[60dvh] rounded-lg border border-border bg-background text-foreground text-sm p-2 resize-y focus:outline-none focus:ring-1 focus:ring-primary"
            rows="8"
            :placeholder="t('reader.note.placeholder')"
            @input="handleInput"
          />
          <p v-if="props.saveFailed && !props.saving" role="alert" class="text-xs text-destructive" data-testid="note-save-failed">
            {{ t('reader.note.saveFailed') }}
          </p>
        </div>

        <div
          v-if="confirmingDiscard"
          role="alertdialog"
          :aria-labelledby="confirmTitleId"
          class="shrink-0 border-t border-border p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
          data-testid="note-discard-confirm"
        >
          <p :id="confirmTitleId" class="text-sm font-medium">{{ t('reader.note.discardTitle') }}</p>
          <div class="flex gap-2 justify-end">
            <button
              type="button"
              class="px-3 py-1.5 rounded-lg text-sm text-destructive hover:bg-muted transition-colors"
              data-testid="note-discard"
              @click="confirmDiscard"
            >
              {{ t('reader.note.discard') }}
            </button>
            <button
              ref="keepWritingRef"
              type="button"
              class="px-3 py-1.5 rounded-lg text-sm bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
              data-testid="note-keep-writing"
              @click="keepWriting"
            >
              {{ t('reader.note.keepWriting') }}
            </button>
          </div>
        </div>
        <div v-else class="shrink-0 border-t border-border p-4 flex gap-2 justify-end">
          <button
            type="button"
            class="px-3 py-1.5 rounded-lg text-sm text-muted-foreground hover:bg-muted transition-colors"
            :disabled="props.saving"
            @click="requestClose"
          >
            {{ t('common.cancel') }}
          </button>
          <button
            type="button"
            class="px-3 py-1.5 rounded-lg text-sm bg-primary text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-60"
            :disabled="props.saving"
            @click="handleSave"
          >
            {{ props.saving ? t('reader.note.saving') : t('common.save') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
