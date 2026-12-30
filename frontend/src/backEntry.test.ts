// What lies over the list leaves no history entry behind (DECISIONS #542, #555), however fast it is
// opened and closed: a small history whose `back()` ends later, as a browser's does.
import { beforeEach, describe, expect, it, vi } from 'vitest'

let entries: number
let owed: number
let api: typeof import('./backEntry')

const arrive = () => {
  while (owed > 0) {
    owed -= 1
    entries -= 1
    api.onPopState()
  }
}

beforeEach(async () => {
  entries = 1
  owed = 0
  vi.stubGlobal('history', {
    scrollRestoration: 'auto',
    pushState: () => void (entries += 1),
    back: () => void (owed += 1),
  })
  vi.resetModules()
  api = await import('./backEntry')
})

describe('the entry over the list', () => {
  it('Back closes it', () => {
    const closed = vi.fn()
    api.enterBack({}, closed)
    expect(entries).toBe(2)
    history.back()
    arrive()
    expect(closed).toHaveBeenCalledOnce()
    expect(entries).toBe(1)
  })

  it('closing another way goes back through it, and does not call the closer', () => {
    const owner = {}
    const closed = vi.fn()
    api.enterBack(owner, closed)
    expect(api.leaveBack(owner)).toBe(true)
    expect(api.leaveBack(owner)).toBe(false)
    arrive()
    expect(entries).toBe(1)
    expect(closed).not.toHaveBeenCalled()
  })

  it('opened again before the last one has gone: stays open, with one entry', () => {
    const owner = {}
    const closed = vi.fn()
    api.enterBack(owner, closed)
    api.leaveBack(owner)
    api.enterBack(owner, closed)
    arrive()
    expect(closed).not.toHaveBeenCalled()
    expect(entries).toBe(2)
    history.back()
    arrive()
    expect(closed).toHaveBeenCalledOnce()
    expect(entries).toBe(1)
  })

  it('opened and closed many times inside that moment: nothing is left', () => {
    const owner = {}
    for (let i = 0; i < 5; i += 1) {
      api.enterBack(owner, () => {})
      api.leaveBack(owner)
    }
    arrive()
    expect(entries).toBe(1)
  })
})
