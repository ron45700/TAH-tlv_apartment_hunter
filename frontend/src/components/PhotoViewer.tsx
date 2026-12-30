// The photo viewer (DECISIONS #542): a dark full-screen dialog with the post's photos only, opened
// from the closed card's photo. A component of its own: it knows the photos and where to start, not
// the card. It writes nothing and calls no endpoint, so the post is not marked as viewed. The photos
// lie in a scroll-snap track as the carousel's do (the finger swipes it; right to left, the next
// lies to the left); only the photo shown and its neighbours load. Rendered in a portal on the body,
// so no card's stacking or clipping reaches it.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { photoPosition } from '../format'
import { usePinchZoom } from './usePinchZoom'
import {
  clampIndex,
  indexFromScroll,
  keyStep,
  scrollOffset,
  scrollsPage,
  shouldLoad,
  tabTarget,
} from '../viewer'

interface Props {
  photos: string[]
  start: number
  onClose: () => void
}

export function PhotoViewer({ photos, start, onClose }: Props) {
  const total = photos.length
  const [index, setIndex] = useState(() => Math.max(0, Math.min(total - 1, start)))
  const dialog = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const current = useRef(index)
  current.current = index
  const close = useRef(onClose)
  close.current = onClose

  const { zoomed, lastTouch } = usePinchZoom(track, index, () => close.current())

  const rtl = () => (track.current ? getComputedStyle(track.current).direction === 'rtl' : true)
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const go = (to: number, smooth: boolean) => {
    const el = track.current
    if (!el) return
    el.scrollTo({ left: scrollOffset(to, el.clientWidth, rtl()), behavior: smooth && !reduced() ? 'smooth' : 'instant' })
  }
  const step = (direction: 1 | -1) => go(clampIndex(current.current, direction, total), true)

  // the photo the card showed, at once; the same again after a turn of the phone
  useLayoutEffect(() => {
    go(current.current, false)
    const again = () => go(current.current, false)
    window.addEventListener('resize', again)
    return () => window.removeEventListener('resize', again)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const box = dialog.current
    box?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        event.preventDefault()
        close.current()
        return
      }
      const onButton = (event.target as HTMLElement | null)?.tagName === 'BUTTON'
      if (event.key === 'Tab' && box) {
        const controls = Array.from(box.querySelectorAll<HTMLElement>('button:not([disabled])'))
        const at = controls.indexOf(document.activeElement as HTMLElement)
        const to = tabTarget(at, controls.length, event.shiftKey)
        event.preventDefault()
        if (to >= 0) controls[to].focus({ preventScroll: true })
        return
      }
      const direction = keyStep(event.key, rtl())
      if (direction !== 0 && total > 1) {
        event.preventDefault()
        event.stopPropagation()
        step(direction)
        return
      }
      if (scrollsPage(event.key, onButton)) event.preventDefault()
    }
    // the page behind does not scroll under a wheel; a sideways wheel still turns the track
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaY) >= Math.abs(event.deltaX)) event.preventDefault()
    }
    document.addEventListener('keydown', onKey, true)
    box?.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      document.removeEventListener('keydown', onKey, true)
      box?.removeEventListener('wheel', onWheel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onScroll = () => {
    const el = track.current
    if (el) setIndex(indexFromScroll(el.scrollLeft, el.clientWidth, total))
  }

  return createPortal(
    <div className="pv" role="dialog" aria-modal="true" aria-label="תמונות המודעה" tabIndex={-1} ref={dialog}>
      <div className={zoomed ? 'pv-track is-zoomed' : 'pv-track'} ref={track} onScroll={onScroll}>
        {photos.map((src, i) => (
          <div
            key={src}
            className="pv-slide"
            onClick={(event) => {
              // a click on the dark closes for a mouse; a touch never does (a double tap there zooms)
              if (event.target === event.currentTarget && !lastTouch.current && !zoomed) onClose()
            }}
          >
            {shouldLoad(i, index) && (
              <img src={src} alt={`תמונה ${i + 1} מתוך ${total}`} decoding="async" draggable={false} />
            )}
          </div>
        ))}
      </div>
      {total > 1 && (
        <>
          <button
            type="button"
            className={`pv-nav prev${index === 0 ? ' is-off' : ''}`}
            aria-label="התמונה הקודמת"
            aria-disabled={index === 0}
            onClick={() => step(-1)}
          />
          <button
            type="button"
            className={`pv-nav next${index === total - 1 ? ' is-off' : ''}`}
            aria-label="התמונה הבאה"
            aria-disabled={index === total - 1}
            onClick={() => step(1)}
          />
          <span className="pv-count" role="status">
            {photoPosition(index, total)}
          </span>
        </>
      )}
      <button type="button" className="pv-close" aria-label="סגירת התמונות" onClick={onClose} />
    </div>,
    document.body,
  )
}
