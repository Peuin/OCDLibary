<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Loader2 } from '@lucide/vue'
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { HOA_THIEN_LIEN_TEXT_LIMITS, type HoaThienLienDetails, type HoaThienLienFolder, type HoaThienLienImage } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

const props = defineProps<{ image: HoaThienLienImage | null; folder: HoaThienLienFolder; busy: boolean }>()
const emit = defineEmits<{ save: [details: HoaThienLienDetails]; cancel: [] }>()

const { t } = useI18n()
const isQuote = computed(() => props.folder === 'hoa-thien-lien')
const draft = ref<HoaThienLienDetails>(detailsOf(null))

function detailsOf(image: HoaThienLienImage | null): HoaThienLienDetails {
  return { title: image?.title ?? '', description: image?.description ?? '', date: image?.date ?? null }
}

watch(
  () => props.image,
  (image) => {
    if (image) draft.value = detailsOf(image)
  },
  { immediate: true },
)

function handleOpenChange(open: boolean) {
  if (!open) handleCancel()
}

function handleCancel() {
  if (!props.busy) emit('cancel')
}

function handleSave() {
  if (props.busy) return
  // A blank date is saved as "not set" rather than an empty text.
  const date = draft.value.date?.trim() ?? ''
  emit('save', { title: draft.value.title, description: draft.value.description, date: date === '' ? null : date })
}
</script>

<template>
  <DialogRoot :open="image !== null" @update:open="handleOpenChange">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-[70] bg-foreground/50" />
      <DialogContent
        aria-modal="true"
        class="fixed left-1/2 top-1/2 z-[70] flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg border border-border bg-card shadow-xl focus-visible:outline-none"
      >
        <form class="flex min-h-0 flex-col" @submit.prevent="handleSave">
          <div class="px-5 pt-5">
            <DialogTitle class="text-lg font-semibold text-foreground">{{ t('settings.hoaThienLien.details.title') }}</DialogTitle>
            <DialogDescription class="mt-1 text-sm text-muted-foreground">{{
              isQuote ? t('settings.hoaThienLien.details.description') : t('settings.hoaThienLien.details.pictureDescription')
            }}</DialogDescription>
          </div>
          <fieldset :disabled="busy" class="grid min-h-0 gap-3 overflow-y-auto px-5 py-4 text-xs font-medium text-foreground">
            <label class="grid gap-1.5">
              {{ t('settings.hoaThienLien.details.fieldTitle') }}
              <Input v-model="draft.title" :maxlength="HOA_THIEN_LIEN_TEXT_LIMITS.title" data-testid="hoa-thien-lien-field-title" />
            </label>
            <label class="grid gap-1.5">
              {{ t('settings.hoaThienLien.details.fieldDate') }}
              <Input
                :model-value="draft.date ?? ''"
                :maxlength="HOA_THIEN_LIEN_TEXT_LIMITS.date"
                :placeholder="t('settings.hoaThienLien.details.dateExample')"
                data-testid="hoa-thien-lien-field-date"
                @update:model-value="draft.date = String($event)"
              />
            </label>
            <label class="grid gap-1.5">
              {{ t('settings.hoaThienLien.details.fieldDescription') }}
              <Textarea
                v-model="draft.description"
                rows="5"
                :maxlength="HOA_THIEN_LIEN_TEXT_LIMITS.description"
                data-testid="hoa-thien-lien-field-description"
              />
            </label>
          </fieldset>
          <div class="flex justify-end gap-2 border-t border-border px-5 py-4">
            <Button type="button" variant="outline" :disabled="busy" @click="handleCancel">{{ t('common.cancel') }}</Button>
            <Button type="submit" :disabled="busy">
              <Loader2 v-if="busy" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
              {{ t('common.save') }}
            </Button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
