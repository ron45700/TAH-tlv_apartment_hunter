import { describe, expect, it } from 'vitest'
import { listLine, type ListState } from './listLine'

const base: ListState = { count: 89, standing: 'saved', viewedOnly: false, sort: 'newest' }

describe('the line above the cards (#558)', () => {
  it('says the count, then what is in force', () => {
    expect(listLine(base)).toBe('89 מודעות · לפי ההעדפות השמורות')
    expect(listLine({ ...base, standing: 'changed' })).toBe('89 מודעות · סינון זמני')
    expect(listLine({ ...base, standing: 'guest' })).toBe('89 מודעות')
    expect(listLine({ ...base, count: null })).toBe('טוען מודעות… · לפי ההעדפות השמורות')
  })

  it('names the order only when it is not the default', () => {
    expect(listLine({ ...base, sort: 'price_asc' })).toBe('89 מודעות · לפי ההעדפות השמורות · מחיר: מהנמוך לגבוה')
  })

  it('says hidden cards are shown, or how many are not; nothing for none', () => {
    expect(listLine({ ...base, hidden: { count: 3, show: false } })).toBe('89 מודעות · לפי ההעדפות השמורות · 3 מוסתרות')
    expect(listLine({ ...base, hidden: { count: 3, show: true } })).toBe('89 מודעות · לפי ההעדפות השמורות · כולל מוסתרות')
    expect(listLine({ ...base, hidden: { count: 0, show: false } })).toBe('89 מודעות · לפי ההעדפות השמורות')
  })

  it('"רק נצפו" has its own order and no hidden cards, so neither is named', () => {
    expect(listLine({ ...base, viewedOnly: true, sort: 'price_asc', hidden: { count: 3, show: true } })).toBe(
      '89 מודעות · לפי ההעדפות השמורות · רק נצפו',
    )
  })
})
