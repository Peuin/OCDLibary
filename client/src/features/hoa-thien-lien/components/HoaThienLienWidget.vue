<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Flower2, Shuffle } from '@lucide/vue'
import HoaThienLienCard from './HoaThienLienCard.vue'
import { useHoaThienLienSlideshow } from '../composables/useHoaThienLienSlideshow'

const { t } = useI18n()
const { image, canShuffle, showNext } = useHoaThienLienSlideshow()
</script>

<template>
  <HoaThienLienCard
    folder="hoa-thien-lien"
    :item="image"
    :has-text="false"
    :title="t('settings.hoaThienLien.title')"
    :icon="Flower2"
    manage-route="settings-hoa-thien-lien"
    data-testid="hoa-thien-lien-widget"
  >
    <template #controls>
      <button
        v-if="canShuffle"
        type="button"
        class="absolute bottom-2 left-2 rounded-full bg-black/65 p-2 text-white hover:bg-black/85 focus-visible:ring-2 focus-visible:ring-ring"
        :aria-label="t('settings.hoaThienLien.random')"
        :title="t('settings.hoaThienLien.random')"
        data-testid="hoa-thien-lien-shuffle"
        @click.stop="showNext"
      >
        <Shuffle :size="16" aria-hidden="true" />
      </button>
    </template>
  </HoaThienLienCard>
</template>
