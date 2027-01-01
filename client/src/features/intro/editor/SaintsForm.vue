<script setup lang="ts">
import type { Sections } from './model'
import { computed } from 'vue'
import { t } from './editorLocale'
import Rows from './EditorRows.vue'
import Field from './TextField.vue'
import ImagePicker from './ImagePicker.vue'
const data = defineModel<Sections['saints']>({ required: true })
const total = computed(() => data.value.items.filter((item) => item.featured).length)
const create = (): Sections['saints']['items'][number] => ({
  id: crypto.randomUUID(),
  name: '',
  shortName: null,
  rank: 'thanh',
  years: null,
  feast: null,
  role: '',
  bio: '',
  source: '',
  image: null,
  featured: false,
})
</script>
<template>
  <Rows v-model="data.items" name="saint" :max="150" :create="create">
    <template #heading="{ row }">• {{ row.name }}</template>
    <template #default="{ row }"
      ><Field v-model="row.name" label="name" :max="200" /><Field v-model="row.shortName" label="shortName" nullable :max="120" />
      <label
        >{{ t('rank')
        }}<select v-model="row.rank">
          <option value="thanh">{{ t('holy') }}</option>
          <option value="chan-phuoc">{{ t('blessed') }}</option>
        </select></label
      >
      <Field v-model="row.years" label="years" nullable :max="80" /><Field
        v-model="row.feast"
        label="feast"
        hint="D/M"
        rule="feast"
        nullable
        :max="5" /><Field v-model="row.role" label="role" :max="300" /><Field v-model="row.bio" label="bio" long :max="5000" /><Field
        v-model="row.source"
        label="source"
        optional
        :max="300" />
      <label
        ><input
          v-model="row.featured"
          type="checkbox"
          :disabled="!row.featured && total >= 4"
          :data-error="total > 4 ? t('featured') : undefined"
        />{{ t('featured') }}</label
      >
      <ImagePicker v-model="row.image" /></template
  ></Rows>
</template>
