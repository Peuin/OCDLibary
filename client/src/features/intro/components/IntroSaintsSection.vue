<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { ArrowRight, Sparkles, X } from '@lucide/vue'
import { INTRO_SAINTS_HEADING } from '../data/introContent'
import { CARMEL_SAINTS, type CarmelSaint } from '../data/saints'
import IntroSectionHeader from './IntroSectionHeader.vue'

const { t } = useI18n()
const open = ref(false)

const featured = computed(() => CARMEL_SAINTS.filter((saint) => saint.featured))
const groups = computed(() => [
  { id: 'thanh', label: t('intro.saints.saints'), saints: CARMEL_SAINTS.filter((saint) => saint.rank === 'thanh') },
  { id: 'chan-phuoc', label: t('intro.saints.blesseds'), saints: CARMEL_SAINTS.filter((saint) => saint.rank === 'chan-phuoc') },
])

/** Two letters from the given name, for the portrait medallion until the Order sends portraits. */
function monogram(saint: CarmelSaint): string {
  const words = saint.name
    .replace(/\(.*?\)/g, '')
    .split(/\s+/)
    .filter((word) => word && !['Thánh', 'Chân', 'Phước', 'Thầy'].includes(word))
  return words
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
}

function meta(saint: CarmelSaint): string {
  return [saint.years, saint.feast ? t('intro.saints.feast', { date: saint.feast }) : null].filter(Boolean).join(' · ')
}
</script>

<template>
  <section id="cac-thanh" class="scroll-mt-24" data-testid="intro-section-cac-thanh">
    <IntroSectionHeader :number="4" :title="INTRO_SAINTS_HEADING.title" :subtitle="INTRO_SAINTS_HEADING.subtitle" :icon="Sparkles">
      <button type="button" class="intro-pill gap-1.5" data-testid="intro-saints-see-all" @click="open = true">
        {{ t('intro.saints.seeAll', { count: CARMEL_SAINTS.length }) }}
        <ArrowRight class="size-3.5" aria-hidden="true" />
      </button>
    </IntroSectionHeader>

    <ul class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <li v-for="saint in featured" :key="saint.id" class="intro-card flex gap-3 p-4" data-testid="intro-saint-card">
        <span class="intro-medallion size-16 text-lg" aria-hidden="true">{{ monogram(saint) }}</span>
        <div class="min-w-0">
          <h3 class="font-serif text-base font-semibold leading-snug text-foreground">{{ saint.name }}</h3>
          <p class="mt-0.5 text-xs font-medium text-(--intro-accent)">{{ meta(saint) }}</p>
          <p class="mt-1 text-xs leading-snug text-muted-foreground">{{ saint.role }}</p>
        </div>
      </li>
    </ul>

    <DialogRoot v-model:open="open">
      <DialogPortal>
        <DialogOverlay class="fixed inset-0 z-[70] bg-foreground/50" />
        <DialogContent
          class="intro-page fixed left-1/2 top-1/2 z-[70] flex max-h-[85svh] w-[calc(100%-2rem)] max-w-3xl -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border bg-card shadow-xl focus-visible:outline-none"
          data-testid="intro-saints-dialog"
        >
          <header class="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
            <div>
              <DialogTitle class="font-serif text-xl font-semibold text-foreground">{{ t('intro.saints.dialogTitle') }}</DialogTitle>
              <DialogDescription class="mt-1 text-sm text-muted-foreground">{{ t('intro.saints.dialogDescription') }}</DialogDescription>
            </div>
            <DialogClose
              class="rounded-md p-1.5 text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              :aria-label="t('common.close')"
            >
              <X class="size-4" aria-hidden="true" />
            </DialogClose>
          </header>
          <div class="space-y-6 overflow-y-auto px-5 py-4">
            <section v-for="group in groups" :key="group.id">
              <h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-(--intro-accent)">{{ group.label }} ({{ group.saints.length }})</h3>
              <ul class="grid gap-2 sm:grid-cols-2">
                <li
                  v-for="saint in group.saints"
                  :key="saint.id"
                  class="flex gap-3 rounded-lg border border-border p-3"
                  data-testid="intro-saint-entry"
                >
                  <span class="intro-medallion size-11 text-sm" aria-hidden="true">{{ monogram(saint) }}</span>
                  <div class="min-w-0">
                    <p class="font-serif text-sm font-semibold leading-snug text-foreground">{{ saint.name }}</p>
                    <p v-if="meta(saint)" class="text-xs font-medium text-(--intro-accent)">{{ meta(saint) }}</p>
                    <p class="mt-1 text-xs leading-snug text-muted-foreground">{{ saint.bio }}</p>
                  </div>
                </li>
              </ul>
            </section>
          </div>
        </DialogContent>
      </DialogPortal>
    </DialogRoot>
  </section>
</template>
