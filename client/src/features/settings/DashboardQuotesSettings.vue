<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import SettingsPageHeader from './SettingsPageHeader.vue'
import DashboardQuoteRotationForm from '@/features/dashboard/components/DashboardQuoteRotationForm.vue'
import DashboardQuotesManager from '@/features/dashboard/components/DashboardQuotesManager.vue'

const { t } = useI18n()
</script>

<template>
  <section class="space-y-4">
    <SettingsPageHeader :title="t('dashboard.settings.tabs.quotes')" :subtitle="t('dashboard.quotes.hint')" />
    <DashboardQuoteRotationForm />
    <DashboardQuotesManager />
  </section>
</template>
