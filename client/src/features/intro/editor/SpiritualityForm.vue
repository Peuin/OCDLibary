<script setup lang="ts">
const newId = () => crypto.randomUUID()
import type { Sections } from './model'
import Rows from './EditorRows.vue'
import Field from './TextField.vue'
import IconField from './IconField.vue'
const data = defineModel<Sections['spirituality']>({ required: true })
</script>
<template>
  <Rows v-model="data.pillars" name="pillar" :max="6" :create="() => ({ id: newId(), title: '', body: '', footnote: '', icon: 'prayer' })">
    <template #default="{ row }"
      ><Field v-model="row.title" label="headline" :max="200" /><IconField v-model="row.icon" /><Field
        v-model="row.footnote"
        label="footnote"
        optional
        :max="300" /><Field v-model="row.body" label="body" long :max="3000"
    /></template>
  </Rows>
</template>
