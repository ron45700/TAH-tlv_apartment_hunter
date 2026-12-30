// A panel that opens and closes with a transition: drawn before it opens, and kept until it has closed
// (`ms`). Pressed again on the way it turns round from where it is, since only its class changes.
import { useLayoutEffect, useRef, useState } from 'react'

export function usePresence<T extends HTMLElement>(open: boolean, ms: number) {
  const box = useRef<T>(null)
  const [drawn, setDrawn] = useState(open)
  const [shown, setShown] = useState(false)
  useLayoutEffect(() => {
    if (open) {
      if (!drawn) {
        setDrawn(true)
        return
      }
      box.current?.getBoundingClientRect() // the closed state is laid out first, so the opening moves
      setShown(true)
      return
    }
    setShown(false)
    if (!drawn) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = window.setTimeout(() => setDrawn(false), still ? 0 : ms)
    return () => window.clearTimeout(timer)
  }, [open, drawn, ms])
  return { box, drawn: drawn || open, shown: open && shown }
}
