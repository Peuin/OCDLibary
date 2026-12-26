<script setup lang="ts">
import type { HoaThienLienImage } from '@bookorbit/types'
import { hoaThienLienImageUrl, hoaThienLienThumbnailUrl } from '../composables/useHoaThienLien'

const props = withDefaults(defineProps<{ image: HoaThienLienImage; fit?: 'contain' | 'cover' }>(), { fit: 'contain' })
const emit = defineEmits<{ open: [image: HoaThienLienImage] }>()

function handleClick(event: MouseEvent) {
  if (event.metaKey || event.ctrlKey || event.shiftKey) return
  event.preventDefault()
  emit('open', props.image)
}
</script>

<template>
  <a
    :href="hoaThienLienImageUrl(image.id)"
    target="_blank"
    rel="noopener"
    draggable="false"
    class="block cursor-zoom-in overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    @click="handleClick"
  >
    <img
      :src="hoaThienLienThumbnailUrl(image.id)"
      :alt="image.title || image.originalFileName"
      draggable="false"
      class="size-full"
      :class="fit === 'cover' ? 'object-cover object-top' : 'object-contain'"
    />
  </a>
</template>
