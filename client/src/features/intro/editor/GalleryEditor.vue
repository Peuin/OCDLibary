<script setup lang="ts">
import { ref, watch, inject } from 'vue'
import { ApiError, list, thumb, type Asset } from './editorApi'
import type { Sections } from './model'
import { t } from './editorLocale'
import Field from './TextField.vue'
const props = withDefaults(defineProps<{ active?: boolean }>(), { active: true })
const media = defineModel<Sections['media']>({ required: true })
const images = ref<Asset[]>([])
const loading = ref(false),
  failed = ref(false),
  page = ref(0),
  total = ref(0)
const deny = inject<(e: ApiError) => void>('introDeny', () => {})
async function load(index = 0) {
  if (loading.value) return
  loading.value = true
  failed.value = false
  try {
    const result = await list(true, index)
    images.value = result.items
    total.value = result.total
    page.value = index
  } catch (e) {
    failed.value = true
    if (e instanceof ApiError) deny(e)
  } finally {
    loading.value = false
  }
}
watch(
  () => props.active,
  (active) => {
    if (active) void load()
  },
  { immediate: true },
)
</script>
<template>
  <section>
    <label
      ><input
        v-model="media.galleryEnabled"
        type="checkbox"
        :data-error="media.visible && !media.galleryEnabled && !media.flowerEnabled ? t('blocks') : undefined"
      />{{ t('galleryTitle') }}</label
    >
    <div class="fields">
      <Field v-model="media.title" label="title" rule="prefix" :max="200" /><Field v-model="media.subtitle" label="right" :max="120" />
    </div>

    <div class="library-preview">
      <p>{{ t('syncNote') }}</p>
      <div class="actions">
        <a href="/settings/library/images" target="_blank" rel="noopener noreferrer">{{ t('openImages') }}</a>
        <button type="button" :disabled="loading" @click="load()">{{ t('reloadImages') }}</button>
      </div>
      <p v-if="loading" role="status">{{ t('loading') }}</p>
      <p v-else-if="failed" role="alert">{{ t('failed') }}</p>
      <p v-else-if="!images.length" role="status">{{ t('empty') }}</p>
      <div v-else class="strip">
        <figure v-for="image in images" :key="image.id">
          <img loading="lazy" :src="thumb(image.id)" :alt="image.title || image.description || t('galleryTitle')" />
          <figcaption>
            <b v-if="image.title">{{ image.title }}</b>
            <p v-if="image.description">{{ image.description }}</p>
          </figcaption>
        </figure>
      </div>
      <div v-if="total > 24" class="actions">
        <button :disabled="loading || !page" @click="load(page - 1)">{{ t('previous') }}</button>{{ page + 1 }} / {{ Math.ceil(total / 24)
        }}<button :disabled="loading || (page + 1) * 24 >= total" @click="load(page + 1)">{{ t('next') }}</button>
      </div>
    </div>
  </section>
</template>
<style scoped>
.library-preview {
  margin-block: 20px;
  display: grid;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr);
}
.strip {
  display: flex;
  overflow-x: auto;
  gap: 16px;
  padding-bottom: 8px;
}
figure {
  flex: 0 0 min(200px, 85%);
  margin: 0;
}
img {
  width: 100%;
  height: 128px;
  object-fit: cover;
  border-radius: 6px;
}
figcaption {
  margin-top: 8px;
  white-space: pre-line;
}
</style>
