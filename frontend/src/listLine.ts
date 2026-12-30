// The line above the cards on a phone (DECISIONS #558): how many posts, then what is in force, in words.
// Pure; `components/PhoneBar.tsx` draws it.
import type { BarStanding } from './bar'
import { DEFAULT_SORT, SORT_WORDS, type Sort } from './sort'

export interface ListState {
  /** Null while the first list is on its way. */
  count: number | null
  standing: BarStanding
  viewedOnly: boolean
  sort: Sort
  /** Only where hiding is in force (#465): the count, and whether they are shown. */
  hidden?: { count: number; show: boolean }
}

export function listLine({ count, standing, viewedOnly, sort, hidden }: ListState): string {
  const parts = [count === null ? 'טוען מודעות…' : `${count} מודעות`]
  if (standing === 'saved') parts.push('לפי ההעדפות השמורות')
  if (standing === 'changed') parts.push('סינון זמני')
  if (viewedOnly) parts.push('רק נצפו') // its order is fixed and it holds no hidden card (#544)
  else {
    if (sort !== DEFAULT_SORT) parts.push(SORT_WORDS[sort])
    if (hidden?.show) parts.push('כולל מוסתרות')
    else if (hidden && hidden.count > 0) parts.push(`${hidden.count} מוסתרות`)
  }
  return parts.join(' · ')
}
