// The gliding pill (DECISIONS #559): one shared pill behind a row of choices slides to the chosen one
// and takes its width. The chosen child carries `data-on="true"`; the row is the pill's positioned
// parent, and the choices' (a group between them, as the profile's, is not positioned). It moves only when the choice changes: the first place, a resize and the fonts' arrival are
// instant. Offsets are physical, so right to left needs nothing.
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'

export function useGlide(chosen: string) {
  const row = useRef<HTMLDivElement>(null)
  const pill = useRef<HTMLSpanElement>(null)
  const placedWidth = useRef(0) // the row's width when the pill was last placed; 0: never

  const place = useCallback((glide: boolean) => {
    const box = row.current
    const dot = pill.current
    const target = box?.querySelector<HTMLElement>('[data-on="true"]')
    if (!box || !dot || !target || target.offsetWidth === 0) return
    dot.classList.toggle('is-gliding', glide && placedWidth.current > 0)
    dot.style.width = `${target.offsetWidth}px`
    dot.style.transform = `translateX(${target.offsetLeft}px)`
    placedWidth.current = box.offsetWidth
  }, [])

  useLayoutEffect(() => place(true), [chosen, place])
  useEffect(() => {
    let live = true
    const again = () => {
      if (live) place(false)
    }
    const observer = new ResizeObserver(() => {
      if (row.current && row.current.offsetWidth !== placedWidth.current) again()
    })
    if (row.current) observer.observe(row.current)
    if (document.fonts.status !== 'loaded') void document.fonts.ready.then(again)
    return () => {
      live = false
      observer.disconnect()
    }
  }, [place])

  return { row, pill }
}
