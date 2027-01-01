<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import SettingsTabs from './components/SettingsTabs.vue'
import HoaThienLienSettings from './HoaThienLienSettings.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const tabs = computed(() => [
  { id: 'hinh-anh' as const, label: t('settings.orderImages'), controls: 'images-panel' },
  { id: 'hoa-thien-lien' as const, label: t('settings.hoaThienLien.title'), controls: 'images-panel' },
])
const activeTab = computed(() => (route.query.tab === 'hoa-thien-lien' ? 'hoa-thien-lien' : 'hinh-anh'))

function selectTab(tab: (typeof tabs.value)[number]['id']) {
  void router.replace({ query: { ...route.query, tab }, hash: route.hash })
}
</script>

<template>
  <div>
    <SettingsTabs id-prefix="images" :tabs="tabs" :active-tab="activeTab" @select="selectTab" />
    <div id="images-panel" role="tabpanel" :aria-labelledby="`images-${activeTab}-tab`">
      <HoaThienLienSettings :key="activeTab" :folder="activeTab" />
    </div>
  </div>
</template>
