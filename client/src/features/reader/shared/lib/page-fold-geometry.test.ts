import { describe, expect, it } from 'vitest'
import {
  classifyFoldDrag,
  foldGeometry,
  foldStripGradient,
  shouldCommitFold,
} from './page-fold-geometry'

describe('foldGeometry', () => {
  it('at t=0 the fold edge sits at the page edge with no tilt or strip', () => {
    const g = foldGeometry(0, 1)
    expect(g.edge).toBeCloseTo(1)
    expect(g.tilt).toBe(0)
    expect(g.stripWidth).toBe(0)
    expect(g.clipPath).toContain('polygon(')
  })

  it('at t=0.5 the edge is centered with max tilt and strip', () => {
    const g = foldGeometry(0.5, 1)
    expect(g.edge).toBeCloseTo(0.5)
    expect(g.tilt).toBeCloseTo(0.04)
    expect(g.stripWidth).toBeCloseTo(0.16)
    expect(g.stripSkewDeg).toBeGreaterThan(0)
  })

  it('at t=1 the page is fully folded: edge at spine, strip gone', () => {
    const g = foldGeometry(1, 1)
    expect(g.edge).toBeCloseTo(0)
    expect(g.stripWidth).toBeCloseTo(0)
    expect(g.tilt).toBeCloseTo(0)
  })

  it('mirrors the edge and clip polygon for dir=-1', () => {
    const fwd = foldGeometry(0.5, 1)
    const back = foldGeometry(0.5, -1)
    expect(back.edge).toBeCloseTo(0.5)
    expect(back.stripSkewDeg).toBeCloseTo(-fwd.stripSkewDeg)
    expect(back.clipPath).toContain('100% 0')
  })

  it('clamps out-of-range progress', () => {
    expect(foldGeometry(-0.5, 1).edge).toBeCloseTo(1)
    expect(foldGeometry(1.5, 1).edge).toBeCloseTo(0)
  })
})

describe('shouldCommitFold', () => {
  it('commits past the main threshold', () => {
    expect(shouldCommitFold(0.26, 999)).toBe(true)
    expect(shouldCommitFold(0.2, 999)).toBe(false)
  })

  it('commits a fast flick past the small threshold only', () => {
    expect(shouldCommitFold(0.09, 200)).toBe(true)
    expect(shouldCommitFold(0.09, 400)).toBe(false)
    expect(shouldCommitFold(0.05, 100)).toBe(false)
  })
})

describe('classifyFoldDrag', () => {
  it('ignores drags under 9px horizontal', () => {
    expect(classifyFoldDrag(5, 0)).toBe('pending')
  })

  it('cancels when vertical dominates past 12px', () => {
    expect(classifyFoldDrag(10, 20)).toBe('cancelled')
    expect(classifyFoldDrag(30, 10)).toBe('folding')
  })
})

describe('foldStripGradient', () => {
  it('renders a token-based gradient per direction', () => {
    expect(foldStripGradient(1)).toContain('to left')
    expect(foldStripGradient(-1)).toContain('to right')
    expect(foldStripGradient(1)).toContain('--reader-paper-back')
  })
})
