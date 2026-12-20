<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { DASHBOARD_QUOTE_EFFECTS, DASHBOARD_QUOTE_INTERVALS, type DashboardQuoteRotation } from '@bookorbit/types'
import { fetchQuoteRotation, saveQuoteRotation } from '../api/dashboard-quote.api'

const { t } = useI18n()
const draft = ref<DashboardQuoteRotation>()
const saved = ref<DashboardQuoteRotation>()
const saving = ref(false)
const failed = ref(false)
const dirty = computed(() => draft.value?.effect !== saved.value?.effect || draft.value?.intervalSeconds !== saved.value?.intervalSeconds)

async function load() {
  failed.value = false
  try {
    saved.value = await fetchQuoteRotation()
    draft.value = { ...saved.value }
  } catch {
    failed.value = true
  }
}

async function save() {
  if (!draft.value || saving.value || !dirty.value) return
  saving.value = true
  try {
    saved.value = await saveQuoteRotation({ ...draft.value })
    toast.success(t('dashboard.quotes.rotation.saved'))
  } catch {
    toast.error(t('dashboard.quotes.errors.generic'))
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<template>
  <form v-if="draft" class="space-y-3 rounded-lg border border-border bg-card p-3" @submit.prevent="save">
    <div class="flex items-center justify-between gap-2">
      <h3 class="text-sm font-medium">{{ t('dashboard.quotes.rotation.title') }}</h3>
      <button
        type="submit"
        class="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
        :disabled="!dirty || saving"
      >
        {{ t('common.save') }}
      </button>
    </div>
    <div class="grid gap-3 sm:grid-cols-2">
      <label class="grid gap-1.5 text-xs font-medium">
        {{ t('dashboard.quotes.rotation.interval') }}
        <select v-model="draft.intervalSeconds" :disabled="saving" class="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
          <option v-for="seconds in DASHBOARD_QUOTE_INTERVALS" :key="seconds" :value="seconds">
            {{ seconds ? t('dashboard.quotes.rotation.seconds', { seconds }) : t('dashboard.quotes.rotation.off') }}
          </option>
        </select>
      </label>
      <label class="grid gap-1.5 text-xs font-medium">
        {{ t('dashboard.quotes.rotation.effect') }}
        <select
          v-model="draft.effect"
          :disabled="saving || !draft.intervalSeconds"
          class="h-9 w-full rounded-md border border-input bg-background px-2 text-sm disabled:opacity-50"
        >
          <option v-for="effect in DASHBOARD_QUOTE_EFFECTS" :key="effect" :value="effect">
            {{ t(`dashboard.quotes.rotation.${effect}`) }}
          </option>
        </select>
      </label>
    </div>
  </form>
  <button v-else-if="failed" type="button" class="text-sm text-primary underline" @click="load">{{ t('dashboard.quotes.rotation.retry') }}</button>
</template>
