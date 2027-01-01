<script setup lang="ts">
import { ref, computed } from 'vue'
import type { Sections, IntroFlower } from './model'
import { t } from './editorLocale'
import Rows from './EditorRows.vue'
import Field from './TextField.vue'
import { IntroMediaSection } from './preview'
import { imageUrl } from './editorApi'
const media = defineModel<Sections['media']>({ required: true })
const create = (): IntroFlower => ({ id: crypto.randomUUID(), saint: '', quote: '', years: null, feast: null, num: null })
const index = ref(0)
const position = computed(() => index.value % Math.max(1, media.value.flowers.length))
const current = computed(() => media.value.flowers[position.value])
const preview = computed(() => ({ ...media.value, gallery: media.value.gallery.filter((row) => row.image.id) }))
</script>
<template>
  <section>
    <label><input v-model="media.flowerEnabled" type="checkbox" />{{ t('flowerTitle') }}</label>
    <div class="fields">
      <Field v-model="media.flowerKicker" label="kicker" :max="120" /><Field v-model="media.flowerTitle" label="headline" :max="120" />
    </div>
    <Rows v-model="media.flowers" name="flower" :required="media.flowerEnabled" :max="100" :create="create">
      <template #default="{ row }"
        ><Field v-model="row.saint" label="person" :max="200" /><Field v-model="row.quote" label="reflection" long :max="3000" /><Field
          v-model="row.years"
          label="years"
          nullable
          :max="60" /><Field v-model="row.feast" label="feast" hint="D/M" rule="feast" nullable :max="5" /><Field
          v-model="row.num"
          label="num"
          nullable
          :max="80" /></template
    ></Rows>
    <h3>{{ t('preview') }}</h3>
    <div v-if="media.visible" class="intro-page">
      <component :is="IntroMediaSection" v-if="IntroMediaSection" :media="preview" :image-url="imageUrl" />
      <div v-else class="sample">
        <div v-if="media.galleryEnabled && preview.gallery.length">
          <h2>5. {{ media.title }} · {{ media.subtitle }}</h2>
          <div class="pictures">
            <figure v-for="row in preview.gallery" :key="row.id">
              <img :src="imageUrl(row.image)" :alt="row.image.alt" />
              <figcaption>{{ row.figcaption }}</figcaption>
            </figure>
          </div>
        </div>
        <div v-if="media.flowerEnabled && current" class="prayer">
          <small>{{ media.flowerKicker }}</small>
          <h2>{{ media.flowerTitle }}</h2>
          <button :disabled="media.flowers.length < 2" @click="index = position + 1">{{ t('cycle') }}</button>
          <div aria-live="polite">
            <strong>{{ current.saint }}</strong>
            <blockquote>{{ current.quote }}</blockquote>
            <p>{{ [current.years, current.feast ? t('feastLabel') + current.feast : null].filter(Boolean).join(' • ') }}</p>
            {{ current.num || t('number') + String(position + 1).padStart(2, '0') }}
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
