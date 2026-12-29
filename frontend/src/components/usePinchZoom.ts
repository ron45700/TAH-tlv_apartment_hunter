// Zoom in the photo viewer on a touch screen (DECISIONS.md #546): a pinch enlarges the photo itself,
// not the page; a double tap toggles 1x and 2.5x at the tapped point; one finger moves an enlarged
// photo within its edges. Only touch pointers: a mouse and a pen leave the viewer as it was. The
// math is `viewer.ts`; this is the touches. The zoom is reset when the photo changes, when the
// phone is turned and when the viewer closes (it unmounts; nothing outside the image is ever scaled).
import { useEffect, useRef, useState, type RefObject } from 'react'
import {
  DOUBLE_TAP_MS,
  MIN_ZOOM,
  SNAP_BELOW,
  TAP_SLOP_PX,
  clampPan,
  clampZoom,
  distance,
  doubleTapScale,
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

export function usePinchZoom(track: RefObject<HTMLDivElement | null>, index: number) {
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
      if (event.pointerType !== 'touch') return
      const at = { x: event.clientX, y: event.clientY }
      pointers.set(event.pointerId, at)
      started.set(event.pointerId, { at, time: performance.now() })
      if (pointers.size === 1) sequenceMoved = false
      const img = image()
      if (pointers.size === 2 && img) {
        const [a, b] = [...pointers.values()]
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
      if (!img) return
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
    // where the track allows panning); one finger still turns the photo. Non-passive, so it can.
    const guard = (event: TouchEvent) => {
      if (event.touches.length >= 2 && event.cancelable) event.preventDefault()
    }
    el.addEventListener('touchstart', guard, { passive: false })
    el.addEventListener('touchmove', guard, { passive: false })
    const turned = () => clearAll()
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)
    window.addEventListener('resize', turned)
    window.addEventListener('orientationchange', turned)
    return () => {
      window.clearTimeout(settle)
      el.removeEventListener('touchstart', guard)
      el.removeEventListener('touchmove', guard)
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
