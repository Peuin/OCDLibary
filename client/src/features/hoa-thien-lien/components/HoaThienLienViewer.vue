<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { X } from '@lucide/vue'
import { DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import type { HoaThienLienImage } from '@bookorbit/types'
import { hoaThienLienImageUrl } from '../composables/useHoaThienLien'

defineProps<{ image: HoaThienLienImage | null }>()
const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()

function handleOpenChange(open: boolean) {
  if (!open) emit('close')
}
</script>

<template>
  <DialogRoot :open="image !== null" @update:open="handleOpenChange">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-[70] bg-foreground/70" />
      <DialogContent
        v-if="image"
        :aria-describedby="undefined"
        class="fixed left-1/2 top-1/2 z-[70] -translate-x-1/2 -translate-y-1/2 focus-visible:outline-none"
        data-testid="hoa-thien-lien-viewer"
      >
        <DialogTitle class="sr-only">{{ image.title || image.originalFileName }}</DialogTitle>
        <img
          :src="hoaThienLienImageUrl(image.id)"
          :alt="image.title || image.originalFileName"
          :width="image.width"
          :height="image.height"
          class="h-auto max-h-[90dvh] w-auto max-w-[94vw] rounded-lg object-contain shadow-xl"
        />
        <DialogClose
          class="absolute right-2 top-2 rounded-md bg-background/80 p-1.5 text-foreground transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          :aria-label="t('common.close')"
        >
          <X :size="18" aria-hidden="true" />
        </DialogClose>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
