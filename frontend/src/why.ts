// The "i"'s details (DECISIONS #580): what of the filter the post meets, does not meet, does not say or
// says unclearly. The server decided all of it (`evaluation.fields`, `tier_words`, `tier_reasons`): this
// module only puts the post's value beside what was asked for, by the filter the card was evaluated with.
// Pure, so why.test.ts covers it without a browser.
import {
  entryValue,
  floorValue,
  priceValue,
  roomsValue,
  sizeValue,
  type Bar,
  type SearchOption,
} from './bar'
import { formatEntry, formatFloor, formatPrice, withoutEntryWord } from './format'
import type { CardData } from './types'

export interface WhyRow {
  label: string
  /** The post's value, and what was asked for; null when there is none to say. */
  value: string | null
  asked: string | null
}

export type WhyState = 'match' | 'mismatch' | 'not_written' | 'unclear'

export interface WhyGroup {
  state: WhyState
  title: string
  rows: WhyRow[]
}

const TITLES: readonly [WhyState, string][] = [
  ['match', 'מתאים'],
  ['mismatch', 'לא מתאים'],
  ['not_written', 'לא צוין במודעה'],
  ['unclear', 'לא ברור'],
]

/** The categories, in the profile summary's order (#573). "Women only" is left out: hiding such posts is
 *  how every search starts, so it would stand on almost every card (#580). */
const LABELS = {
  areas: 'אזור',
  price: 'מחיר',
  rooms: 'חדרים',
  floor: 'קומה',
  size_sqm: 'גודל',
  entry_date: 'תאריך כניסה',
  broker: 'תיווך',
  parking: 'חניה',
  balcony: 'מרפסת',
} as const
type Category = keyof typeof LABELS
const CATEGORIES = Object.keys(LABELS) as Category[]

export function whyGroups(card: CardData, bar: Bar): WhyGroup[] {
  const { evaluation, tier_reasons: reasons } = card
  if (evaluation.option === null) return []
  const option = bar[evaluation.option]
  const rows: Record<WhyState, WhyRow[]> = { match: [], mismatch: [], not_written: [], unclear: [] }
  if (reasons.includes('kind')) {
    const shownAs = evaluation.option === 'room' ? 'חדר' : 'דירה שלמה'
    rows.unclear.push({ label: 'סוג הנכס', value: `מוצג כ: ${shownAs}`, asked: null })
  }
  for (const name of CATEGORIES) {
    const asked = askedFor(name, option)
    if (asked === null && !reasons.includes(name)) continue
    // no written price is a reason also with no price asked for (#302)
    const state = stateOf(evaluation.fields[name]) ?? (name === 'price' ? stateOf(card.price.state) : null)
    if (state === null) continue
    rows[state].push({ label: LABELS[name], value: valueOf(name, state, card, option), asked })
  }
  // an area met and a location still uncertain are two things: the area's own row stays where it is
  if (reasons.includes('location') || (evaluation.area_orange && option.areas.length > 0)) {
    rows.unclear.push(locationRow(card, option))
  }
  return TITLES.flatMap(([state, title]) => (rows[state].length ? [{ state, title, rows: rows[state] }] : []))
}

function stateOf(state: string | undefined): WhyState | null {
  return TITLES.find(([name]) => name === state)?.[0] ?? null
}

/** What the option asks of a category, null when it asks nothing. */
function askedFor(name: Category, option: SearchOption): string | null {
  switch (name) {
    case 'areas':
      if (option.areas.length === 0) return null
      return option.areas.length === 1 ? 'ביקשת אזור אחד' : `ביקשת ${option.areas.length} אזורים`
    case 'price': {
      const price = priceValue(option)
      return price && `ביקשת ${price}`
    }
    case 'rooms':
      return option.rooms && `ביקשת ${roomsValue(option.rooms)}`
    case 'floor':
      return option.floor && `ביקשת ${floorValue(option.floor)}`
    case 'size_sqm':
      return option.size_sqm && `ביקשת ${sizeValue(option.size_sqm)}`
    case 'entry_date':
      return option.entry_date && `ביקשת ${entryValue(option.entry_date)}`
    case 'broker':
      return option.broker && 'ביקשת בלי'
    default:
      return option[name] && 'ביקשת שתהיה'
  }
}

/** The post's value in words; null where the group's title says it all. */
function valueOf(name: Category, state: WhyState, card: CardData, option: SearchOption): string | null {
  if (state === 'not_written') return null
  if (name === 'entry_date') {
    // an unclear date still has the poster's words
    const entry = state === 'unclear' ? card.entry_date_written : formatEntry(card)
    return entry && withoutEntryWord(entry)
  }
  if (name === 'areas') {
    const wanted = card.areas.filter((area) => option.areas.includes(area.number))
    const given = wanted.length ? wanted.map((area) => area.name) : [...card.stated_area_names, ...card.streets]
    return given.join(', ') || null
  }
  if (state === 'unclear') return null
  switch (name) {
    case 'price':
      return formatPrice(card.price)
    case 'floor':
      return formatFloor(card.floor, card.building_floors).text
    case 'rooms':
      // a room post is compared by the whole flat's rooms
      return card.evaluation.option === 'room' ? `${card.rooms.value} בכל הדירה` : String(card.rooms.value)
    case 'size_sqm':
      return `${card.size_sqm.value} מ״ר`
    case 'broker':
      return card.broker.value ? 'עם' : 'בלי'
    default:
      return card[name].value ? 'יש' : 'אין'
  }
}

/** The location is not certain (#320): several areas, not all of them chosen, or a street or a
 *  neighbourhood with no area known for it. */
function locationRow(card: CardData, option: SearchOption): WhyRow {
  const given = card.areas.length
    ? card.areas.map((area) => area.name)
    : [...card.stated_area_names, ...card.streets]
  const some = card.areas.length > 1 && option.areas.length > 0
  return { label: 'מיקום', value: given.join(', ') || null, asked: some ? 'לא כולם באזורים שביקשת' : null }
}
