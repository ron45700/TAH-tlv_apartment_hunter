// The list's chosen order and "רק נצפו" (DECISIONS.md #543, #544): the tab's two choices, kept in
// `sessionStorage` like "הצגת מוסתרים", never saved in the profile and never part of the bar. Pure but
// for the storage; the server's order is `policy/order.py`, repeated for a card's settling in
// `paging.ts`.
export const SORTS = ['newest', 'price_asc', 'price_desc', 'size_asc', 'size_desc'] as const
export type Sort = (typeof SORTS)[number]

export const DEFAULT_SORT: Sort = 'newest'

/** The control's options in words. */
export const SORT_WORDS: Record<Sort, string> = {
  newest: 'החדש ביותר',
  price_asc: 'מחיר: מהנמוך לגבוה',
  price_desc: 'מחיר: מהגבוה לנמוך',
  size_asc: 'גודל: מהקטן לגדול',
  size_desc: 'גודל: מהגדול לקטן',
}

export const SORT_KEY = 'tlv.sort'
export const VIEWED_ONLY_KEY = 'tlv.viewedOnly'

export function isSort(value: unknown): value is Sort {
  return typeof value === 'string' && (SORTS as readonly string[]).includes(value)
}

export function storedSort(): Sort {
  try {
    const kept = sessionStorage.getItem(SORT_KEY)
    return isSort(kept) ? kept : DEFAULT_SORT
  } catch {
    return DEFAULT_SORT
  }
}

export function storedViewedOnly(): boolean {
  try {
    return sessionStorage.getItem(VIEWED_ONLY_KEY) === '1'
  } catch {
    return false
  }
}

export function keepSort(sort: Sort): void {
  try {
    sessionStorage.setItem(SORT_KEY, sort)
  } catch {
    // the tab's memory only
  }
}

export function keepViewedOnly(on: boolean): void {
  try {
    sessionStorage.setItem(VIEWED_ONLY_KEY, on ? '1' : '0')
  } catch {
    // the tab's memory only
  }
}

/** Signing in or out clears both (#545). */
export function forgetListChoices(): void {
  try {
    sessionStorage.removeItem(SORT_KEY)
    sessionStorage.removeItem(VIEWED_ONLY_KEY)
  } catch {
    // nothing kept
  }
}
