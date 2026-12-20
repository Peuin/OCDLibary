import { computed, onMounted, onUnmounted, ref, watch } from 'vue'

import { DEFAULT_DASHBOARD_QUOTE_ROTATION, type DashboardQuoteDisplay } from '@bookorbit/types'
import { fetchQuoteRotation, fetchRandomDashboardQuote } from '../api/dashboard-quote.api'

export const LAST_QUOTE_STORAGE_KEY = 'bookorbit:dashboard:last-quote-id'

function readLastQuoteId(): number | null {
  try {
    const value = Number(localStorage.getItem(LAST_QUOTE_STORAGE_KEY))
    return Number.isInteger(value) && value > 0 ? value : null
  } catch {
    return null
  }
}

function writeLastQuoteId(id: number) {
  try {
    localStorage.setItem(LAST_QUOTE_STORAGE_KEY, String(id))
  } catch {
    // Storage can be unavailable (private mode, quota); the server still picks a quote.
  }
}

export function useDashboardQuote() {
  const quote = ref<DashboardQuoteDisplay | null>(null)
  const rotation = ref(DEFAULT_DASHBOARD_QUOTE_ROTATION)
  const paused = ref(false)
  const visible = ref(!document.hidden)
  const hasAlternatives = ref(true)
  const canRotate = computed(() => !!quote.value && rotation.value.intervalSeconds > 0 && hasAlternatives.value)
  let requestId = 0
  let timer: number | undefined

  function schedule() {
    window.clearTimeout(timer)
    if (!canRotate.value || paused.value || !visible.value) return
    timer = window.setTimeout(loadQuote, rotation.value.intervalSeconds * 1000)
  }

  async function loadQuote(refreshSettings = false) {
    const current = ++requestId
    window.clearTimeout(timer)
    const previous = quote.value?.id ?? readLastQuoteId()
    try {
      const [{ quote: next }, settings] = await Promise.all([
        fetchRandomDashboardQuote(previous),
        refreshSettings ? fetchQuoteRotation().catch(() => rotation.value) : rotation.value,
      ])
      if (current !== requestId) return
      rotation.value = settings
      quote.value = next
      hasAlternatives.value = next?.id !== previous
      if (next) writeLastQuoteId(next.id)
    } catch {
      // Keep the current greeting visible during transient network failures.
    } finally {
      if (current === requestId) schedule()
    }
  }

  function refresh() {
    return loadQuote(true)
  }

  function togglePause() {
    paused.value = !paused.value
  }

  function updateVisibility() {
    visible.value = !document.hidden
  }

  watch([visible, paused, rotation], schedule)
  onMounted(() => {
    document.addEventListener('visibilitychange', updateVisibility)
    void refresh()
  })
  onUnmounted(() => {
    requestId++
    window.clearTimeout(timer)
    document.removeEventListener('visibilitychange', updateVisibility)
  })

  return { quote, rotation, paused, canRotate, togglePause, loadQuote, refresh }
}
