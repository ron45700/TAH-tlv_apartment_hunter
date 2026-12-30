// Small controls the bar and the preferences page share (PHASE_3.md 3.7 (e)). A switch reads on or
// off by its track and position, its label always in words; the level is a two-way switch,
// "העדפה" or "חובה" (BASELINE.md §8); no glyph carries a state (#323).
import { useEffect, useId, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import type { Level } from '../bar'
import { useGlide } from './useGlide'
import { KNOB_MS, TRACK_MS, knobFrames, type KnobStart } from '../switchMotion'

interface Pressed extends KnobStart {
  colour: string
}

export function Switch({
  label,
  checked,
  onChange,
  disabled = false,
  describedBy,
}: {
  label: ReactNode
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  describedBy?: string
}) {
  const name = useId()
  const track = useRef<HTMLSpanElement>(null)
  const knob = useRef<HTMLSpanElement>(null)
  // what the switch looked like when the user pressed it: set by a press alone, so the first render
  // and a value that changes by itself never move it (#548)
  const pressed = useRef<Pressed | null>(null)
  const playing = useRef<Animation[]>([])

  useLayoutEffect(() => {
    const from = pressed.current
    pressed.current = null
    playing.current.forEach((animation) => animation.cancel())
    playing.current = []
    const box = track.current
    const dot = knob.current
    if (!from || !box || !dot || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const frames = knobFrames(from, dot.offsetLeft)
    playing.current = [
      dot.animate(
        frames.map(({ x, scaleX, scaleY, ...frame }) => ({
          ...frame,
          transform: `translateX(${x}px) scale(${scaleX}, ${scaleY})`,
        })),
        { duration: KNOB_MS, easing: 'linear' },
      ),
      box.animate(
        { backgroundColor: [from.colour, getComputedStyle(box).backgroundColor] },
        { duration: TRACK_MS, easing: 'ease-in-out' },
      ),
    ]
  }, [checked])

  const press = (next: boolean) => {
    if (track.current && knob.current) {
      const seen = new DOMMatrixReadOnly(getComputedStyle(knob.current).transform)
      pressed.current = {
        left: knob.current.offsetLeft + seen.m41,
        scaleX: seen.m11,
        scaleY: seen.m22,
        colour: getComputedStyle(track.current).backgroundColor,
      }
    }
    onChange(next)
  }

  return (
    <label className={`switch${checked ? ' is-on' : ''}${disabled ? ' is-disabled' : ''}`}>
      <input
        name={name}
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        aria-describedby={describedBy}
        onChange={(event) => press(event.target.checked)}
      />
      <span className="track" ref={track} aria-hidden="true">
        <span className="knob" ref={knob} />
      </span>
      <span className="switch-label">{label}</span>
    </label>
  )
}

export const LEVEL_WORDS: Record<Level, string> = { preference: 'העדפה', critical: 'חובה' }
export const MUST_HIDES = 'חובה: מודעה שלא עומדת בזה לא תוצג. העדפה: משפיעה רק על הסדר והצבעים.'

export function LevelSwitch({
  value,
  onChange,
  label,
}: {
  value: Level
  onChange: (level: Level) => void
  label: string
}) {
  const name = useId()
  const { row, pill } = useGlide(value)
  return (
    <div className="levels glide" ref={row} role="radiogroup" aria-label={`רמה: ${label}`}>
      <span className="glide-pill" ref={pill} aria-hidden="true" />
      {(['preference', 'critical'] as const).map((level) => (
        <label key={level} data-on={value === level} className={value === level ? 'level is-on' : 'level'}>
          <input type="radio" name={name} checked={value === level} onChange={() => onChange(level)} />
          {LEVEL_WORDS[level]}
        </label>
      ))}
    </div>
  )
}

/** A panel under its button: closes on a click outside it and on Esc, and gives the focus back. */
export function Popover({
  label,
  onClose,
  children,
  wide = false,
}: {
  label: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
}) {
  const panel = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    panel.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        close.current()
      }
    }
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (panel.current?.contains(target) || opener?.contains(target)) return // the opener toggles
      close.current()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
      opener?.focus?.()
    }
  }, [])
  return (
    <div className={wide ? 'popover is-wide' : 'popover'} role="dialog" aria-label={label} ref={panel} tabIndex={-1}>
      {children}
    </div>
  )
}

/** A number box; an empty box is "don't care" (`null`). */
export function NumberBox({
  label,
  value,
  onChange,
  min,
  max,
  step,
  placeholder,
}: {
  label: string
  value: number | null
  onChange: (value: number | null) => void
  min?: number
  max?: number
  step?: number
  placeholder?: string
}) {
  const name = useId()
  return (
    <label className="numbox">
      <span className="numbox-label">{label}</span>
      <input
        name={name}
        type="number"
        inputMode="decimal"
        dir="ltr"
        value={value ?? ''}
        min={min}
        max={max}
        step={step}
        placeholder={placeholder}
        onChange={(event) => {
          const text = event.target.value
          const parsed = text === '' ? null : Number(text)
          onChange(parsed === null || Number.isNaN(parsed) ? null : parsed)
        }}
      />
    </label>
  )
}

/** Two thumbs on one track (the preferences page's ranges, 3.7 (e)(iii)). A thumb at its end of the
 *  track is an open end (`null`). */
export function DualSlider({
  label,
  low,
  high,
  min,
  max,
  step,
  onChange,
}: {
  label: string
  low: number | null
  high: number | null
  min: number
  max: number
  step: number
  onChange: (low: number | null, high: number | null) => void
}) {
  const id = useId()
  const lowValue = Math.max(min, Math.min(low ?? min, max))
  const highValue = Math.max(min, Math.min(high ?? max, max))
  const percent = (value: number) => ((value - min) / (max - min)) * 100
  const style = { '--lo': `${percent(lowValue)}%`, '--hi': `${percent(highValue)}%` } as CSSProperties
  return (
    <div className={low === null && high === null ? 'dual is-open' : 'dual'} style={style} dir="rtl">
      <span className="dual-fill" aria-hidden="true" />
      <input
        name={`${id}-low`}
        type="range"
        aria-label={`${label}: מינימום`}
        min={min}
        max={max}
        step={step}
        value={lowValue}
        onChange={(event) => {
          const value = Math.min(Number(event.target.value), highValue)
          onChange(value <= min ? null : value, high)
        }}
      />
      <input
        name={`${id}-high`}
        type="range"
        aria-label={`${label}: מקסימום`}
        min={min}
        max={max}
        step={step}
        value={highValue}
        onChange={(event) => {
          const value = Math.max(Number(event.target.value), lowValue)
          onChange(low, value >= max ? null : value)
        }}
      />
    </div>
  )
}
