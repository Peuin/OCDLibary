import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fetchRandomDashboardQuote = vi.fn<(excludeId: number | null) => Promise<unknown>>()
const fetchQuoteRotation = vi.fn<() => Promise<unknown>>()
vi.mock('../../api/dashboard-quote.api', () => ({
  fetchQuoteRotation: () => fetchQuoteRotation(),
  fetchRandomDashboardQuote: (excludeId: number | null) => fetchRandomDashboardQuote(excludeId),
}))

const { LAST_QUOTE_STORAGE_KEY, useDashboardQuote } = await import('../useDashboardQuote')

describe('useDashboardQuote', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    fetchQuoteRotation.mockResolvedValue({ intervalSeconds: 0, effect: 'fade' })
    localStorage.clear()
    fetchRandomDashboardQuote.mockReset()
  })

  afterEach(() => {
    wrapper?.unmount()
    vi.useRealTimers()
  })

  let wrapper: ReturnType<typeof mount>

  async function setup() {
    let state!: ReturnType<typeof useDashboardQuote>
    wrapper = mount({
      setup() {
        state = useDashboardQuote()
        return () => null
      },
    })
    await flushPromises()
    return state
  }

  it('rotates on schedule, pauses and stops after unmount', async () => {
    fetchQuoteRotation.mockResolvedValue({ intervalSeconds: 5, effect: 'slide' })
    fetchRandomDashboardQuote.mockResolvedValueOnce({ quote: { id: 1 } }).mockResolvedValue({ quote: { id: 2 } })
    const { quote, togglePause } = await setup()
    await vi.advanceTimersByTimeAsync(4999)
    expect(quote.value?.id).toBe(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchRandomDashboardQuote).toHaveBeenLastCalledWith(1)
    expect(quote.value?.id).toBe(2)
    togglePause()
    await vi.advanceTimersByTimeAsync(10000)
    expect(fetchRandomDashboardQuote).toHaveBeenCalledTimes(2)
    togglePause()
    await vi.advanceTimersByTimeAsync(5000)
    expect(fetchRandomDashboardQuote).toHaveBeenCalledTimes(3)
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(5000)
    expect(fetchRandomDashboardQuote).toHaveBeenCalledTimes(3)
  })

  it('stops polling when the only enabled greeting repeats', async () => {
    fetchQuoteRotation.mockResolvedValue({ intervalSeconds: 5, effect: 'fade' })
    fetchRandomDashboardQuote.mockResolvedValue({ quote: { id: 1 } })
    const { canRotate } = await setup()
    await vi.advanceTimersByTimeAsync(15000)
    expect(fetchRandomDashboardQuote).toHaveBeenCalledTimes(2)
    expect(canRotate.value).toBe(false)
  })

  it('asks for a quote other than the last one shown and remembers the new one', async () => {
    localStorage.setItem(LAST_QUOTE_STORAGE_KEY, '3')
    fetchRandomDashboardQuote.mockResolvedValue({ quote: { id: 7, text: 'Lúc khởi đầu', source: 'Ga 1,1' } })

    const { quote } = await setup()

    expect(fetchRandomDashboardQuote).toHaveBeenCalledWith(3)
    expect(quote.value).toEqual({ id: 7, text: 'Lúc khởi đầu', source: 'Ga 1,1' })
    expect(localStorage.getItem(LAST_QUOTE_STORAGE_KEY)).toBe('7')
  })

  it('sends no exclusion on a first visit', async () => {
    fetchRandomDashboardQuote.mockResolvedValue({ quote: null })
    const { quote } = await setup()
    expect(fetchRandomDashboardQuote).toHaveBeenCalledWith(null)
    expect(quote.value).toBeNull()
    expect(localStorage.getItem(LAST_QUOTE_STORAGE_KEY)).toBeNull()
  })

  it('shows nothing when the request fails', async () => {
    fetchRandomDashboardQuote.mockRejectedValue(new Error('offline'))
    const { quote } = await setup()
    expect(quote.value).toBeNull()
  })
})
