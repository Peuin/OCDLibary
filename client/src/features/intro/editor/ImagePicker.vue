<script setup lang="ts">
import { inject, onBeforeUnmount, ref, watch } from 'vue'
import { ApiError, imageUrl, list, stage, thumb, type Asset } from './editorApi'
import { t } from './editorLocale'
import type { IntroImageRef } from './model'
import Field from './TextField.vue'
const image = defineModel<IntroImageRef | null>({ required: true })
defineProps<{ required?: boolean; duplicate?: boolean }>()
const file = ref<HTMLInputElement>()
const busy = ref(false),
  opened = ref(false),
  external = ref(false),
  review = ref(false)
const items = ref<Asset[]>([]),
  total = ref(0),
  page = ref(0),
  error = ref(''),
  local = ref('')
const uploads = inject('introUploads', ref(0))
const deny = inject<(e: ApiError) => void>('introDeny', () => {})
let alive = true
function release() {
  if (local.value) URL.revokeObjectURL(local.value)
  local.value = ''
}
watch(() => image.value?.id, release)
onBeforeUnmount(() => {
  alive = false
  release()
})
async function run(task: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  uploads.value++
  error.value = ''
  try {
    await task()
  } catch (e) {
    if (e instanceof ApiError) deny(e)
    error.value = e instanceof ApiError ? e.message : t('failed')
  } finally {
    busy.value = false
    uploads.value--
    release()
  }
}
function browse(other = false, index = 0) {
  return run(async () => {
    opened.value = true
    external.value = other
    page.value = index
    items.value = []
    total.value = 0
    const result = await list(other, index)
    items.value = result.items
    total.value = result.total
  })
}
function choose(source: File | string | number) {
  return run(async () => {
    if (typeof source === 'object') {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(source.type) || source.size > 20 * 1024 * 1024 || !source.size) {
        error.value = t('imageError')
        return
      }
      local.value = URL.createObjectURL(source)
    }
    const id = await stage(source)
    if (!alive) return
    review.value = !!image.value?.id
    image.value = { id, alt: image.value?.alt ?? '' }
    opened.value = false
  })
}
function upload() {
  const selected = file.value?.files?.[0]
  if (file.value) file.value.value = ''
  if (selected) void choose(selected)
}
function clear() {
  if (confirm(t('confirm'))) image.value = null
}
</script>
<template>
  <div class="wide picker">
    <img v-if="local || image?.id" :src="local || (image && imageUrl(image)) || ''" :alt="image?.alt ?? ''" loading="lazy" />
    <input ref="file" hidden type="file" accept="image/jpeg,image/png,image/webp" @change="upload" />
    <div class="actions">
      <button :disabled="busy" :data-error="(required && !image?.id) || duplicate ? t('duplicate') : undefined" @click="file?.click()">
        {{ t(image?.id ? 'replace' : 'upload') }}
      </button>
      <button :disabled="busy" @click="browse()">{{ t('choose') }}</button>
      <button v-if="!required && image" :disabled="busy" @click="clear">{{ t('remove') }}</button>
    </div>
    <progress v-if="busy" :aria-label="t('loading')" />
    <p v-if="error" role="alert">{{ error }}</p>
    <fieldset v-if="opened" :disabled="busy">
      <div
        class="actions"
        role="tablist"
        :aria-label="t('choose')"
        @keydown.left.prevent="browse(!external)"
        @keydown.right.prevent="browse(!external)"
      >
        <button role="tab" :aria-selected="!external" @click="browse()">Intro</button
        ><button role="tab" :aria-selected="external" @click="browse(true)">{{ t('gallery') }}</button>
      </div>
      <button @click="opened = false">{{ t('close') }}</button>
      <div class="assets" role="tabpanel" :aria-label="external ? t('gallery') : 'Intro'">
        <button v-for="item in items" :key="item.id" :disabled="item.format === 'gif'" @click="choose(item.id)">
          <img :src="thumb(item.id)" :alt="t('photo') + ' ' + item.id" />{{ item.format === 'gif' ? 'GIF' : '' }}
        </button>
      </div>
      <p v-if="!busy && !items.length && !error">{{ t('empty') }}</p>
      <div class="actions">
        <button :disabled="!page" @click="browse(external, page - 1)">{{ t('previous') }}</button>{{ page + 1
        }}<button :disabled="(page + 1) * 24 >= total" @click="browse(external, page + 1)">{{ t('next') }}</button>
      </div>
    </fieldset>
    <p v-if="review" role="status">{{ t('review') }}</p>
    <Field v-if="image" v-model="image.alt" label="alt" :max="250" />
  </div>
</template>
