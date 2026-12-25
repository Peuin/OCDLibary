<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { DASHBOARD_SHELF_BOOKS_MAX } from '@bookorbit/types'
import { AlertTriangle, Loader2, Pause, Play, Pencil, RefreshCw, Settings2, Sparkles } from '@lucide/vue'

import { usePermissions } from '@/features/auth/composables/usePermissions'
import { useLibraries } from '@/features/library/composables/useLibraries'
import DashboardScroller from '@/features/dashboard/components/DashboardScroller.vue'
import DashboardSettingsSheet from '@/features/dashboard/components/DashboardSettingsSheet.vue'
import DashboardWelcome from '@/features/dashboard/components/DashboardWelcome.vue'
import DashboardWidgetRow from '@/features/dashboard/components/DashboardWidgetRow.vue'
import { SHELF_LAYOUT, useDashboardConfig } from '@/features/dashboard/composables/useDashboardConfig'
import { useDashboardQuote } from '@/features/dashboard/composables/useDashboardQuote'
import { useDashboardSharedConfig } from '@/features/dashboard/composables/useDashboardSharedConfig'
import { useOnboardingTour } from '@/features/onboarding/composables/useOnboardingTour'

const { t } = useI18n()
const { hasPermission } = usePermissions()
const { libraries, loading: librariesLoading, loaded: librariesLoaded, error: librariesError, fetchLibraries } = useLibraries()
const { shelfLayout, applySharedConfig } = useDashboardConfig()
const { featuredShelves, orderedShelves: shelves, defaultLayout, loaded: sharedLoaded, load: loadSharedConfig } = useDashboardSharedConfig()
const { maybeStartTour } = useOnboardingTour()
const { quote, rotation, canRotate, paused, togglePause, refresh: refreshQuotes } = useDashboardQuote()
const transitionStart = computed(() => {
  if (rotation.value.effect === 'none') return ''
  return rotation.value.effect === 'slide' ? 'motion-safe:translate-y-2 motion-safe:opacity-0' : 'motion-safe:opacity-0'
})

const settingsOpen = ref(false)
const dashboardRevision = ref(0)
const imagesRevision = ref(0)

// Every dashboard shelf can hold up to this many books, so a shelf always loads all of them.
const SHELF_BOOK_LIMIT = DASHBOARD_SHELF_BOOKS_MAX

const isTwoColumns = computed(() => shelfLayout.value === SHELF_LAYOUT.TWO_COLUMNS)
// Shelves in a row stretch to the taller one, so a pair always lines up.
const shelfLayoutClass = computed(() => (isTwoColumns.value ? 'grid min-w-0 items-stretch gap-5 xl:grid-cols-2' : 'space-y-5'))

// Two columns pair the shelves up; a shelf left without a partner keeps the full width.
function shelfSpanClass(index: number): string {
  const count = shelves.value.length
  return isTwoColumns.value && count % 2 === 1 && index === count - 1 ? 'xl:col-span-2' : ''
}

const libraryState = computed(() => {
  if (librariesLoaded.value) return libraries.value.length === 0 ? 'empty' : 'ready'
  if (librariesError.value) return 'error'
  return 'loading'
})

function handleRetryLibraries() {
  void fetchLibraries()
}

function handleOpenSettings() {
  settingsOpen.value = true
}

function handleImagesChanged() {
  imagesRevision.value += 1
}

function handleDashboardSettingsSaved() {
  dashboardRevision.value += 1
}

async function refreshSharedConfig() {
  await loadSharedConfig()
  applySharedConfig({ featuredShelves: featuredShelves.value, defaultLayout: defaultLayout.value })
}

onMounted(() => {
  void fetchLibraries()
  void refreshSharedConfig()
  nextTick(() => {
    setTimeout(maybeStartTour, 500)
  })
})
</script>

<template>
  <div>
    <main id="dashboard-main" class="relative flex-none">
      <!-- Scrollers / Welcome -->
      <div class="space-y-5 pb-8 pt-4 sm:pr-2">
        <div v-if="libraryState === 'loading'" role="status" class="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 :size="18" class="animate-spin" aria-hidden="true" />
          <span>{{ t('common.loading') }}</span>
        </div>
        <div
          v-else-if="libraryState === 'error'"
          role="alert"
          class="mx-auto flex max-w-md flex-col items-center rounded-2xl border border-destructive/30 bg-card/30 px-8 py-12 text-center shadow-sm"
        >
          <AlertTriangle :size="28" class="mb-4 text-destructive" aria-hidden="true" />
          <h2 class="text-lg font-semibold text-foreground">{{ t('dashboard.libraryLoad.errorTitle') }}</h2>
          <p class="mt-2 text-sm leading-relaxed text-muted-foreground">{{ t('dashboard.libraryLoad.errorDescription') }}</p>
          <button
            type="button"
            class="mt-6 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
            :disabled="librariesLoading"
            @click="handleRetryLibraries"
          >
            <RefreshCw :size="15" aria-hidden="true" />
            {{ t('common.retry') }}
          </button>
        </div>
        <DashboardWelcome v-else-if="libraryState === 'empty'" :can-create="hasPermission('manage_libraries')" />
        <template v-else>
          <div class="animate-fade-up flex items-start justify-between gap-3 px-1" style="animation-delay: 40ms">
            <div class="flex min-w-0 items-start gap-2">
              <figure v-if="quote" class="flex min-w-0 items-start gap-2" data-testid="dashboard-quote">
                <Sparkles :size="16" class="mt-1 shrink-0 text-primary" aria-hidden="true" />
                <Transition
                  mode="out-in"
                  :enter-active-class="transitionStart ? 'motion-safe:transition-all motion-safe:duration-300' : ''"
                  :enter-from-class="transitionStart"
                  :leave-active-class="transitionStart ? 'motion-safe:transition-opacity motion-safe:duration-150' : ''"
                  :leave-to-class="transitionStart ? 'motion-safe:opacity-0' : ''"
                >
                  <div :key="quote.id" class="min-w-0 break-words">
                    <blockquote class="text-[1.05rem] font-medium leading-snug tracking-[-0.01em] text-foreground sm:text-[1.18rem]">
                      {{ quote.text }}
                    </blockquote>
                    <figcaption v-if="quote.source" class="mt-0.5 text-sm font-semibold text-primary">({{ quote.source }})</figcaption>
                  </div>
                </Transition>
              </figure>
              <button
                v-if="canRotate"
                type="button"
                class="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                :aria-label="paused ? t('dashboard.quotes.rotation.resume') : t('dashboard.quotes.rotation.pause')"
                @click="togglePause"
              >
                <Play v-if="paused" :size="16" />
                <Pause v-else :size="16" />
              </button>
              <RouterLink
                v-if="hasPermission('manage_app_settings')"
                :to="{ name: 'settings-admin-dashboard-quotes' }"
                class="inline-flex shrink-0 items-center gap-1 rounded-md p-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                :title="t('dashboard.quotes.manage')"
                :aria-label="t('dashboard.quotes.manage')"
              >
                <Pencil :size="15" />
                <span v-if="!quote">{{ t('dashboard.quotes.manage') }}</span>
              </RouterLink>
            </div>
            <!-- Icon-only below sm so the greeting keeps its width; the label stays available to assistive tech. -->
            <button
              type="button"
              :aria-label="t('views.dashboard.customize')"
              class="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-primary/40 bg-card/40 px-2 py-1.5 text-sm font-medium text-foreground shadow-sm transition-colors hover:border-primary/70 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-2.5"
              @click="handleOpenSettings"
            >
              <Settings2 :size="15" aria-hidden="true" />
              <span class="hidden sm:inline">{{ t('views.dashboard.customize') }}</span>
            </button>
          </div>

          <DashboardWidgetRow :key="`widgets-${dashboardRevision}-${imagesRevision}`" class="animate-fade-up" />
          <div v-if="shelves.length > 0" :class="shelfLayoutClass">
            <DashboardScroller
              v-for="(shelf, index) in shelves"
              :key="`${dashboardRevision}-${shelf.id}`"
              type="featured-shelf"
              :featured-shelf-id="shelf.id"
              :title="shelf.title"
              :limit="SHELF_BOOK_LIMIT"
              :rows="shelf.rows"
              :featured="shelf"
              class="min-w-0 animate-fade-up"
              :class="shelfSpanClass(index)"
              :style="{ animationDelay: `${index * 100}ms` }"
            />
          </div>
          <div v-else-if="sharedLoaded" class="px-2 py-12 text-center">
            <p class="text-sm text-muted-foreground">{{ t('views.dashboard.noShelves') }}</p>
            <button v-if="hasPermission('manage_app_settings')" class="mt-2 text-sm text-primary hover:underline" @click="handleOpenSettings">
              {{ t('views.dashboard.customize') }}
            </button>
          </div>
        </template>
      </div>
    </main>

    <DashboardSettingsSheet
      v-model:open="settingsOpen"
      @images-changed="handleImagesChanged"
      @quotes-changed="refreshQuotes"
      @saved="handleDashboardSettingsSaved"
      @shared-changed="refreshSharedConfig"
    />
  </div>
</template>
