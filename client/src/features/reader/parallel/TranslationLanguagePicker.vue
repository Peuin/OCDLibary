<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Select } from '@/components/ui/select'
import type { TranslationLanguage } from './api/translation.api'

const props = defineProps<{
  modelValue: string
  languages: TranslationLanguage[]
  id?: string
  disabled?: boolean
}>()

const emit = defineEmits<{ 'update:modelValue': [code: string] }>()

const { t } = useI18n()

function handleChange(value: string | number) {
  const code = String(value)
  if (code !== props.modelValue) emit('update:modelValue', code)
}
</script>

<template>
  <div class="space-y-1.5">
    <label class="text-xs font-medium text-muted-foreground" :for="id ?? 'translation-language'">{{ t('reader.parallel.targetLanguage') }}</label>
    <Select :id="id ?? 'translation-language'" :model-value="modelValue" :disabled="disabled" @update:model-value="handleChange">
      <option v-for="language in languages" :key="language.code" :value="language.code">{{ language.name }}</option>
    </Select>
  </div>
</template>
