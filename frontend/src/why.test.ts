// The "i"'s groups (DECISIONS #580): every tier, and the reasons that are no category of the filter. What
// the server decides (`fields`, `tier_reasons`) is given here as it sends it.
import { describe, expect, it } from 'vitest'
import { emptyBar, immediateEntry, withOption, type Bar, type SearchOption } from './bar'
import type { CardData, Evaluation, Marked } from './types'
import { whyGroups } from './why'

const none: Marked<never> = { state: 'not_written', value: null }
const unclear: Marked<never> = { state: 'unclear', value: null }
const says = <T>(value: T): Marked<T> => ({ state: 'written', value })
const area = (number: number, name: string) => ({ number, name })

function card(fields: Partial<CardData>, evaluation: Partial<Evaluation>, tier_reasons: string[] = []): CardData {
  return {
    apartment_kind: says('whole_apartment'),
    price: says([5800]),
    entry_date: none,
    entry_date_written: null,
    rooms: none,
    floor: none,
    building_floors: none,
    size_sqm: none,
    broker: none,
    parking: none,
    balcony: none,
    areas: [],
    streets: [],
    stated_area_names: [],
    ...fields,
    evaluation: {
      option: 'whole_apartment',
      tier: 'preferences_met',
      kind_marked: false,
      missing_important: [],
      area_orange: false,
      women_only_icon: false,
      corrected: [],
      ...evaluation,
      fields: { women_only: 'match', ...evaluation.fields },
    },
    tier_reasons,
  } as unknown as CardData
}
const asked = (values: Partial<SearchOption>): Bar => withOption(emptyBar(), 'whole_apartment', values)
/** The groups as lines, for reading. */
const lines = (found: CardData, bar: Bar) =>
  whyGroups(found, bar).map(
    ({ title, rows }) =>
      `${title}: ${rows.map((row) => [row.label, row.value ?? '-', row.asked ?? '-'].join(' | ')).join('; ')}`,
  )

describe('the "i"\'s groups', () => {
  it('the first tier: everything set is met, nothing else is there', () => {
    const post = card(
      {
        areas: [area(30, 'לב תל אביב'), area(31, 'פלורנטין')],
        rooms: says(2),
        floor: says(0),
        building_floors: says(4),
        size_sqm: says(45),
        entry_date: says('immediate'),
        entry_date_written: 'כניסה מיידית',
        broker: says(false),
        parking: says(true),
        balcony: says(true),
      },
      {
        fields: Object.fromEntries(
          ['areas', 'price', 'rooms', 'floor', 'size_sqm', 'entry_date', 'broker', 'parking', 'balcony'].map((f) => [f, 'match']),
        ),
      },
    )
    const all = asked({
      areas: [30, 31, 32],
      price_max: 6500,
      rooms: { min: 1, max: 2, level: 'preference' },
      floor: { min: 0, max: 3, level: 'preference' },
      size_sqm: { min: 40, max: null, level: 'preference' },
      entry_date: immediateEntry(null),
      broker: 'preference',
      parking: 'critical',
      balcony: 'preference',
    })
    expect(lines(post, all)).toEqual([
      'מתאים: אזור | לב תל אביב, פלורנטין | ביקשת 3 אזורים; מחיר | ₪5,800 | ביקשת עד ₪6,500; ' +
        'חדרים | 2 | ביקשת 1–2; קומה | קרקע/4 | ביקשת קרקע–3; גודל | 45 מ״ר | ביקשת מ-40 מ״ר; ' +
        'תאריך כניסה | מיידית | ביקשת מיידי; תיווך | בלי | ביקשת בלי; חניה | יש | ביקשת שתהיה; מרפסת | יש | ביקשת שתהיה',
    ])
  })

  it('nothing set: no groups, and "women only" is never a row', () => {
    expect(whyGroups(card({}, { fields: { areas: 'not_written' } }), emptyBar())).toEqual([])
  })

  it('the middle tier: not met, not said, unclear, and an area met whose location is uncertain', () => {
    const post = card(
      {
        areas: [area(30, 'לב תל אביב'), area(40, 'יפו')],
        broker: says(true),
        entry_date: unclear,
        entry_date_written: 'גמיש',
      },
      {
        tier: 'critical_met',
        area_orange: true,
        fields: { areas: 'match', broker: 'mismatch', parking: 'not_written', entry_date: 'unclear', price: 'not_applied' },
      },
      ['broker', 'parking', 'entry_date', 'location'],
    )
    const bar = asked({ areas: [30], broker: 'preference', parking: 'preference', entry_date: immediateEntry(null) })
    expect(lines(post, bar)).toEqual([
      'מתאים: אזור | לב תל אביב | ביקשת אזור אחד',
      'לא מתאים: תיווך | עם | ביקשת בלי',
      'לא צוין במודעה: חניה | - | ביקשת שתהיה',
      'לא ברור: תאריך כניסה | גמיש | ביקשת מיידי; מיקום | לב תל אביב, יפו | לא כולם באזורים שביקשת',
    ])
  })

  it('an uncertain location with no area asked for is a reason all the same', () => {
    const post = card({ streets: ['דיזנגוף'] }, { tier: 'critical_met', fields: { areas: 'unclear' } }, ['location'])
    expect(lines(post, emptyBar())).toEqual(['לא ברור: מיקום | דיזנגוף | -'])
  })

  it('the bottom tier: the kind unclear, no price with no price asked for', () => {
    const post = card(
      { apartment_kind: none, price: none },
      { tier: 'unknown', option: 'room', kind_marked: true, fields: { price: 'not_applied' } },
      ['kind', 'price'],
    )
    expect(lines(post, emptyBar())).toEqual(['לא צוין במודעה: מחיר | - | -', 'לא ברור: סוג הנכס | מוצג כ: חדר | -'])
  })

  it('the bottom tier: what must be there is not written or unclear', () => {
    const post = card(
      { price: unclear, streets: ['סנפיר'] },
      { tier: 'unknown', fields: { price: 'unclear', areas: 'unclear', entry_date: 'not_written' } },
      ['price', 'areas', 'entry_date'],
    )
    const bar = asked({ areas: [30, 31], price_max: 6000, entry_date: { ...immediateEntry(null), level: 'critical' } })
    expect(lines(post, bar)).toEqual([
      'לא צוין במודעה: תאריך כניסה | - | ביקשת מיידי',
      'לא ברור: אזור | סנפיר | ביקשת 2 אזורים; מחיר | - | ביקשת עד ₪6,000',
    ])
  })

  it('compares with the option that admitted the post', () => {
    const post = card({ rooms: says(3) }, { option: 'room', fields: { rooms: 'match', price: 'not_applied' } })
    const bar = withOption(asked({ price_max: 9000 }), 'room', { rooms: { min: 3, max: 4, level: 'preference' } })
    expect(lines(post, bar)).toEqual(['מתאים: חדרים | 3 בכל הדירה | ביקשת 3–4'])
  })
})
