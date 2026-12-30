import { describe, expect, it } from 'vitest'
import {
  MAX_ZOOM,
  TAP_ZOOM,
  clampIndex,
  clampPan,
  clampZoom,
  closesOnRelease,
  darkness,
  distance,
  doubleTapScale,
  dragAxis,
  isDoubleTap,
  midpoint,
  panRange,
  zoomAbout,
  indexFromScroll,
  keyStep,
  scrollOffset,
  scrollsPage,
  shouldLoad,
  tabTarget,
} from './viewer'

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

describe('zoom on a touch screen (#546)', () => {
  it('keeps a pinch between 1x and 4x', () => {
    expect(clampZoom(0.4)).toBe(1)
    expect(clampZoom(2.2)).toBe(2.2)
    expect(clampZoom(9)).toBe(MAX_ZOOM)
  })

  it('lets an enlarged photo move until its edge meets the screen edge, never past', () => {
    // a 400 x 300 photo centred on a 390 x 844 screen, at 2x it is 800 x 600
    expect(panRange(195, 400, 2, 390)).toEqual({ min: -205, max: 205 })
    expect(panRange(195, 400, 1, 390)).toEqual({ min: -5, max: 5 })
    expect(panRange(422, 300, 2, 844)).toEqual({ min: 0, max: 0 }) // still shorter than the screen
    // the photo's centre is 20 px above the screen's (a bar over it, a thin edge under it)
    expect(panRange(402, 300, 4, 844)).toEqual({ min: 844 - 402 - 600, max: 600 - 402 })
    expect(clampPan({ x: 999, y: -50 }, { x: { min: -205, max: 205 }, y: { min: 0, max: 0 } })).toEqual({ x: 205, y: 0 })
    expect(clampPan({ x: -300, y: 20 }, { x: { min: -205, max: 205 }, y: { min: -40, max: 40 } })).toEqual({ x: -205, y: 20 })
  })

  it('keeps the point under the fingers while the scale changes', () => {
    const center = { x: 200, y: 400 }
    const finger = { x: 300, y: 450 }
    const offset = zoomAbout(finger, finger, center, { x: 0, y: 0 }, 1, 2)
    // the point of the photo that was under the finger is under it still
    const local = { x: (finger.x - center.x) / 1, y: (finger.y - center.y) / 1 }
    expect(center.x + offset.x + 2 * local.x).toBe(finger.x)
    expect(center.y + offset.y + 2 * local.y).toBe(finger.y)
    // fingers that move together move the photo with them
    const moved = zoomAbout(finger, { x: 320, y: 430 }, center, { x: 0, y: 0 }, 1, 1)
    expect(moved).toEqual({ x: 20, y: -20 })
  })

  it('zooms at a double tap to 2.5x at the tapped point and back to 1x', () => {
    expect(doubleTapScale(1)).toBe(TAP_ZOOM)
    expect(doubleTapScale(TAP_ZOOM)).toBe(1)
    expect(doubleTapScale(3.4)).toBe(1)
    const center = { x: 195, y: 422 }
    const tap = { x: 295, y: 422 }
    expect(zoomAbout(tap, tap, center, { x: 0, y: 0 }, 1, TAP_ZOOM)).toEqual({ x: -150, y: 0 })
  })

  it('knows a double tap: close in time and place, never a far or a slow second tap', () => {
    const first = { at: { x: 100, y: 100 }, time: 1000 }
    expect(isDoubleTap(first, { x: 110, y: 105 }, 1200)).toBe(true)
    expect(isDoubleTap(first, { x: 110, y: 105 }, 1500)).toBe(false)
    expect(isDoubleTap(first, { x: 300, y: 100 }, 1200)).toBe(false)
    expect(isDoubleTap(null, { x: 1, y: 1 }, 1)).toBe(false)
  })

  it('measures a pinch', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5)
    expect(midpoint({ x: 0, y: 10 }, { x: 10, y: 30 })).toEqual({ x: 5, y: 20 })
  })
})

describe('closing by a vertical swipe (#549)', () => {
  it('tells a tap, a vertical drag and a sideways swipe apart', () => {
    expect(dragAxis({ x: 3, y: -8 })).toBeNull()
    expect(dragAxis({ x: 4, y: 30 })).toBe('vertical')
    expect(dragAxis({ x: -4, y: -30 })).toBe('vertical')
    expect(dragAxis({ x: -30, y: 4 })).toBe('sideways')
    expect(dragAxis({ x: 20, y: 20 })).toBe('sideways') // a diagonal turns the photo
  })

  it('closes far enough or quick enough, up and down alike', () => {
    for (const way of [1, -1]) {
      expect(closesOnRelease(way * 125, 0, 740)).toBe(true)
      expect(closesOnRelease(way * 100, 0, 740)).toBe(false)
      expect(closesOnRelease(way * 50, way * 0.8, 740)).toBe(true)
      expect(closesOnRelease(way * 20, way * 0.8, 740)).toBe(false)
    }
  })

  it('stays when the finger is on its way back', () => {
    expect(closesOnRelease(200, -0.5, 740)).toBe(false)
    expect(closesOnRelease(-200, 0.5, 740)).toBe(false)
  })

  it('fades the dark with the distance, never all of it while held', () => {
    expect(darkness(0, 740)).toBe(1)
    expect(darkness(-111, 740)).toBeCloseTo(0.75)
    expect(darkness(700, 740)).toBe(0.25)
  })
})
