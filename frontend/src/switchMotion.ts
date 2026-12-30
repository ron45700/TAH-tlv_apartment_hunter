// The switch's squash (DECISIONS.md #548): while the knob travels it stretches sideways and flattens,
// overshoots a little, and settles as a circle. The shape is Ron's, given for a 40 px knob (40x40,
// 60x32 at 43%, 37x42 at 74%, 40x40; softened by #553), kept here as ratios so it fits every switch size. No DOM is
// read here: `components/controls.tsx` measures the knob and plays the frames.

export const KNOB_MS = 680
export const TRACK_MS = 430

export const STRETCH = { x: 60 / 40, y: 32 / 40 }
export const REBOUND = { x: 37 / 40, y: 42 / 40 }

const EASING = 'cubic-bezier(0.35, 0.03, 0.45, 1)' // of each part
/** Where the knob is on its way at 43%, and how far past its target at 74%, as parts of the travel. */
const MIDWAY = 0.53
const PAST = 1.04
/** The knob never comes nearer than this to the track's end, in px. */
const EDGE = 0.5

export interface KnobStart {
  /** The knob's left edge inside the track, before any scaling. */
  left: number
  scaleX: number
  scaleY: number
}

export interface KnobFrame {
  offset: number
  easing: string
  /** From the knob's resting place, in px; positive is to the right in either page direction. */
  x: number
  scaleX: number
  scaleY: number
}

/** The four frames from where the knob is seen now (`start`, mid-way after a fast second press) to
 *  its resting place at `rest`, in a track `track` wide. A frame's knob always lies inside the track,
 *  and so does everything between two frames, which share one easing for place and shape. */
export function knobFrames(start: KnobStart, rest: number, size: number, track: number): KnobFrame[] {
  const travel = rest - start.left
  const at = (left: number, scaleX: number) => {
    const spare = (size * scaleX - size) / 2 // how far the scaled knob reaches past its own box
    const low = EDGE + spare
    const high = track - size - spare - EDGE
    return Math.max(low, Math.min(high, left)) - rest
  }
  return [
    { offset: 0, easing: EASING, x: start.left - rest, scaleX: start.scaleX, scaleY: start.scaleY },
    { offset: 0.43, easing: EASING, x: at(start.left + travel * MIDWAY, STRETCH.x), scaleX: STRETCH.x, scaleY: STRETCH.y },
    { offset: 0.74, easing: EASING, x: at(start.left + travel * PAST, REBOUND.x), scaleX: REBOUND.x, scaleY: REBOUND.y },
    { offset: 1, easing: 'linear', x: 0, scaleX: 1, scaleY: 1 },
  ]
}
