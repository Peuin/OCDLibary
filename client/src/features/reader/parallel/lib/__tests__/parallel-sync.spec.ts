import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clampSplitRatio,
  createInterleavedProgressGuard,
  createParallelSync,
  driveViewToPosition,
  relocateFraction,
  resolveEffectiveLayout,
  type ParallelPosition,
} from '../parallel-sync'
import { appendInterleavedTranslation } from '../segment-extractor'

describe('createParallelSync', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  function setup(overrides: { enabled?: boolean; twoWay?: boolean } = {}) {
    const goPrimary = vi.fn<(pos: ParallelPosition) => unknown>()
    const goSecondary = vi.fn<(pos: ParallelPosition) => unknown>()
    const state = { enabled: overrides.enabled ?? true, twoWay: overrides.twoWay ?? true }
    const sync = createParallelSync({
      goPrimary,
      goSecondary,
      isEnabled: () => state.enabled,
      isTwoWay: () => state.twoWay,
      settleMs: 100,
    })
    return { sync, goPrimary, goSecondary, state }
  }

  it('moves the translation when the original relocates', async () => {
    const { sync, goSecondary } = setup()
    sync.onPrimaryRelocate({ fraction: 0.4 })
    await vi.runAllTimersAsync()
    expect(goSecondary).toHaveBeenCalledWith({ fraction: 0.4 })
  })

  it('ignores the echo from the side it is driving, so the views do not loop', async () => {
    const { sync, goPrimary, goSecondary } = setup()
    sync.onPrimaryRelocate({ fraction: 0.1 })
    await Promise.resolve()
    sync.onSecondaryRelocate({ fraction: 0.1 })
    expect(goPrimary).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(150)
    sync.onSecondaryRelocate({ fraction: 0.2 })
    await Promise.resolve()
    expect(goPrimary).toHaveBeenCalledWith({ fraction: 0.2 })

    sync.onPrimaryRelocate({ fraction: 0.2 })
    expect(goSecondary).toHaveBeenCalledTimes(1)
  })

  it('does not drive the original from the translation when two-way sync is off', async () => {
    const { sync, goPrimary } = setup({ twoWay: false })
    sync.onSecondaryRelocate({ fraction: 0.5 })
    await vi.runAllTimersAsync()
    expect(goPrimary).not.toHaveBeenCalled()
  })

  it('remembers the original position while disabled and aligns on request', async () => {
    const { sync, goSecondary, state } = setup({ enabled: false })
    const kept = { fraction: 0.7 }
    sync.onPrimaryRelocate(kept)
    expect(goSecondary).not.toHaveBeenCalled()
    expect(sync.getLastPrimaryPos()).toBe(kept)

    state.enabled = true
    sync.alignSecondary()
    await vi.runAllTimersAsync()
    expect(goSecondary).toHaveBeenCalledWith(kept)
  })

  it('releases the guard even when navigation fails', async () => {
    const { sync, goPrimary, goSecondary } = setup()
    goSecondary.mockRejectedValueOnce(new Error('bad position'))
    sync.onPrimaryRelocate({ fraction: 0.1 })
    await vi.runAllTimersAsync()
    expect(sync.isSyncing()).toBeNull()
    sync.onSecondaryRelocate({ fraction: 0.2 })
    await vi.runAllTimersAsync()
    expect(goPrimary).toHaveBeenCalledWith({ fraction: 0.2 })
  })

  it('falls back to the CFI when the position has no fraction', async () => {
    const { sync, goSecondary } = setup()
    sync.onPrimaryRelocate({ cfi: 'epubcfi(/6/4!/4/2)' })
    await vi.runAllTimersAsync()
    expect(goSecondary).toHaveBeenCalledWith({ cfi: 'epubcfi(/6/4!/4/2)' })
  })

  it('skips empty positions', () => {
    const { sync, goSecondary } = setup()
    sync.onPrimaryRelocate(null)
    sync.onPrimaryRelocate({})
    sync.onPrimaryRelocate({ fraction: Number.NaN })
    sync.onSecondaryRelocate({ fraction: Number.NaN, cfi: null })
    expect(goSecondary).not.toHaveBeenCalled()
  })
})

describe('relocateFraction', () => {
  it('maps the visible page start to a book fraction', () => {
    expect(relocateFraction({ location: { current: 12, total: 60 } })).toBeCloseTo(0.2)
    expect(relocateFraction({ location: { current: 0, total: 60 } })).toBe(0)
  })

  it('returns undefined when the relocation has no locations', () => {
    expect(relocateFraction({})).toBeUndefined()
    expect(relocateFraction({ location: null })).toBeUndefined()
    expect(relocateFraction({ location: { current: 0, total: 0 } })).toBeUndefined()
  })
})

describe('driveViewToPosition', () => {
  function makeView(current: number, total = 10) {
    const view = {
      goToFraction: vi.fn<(f: number) => Promise<void>>(async (f) => {
        view.lastLocation = { location: { current: Math.round(f * total), total } }
      }),
      goTo: vi.fn<(t: string | number) => unknown>(),
      next: vi.fn<() => Promise<void>>(async () => {
        const loc = view.lastLocation?.location
        if (loc) view.lastLocation = { location: { ...loc, current: loc.current + 1 } }
      }),
      prev: vi.fn<() => Promise<void>>(async () => {
        const loc = view.lastLocation?.location
        if (loc) view.lastLocation = { location: { ...loc, current: loc.current - 1 } }
      }),
      lastLocation: { location: { current, total } } as { location?: { current: number; total: number } } | null,
    }
    return view
  }

  it('moves the view to the same book fraction', async () => {
    const view = makeView(1)
    await driveViewToPosition(view, { fraction: 0.4 })
    expect(view.goToFraction).toHaveBeenCalledWith(0.4)
    expect(view.lastLocation?.location?.current).toBe(4)
    expect(view.next).not.toHaveBeenCalled()
  })

  it('turns a page forward when the target lands inside the page already shown', async () => {
    const view = makeView(1)
    view.goToFraction.mockResolvedValue()
    await driveViewToPosition(view, { fraction: 0.15 })
    expect(view.next).toHaveBeenCalled()
    expect(view.prev).not.toHaveBeenCalled()
  })

  it('turns a page back when the target lands before the page already shown', async () => {
    const view = makeView(8)
    view.goToFraction.mockResolvedValue()
    await driveViewToPosition(view, { fraction: 0.5 })
    expect(view.prev).toHaveBeenCalled()
    expect(view.next).not.toHaveBeenCalled()
  })

  it('does not turn when the target is already where the view stands', async () => {
    const view = makeView(4)
    view.goToFraction.mockResolvedValue()
    await driveViewToPosition(view, { fraction: 0.4 })
    expect(view.next).not.toHaveBeenCalled()
    expect(view.prev).not.toHaveBeenCalled()
  })

  it('falls back to a CFI goTo when the position has no fraction', async () => {
    const view = makeView(1)
    await driveViewToPosition(view, { cfi: 'epubcfi(/6/4!/4/2)' })
    expect(view.goTo).toHaveBeenCalledWith('epubcfi(/6/4!/4/2)')
    expect(view.goToFraction).not.toHaveBeenCalled()
  })
})

describe('resolveEffectiveLayout', () => {
  it('turns split into tabs on small screens only', () => {
    expect(resolveEffectiveLayout('split', true)).toBe('split')
    expect(resolveEffectiveLayout('split', false)).toBe('tabs')
    expect(resolveEffectiveLayout('interleaved', false)).toBe('interleaved')
    expect(resolveEffectiveLayout('tabs', true)).toBe('tabs')
  })
})

describe('clampSplitRatio', () => {
  it('keeps both columns readable', () => {
    expect(clampSplitRatio(0.1)).toBe(0.25)
    expect(clampSplitRatio(0.9)).toBe(0.75)
    expect(clampSplitRatio(0.6)).toBe(0.6)
    expect(clampSplitRatio(Number.NaN)).toBe(0.5)
  })
})

describe('createInterleavedProgressGuard', () => {
  function rangeAt(node: Node): Range {
    const range = document.createRange()
    range.setStart(node, 0)
    return range
  }

  it('passes relocations through when interleaving is off', () => {
    const guard = createInterleavedProgressGuard()
    const detail = { cfi: 'a', range: null }
    expect(guard.resolve(detail, false)).toBe(detail)
  })

  it('keeps the last original CFI when a page starts inside an inserted translation', () => {
    const doc = document.implementation.createHTMLDocument('t')
    doc.body.innerHTML = '<p>Hello</p>'
    const p = doc.querySelector('p')!
    const inserted = appendInterleavedTranslation(p, 'Xin chào')
    const guard = createInterleavedProgressGuard()

    expect(guard.resolve({ cfi: 'original', range: rangeAt(p.firstChild!) }, true).cfi).toBe('original')
    expect(guard.resolve({ cfi: 'inside-translation', range: rangeAt(inserted.firstChild!) }, true).cfi).toBe('original')
    expect(guard.getLastOriginalCfi()).toBe('original')
  })
})
