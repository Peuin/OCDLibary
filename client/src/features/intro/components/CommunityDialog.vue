<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { HandHeart, MapPin, X } from '@lucide/vue'
import { introMediaUrl } from '../api/introApi'
import type { IntroImageRef } from '../api/introTypes'
import type { CommunityDialogProps } from './introComponentProps'

/**
 * Community detail pop-up, mockup lines 829-901 and the open/close script at 927-1076. Fields are
 * bound by key, never by position in the filtered list, and every empty one is left out so the
 * remaining columns close up. Uses the app's reka-ui dialog: labelled by the title, background
 * scroll locked, focus trapped, Escape / × / Đóng / backdrop close, focus back to the opening row.
 */
const props = withDefaults(defineProps<CommunityDialogProps>(), {
  status: 'idle',
  error: null,
  imageUrl: (image: IntroImageRef) => introMediaUrl(image.id),
  returnFocus: null,
})

const emit = defineEmits<{ close: []; retry: [] }>()
const { t } = useI18n()

function text(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed ? trimmed : null
}

const view = computed(() => {
  const summary = props.summary
  const detail = props.detail
  if (!summary && !detail) return null
  const facts = [
    { id: 'founded', label: t('intro.community.founded'), value: text(detail?.founded), numeric: true },
    { id: 'patron', label: t('intro.community.patron'), value: text(detail?.patron), numeric: false },
    { id: 'diocese', label: t('intro.community.diocese'), value: text(detail?.diocese), numeric: false },
  ].filter((fact) => fact.value)
  const address = text(detail?.address) ?? (detail ? null : text(summary?.place))
  return {
    kicker: text(detail?.kicker) ?? text(detail?.tag ?? summary?.tag),
    name: detail?.name ?? summary?.name ?? '',
    body: text(detail?.body ?? summary?.body),
    image: detail?.image ?? null,
    facts,
    history: text(detail?.history),
    schedule: (detail?.schedule ?? []).filter((row) => text(row.label) || text(row.value)),
    address,
    contact: text(detail?.contact),
  }
})

const factColumns = computed(() => {
  const count = view.value?.facts.length ?? 0
  return count === 3 ? 'sm:grid-cols-3' : count === 2 ? 'sm:grid-cols-2' : ''
})
const hasSchedule = computed(() => (view.value?.schedule.length ?? 0) > 0)
const hasContact = computed(() => Boolean(view.value?.address || view.value?.contact))

function onOpenChange(open: boolean) {
  if (!open) emit('close')
}

function onCloseAutoFocus(event: Event) {
  if (!props.returnFocus?.isConnected) return
  event.preventDefault()
  props.returnFocus.focus()
}
</script>

<template>
  <DialogRoot :open="open && view !== null" @update:open="onOpenChange">
    <DialogPortal>
      <DialogOverlay class="intro-page intro-dialog-overlay" data-testid="intro-community-overlay">
        <DialogContent
          v-if="view"
          class="folio-surface editorial-frame intro-dialog-panel flex flex-col overflow-hidden"
          data-testid="intro-community-dialog"
          @close-auto-focus="onCloseAutoFocus"
        >
          <div v-if="view.image" class="folio-rule intro-dialog-hero relative w-full overflow-hidden border-b">
            <img :src="imageUrl(view.image)" :alt="view.image.alt" class="h-full w-full object-cover" data-testid="intro-community-hero" />
            <DialogClose
              class="intro-close-x absolute right-4 top-4"
              :aria-label="t('intro.community.closeDialog')"
              data-testid="intro-community-close-x"
            >
              <X class="size-5" aria-hidden="true" />
            </DialogClose>
          </div>

          <div class="folio-rule flex items-start justify-between gap-4 border-b px-6 py-4 sm:px-8">
            <div class="flex min-w-0 flex-col gap-1">
              <div v-if="view.kicker" class="gold-ink intro-text-label-sm font-semibold italic" data-testid="intro-community-kicker">
                {{ view.kicker }}
              </div>
              <DialogTitle as="h3" class="intro-font-headline intro-text-headline-sm intro-on-surface">{{ view.name }}</DialogTitle>
              <DialogDescription v-if="view.body" class="intro-text-body-sm intro-on-surface-variant intro-pre-line text-pretty">{{
                view.body
              }}</DialogDescription>
            </div>
            <DialogClose
              v-if="!view.image"
              class="intro-close-x shrink-0"
              :aria-label="t('intro.community.closeDialog')"
              data-testid="intro-community-close-x"
            >
              <X class="size-5" aria-hidden="true" />
            </DialogClose>
          </div>

          <div
            v-if="view.facts.length > 0"
            class="folio-rule intro-dialog-tint intro-facts grid grid-cols-1 border-b px-6 py-2 sm:px-8"
            :class="factColumns"
            data-testid="intro-community-facts"
          >
            <div
              v-for="(fact, index) in view.facts"
              :key="fact.id"
              class="py-1"
              :class="index === 0 ? 'sm:pr-4' : index === view.facts.length - 1 ? 'sm:pl-4' : 'sm:px-4'"
            >
              <div class="gold-ink intro-text-label-sm font-semibold uppercase tracking-wider">{{ fact.label }}</div>
              <div
                class="intro-font-headline intro-text-body-md intro-on-surface font-bold"
                :class="{ 'tabular-nums': fact.numeric }"
                :data-testid="`intro-community-${fact.id}`"
              >
                {{ fact.value }}
              </div>
            </div>
          </div>

          <div v-if="view.history || hasSchedule || hasContact || status !== 'ready'" class="flex flex-col gap-4 px-6 py-4 sm:px-8">
            <p v-if="status === 'loading'" class="intro-text-body-sm intro-on-surface-variant" role="status">{{ t('intro.community.loading') }}</p>
            <div v-else-if="status === 'error'" class="flex flex-wrap items-center gap-2" role="alert" data-testid="intro-community-error">
              <p class="intro-text-body-sm intro-on-surface-variant">{{ error ?? t('intro.errors.communityFailed') }}</p>
              <button type="button" class="intro-filter intro-text-label-sm" @click="emit('retry')">{{ t('intro.retry') }}</button>
            </div>

            <div v-if="view.history" class="flex flex-col gap-1">
              <h4 class="intro-font-headline intro-text-title-lg intro-on-surface">{{ t('intro.community.history') }}</h4>
              <p
                class="intro-text-body-sm intro-on-surface-variant intro-leading-relaxed intro-pre-line text-pretty"
                data-testid="intro-community-history"
              >
                {{ view.history }}
              </p>
            </div>

            <div v-if="hasSchedule || hasContact" class="grid grid-cols-1 gap-4" :class="{ 'sm:grid-cols-2': hasSchedule && hasContact }">
              <div v-if="hasSchedule" class="prayer-card-folio flex flex-col gap-2 rounded-xl p-4" data-testid="intro-community-schedule">
                <div class="intro-text-label-sm border-b border-white/20 pb-1 uppercase tracking-wider text-white/75">
                  {{ t('intro.community.schedule') }}
                </div>
                <ul class="intro-text-label-sm flex flex-col gap-1 text-white/90">
                  <li v-for="(row, index) in view.schedule" :key="`${index}-${row.label}`" class="flex items-center justify-between gap-2">
                    <span>{{ row.label }}</span>
                    <span class="font-semibold tabular-nums">{{ row.value }}</span>
                  </li>
                </ul>
              </div>

              <div v-if="hasContact" class="folio-surface flex flex-col gap-2 rounded-xl border p-4" data-testid="intro-community-contact">
                <div class="gold-ink intro-text-label-sm folio-rule border-b pb-1 font-semibold uppercase tracking-wider">
                  {{ t('intro.community.contact') }}
                </div>
                <div v-if="view.address" class="intro-text-label-sm intro-on-surface-variant flex items-start gap-1">
                  <MapPin class="intro-text-primary mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  <span class="intro-pre-line" data-testid="intro-community-address">{{ view.address }}</span>
                </div>
                <div v-if="view.contact" class="intro-text-label-sm intro-on-surface-variant flex items-start gap-1">
                  <HandHeart class="intro-text-primary mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  <span class="intro-pre-line" data-testid="intro-community-note">{{ view.contact }}</span>
                </div>
              </div>
            </div>
          </div>

          <div class="folio-rule intro-dialog-tint flex justify-end border-t px-6 py-2 sm:px-8">
            <DialogClose class="intro-btn-primary intro-text-body-sm" data-testid="intro-community-close">{{
              t('intro.community.close')
            }}</DialogClose>
          </div>
        </DialogContent>
      </DialogOverlay>
    </DialogPortal>
  </DialogRoot>
</template>
