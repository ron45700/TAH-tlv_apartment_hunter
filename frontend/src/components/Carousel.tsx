// The photo carousel, on the closed card and in the opened post (#327, #332 point 30): a scroll-snap
// track the finger swipes, arrows on hover (drawn in CSS: controls, not state glyphs), dots and a
// "1/5" count. Photos load lazily, as they come near the view (#330 point 12). A post with no photo
// but a video shows the link to the video in the photo's place, never "no photos" (round 9).
// On the closed card (variant "card") a press or Enter on the photos opens the photo viewer
// (DECISIONS #542); it marks nothing as viewed. A swipe only pages the track.
import { useEffect, useRef, useState } from 'react'
import { photoPosition } from '../format'
import type { Source } from '../types'
import { enterBack, leaveBack } from '../backEntry'
import { indexFromScroll } from '../viewer'
import { PhotoViewer } from './PhotoViewer'

interface Props {
  photos: string[]
  videos: string[]
  variant: 'card' | 'open'
  /** The first photo loads at once in the opened post; on a card it waits for the card's view. */
  eager?: boolean
  /** Where the video plays (#534): Facebook's page or Yad2's listing. */
  source?: Source
}

export function Carousel({ photos, videos, variant, eager = false, source = 'facebook' }: Props) {
  const track = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const [viewerAt, setViewerAt] = useState<number | null>(null)
  const owner = useRef({}).current
  const wasOpen = useRef(false)
  const total = photos.length
  const zoomable = variant === 'card' && total > 0

  // the viewer closed (by any way): the focus returns to the photos, the page does not move
  useEffect(() => {
    if (viewerAt === null && wasOpen.current) track.current?.focus({ preventScroll: true })
    wasOpen.current = viewerAt !== null
  }, [viewerAt])
  // a card that goes while its viewer is open leaves no history entry behind
  useEffect(() => () => void leaveBack(owner), [owner])

  const openViewer = () => {
    enterBack(owner, () => setViewerAt(null))
    setViewerAt(index)
  }
  const closeViewer = () => {
    leaveBack(owner)
    setViewerAt(null)
  }

  if (total === 0) {
    return (
      <div className={`car car-${variant} car-empty`}>
        {videos.length > 0 ? (
          <a className="vlink" href={videos[0]} target="_blank" rel="noopener noreferrer">
            {source === 'yad2' ? 'צפייה בסרטון ביד2' : 'צפייה בסרטון בפייסבוק'}
          </a>
        ) : (
          <span className="car-none">אין תמונות</span>
        )}
      </div>
    )
  }

  const onScroll = () => {
    const el = track.current
    if (!el || el.clientWidth === 0) return
    setIndex(indexFromScroll(el.scrollLeft, el.clientWidth, total))
  }

  // The page is right to left: the next photo lies to the left.
  const step = (direction: 1 | -1) => (event: React.MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
    const el = track.current
    if (!el) return
    const rtl = getComputedStyle(el).direction === 'rtl'
    el.scrollBy({ left: direction * el.clientWidth * (rtl ? -1 : 1), behavior: 'smooth' })
  }

  return (
    <div className={`car car-${variant}`}>
      <div
        className={zoomable ? 'track is-zoomable' : 'track'}
        ref={track}
        onScroll={onScroll}
        tabIndex={0}
        aria-label={zoomable ? 'הגדלת התמונות במסך מלא' : 'תמונות המודעה'}
        role={zoomable ? 'button' : undefined}
        aria-haspopup={zoomable ? 'dialog' : undefined}
        onClick={zoomable ? openViewer : undefined}
        onKeyDown={
          zoomable
            ? (event) => {
                if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return
                event.preventDefault()
                openViewer()
              }
            : undefined
        }
      >
        {photos.map((src, i) => (
          <img
            key={src}
            src={src}
            alt={`תמונה ${i + 1} מתוך ${total}`}
            loading={eager && i === 0 ? 'eager' : 'lazy'}
            decoding="async"
            draggable={false}
          />
        ))}
      </div>
      {total > 1 && (
        <>
          {index > 0 && (
            <button className="nav prev" type="button" aria-label="התמונה הקודמת" onClick={step(-1)} />
          )}
          {index < total - 1 && (
            <button className="nav next" type="button" aria-label="התמונה הבאה" onClick={step(1)} />
          )}
          <div className="dots" aria-hidden="true">
            {photos.slice(0, 8).map((src, i) => (
              <i key={src} className={i === Math.min(index, 7) ? 'on' : undefined} />
            ))}
          </div>
          <span className="count" aria-hidden="true">
            {photoPosition(index, total)}
          </span>
        </>
      )}
      {videos.length > 0 && <span className="vchip">וידאו</span>}
      {viewerAt !== null && <PhotoViewer photos={photos} start={viewerAt} onClose={closeViewer} />}
    </div>
  )
}
