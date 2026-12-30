// The saves of the profile page: "women only" at once beside an unsaved draft (DECISIONS.md #565, #567).
import { describe, expect, it } from 'vitest'
import { emptyBar, sameBar, withOption, withWomenHidden, type Bar } from './bar'
import { ProfileSaver, type ProfileServer } from './profileSaver'

/** A server that answers when it is told to, and holds what was last saved. */
class FakeServer implements ProfileServer {
  puts: Bar[] = []
  refuse = false
  private waiting: (() => void)[] = []
  held: Bar
  slow: boolean

  constructor(held: Bar, slow = false) {
    this.held = held
    this.slow = slow
  }

  private turn(): Promise<void> {
    return this.slow ? new Promise((go) => this.waiting.push(go)) : Promise.resolve()
  }

  async answer(): Promise<void> {
    this.waiting.shift()?.()
    for (let i = 0; i < 20; i++) await Promise.resolve()
  }

  async profile(): Promise<Bar> {
    await this.turn()
    return { ...this.held, updated_at: 'x' } as Bar
  }

  async saveProfile(bar: Bar): Promise<Bar> {
    this.puts.push(bar)
    await this.turn()
    if (this.refuse) throw new Error('refused')
    this.held = bar
    return { ...bar, updated_at: 'x' } as Bar
  }
}

const saved = withOption(emptyBar(), 'room', { price_max: 4000 })
const women = (bar: Bar) => [bar.room.hide_women_only, bar.whole_apartment.hide_women_only]

describe('"women only" saved at once', () => {
  it('saves the saved profile with both values, never the draft, which takes the same two values', async () => {
    const server = new FakeServer(saved)
    const saver = new ProfileSaver(server, saved, () => undefined)
    saver.edit(withOption(saved, 'room', { price_max: 9999 }))
    await saver.saveWomenHidden(false)
    expect(server.puts).toHaveLength(1)
    expect(sameBar(server.puts[0], withWomenHidden(saved, false))).toBe(true)
    expect(women(saver.saved)).toEqual([false, false])
    expect(saver.saved.room.price_max).toBe(4000)
    expect(saver.draft.room.price_max).toBe(9999) // still unsaved
    expect(women(saver.draft)).toEqual([false, false])
    await saver.saveDraft()
    expect(server.held.room.price_max).toBe(9999)
    expect(women(server.held)).toEqual([false, false])
    expect(sameBar(saver.draft, saver.saved)).toBe(true)
  })

  it('a clean draft stays clean, and a change saved from another device is kept', async () => {
    const elsewhere = withOption(saved, 'whole_apartment', { price_max: 7000 })
    const server = new FakeServer(elsewhere)
    const saver = new ProfileSaver(server, saved, () => undefined)
    await saver.saveWomenHidden(false)
    expect(server.held.whole_apartment.price_max).toBe(7000)
    expect(sameBar(saver.draft, saver.saved)).toBe(true)
  })

  it('two stored values that differ both take the pressed one', async () => {
    const mixed = withOption(saved, 'room', { hide_women_only: false })
    const server = new FakeServer(mixed)
    const saver = new ProfileSaver(server, mixed, () => undefined)
    expect(women(saver.draft)).toEqual([false, true]) // nothing changes before a press
    await saver.saveWomenHidden(true)
    expect(women(server.held)).toEqual([true, true])
  })

  it('a refused save changes nothing, and the next one still runs', async () => {
    const server = new FakeServer(saved)
    const saver = new ProfileSaver(server, saved, () => undefined)
    server.refuse = true
    await expect(saver.saveWomenHidden(false)).rejects.toThrow()
    expect(women(saver.saved)).toEqual([true, true])
    expect(women(saver.draft)).toEqual([true, true])
    server.refuse = false
    await saver.saveWomenHidden(false)
    expect(women(server.held)).toEqual([false, false])
  })
})

describe('the two saves together', () => {
  it('run one after the other: neither undoes the other', async () => {
    const server = new FakeServer(saved, true)
    const saver = new ProfileSaver(server, saved, () => undefined)
    saver.edit(withOption(saved, 'room', { price_max: 5000 }))
    const both = Promise.all([saver.saveDraft(), saver.saveWomenHidden(false)])
    await server.answer() // nothing waits yet: lets the first save reach the server
    expect(server.puts).toHaveLength(1)
    await server.answer()
    expect(server.puts).toHaveLength(1) // "women only" waits for the draft's save
    await server.answer()
    await server.answer()
    await both
    expect(server.held.room.price_max).toBe(5000)
    expect(women(server.held)).toEqual([false, false])
    expect(sameBar(saver.draft, server.held)).toBe(true)
  })

  it('what is changed while the draft is being saved stays an unsaved change', async () => {
    const server = new FakeServer(saved, true)
    const saver = new ProfileSaver(server, saved, () => undefined)
    saver.edit(withOption(saved, 'room', { price_max: 5000 }))
    const save = saver.saveDraft()
    await server.answer() // nothing waits yet: lets the save reach the server
    saver.edit(withOption(saver.draft, 'room', { price_max: 6000 }))
    await server.answer()
    await save
    expect(saver.saved.room.price_max).toBe(5000)
    expect(saver.draft.room.price_max).toBe(6000)
  })
})
