<script setup lang="ts">
const newId = () => crypto.randomUUID()
import type { Sections } from './model'
import { t } from './editorLocale'
import Rows from './EditorRows.vue'
import Field from './TextField.vue'
import IconField from './IconField.vue'
const data = defineModel<Sections['history']>({ required: true })
function toggle(event: Event) {
  if (!data.value.action) data.value.action = { label: 'Đọc Hiến pháp & Luật Dòng', url: '' }
  else if (confirm(t('confirm'))) data.value.action = null
  else (event.target as HTMLInputElement).checked = true
}
</script>
<template>
  <div class="fields">
    <label><input type="checkbox" :checked="!!data.action" @change="toggle" />{{ t('action') }}</label>
    <template v-if="data.action"
      ><Field v-model="data.action.label" label="right" :max="120" /><Field v-model="data.action.url" label="url" rule="url" :max="2048"
    /></template>
  </div>
  <Rows
    v-model="data.periods"
    name="period"
    :max="12"
    :create="() => ({ id: newId(), period: '', title: '', body: '', footnote: '', icon: 'mountain' })"
  >
    <template #heading="{ row }">• {{ row.title }}</template>
    <template #default="{ row }"
      ><Field v-model="row.period" label="era" :max="80" /><Field v-model="row.title" label="scroll" :max="200" /><Field
        v-model="row.footnote"
        label="footnote"
        optional
        :max="300" /><Field v-model="row.body" label="abstract" long :max="3000" /><IconField v-model="row.icon"
    /></template>
  </Rows>
</template>
