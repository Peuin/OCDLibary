<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import { HOA_THIEN_LIEN_EFFECTS, HOA_THIEN_LIEN_INTERVALS, type HoaThienLienDisplay } from '@bookorbit/types'
import { Button } from '@/components/ui/button'
import { fetchHoaThienLienDisplay, saveHoaThienLienDisplay } from '../api/hoa-thien-lien-display.api'

const emit = defineEmits<{ changed: [] }>()

const { t } = useI18n()
const draft = ref<HoaThienLienDisplay>()
const saved = ref<HoaThienLienDisplay>()
const saving = ref(false)
const failed = ref(false)

const dirty = computed(() => draft.value?.effect !== saved.value?.effect || draft.value?.intervalSeconds !== saved.value?.intervalSeconds)
const effectLabels = computed(() => ({
  fade: t('settings.hoaThienLien.display.fade'),
  slide: t('settings.hoaThienLien.display.slide'),
  zoom: t('settings.hoaThienLien.display.zoom'),
  none: t('settings.hoaThienLien.display.none'),
}))

async function load() {
  failed.value = false
  try {
    saved.value = await fetchHoaThienLienDisplay()
    draft.value = { ...saved.value }
  } catch {
    failed.value = true
  }
}

async function save() {
  if (!draft.value || saving.value || !dirty.value) return
  saving.value = true
  try {
    saved.value = await saveHoaThienLienDisplay(draft.value)
    toast.success(t('settings.hoaThienLien.display.saved'))
    emit('changed')
  } catch {
    toast.error(t('settings.hoaThienLien.display.saveFailed'))
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<template>
  <form v-if="draft" class="space-y-4" @submit.prevent="save">
    <p class="text-xs text-muted-foreground">{{ t('settings.hoaThienLien.display.description') }}</p>
    <div class="grid gap-3 sm:grid-cols-2">
      <label class="grid gap-1.5 text-xs font-medium">
        {{ t('settings.hoaThienLien.display.interval') }}
        <select v-model="draft.intervalSeconds" :disabled="saving" class="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
          <option v-for="seconds in HOA_THIEN_LIEN_INTERVALS" :key="seconds" :value="seconds">
            {{ seconds ? t('settings.hoaThienLien.display.seconds', { seconds }) : t('settings.hoaThienLien.display.off') }}
          </option>
        </select>
      </label>
      <label class="grid gap-1.5 text-xs font-medium">
        {{ t('settings.hoaThienLien.display.effect') }}
        <select
          v-model="draft.effect"
          :disabled="saving || !draft.intervalSeconds"
          class="h-9 w-full rounded-md border border-input bg-background px-2 text-sm disabled:opacity-50"
        >
          <option v-for="effect in HOA_THIEN_LIEN_EFFECTS" :key="effect" :value="effect">{{ effectLabels[effect] }}</option>
        </select>
      </label>
    </div>

    <div class="flex items-center justify-between gap-3">
      <RouterLink :to="{ name: 'settings-hoa-thien-lien' }" class="text-sm text-primary hover:underline">
        {{ t('settings.hoaThienLien.manage') }}
      </RouterLink>
      <Button type="submit" size="sm" :disabled="!dirty || saving">{{ t('common.save') }}</Button>
    </div>
  </form>
  <button v-else-if="failed" type="button" class="text-sm text-primary underline" @click="load">{{ t('common.retry') }}</button>
</template>
