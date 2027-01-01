<script setup lang="ts">
import { ref } from 'vue'
import { CommunityDialog } from './preview'
import { imageUrl } from './editorApi'
import type { IntroPageCommunity } from './model'
import { t } from './editorLocale'
import ScheduleRows from './ScheduleRows.vue'
import Field from './TextField.vue'
import ImagePicker from './ImagePicker.vue'
const row = defineModel<IntroPageCommunity>({ required: true })
const dialog = ref<HTMLDialogElement>()
const trigger = ref<HTMLButtonElement>()
const open = ref(false)
</script>
<template>
  <Field v-model="row.name" label="name" :max="200" />
  <label
    >{{ t('kind')
    }}<select v-model="row.kind">
      <option value="nu">{{ t('female') }}</option>
      <option value="nam">{{ t('male') }}</option>
      <option value="dong-ba">{{ t('third') }}</option>
    </select></label
  >
  <Field v-model="row.rowLabel" label="rowLabel" :max="40" /><Field v-model="row.tag" label="tag" optional :max="160" /><Field
    v-model="row.place"
    label="place"
    optional
    :max="300"
  /><Field v-model="row.kicker" label="kicker" :max="200" /> <Field v-model="row.body" label="body" long :max="1000" /><ImagePicker
    v-model="row.image"
  />
  <Field v-model="row.founded" label="founded" nullable :max="80" /><Field v-model="row.patron" label="patron" nullable :max="200" /><Field
    v-model="row.diocese"
    label="diocese"
    nullable
    :max="200"
  /><Field v-model="row.history" label="history" nullable long :max="8000" />
  <ScheduleRows v-model="row.schedule" />
  <Field v-model="row.address" label="address" nullable long :max="500" /><Field v-model="row.contact" label="contact" nullable long :max="1000" />
  <button ref="trigger" @click="CommunityDialog ? (open = true) : dialog?.showModal()">{{ t('preview') }}</button>
  <component
    :is="CommunityDialog"
    v-if="CommunityDialog"
    :open="open"
    :detail="row"
    :summary="row"
    status="ready"
    :image-url="imageUrl"
    :return-focus="trigger"
    @close="open = false"
  />
  <dialog v-else ref="dialog" :aria-label="row.name">
    <button @click="dialog?.close()">{{ t('close') }}</button><img v-if="row.image" :src="imageUrl(row.image)" :alt="row.image.alt" /><small>{{
      row.kicker
    }}</small>
    <h2>{{ row.name }}</h2>
    <p>{{ row.place }}</p>
    <p>{{ [row.founded, row.patron, row.diocese].filter(Boolean).join(' • ') }}</p>
    <p>{{ row.body }}</p>
    <p>{{ row.history }}</p>
    <p v-for="(line, i) in row.schedule" :key="i">{{ line.label }} {{ line.value }}</p>
    <p>{{ row.address }}</p>
    <p>{{ row.contact }}</p>
  </dialog>
</template>
