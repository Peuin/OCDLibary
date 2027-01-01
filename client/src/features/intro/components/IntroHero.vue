<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ArrowRight, ScrollText } from '@lucide/vue'
import type { IntroBannerSection, IntroImageRef } from '../api/introTypes'
import { introMediaUrl } from '../api/introApi'

/** Banner and milestone ledger, mockup lines 406-454. */
const props = withDefaults(
  defineProps<{
    banner: IntroBannerSection
    /** Resolved anchor ids; null hides the button because its section is hidden. */
    primaryTarget: string | null
    secondaryTarget: string | null
    imageUrl?: (image: IntroImageRef) => string
  }>(),
  { imageUrl: (image: IntroImageRef) => introMediaUrl(image.id) },
)

const emit = defineEmits<{ navigate: [target: string] }>()
const { t } = useI18n()

function go(target: string | null) {
  if (target) emit('navigate', target)
}
</script>

<template>
  <section class="folio-surface intro-hero flex flex-col overflow-hidden rounded-2xl border" data-testid="intro-hero">
    <div class="dark-banner-frame relative isolate flex min-h-[360px] sm:min-h-[410px]">
      <img
        v-if="props.banner.image"
        :src="props.imageUrl(props.banner.image)"
        :alt="props.banner.image.alt"
        class="intro-hero-image absolute inset-0 -z-10 h-full w-full object-cover object-[72%_center]"
        data-testid="intro-hero-image"
      />
      <div class="dark-translucent-banner flex w-full items-center px-6 py-10 sm:px-10 sm:py-14 lg:px-14">
        <div class="flex max-w-2xl flex-col gap-5 sm:max-w-[30rem] lg:max-w-[36rem] xl:max-w-2xl">
          <div v-if="banner.badge" class="intro-hero-badge intro-text-label-sm self-start">{{ banner.badge }}</div>
          <h1 class="intro-font-headline intro-hero-title text-balance text-white">{{ banner.title }}</h1>
          <blockquote v-if="banner.quote" class="intro-hero-quote intro-text-body-md intro-leading-relaxed text-pretty">
            {{ banner.quote }}
            <span v-if="banner.quoteSource" class="intro-hero-source">({{ banner.quoteSource }})</span>
          </blockquote>
          <p v-if="banner.summary" class="intro-text-body-sm intro-leading-relaxed intro-pre-line max-w-prose text-pretty text-white/80">
            {{ banner.summary }}
          </p>
          <div
            v-if="primaryTarget || secondaryTarget"
            class="flex flex-wrap items-center gap-3 pt-2 sm:gap-4"
            role="group"
            :aria-label="t('intro.heroActions')"
          >
            <a
              v-if="primaryTarget"
              :href="`#${primaryTarget}`"
              class="intro-btn-primary intro-hero-cta intro-text-body-sm"
              data-testid="intro-hero-primary"
              @click.prevent="go(primaryTarget)"
            >
              <ScrollText class="size-4" aria-hidden="true" />
              <span>{{ banner.primaryAction.label }}</span>
            </a>
            <a
              v-if="secondaryTarget"
              :href="`#${secondaryTarget}`"
              class="intro-hero-ghost intro-text-body-sm group"
              data-testid="intro-hero-secondary"
              @click.prevent="go(secondaryTarget)"
            >
              <span>{{ banner.secondaryAction.label }}</span>
              <ArrowRight class="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </div>

    <ul
      v-if="banner.milestones.length > 0"
      class="intro-milestones grid grid-cols-1 gap-y-4 px-6 py-5 sm:px-10 md:grid-cols-3 md:gap-y-0 md:py-6 lg:px-14"
      :aria-label="t('intro.milestones')"
    >
      <li
        v-for="(milestone, index) in banner.milestones"
        :key="milestone.id"
        class="folio-rule flex items-baseline gap-4"
        :class="{
          'md:border-r md:pr-6': (index + 1) % 3 !== 0 && index < banner.milestones.length - 1,
          'md:pl-6': index % 3 !== 0,
        }"
        data-testid="intro-milestone"
      >
        <span class="intro-font-headline intro-milestone-year shrink-0 tabular-nums">{{ milestone.year }}</span>
        <span class="intro-text-body-sm intro-leading-relaxed intro-on-surface-variant text-pretty">{{ milestone.text }}</span>
      </li>
    </ul>
  </section>
</template>
