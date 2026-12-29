import { describe, expect, it } from 'vitest'
import { clampIndex, indexFromScroll, keyStep, scrollOffset, scrollsPage, shouldLoad, tabTarget } from './viewer'

describe('the photo viewer', () => {
  it('reads the photo from a scroll offset, right to left too', () => {
    expect(indexFromScroll(0, 400, 5)).toBe(0)
    expect(indexFromScroll(-800, 400, 5)).toBe(2)
    expect(indexFromScroll(-1990, 400, 5)).toBe(4)
    expect(indexFromScroll(-5000, 400, 5)).toBe(4) // never past the last
    expect(indexFromScroll(-100, 0, 5)).toBe(0) // not laid out yet
  })

  it('gives the offset that shows a photo, negative right to left', () => {
    expect(scrollOffset(3, 400, true)).toBe(-1200)
    expect(scrollOffset(3, 400, false)).toBe(1200)
    expect(scrollOffset(0, 400, true) === 0).toBe(true)
  })

  it('loads the photo shown and its neighbours only', () => {
    const loaded = [0, 1, 2, 3, 4, 5, 6].filter((i) => shouldLoad(i, 3))
    expect(loaded).toEqual([2, 3, 4])
    expect([0, 1, 2].filter((i) => shouldLoad(i, 0))).toEqual([0, 1])
  })

  it('keeps a step inside the set', () => {
    expect(clampIndex(0, -1, 4)).toBe(0)
    expect(clampIndex(3, 1, 4)).toBe(3)
    expect(clampIndex(1, 1, 4)).toBe(2)
  })

  it('makes the next photo the left arrow in a right-to-left page', () => {
    expect(keyStep('ArrowLeft', true)).toBe(1)
    expect(keyStep('ArrowRight', true)).toBe(-1)
    expect(keyStep('ArrowLeft', false)).toBe(-1)
    expect(keyStep('ArrowRight', false)).toBe(1)
    expect(keyStep('Enter', true)).toBe(0)
  })

  it('stops the keys that would scroll the page, but not a button\'s Space', () => {
    expect(scrollsPage('PageDown', false)).toBe(true)
    expect(scrollsPage(' ', false)).toBe(true)
    expect(scrollsPage(' ', true)).toBe(false)
    expect(scrollsPage('a', false)).toBe(false)
  })

  it('wraps the Tab round the controls', () => {
    expect(tabTarget(2, 3, false)).toBe(0)
    expect(tabTarget(0, 3, true)).toBe(2)
    expect(tabTarget(-1, 3, false)).toBe(0)
    expect(tabTarget(-1, 3, true)).toBe(2)
    expect(tabTarget(0, 0, false)).toBe(-1)
  })
})
