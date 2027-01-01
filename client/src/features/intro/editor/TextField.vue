<script setup lang="ts">
import { t, type Label } from './editorLocale'
const model = defineModel<string | null>()
defineProps<{ label: Label; max: number; optional?: boolean; nullable?: boolean; long?: boolean; hint?: string; rule?: string }>()
function update(event: Event, nullable: boolean) {
  const value = (event.target as HTMLInputElement).value
  model.value = nullable && !value.trim() ? null : value
}
</script>
<template>
  <label :class="{ wide: long }"
    >{{ t(label) }} {{ hint }}
    <textarea v-if="long" :value="model ?? ''" :required="!optional && !nullable" :maxlength="max" rows="3" @input="update($event, nullable)" />
    <input v-else :value="model ?? ''" :required="!optional && !nullable" :maxlength="max" :data-rule="rule" @input="update($event, nullable)" />
  </label>
</template>
