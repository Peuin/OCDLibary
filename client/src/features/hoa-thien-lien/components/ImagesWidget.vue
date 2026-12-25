<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Image } from '@lucide/vue'
import HoaThienLienCard from './HoaThienLienCard.vue'
import HoaThienLienPicture from './HoaThienLienPicture.vue'
import { useHoaThienLienSlideshow } from '../composables/useHoaThienLienSlideshow'

const { t } = useI18n()
const { picture } = useHoaThienLienSlideshow()

const hasProfile = computed(() => !!(picture.value?.name || picture.value?.years || picture.value?.feastDay || picture.value?.biography))
</script>

<template>
  <HoaThienLienCard
    v-slot="{ open }"
    :item="picture"
    :has-text="hasProfile"
    :title="t('titles.images')"
    :icon="Image"
    manage-route="settings-images"
    data-testid="images-widget"
  >
    <section v-if="picture" class="absolute inset-0 flex flex-col gap-2 p-3" data-testid="hoa-thien-lien-profile">
      <div class="flex min-w-0 gap-2.5">
        <HoaThienLienPicture :image="picture" fit="cover" class="h-[88px] w-[72px] shrink-0 rounded-md bg-muted shadow-sm" @open="open" />
        <div class="min-w-0 flex-1">
          <p v-if="picture.name" class="line-clamp-2 font-serif text-sm font-bold leading-snug text-foreground" :title="picture.name">
            {{ picture.name }}
          </p>
          <p v-if="picture.years" class="truncate text-xs text-muted-foreground">{{ picture.years }}</p>
          <p v-if="picture.feastDay" class="mt-1 line-clamp-2 text-xs font-semibold text-primary">
            {{ t('settings.hoaThienLien.feast', { date: picture.feastDay }) }}
          </p>
        </div>
      </div>
      <p
        v-if="picture.biography"
        class="mt-auto min-h-0 overflow-y-auto whitespace-pre-line break-words text-xs leading-snug text-muted-foreground [scrollbar-width:thin]"
      >
        {{ picture.biography }}
      </p>
    </section>
  </HoaThienLienCard>
</template>
