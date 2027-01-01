<script setup lang="ts">
import { computed } from 'vue'
import { useIntroGallery, useIntroMedia } from '../composables/useIntroMedia'
import type { IntroMediaSectionProps } from './introComponentProps'
import FlowerCard from './FlowerCard.vue'
import MonasteryGallery from './MonasteryGallery.vue'

/**
 * Section 5, mockup lines 772-825: gallery on 7 of 12 columns and Hoa thiêng liêng on 5 from `lg`,
 * stacked below. The gallery mirrors Settings → Hình ảnh while `galleryEnabled` is on; the flower
 * card comes from the section it is given, so the editor preview can render its draft with its own
 * flower state. A block that is off is left out and the other takes the whole row.
 */
const props = withDefaults(defineProps<IntroMediaSectionProps>(), {
  number: 5,
  resetKey: null,
  galleryFigures: null,
})

const { flowers, showGallery, showFlower, single, visible } = useIntroMedia(() => props.media)
const gallery = useIntroGallery(() => showGallery.value && props.galleryFigures === null)
const figures = computed(() => props.galleryFigures ?? gallery.figures.value)
const status = computed(() => (props.galleryFigures === null ? gallery.status.value : 'ready'))
const span = computed(() => (single.value ? 'lg:col-span-12' : null))
</script>

<template>
  <section
    v-if="visible"
    id="hoa-thieng"
    class="intro-section grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12"
    data-testid="intro-section-hoa-thieng"
  >
    <MonasteryGallery
      v-if="showGallery"
      :class="span ?? 'lg:col-span-7'"
      :title="media.title"
      :subtitle="media.subtitle"
      :figures="figures"
      :status="status"
      :number="number"
      @retry="gallery.reload"
    />
    <FlowerCard
      v-if="showFlower"
      :class="span ?? 'lg:col-span-5'"
      :kicker="media.flowerKicker"
      :title="media.flowerTitle"
      :flowers="flowers"
      :reset-key="resetKey"
    />
  </section>
</template>
