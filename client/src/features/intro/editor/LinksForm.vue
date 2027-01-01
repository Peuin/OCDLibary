<script setup lang="ts">
const newId = () => crypto.randomUUID()
import type { Sections } from './model'
import { t } from './editorLocale'
import Rows from './EditorRows.vue'
import Field from './TextField.vue'
const data = defineModel<Sections['links']>({ required: true })
</script>
<template>
  <p>{{ t('hidden') }}</p>
  <Rows v-model="data.items" name="link" :required="data.visible" :max="50" :create="() => ({ id: newId(), label: '', url: '' })">
    <template #default="{ row }"
      ><Field v-model="row.label" label="name" :max="160" /><Field v-model="row.url" label="url" rule="url" :max="2048" /></template
  ></Rows>
</template>
