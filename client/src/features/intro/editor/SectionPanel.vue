<script setup lang="ts">
import { Check } from '@lucide/vue'
import { keys, type IntroSectionKey, type Sections } from './model'
import { t } from './editorLocale'
import Field from './TextField.vue'
const data = defineModel<Sections[IntroSectionKey]>({ required: true })
const props = defineProps<{ section: IntroSectionKey; locked: boolean }>()
defineEmits(['save', 'reset'])
const number = keys.indexOf(props.section)
</script>
<template>
  <section :id="'panel-' + section" role="tabpanel" :aria-labelledby="'tab-' + section">
    <div class="bar">
      <div>
        <strong>{{ number ? t('section') + ' ' + number : t('banner') }}</strong>
        <h2>{{ number ? number + '. ' : '' }}{{ 'title' in data && section !== 'media' ? data.title : t(section) }}</h2>
      </div>
      <label><input v-model="data.visible" type="checkbox" />{{ t('visible') }}</label>
    </div>
    <div v-if="'subtitle' in data && section !== 'media'" class="fields">
      <Field v-model="data.title" label="title" :max="200" /><Field v-model="data.subtitle" label="subtitle" optional :max="500" />
    </div>
    <slot />
    <footer class="bar">
      <button :disabled="locked" @click="$emit('reset')">{{ t('reset') }}</button
      ><button class="primary" :disabled="locked" @click="$emit('save')"><Check />{{ t('saveOne') }}</button>
    </footer>
  </section>
</template>
