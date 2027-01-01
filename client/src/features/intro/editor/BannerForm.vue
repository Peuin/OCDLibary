<script setup lang="ts">
const newId = () => crypto.randomUUID()
import type { Sections } from './model'
import { t } from './editorLocale'
import Rows from './EditorRows.vue'
import Field from './TextField.vue'
import IconField from './IconField.vue'
import ImagePicker from './ImagePicker.vue'
const data = defineModel<Sections['banner']>({ required: true })
</script>
<template>
  <div class="fields">
    <Field v-model="data.pageTitle" label="pageTitle" :max="200" /><Field v-model="data.badge" label="badge" :max="160" /><Field
      v-model="data.title"
      label="headline"
      :max="250"
    />
    <Field v-model="data.quote" label="quote" long :max="1000" /><Field v-model="data.quoteSource" label="source" optional :max="200" /><Field
      v-model="data.summary"
      label="summary"
      long
      :max="2000"
    />
    <ImagePicker v-model="data.image" />
    <div v-for="(action, i) in [data.primaryAction, data.secondaryAction]" :key="i" class="wide fields">
      <Field v-model="action.label" :label="i ? 'secondary' : 'primary'" :max="100" />
      <label
        >{{ t('target')
        }}<select v-model="action.target">
          <option v-for="id in ['lich-su', 'linh-dao', 'viet-nam', 'cac-thanh-tieu-bieu', 'hoa-thieng']" :key="id">{{ id }}</option>
        </select></label
      >
    </div>
  </div>
  <Rows v-model="data.milestones" name="milestone" :max="6" :create="() => ({ id: newId(), year: '', text: '', icon: 'church' })">
    <template #default="{ row }"
      ><Field v-model="row.year" label="era" :max="40" /><Field v-model="row.text" label="body" :max="250" /><IconField
        v-model="row.icon" /></template
  ></Rows>
</template>
