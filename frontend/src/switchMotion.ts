// The switch's motion (DECISIONS.md #548, its shape by #561): one continuous movement, chosen by Ron on
// his iPhone. The knob stretches sideways and flattens a little on its way and is a circle again as it
// arrives; it never passes its target and is never taller than round. Kept as ratios of the knob, so it
// fits every switch size. No DOM is read here: `components/controls.tsx` measures the knob and plays
// the frames.

export const KNOB_MS = 370
export const TRACK_MS = 280
/** Dense enough that the straight lines between them are not seen: over two for each screen frame at 60 Hz. */
export const SAMPLES = 40

export interface KnobStart {
  /** The knob's left edge inside the track, before any scaling. */
  left: number
  scaleX: number
  scaleY: number
}

export interface KnobFrame {
  offset: number
  /** From the knob's resting place, in px; positive is to the right in either page direction. */
  x: number
  scaleX: number
  scaleY: number
}

/** How much of the way is done at `p`, the linear progress from 0 to 1. */
export function wayAt(p: number): number {
  return 0.6 * (3 * p ** 2 - 2 * p ** 3) + 0.4 * p
}

/** How far the knob is stretched at `p`; it is flattened by 0.55 of it. */
export function stretchAt(p: number): number {
  return 0.2 * Math.max(0, Math.sin(Math.PI * p ** 0.8)) ** 1.4
}

/** The frames from where the knob is seen now (`start`, mid-way after a fast second press) to its
 *  resting place at `rest`. A shape it had at the press fades out over the start of the way. */
export function knobFrames(start: KnobStart, rest: number): KnobFrame[] {
  return Array.from({ length: SAMPLES + 1 }, (_, i) => {
    const p = i / SAMPLES
    const s = stretchAt(p)
    const left = (1 - p) ** 3
    return {
      offset: p,
      x: (start.left - rest) * (1 - wayAt(p)),
      scaleX: 1 + s + (start.scaleX - 1) * left,
      scaleY: 1 - 0.55 * s + (start.scaleY - 1) * left,
    }
  })
}
