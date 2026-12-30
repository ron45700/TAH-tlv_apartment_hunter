// The loading skeletons (DECISIONS #560): grey shapes that pulse in the real layout, then cross over to
// the content. They stand in the card's and the opened post's own slots (card.css, post.css), so they
// have their size at every width and nothing jumps. Shown only while nothing is there to show.
import { useEffect, useState, type ReactNode } from 'react'

const CROSS_MS = 450 // as `xf-in` and `xf-out` in skeleton.css

/** `skeleton` until `ready`, then both for the crossing, then `children` alone. Ready from the start: no
 *  skeleton at all. `ready` without `cross` (an error's message) takes its place at once. */
export function Crossfade({
  ready,
  cross = true,
  skeleton,
  children,
  className = 'xf',
}: {
  ready: boolean
  cross?: boolean
  skeleton: ReactNode
  children: ReactNode
  className?: string
}) {
  const [settled, setSettled] = useState(ready)
  useEffect(() => {
    if (!ready) {
      setSettled(false)
      return
    }
    const timer = window.setTimeout(() => setSettled(true), CROSS_MS)
    return () => window.clearTimeout(timer)
  }, [ready])
  const crossing = ready && !settled && cross
  return (
    <div className={className} aria-busy={!ready}>
      {(!ready || crossing) && (
        <div className={ready ? 'xf-skeleton is-leaving' : 'xf-skeleton'} aria-hidden="true">
          {skeleton}
        </div>
      )}
      {ready && <div className={crossing ? 'xf-content is-coming' : 'xf-content'}>{children}</div>}
    </div>
  )
}

function G({ w, h }: { w: number | string; h: number }) {
  return <span className="g" style={{ width: w, height: h }} />
}

/** Two rows on the widest screen. */
export function ListSkeleton() {
  return (
    <div className="grid">
      {Array.from({ length: 12 }, (_, i) => (
        <div key={i} className="card glow-none skeleton">
          <div className="media">
            <div className="car car-card g" />
          </div>
          <div className="body">
            <div className="kindrow">
              <G w={84} h={14} />
            </div>
            <div className="pricerow">
              <G w={112} h={24} />
            </div>
            <div className="txt clamp">
              <G w="96%" h={12} />
              <G w="88%" h={12} />
              <G w="60%" h={12} />
            </div>
            <div className="loc">
              <G w="70%" h={12} />
            </div>
            <div className="stats">
              {[0, 1, 2, 3].map((n) => (
                <div key={n} className="stat">
                  <G w="60%" h={10} />
                  <G w="44%" h={13} />
                </div>
              ))}
            </div>
            <div className="phoneline">
              <G w={150} h={13} />
            </div>
            <div className="feats">
              <G w={62} h={20} />
              <G w={76} h={20} />
            </div>
            <div className="foot">
              <G w={72} h={12} />
              <div className="acts">
                <G w={62} h={26} />
                <G w={46} h={26} />
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

/** The real post's slots, measured: the price block's lines, two rows of chips on a phone, nine facts.
 *  `tier`: the card carries the tier's words, so the post will too. */
export function PostSkeleton({ tier }: { tier: boolean }) {
  return (
    <>
      <div className="car car-open g" />
      <div className="content">
        <div className="pblock">
          {tier && (
            <div className="g-tier">
              <G w={190} h={28} />
            </div>
          )}
          <div className="g-slot" style={{ height: 19 }}>
            <G w={84} h={13} />
          </div>
          <div className="g-slot" style={{ height: 46 }}>
            <G w={140} h={32} />
          </div>
          <div className="g-slot" style={{ height: 20 }}>
            <G w={170} h={12} />
          </div>
        </div>
        <div className="feats feats-open">
          {[90, 94, 95, 98, 93, 92].map((w) => (
            <G key={w} w={w} h={23} />
          ))}
        </div>
        <div className="rows">
          {Array.from({ length: 9 }, (_, i) => (
            <div key={i} className="row">
              <G w={64} h={14} />
              <G w={90} h={14} />
            </div>
          ))}
        </div>
        <div className="g-lines">
          {[94, 88, 91, 86, 93, 52, 90, 87, 94, 85, 92, 40].map((w, i) => (
            <G key={i} w={`${w}%`} h={14} />
          ))}
        </div>
      </div>
      <div className="bottombar">
        <G w={150} h={44} />
      </div>
    </>
  )
}
