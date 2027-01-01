<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { ArrowRight, X } from '@lucide/vue'
import { introMediaUrl } from '../api/introApi'
import type { IntroImageRef, IntroReadSaintItem, IntroSaintsSection } from '../api/introTypes'
import IntroSectionHeader from './IntroSectionHeader.vue'

/** Section 4, mockup lines 692-770, plus the full list dialog counted from the real items. */
const props = withDefaults(
  defineProps<{
    section: IntroSaintsSection<IntroReadSaintItem>
    imageUrl?: (image: IntroImageRef) => string
  }>(),
  { imageUrl: (image: IntroImageRef) => introMediaUrl(image.id) },
)

const { t } = useI18n()
const open = ref(false)
const focusId = ref<string | null>(null)

const featured = computed(() => props.section.items.filter((saint) => saint.featured).slice(0, 4))
const groups = computed(() => [
  { id: 'thanh', label: t('intro.saints.saints'), saints: props.section.items.filter((saint) => saint.rank === 'thanh') },
  { id: 'chan-phuoc', label: t('intro.saints.blesseds'), saints: props.section.items.filter((saint) => saint.rank === 'chan-phuoc') },
])

/** Two initials from the given name, shown until a portrait is attached. */
function monogram(saint: IntroReadSaintItem): string {
  const words = saint.name
    .replace(/\(.*?\)/g, '')
    .split(/\s+/)
    .filter((word) => word && !['Thánh', 'Chân', 'Phước', 'Thầy', 'Mẹ'].includes(word))
  return words
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
}

function meta(saint: IntroReadSaintItem): string {
  return [saint.years?.trim() || null, saint.feast?.trim() ? t('intro.saints.feast', { date: saint.feast.trim() }) : null].filter(Boolean).join(' • ')
}

async function openDialog(saintId: string | null) {
  focusId.value = saintId
  open.value = true
  if (!saintId) return
  await nextTick()
  document.querySelector<HTMLElement>(`[data-saint-entry="${CSS.escape(saintId)}"]`)?.scrollIntoView?.({ block: 'nearest' })
}
</script>

<template>
  <section id="cac-thanh-tieu-bieu" class="intro-section flex flex-col gap-5" data-testid="intro-section-cac-thanh">
    <IntroSectionHeader :number="4" :title="section.title" :subtitle="section.subtitle">
      <button
        v-if="section.items.length > 0"
        type="button"
        class="intro-link intro-text-body-sm flex min-h-8 items-center gap-1 font-semibold"
        data-testid="intro-saints-see-all"
        @click="openDialog(null)"
      >
        <span>{{ t('intro.saints.seeAll', { count: section.items.length }) }}</span>
        <ArrowRight class="size-4" aria-hidden="true" />
      </button>
    </IntroSectionHeader>

    <div v-if="featured.length > 0" class="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <button
        v-for="saint in featured"
        :key="saint.id"
        type="button"
        class="vn-ledger-card flex h-full flex-col gap-4 rounded-xl border p-4 text-left"
        data-testid="intro-saint-card"
        @click="openDialog(saint.id)"
      >
        <div class="flex items-center gap-4">
          <div class="saint-arch-portrait h-20 w-16 shrink-0 overflow-hidden">
            <img v-if="saint.image" :src="imageUrl(saint.image)" :alt="saint.image.alt" class="h-full w-full object-cover object-top" />
            <span v-else class="saint-monogram h-full w-full text-lg" aria-hidden="true">{{ monogram(saint) }}</span>
          </div>
          <div class="min-w-0">
            <h3 class="intro-font-headline intro-text-body-md intro-on-surface font-semibold">{{ saint.name }}</h3>
            <div v-if="saint.shortName" class="gold-ink intro-text-label-sm">{{ saint.shortName }}</div>
          </div>
        </div>
        <div class="folio-rule flex flex-col gap-1 border-t pt-2">
          <div v-if="meta(saint)" class="intro-text-label-sm intro-text-primary tabular-nums">{{ meta(saint) }}</div>
          <div class="intro-text-label-sm intro-on-surface-variant">{{ saint.role }}</div>
        </div>
      </button>
    </div>

    <DialogRoot v-model:open="open">
      <DialogPortal>
        <DialogOverlay class="intro-page intro-dialog-overlay">
          <DialogContent class="folio-surface editorial-frame intro-dialog-panel flex flex-col overflow-hidden" data-testid="intro-saints-dialog">
            <header class="folio-rule flex items-start justify-between gap-4 border-b px-6 py-4">
              <div>
                <DialogTitle as="h3" class="intro-font-headline intro-text-headline-sm intro-on-surface">{{
                  t('intro.saints.dialogTitle')
                }}</DialogTitle>
                <DialogDescription class="intro-text-body-sm intro-on-surface-variant">{{ section.subtitle }}</DialogDescription>
              </div>
              <DialogClose class="intro-close-x shrink-0" :aria-label="t('common.close')">
                <X class="size-5" aria-hidden="true" />
              </DialogClose>
            </header>
            <div class="flex flex-col gap-6 px-6 py-4">
              <section v-for="group in groups" v-show="group.saints.length > 0" :key="group.id">
                <h4 class="gold-ink intro-text-label-sm mb-2 font-semibold uppercase tracking-wider">
                  {{ group.label }} ({{ group.saints.length }})
                </h4>
                <ul class="grid gap-2 sm:grid-cols-2">
                  <li
                    v-for="saint in group.saints"
                    :key="saint.id"
                    class="folio-rule flex gap-3 rounded-lg border p-3"
                    :class="{ 'gold-rule': focusId === saint.id }"
                    :data-saint-entry="saint.id"
                    data-testid="intro-saint-entry"
                  >
                    <div class="saint-arch-portrait h-14 w-11 shrink-0 overflow-hidden">
                      <img v-if="saint.image" :src="imageUrl(saint.image)" :alt="saint.image.alt" class="h-full w-full object-cover object-top" />
                      <span v-else class="saint-monogram h-full w-full text-sm" aria-hidden="true">{{ monogram(saint) }}</span>
                    </div>
                    <div class="min-w-0">
                      <p class="intro-font-headline intro-text-body-sm intro-on-surface font-semibold">{{ saint.name }}</p>
                      <p v-if="meta(saint)" class="intro-text-label-sm intro-text-primary tabular-nums">{{ meta(saint) }}</p>
                      <p class="intro-text-label-sm intro-on-surface-variant intro-pre-line mt-1">{{ saint.bio }}</p>
                    </div>
                  </li>
                </ul>
              </section>
            </div>
          </DialogContent>
        </DialogOverlay>
      </DialogPortal>
    </DialogRoot>
  </section>
</template>
