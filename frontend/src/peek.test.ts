import { describe, expect, it } from 'vitest'
import { isStill, scrolled } from './peek'

describe('the long press (#579)', () => {
  it('a finger that moved more than about 10 px is scrolling, in any direction', () => {
    expect(isStill(0, 0)).toBe(true)
    expect(isStill(6, -8)).toBe(true)
    expect(isStill(0, 11)).toBe(false)
    expect(isStill(-8, 8)).toBe(false)
  })
  it('the text follows the finger, 1.35 times as far, and stops at its ends', () => {
    expect(scrolled(0, 300, 200, 500)).toBeCloseTo(135)
    expect(scrolled(200, 200, 300, 500)).toBeCloseTo(65)
    expect(scrolled(450, 300, 200, 500)).toBe(500)
    expect(scrolled(20, 200, 300, 500)).toBe(0)
  })
})
