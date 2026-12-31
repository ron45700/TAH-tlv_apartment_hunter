// What lies over the list leaves no history entry behind (DECISIONS #542, #555), however fast it is
// opened and closed, and never takes the site's trail with it.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeTab, type FakeTab } from './testHistory'

let tab: FakeTab
let api: typeof import('./backEntry')

beforeEach(async () => {
  vi.resetModules()
  tab = fakeTab('/')
  api = await import('./backEntry')
})

describe('the entry over the list', () => {
  it('Back closes it', () => {
    const closed = vi.fn()
    api.enterBack({}, closed)
    expect(tab.paths()).toEqual(['/', '/'])
    tab.back()
    tab.arrive()
    expect(closed).toHaveBeenCalledOnce()
    expect(tab.at()).toBe(0)
  })

  it('closing another way goes back through it, and does not call the closer', () => {
    const owner = {}
    const closed = vi.fn()
    api.enterBack(owner, closed)
    expect(api.leaveBack(owner)).toBe(true)
    expect(api.leaveBack(owner)).toBe(false)
    tab.arrive()
    expect(tab.at()).toBe(0)
    expect(closed).not.toHaveBeenCalled()
  })

  it('opened again before the last one has gone: stays open, with one entry', () => {
    const owner = {}
    const closed = vi.fn()
    api.enterBack(owner, closed)
    api.leaveBack(owner)
    api.enterBack(owner, closed)
    tab.arrive()
    expect(closed).not.toHaveBeenCalled()
    expect(tab.at()).toBe(1)
    tab.back()
    tab.arrive()
    expect(closed).toHaveBeenCalledOnce()
    expect(tab.at()).toBe(0)
  })

  it('opened and closed many times inside that moment: nothing is left', () => {
    const owner = {}
    for (let i = 0; i < 5; i += 1) {
      api.enterBack(owner, () => {})
      api.leaveBack(owner)
    }
    tab.arrive()
    expect(tab.at()).toBe(0)
    expect(tab.left()).toBe(false)
  })
})
