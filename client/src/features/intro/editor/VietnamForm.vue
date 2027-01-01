<script setup lang="ts">
import type { Sections, IntroPageCommunity } from './model'
import Rows from './EditorRows.vue'
import CommunityFields from './CommunityFields.vue'
const data = defineModel<Sections['vietnam']>({ required: true })
const create = (): IntroPageCommunity => ({
  id: crypto.randomUUID(),
  kind: 'nu',
  name: '',
  rowLabel: '',
  place: '',
  body: '',
  tag: '',
  kicker: '',
  image: null,
  founded: null,
  patron: null,
  diocese: null,
  history: null,
  address: null,
  contact: null,
  schedule: [],
})
</script>
<template>
  <Rows v-model="data.items" name="community" :max="100" :create="create">
    <template #heading="{ row }">• {{ row.name }}</template
    ><template #default="{ row }"><CommunityFields :model-value="row" /></template
  ></Rows>
</template>
