import { describe, expect, it } from 'vitest'
import {
  availableJobLanguages,
  estimateBookCharacters,
  hasActiveJob,
  isActiveJob,
  isReadableJob,
  isRetryableJob,
  jobProgressPercent,
} from '../book-translation'

describe('job status helpers', () => {
  it('treats pending and processing as active', () => {
    expect(isActiveJob({ status: 'pending' })).toBe(true)
    expect(isActiveJob({ status: 'processing' })).toBe(true)
    expect(isActiveJob({ status: 'ready' })).toBe(false)
    expect(isActiveJob({ status: 'failed' })).toBe(false)
    expect(isActiveJob({ status: 'cancelled' })).toBe(false)
    expect(hasActiveJob([{ status: 'ready' }, { status: 'processing' }])).toBe(true)
    expect(hasActiveJob([])).toBe(false)
  })

  it('computes a bounded whole-number percent', () => {
    expect(jobProgressPercent({ status: 'processing', doneSegments: 50, totalSegments: 200 })).toBe(25)
    expect(jobProgressPercent({ status: 'processing', doneSegments: 1, totalSegments: 3 })).toBe(33)
    expect(jobProgressPercent({ status: 'processing', doneSegments: 300, totalSegments: 200 })).toBe(100)
    expect(jobProgressPercent({ status: 'pending', doneSegments: 0, totalSegments: null })).toBeNull()
    expect(jobProgressPercent({ status: 'ready', doneSegments: 0, totalSegments: null })).toBe(100)
  })
})

describe('estimateBookCharacters', () => {
  it('prefers the page count', () => {
    expect(estimateBookCharacters({ pageCount: 100, sizeBytes: 5_000_000 })).toEqual({ characters: 180_000, basis: 'pages' })
  })

  it('falls back to file size', () => {
    expect(estimateBookCharacters({ pageCount: null, sizeBytes: 1000 })).toEqual({ characters: 1500, basis: 'fileSize' })
  })

  it('returns null without any signal', () => {
    expect(estimateBookCharacters({})).toBeNull()
    expect(estimateBookCharacters({ pageCount: 0, sizeBytes: 0 })).toBeNull()
  })
})

describe('availableJobLanguages', () => {
  const languages = [
    { code: 'vi', name: 'Vietnamese' },
    { code: 'fr', name: 'French' },
    { code: 'de', name: 'German' },
  ]

  it('hides languages that already have a running or ready job', () => {
    const jobs = [
      { targetLang: 'vi', status: 'ready' as const },
      { targetLang: 'fr', status: 'processing' as const },
    ]
    expect(availableJobLanguages(languages, jobs).map((language) => language.code)).toEqual(['de'])
  })

  it('offers a retry for failed or cancelled jobs', () => {
    const jobs = [
      { targetLang: 'vi', status: 'failed' as const },
      { targetLang: 'fr', status: 'cancelled' as const },
    ]
    expect(availableJobLanguages(languages, jobs).map((language) => language.code)).toEqual(['vi', 'fr', 'de'])
  })
})

describe('stale jobs', () => {
  it('cannot be read and can be retried', () => {
    expect(isReadableJob({ status: 'ready' })).toBe(true)
    expect(isReadableJob({ status: 'ready', stale: true })).toBe(false)
    expect(isRetryableJob({ status: 'ready', stale: true })).toBe(true)
    expect(isRetryableJob({ status: 'ready' })).toBe(false)
    expect(isRetryableJob({ status: 'failed' })).toBe(true)
  })
})
