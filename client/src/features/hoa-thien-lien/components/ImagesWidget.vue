<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Image } from '@lucide/vue'
import HoaThienLienCard from './HoaThienLienCard.vue'
import HoaThienLienPicture from './HoaThienLienPicture.vue'
import { useHoaThienLienSlideshow } from '../composables/useHoaThienLienSlideshow'

const { t } = useI18n()
const { picture } = useHoaThienLienSlideshow()

const hasProfile = computed(() => !!(picture.value?.title || picture.value?.date || picture.value?.description))
</script>

<template>
  <HoaThienLienCard
    v-slot="{ open }"
    folder="hinh-anh"
    :item="picture"
    :has-text="hasProfile"
    :title="t('titles.images')"
    :icon="Image"
    manage-route="settings-images"
    data-testid="images-widget"
  >
    <section
      v-if="picture"
      @click="open(picture)"
      class="absolute inset-0 cursor-zoom-in flex flex-col gap-2 p-3"
      data-testid="hoa-thien-lien-profile"
    >
      <div class="flex min-w-0 gap-2.5">
        <HoaThienLienPicture :image="picture" fit="cover" class="h-[88px] w-[72px] shrink-0 rounded-md bg-muted shadow-sm" @click.stop @open="open" />
        <div class="min-w-0 flex-1">
          <p v-if="picture.title" class="line-clamp-2 font-serif text-sm font-bold leading-snug text-foreground" :title="picture.title">
            {{ picture.title }}
          </p>
          <p v-if="picture.date" class="mt-1 line-clamp-2 text-xs font-semibold text-primary" :title="picture.date">{{ picture.date }}</p>
        </div>
      </div>
      <p
        v-if="picture.description"
        class="mt-auto min-h-0 overflow-y-auto whitespace-pre-line break-words text-xs leading-snug text-muted-foreground [scrollbar-width:thin]"
      >
        {{ picture.description }}
      </p>
    </section>
  </HoaThienLienCard>
</template>
