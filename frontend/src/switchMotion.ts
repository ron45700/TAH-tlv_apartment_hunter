// The switch's squash (DECISIONS.md #548): while the knob travels it stretches sideways and flattens,
// overshoots a little, and settles as a circle. The shape is Ron's, given for a 40 px knob (40x40,
// 66x30 at 40%, 36x43 at 70%, 40x40), kept here as ratios so it fits every switch size. No DOM is
// read here: `components/controls.tsx` measures the knob and plays the frames.

export const KNOB_MS = 500
export const TRACK_MS = 300

export const STRETCH = { x: 66 / 40, y: 30 / 40 }
export const REBOUND = { x: 36 / 40, y: 43 / 40 }

/** Where the knob is on its way at 40%, and how far past its target at 70%, as parts of the travel. */
const MIDWAY = 0.68
const PAST = 1.08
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
    { offset: 0, easing: 'linear', x: start.left - rest, scaleX: start.scaleX, scaleY: start.scaleY },
    { offset: 0.4, easing: 'cubic-bezier(0.3, 0.4, 0.6, 1)', x: at(start.left + travel * MIDWAY, STRETCH.x), scaleX: STRETCH.x, scaleY: STRETCH.y },
    { offset: 0.7, easing: 'ease-out', x: at(start.left + travel * PAST, REBOUND.x), scaleX: REBOUND.x, scaleY: REBOUND.y },
    { offset: 1, easing: 'linear', x: 0, scaleX: 1, scaleY: 1 },
  ]
}
