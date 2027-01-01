<script setup lang="ts">
import type { IntroScheduleItem } from './model'
import Rows from './EditorRows.vue'
import Field from './TextField.vue'
const data = defineModel<IntroScheduleItem[]>({ required: true })
</script>
<template>
  <Rows v-model="data" class="wide" name="schedule" :max="20" :create="() => ({ label: '', value: '' })"
    ><template #default="{ row }"
      ><Field v-model="row.label" label="label" :max="120" /><Field v-model="row.value" label="time" rule="time" :max="80" /></template
  ></Rows>
</template>
