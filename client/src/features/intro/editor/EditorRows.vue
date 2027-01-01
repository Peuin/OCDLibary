<script setup lang="ts" generic="T extends object">
import { nextTick, ref } from 'vue'
import { Trash2, ArrowUp, ArrowDown, Plus } from '@lucide/vue'
import { t, type Label } from './editorLocale'
const rows = defineModel<T[]>({ required: true })
const props = defineProps<{ name: Label; max: number; create: () => T; required?: boolean }>()
const root = ref<HTMLElement>()
let counter = 0
const identifiers = new WeakMap<object, number>()
function identity(row: T) {
  if (!identifiers.has(row)) identifiers.set(row, ++counter)
  return identifiers.get(row)
}
async function change(index: number, target?: number) {
  const next = [...rows.value]
  if (target === undefined && !confirm(t('confirm'))) return
  const item = next.splice(index, 1)[0]
  if (target !== undefined) next.splice(target, 0, item ?? props.create())
  rows.value = next
  await nextTick()
  const article = root.value?.querySelectorAll(':scope > article')[target ?? Math.min(index, next.length - 1)]
  ;(
    article?.querySelector<HTMLElement>('input:not([type=file]),select,textarea') ??
    article?.querySelector<HTMLElement>('.picker button') ??
    root.value?.querySelector('button')
  )?.focus()
}
</script>
<template>
  <div ref="root" class="rows">
    <div class="bar">
      <strong>{{ t(name) }} ({{ rows.length }})</strong
      ><button
        :disabled="rows.length >= max"
        :data-error="required && !rows.length ? t('missing') : undefined"
        @click="change(rows.length, rows.length)"
      >
        <Plus />{{ t('add') }} {{ t(name) }}
      </button>
    </div>
    <article v-for="(row, i) in rows" :key="identity(row)">
      <div class="bar">
        <h3>{{ t(name) }} {{ i + 1 }} <slot name="heading" :row="row" /></h3>
        <div class="actions">
          <slot name="actions" :index="i" :move="change" />
          <button :aria-label="t('up') + ' ' + t(name) + ' ' + (i + 1)" :disabled="!i" @click="change(i, i - 1)"><ArrowUp /></button>
          <button :aria-label="t('down') + ' ' + t(name) + ' ' + (i + 1)" :disabled="i === rows.length - 1" @click="change(i, i + 1)">
            <ArrowDown />
          </button>
          <button :aria-label="t('remove') + ' ' + t(name) + ' ' + (i + 1)" @click="change(i)"><Trash2 /></button>
        </div>
      </div>
      <div class="fields"><slot :row="row" :index="i" /></div>
    </article>
  </div>
</template>
