<script setup lang="ts">
import { PanelTop, ScrollText, Church, Landmark, Sparkles, Images, Link2 } from '@lucide/vue'
import { keys, type IntroSectionKey } from './model'
import { t } from './editorLocale'
const active = defineModel<IntroSectionKey>({ required: true })
defineProps<{ dirty: IntroSectionKey[] }>()
function navigate(event: KeyboardEvent, i: number) {
  const targets: Record<string, number> = { ArrowLeft: (i + 6) % 7, ArrowRight: (i + 1) % 7, Home: 0, End: 6 }
  const index = targets[event.key]
  if (index === undefined) return
  event.preventDefault()
  active.value = keys[index]!
  ;(event.currentTarget as HTMLElement).parentElement?.querySelectorAll('button')[index]?.focus()
}
</script>
<template>
  <div role="tablist" :aria-label="t('edit')">
    <button
      v-for="(key, i) in keys"
      :id="'tab-' + key"
      :key="key"
      role="tab"
      :aria-controls="'panel-' + key"
      :aria-selected="active === key"
      :tabindex="active === key ? 0 : -1"
      @click="active = key"
      @keydown="navigate($event, i)"
    >
      <component :is="[PanelTop, ScrollText, Church, Landmark, Sparkles, Images, Link2][i]" />{{ i ? i + '. ' : '' }}{{ t(key)
      }}<span v-if="dirty.includes(key)" :aria-label="t('pending')">●</span>
    </button>
  </div>
</template>
