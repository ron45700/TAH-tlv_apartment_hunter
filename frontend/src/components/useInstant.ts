// A switch that saves at once (DECISIONS.md #565, #571): it stands where it was pressed while the save
// runs, one save at a time, the last press winning. A failed save puts it back and says so.
import { useRef, useState } from 'react'

export function useInstant(value: boolean, save: (on: boolean) => Promise<void>, failed: string) {
  const [pressed, setPressed] = useState<boolean | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const wanted = useRef<boolean | null>(null)
  const running = useRef(false)

  const press = async (on: boolean) => {
    setPressed(on)
    setProblem(null)
    wanted.current = on
    if (running.current) return
    running.current = true
    try {
      while (wanted.current !== null) {
        const next = wanted.current
        wanted.current = null
        await save(next)
      }
    } catch {
      wanted.current = null
      setProblem(failed)
    } finally {
      running.current = false
      setPressed(null)
    }
  }
  return { on: pressed ?? value, press, problem }
}
