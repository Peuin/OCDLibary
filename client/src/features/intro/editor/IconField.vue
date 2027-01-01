<script setup lang="ts">
import { t } from './editorLocale'
const icon = defineModel<string>()
</script>
<template>
  <label
    >{{ t('icon')
    }}<select v-model="icon">
      <option
        v-for="item in ['mountain', 'book', 'church', 'sailboat', 'flame', 'globe', 'prayer', 'poverty', 'community', 'friars', 'laity']"
        :key="item"
      >
        {{ item }}
      </option>
    </select></label
  >
</template>
