// The list's chosen order (#543) and "רק נצפו" (#544) as the page repeats them: the cases are the
// ones `tests/test_policy_sort.py` runs against `policy/order.py` (frontend/src/order_cases.json).
import { describe, expect, it } from 'vitest'
import shared from './order_cases.json'
import { PAGE, cardPrice, cardSize, firstLoad, sortsBefore, withViewedSettled, type Loaded } from './paging'
import { DEFAULT_SORT, SORTS, SORT_WORDS, isSort, type Sort } from './sort'
import type { CardData } from './types'

interface Item {
  name: string
  tier: 'preferences_met' | 'critical_met' | 'unknown'
  viewed: boolean
  hours: number
  price: number[] | null | 'unclear'
  size?: number | null | 'unclear'
}
interface Case {
  name: string
  sort: Sort
  cards: Item[]
  expected: string[]
}

const marked = <T,>(value: T | null | 'unclear' | undefined) =>
  value === 'unclear' || value === undefined || value === null
    ? { state: value === 'unclear' ? 'unclear' : 'not_written', value: null }
    : { state: 'written', value }

const T0 = Date.parse('2026-10-10T09:00:00Z')
function cardOf(item: Item): CardData {
  return {
    id: item.name,
    post_ids: [item.name],
    viewed: item.viewed,
    last_published_at: new Date(T0 + item.hours * 3_600_000).toISOString(),
    evaluation: { tier: item.tier },
    price: marked(item.price),
    size_sqm: marked(item.size),
  } as unknown as CardData
}

const cases = (shared as unknown as { cases: Case[] }).cases

describe('the shared order cases', () => {
  for (const one of cases) {
    it(one.name, () => {
      const cards = [...one.cards].reverse().map(cardOf)
      cards.sort((a, b) => (sortsBefore(a, b, one.sort) ? -1 : sortsBefore(b, a, one.sort) ? 1 : 0))
      expect(cards.map((card) => card.id)).toEqual(one.expected)
    })
  }
})

describe('the sort', () => {
  it('knows the five sorts, the default being the old order, and says each in words', () => {
    expect([...SORTS]).toEqual(['newest', 'price_asc', 'price_desc', 'size_asc', 'size_desc'])
    expect(DEFAULT_SORT).toBe('newest')
    expect(SORTS.every((sort) => SORT_WORDS[sort].length > 0)).toBe(true)
    expect(isSort('price_asc')).toBe(true)
    expect(isSort('rooms')).toBe(false)
  })

  it('takes the lowest price and the apartment size, never the room size', () => {
    expect(cardPrice({ price: marked([7000, 4500]) } as unknown as CardData)).toBe(4500)
    expect(cardPrice({ price: marked(null) } as unknown as CardData)).toBeNull()
    expect(cardSize({ size_sqm: marked(52.5), room_size_sqm: marked(14) } as unknown as CardData)).toBe(52.5)
    expect(cardSize({ size_sqm: marked('unclear'), room_size_sqm: marked(14) } as unknown as CardData)).toBeNull()
  })

  it('ends equal cards by the newest, then the id', () => {
    const a = cardOf({ name: 'a', tier: 'critical_met', viewed: false, hours: 1, price: [10] })
    const b = cardOf({ name: 'b', tier: 'critical_met', viewed: false, hours: 1, price: [10] })
    expect(sortsBefore(a, b, 'price_asc')).toBe(true)
    expect(sortsBefore(b, a, 'price_desc')).toBe(false)
  })
})

describe('a card settling after its post closes', () => {
  const items: Item[] = [
    { name: 'a', tier: 'preferences_met', viewed: false, hours: 3, price: [3000] },
    { name: 'b', tier: 'preferences_met', viewed: false, hours: 2, price: [2000] },
    { name: 'c', tier: 'preferences_met', viewed: false, hours: 1, price: [1000] },
  ]
  const listOf = (cards: CardData[]): Loaded =>
    firstLoad({ count: cards.length, order: cards.map((c) => c.id), cards: cards.slice(0, PAGE) })

  it('a viewed card goes below the unviewed ones by the chosen sort too', () => {
    const cards = items.map(cardOf)
    cards[0] = { ...cards[0], viewed: true }
    const after = withViewedSettled(listOf(cards), 'a', 'price_asc')
    expect(after.cards.map((c) => c.id)).toEqual(['b', 'c', 'a'])
  })

  it('in "רק נצפו" closing a post moves nothing', () => {
    const cards = items.map((item) => cardOf({ ...item, viewed: true }))
    const list = listOf(cards)
    expect(withViewedSettled(list, 'a', 'newest', true)).toBe(list)
    expect(withViewedSettled(list, 'c', 'newest', true)).toBe(list)
  })

  it('in "רק נצפו" a card marked as not viewed leaves the list, the count one less', () => {
    const cards = items.map((item) => cardOf({ ...item, viewed: true }))
    cards[1] = { ...cards[1], viewed: false }
    const after = withViewedSettled(listOf(cards), 'b', 'newest', true)
    expect(after.cards.map((c) => c.id)).toEqual(['a', 'c'])
    expect(after.order).toEqual(['a', 'c'])
    expect(after.count).toBe(2)
  })
})
