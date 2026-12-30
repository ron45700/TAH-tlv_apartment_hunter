// Zoom in the photo viewer on a touch screen (DECISIONS.md #546): a pinch enlarges the photo itself,
// not the page; a double tap toggles 1x and 2.5x at the tapped point; one finger moves an enlarged
// photo within its edges. Only touch pointers: a mouse and a pen leave the viewer as it was. The
// math is `viewer.ts`; this is the touches. The zoom is reset when the photo changes, when the
// phone is turned and when the viewer closes (it unmounts; nothing outside the image is ever scaled).
//
// At 1x one finger dragging mostly up or down moves the photo and fades the dark behind it; far
// enough, or quick enough, it closes the viewer by `onDismiss`, else the photo springs back (#549).
// Never after a second finger touched the screen, and never while enlarged.
import { useEffect, useRef, useState, type RefObject } from 'react'
import {
  DOUBLE_TAP_MS,
  MIN_ZOOM,
  SNAP_BELOW,
  TAP_SLOP_PX,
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
  type Point,
} from '../viewer'

interface Pinch {
  distance: number
  scale: number
  anchor: Point
  offset: Point
  center: Point
}

/** One finger at 1x: undecided, then up and down (the photo follows) or anything else (left alone). */
interface Drag {
  from: Point
  axis: 'vertical' | 'other' | null
  by: Point
  speed: number
  last: { y: number; time: number }
}

const LEAVE_MS = 180
/** A finger that rested this long before its release has no speed left. */
const REST_MS = 80

export function usePinchZoom(track: RefObject<HTMLDivElement | null>, index: number, onDismiss: () => void) {
  const dismiss = useRef(onDismiss)
  dismiss.current = onDismiss
  const [zoomed, setZoomed] = useState(false)
  const lastTouch = useRef(false)
  const current = useRef(index)
  current.current = index
  const reset = useRef<(animate: boolean) => void>(() => undefined)

  useEffect(() => {
    const el = track.current
    if (!el) return
    const view = { scale: MIN_ZOOM, x: 0, y: 0 }
    const pointers = new Map<number, Point>()
    const started = new Map<number, { at: Point; time: number }>()
    let pinch: Pinch | null = null
    let panFrom: Point | null = null
    let sequenceMoved = false
    let firstTap: { at: Point; time: number } | null = null
    let settle = 0
    let drag: Drag | null = null
    let leaving = 0 // the timer of a closing viewer: no touch counts any more

    const image = () => el.querySelectorAll<HTMLImageElement>('.pv-slide')[current.current]?.querySelector('img') ?? null
    const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const apply = (animate = false) => {
      const img = image()
      if (!img) return
      window.clearTimeout(settle)
      img.style.transition = animate && !reduced() ? 'transform 0.2s ease-out' : 'none'
      img.style.transform =
        view.scale === MIN_ZOOM && view.x === 0 && view.y === 0
          ? ''
          : `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})`
      if (animate) settle = window.setTimeout(() => (img.style.transition = ''), 260)
      setZoomed(view.scale > MIN_ZOOM)
    }
    // the dark behind the photo, and the X and the count over it (viewer.css): 1 is the usual
    const dark = (level: number, following: boolean) => {
      const box = el.parentElement
      if (!box) return
      box.classList.toggle('is-dragged', following)
      if (level === 1) box.style.removeProperty('--pv-dark')
      else box.style.setProperty('--pv-dark', String(level))
    }
    const follow = (by: Point) => {
      const img = image()
      if (!img) return
      window.clearTimeout(settle)
      img.style.transition = 'none'
      img.style.transform = `translate3d(${by.x}px, ${by.y}px, 0)`
      dark(darkness(by.y, window.innerHeight), true)
    }
    const springBack = (animate: boolean) => {
      dark(1, false)
      apply(animate)
    }
    // The photo goes on the way it was thrown, then the viewer closes. Always a moment after the
    // finger's release, so the closing touch ends on the viewer and never reaches the list.
    const leave = (by: Point) => {
      const img = image()
      const still = reduced()
      if (img && !still) {
        img.style.transition = `transform ${LEAVE_MS}ms ease-out`
        img.style.transform = `translate3d(${by.x}px, ${Math.sign(by.y) * window.innerHeight}px, 0)`
      }
      dark(0, false)
      leaving = window.setTimeout(() => dismiss.current(), still ? 30 : LEAVE_MS)
    }
    // where the photo's centre lies at offset 0, in the screen's own coordinates
    const centreOf = (img: HTMLImageElement): Point => {
      const rect = img.getBoundingClientRect()
      return { x: rect.left + rect.width / 2 - view.x, y: rect.top + rect.height / 2 - view.y }
    }
    const setView = (scale: number, offset: Point, img: HTMLImageElement) => {
      const centre = centreOf(img)
      const clamped = clampPan(offset, {
        x: panRange(centre.x, img.offsetWidth, scale, window.innerWidth),
        y: panRange(centre.y, img.offsetHeight, scale, window.innerHeight),
      })
      view.scale = scale
      view.x = clamped.x
      view.y = clamped.y
    }
    const clearAll = () => {
      el.querySelectorAll<HTMLImageElement>('.pv-slide img').forEach((img) => {
        img.style.transform = ''
        img.style.transition = ''
      })
      view.scale = MIN_ZOOM
      view.x = 0
      view.y = 0
      pinch = null
      panFrom = null
      drag = null
      dark(1, false)
      setZoomed(false)
    }
    reset.current = (animate) => {
      if (animate) {
        view.scale = MIN_ZOOM
        view.x = 0
        view.y = 0
        apply(true)
      } else clearAll()
    }

    const onDown = (event: PointerEvent) => {
      lastTouch.current = event.pointerType === 'touch'
      if (event.pointerType !== 'touch' || leaving) return
      const at = { x: event.clientX, y: event.clientY }
      pointers.set(event.pointerId, at)
      started.set(event.pointerId, { at, time: performance.now() })
      if (pointers.size === 1) {
        sequenceMoved = false
        drag =
          view.scale === MIN_ZOOM
            ? { from: at, axis: null, by: { x: 0, y: 0 }, speed: 0, last: { y: at.y, time: event.timeStamp } }
            : null
      } else if (drag) {
        // a second finger: the photo goes back at once and these touches never close the viewer
        const moved = drag.axis === 'vertical'
        drag = null
        if (moved) springBack(false)
      }
      const img = image()
      if (pointers.size === 2 && img) {
        const [a, b] = [...pointers.values()]
        apply() // a photo still springing back is put in its place before it is measured
        pinch = {
          distance: Math.max(1, distance(a, b)),
          scale: view.scale,
          anchor: midpoint(a, b),
          offset: { x: view.x, y: view.y },
          center: centreOf(img),
        }
        sequenceMoved = true
        panFrom = null
      } else if (pointers.size === 1 && view.scale > MIN_ZOOM) panFrom = at
    }

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'touch' || !pointers.has(event.pointerId)) return
      const at = { x: event.clientX, y: event.clientY }
      pointers.set(event.pointerId, at)
      const start = started.get(event.pointerId)
      if (start && distance(start.at, at) > TAP_SLOP_PX) sequenceMoved = true
      const img = image()
      if (!img || leaving) return
      if (drag && pointers.size === 1) {
        if (drag.axis === null) {
          const axis = dragAxis({ x: at.x - drag.from.x, y: at.y - drag.from.y })
          if (axis === null) return
          drag.axis = axis === 'vertical' ? 'vertical' : 'other'
          drag.from = at // the photo starts from here, with no jump
          firstTap = null
        }
        if (drag.axis !== 'vertical') return
        const elapsed = event.timeStamp - drag.last.time
        if (elapsed > 0) {
          drag.speed = 0.6 * ((at.y - drag.last.y) / elapsed) + 0.4 * drag.speed
          drag.last = { y: at.y, time: event.timeStamp }
        }
        drag.by = { x: at.x - drag.from.x, y: at.y - drag.from.y }
        follow(drag.by)
        return
      }
      if (pinch && pointers.size >= 2) {
        const [a, b] = [...pointers.values()]
        const scale = clampZoom((pinch.scale * distance(a, b)) / pinch.distance)
        setView(scale, zoomAbout(pinch.anchor, midpoint(a, b), pinch.center, pinch.offset, pinch.scale, scale), img)
        apply()
      } else if (!pinch && panFrom && view.scale > MIN_ZOOM && pointers.size === 1) {
        setView(view.scale, { x: view.x + at.x - panFrom.x, y: view.y + at.y - panFrom.y }, img)
        panFrom = at
        apply()
      }
    }

    const onUp = (event: PointerEvent) => {
      if (event.pointerType !== 'touch' || !pointers.has(event.pointerId)) return
      const begun = started.get(event.pointerId)
      const at = pointers.get(event.pointerId) ?? { x: event.clientX, y: event.clientY }
      const wasSingle = pointers.size === 1 && !pinch
      pointers.delete(event.pointerId)
      started.delete(event.pointerId)
      if (pinch && pointers.size < 2) {
        pinch = null
        if (view.scale < SNAP_BELOW) reset.current(true)
        const [rest] = [...pointers.values()]
        panFrom = rest && view.scale > MIN_ZOOM ? rest : null // the finger left moves the photo on
      }
      if (pointers.size === 0) panFrom = null
      if (drag) {
        const { axis, by, speed, last } = drag
        drag = null
        if (axis === 'vertical') {
          const now = event.timeStamp - last.time > REST_MS ? 0 : speed
          // a touch the browser took over (`pointercancel`) never closes
          if (event.type === 'pointerup' && closesOnRelease(by.y, now, window.innerHeight)) leave(by)
          else springBack(true)
          return
        }
      }
      // a double tap: two short touches, close together; never part of a swipe, a drag or a pinch
      if (event.type === 'pointerup' && wasSingle && begun && !sequenceMoved && performance.now() - begun.time < DOUBLE_TAP_MS) {
        const now = performance.now()
        const img = image()
        if (img && isDoubleTap(firstTap, at, now)) {
          firstTap = null
          const target = doubleTapScale(view.scale)
          if (target === MIN_ZOOM) reset.current(true)
          else {
            setView(target, zoomAbout(at, at, centreOf(img), { x: view.x, y: view.y }, view.scale, target), img)
            apply(true)
          }
        } else firstTap = { at, time: now }
      }
    }

    // two fingers are a pinch, never a native swipe that would cancel it (a sideways spread at 1x,
    // where the track allows panning); one finger still turns the photo. Non-passive, so it can. A
    // vertical drag is the photo's own too, and the touch that closes the viewer is no click (#549).
    const guard = (event: TouchEvent) => {
      const ours = event.touches.length >= 2 || drag?.axis === 'vertical' || leaving !== 0
      if (ours && event.cancelable) event.preventDefault()
    }
    el.addEventListener('touchstart', guard, { passive: false })
    el.addEventListener('touchmove', guard, { passive: false })
    el.addEventListener('touchend', guard, { passive: false })
    const turned = () => clearAll()
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)
    window.addEventListener('resize', turned)
    window.addEventListener('orientationchange', turned)
    return () => {
      window.clearTimeout(settle)
      window.clearTimeout(leaving)
      el.removeEventListener('touchstart', guard)
      el.removeEventListener('touchmove', guard)
      el.removeEventListener('touchend', guard)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
      window.removeEventListener('resize', turned)
      window.removeEventListener('orientationchange', turned)
      clearAll()
    }
  }, [track])

  // another photo: the zoom starts again at 1x
  useEffect(() => reset.current(false), [index])

  return { zoomed, lastTouch }
}
