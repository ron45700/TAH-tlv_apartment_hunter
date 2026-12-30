// The switch's one movement (DECISIONS.md #561): Ron's curve, inside the track, for both sizes and ways.
import { describe, expect, it } from 'vitest'
import { SAMPLES, knobFrames, stretchAt, wayAt, type KnobFrame } from './switchMotion'

const round = { scaleX: 1, scaleY: 1 }
const sizes = [
  { name: 'the usual switch', knob: 16, track: 38, ends: [3, 19] },
  { name: "the phone bar's smaller one", knob: 13, track: 32, ends: [3, 16] },
]

describe('the knob', () => {
  it('follows the approved curve', () => {
    expect([0, 0.25, 0.5, 0.75, 1].map((p) => Number(wayAt(p).toFixed(5)))).toEqual([0, 0.19375, 0.5, 0.80625, 1])
    expect(stretchAt(0)).toBe(0)
    expect(stretchAt(1)).toBeCloseTo(0, 10)
    expect(stretchAt(0.5 ** (1 / 0.8))).toBeCloseTo(0.2, 10) // the widest, a little before the middle
    const middle = knobFrames({ left: 0, ...round }, 100)[SAMPLES / 2]
    expect(middle.x).toBeCloseTo(-50, 10)
    expect(middle.scaleX).toBeCloseTo(1 + stretchAt(0.5), 10)
    expect(middle.scaleY).toBeCloseTo(1 - 0.55 * stretchAt(0.5), 10)
  })

  for (const { name, knob, track, ends } of sizes) {
    for (const [from, to] of [ends, [...ends].reverse()]) {
      it(`${name}, ${from} to ${to}: goes one way only, never past the target, never taller than round`, () => {
        const frames = knobFrames({ left: from, ...round }, to)
        expect(frames).toHaveLength(SAMPLES + 1)
        expect(frames[0]).toMatchObject({ offset: 0, x: from - to, ...round })
        rests(frames)
        for (let i = 1; i < frames.length; i++) {
          expect(Math.abs(frames[i].x)).toBeLessThan(Math.abs(frames[i - 1].x))
          expect(frames[i].x * (from - to)).toBeGreaterThanOrEqual(0)
          expect(frames[i].scaleY).toBeLessThanOrEqual(1)
          expect(frames[i].scaleX).toBeGreaterThanOrEqual(1)
        }
        inside(frames, to, knob, track)
      })
    }
    it(`${name}: a second press on the way starts from what is seen and still ends at rest`, () => {
      for (let left = ends[0]; left <= ends[1]; left += 1) {
        for (const rest of ends) {
          const frames = knobFrames({ left, scaleX: 1.2, scaleY: 0.89 }, rest)
          expect(frames[0].x).toBe(left - rest)
          expect(frames[0].scaleX).toBeCloseTo(1.2, 10)
          expect(frames[0].scaleY).toBeCloseTo(0.89, 10)
          rests(frames)
          inside(frames, rest, knob, track)
        }
      }
    })
  }
})

function rests(frames: KnobFrame[]) {
  const last = frames[frames.length - 1]
  expect(last.offset).toBe(1)
  expect(last.x).toBeCloseTo(0, 10)
  expect(last.scaleX).toBeCloseTo(1, 10)
  expect(last.scaleY).toBeCloseTo(1, 10)
}

function inside(frames: KnobFrame[], rest: number, knob: number, track: number) {
  for (const { x, scaleX } of frames) {
    const middle = rest + x + knob / 2
    expect(middle - (knob * scaleX) / 2).toBeGreaterThanOrEqual(0)
    expect(middle + (knob * scaleX) / 2).toBeLessThanOrEqual(track)
  }
}
