// The switch's squash (DECISIONS.md #548): Ron's shapes, inside the track, for both sizes and both ways.
import { describe, expect, it } from 'vitest'
import { knobFrames, type KnobStart } from './switchMotion'

const round = { scaleX: 1, scaleY: 1 }
const sizes = [
  { name: 'the usual switch', knob: 16, track: 38, ends: [3, 19] },
  { name: "the phone bar's smaller one", knob: 13, track: 32, ends: [3, 16] },
]

describe('the knob', () => {
  it('has the shapes given for a 40 px knob', () => {
    const shapes = knobFrames({ left: 5, ...round }, 55, 40, 100).map((f) => [f.offset, f.scaleX * 40, f.scaleY * 40])
    expect(shapes.map((shape) => shape.map((n) => Math.round(n * 100) / 100))).toEqual([
      [0, 40, 40],
      [0.43, 60, 32],
      [0.74, 37, 42],
      [1, 40, 40],
    ])
  })

  for (const { name, knob, track, ends } of sizes) {
    for (const [from, to] of [ends, [...ends].reverse()]) {
      it(`${name}, ${from} to ${to}: starts where it was, passes the target a little, ends on it, never leaves the track`, () => {
        const frames = knobFrames({ left: from, ...round }, to, knob, track)
        expect(frames[0].x).toBe(from - to)
        expect(Math.sign(frames[2].x)).toBe(Math.sign(to - from))
        expect(Math.abs(frames[2].x)).toBeLessThan(2)
        expect(frames[3]).toMatchObject({ x: 0, scaleX: 1, scaleY: 1 })
        inside(frames, to, knob, track)
      })
    }
    it(`${name}: a second press on the way starts from the shape seen and still ends at rest`, () => {
      for (let left = ends[0]; left <= ends[1]; left += 1) {
        const start: KnobStart = { left, scaleX: 1.2, scaleY: 0.9 }
        for (const rest of ends) {
          const frames = knobFrames(start, rest, knob, track)
          expect(frames[0]).toMatchObject({ x: left - rest, scaleX: 1.2, scaleY: 0.9 })
          expect(frames[3]).toMatchObject({ x: 0, scaleX: 1, scaleY: 1 })
          inside(frames.slice(1), rest, knob, track)
        }
      }
    })
  }
})

function inside(frames: ReturnType<typeof knobFrames>, rest: number, knob: number, track: number) {
  for (const { x, scaleX, scaleY } of frames) {
    const middle = rest + x + knob / 2
    expect(middle - (knob * scaleX) / 2).toBeGreaterThanOrEqual(0)
    expect(middle + (knob * scaleX) / 2).toBeLessThanOrEqual(track)
    expect(knob * scaleY).toBeLessThan(track / 1.6) // the track is 22 px high for 38, 19 for 32
  }
}
