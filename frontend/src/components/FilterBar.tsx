// The filter bar, as redesigned in round 9 (PHASE_3.md 3.7 (e)(ii); #329, #333–#336, #317): sticky
// under the header. Row 1: the two kinds and the profile's one sublet switch, disabled with its line
// when both kinds are off; then the status line, the count and where the bar stands, in words, with
// "ההעדפות שלי" to reset it when it differs from the saved preferences (#335). One values row per
// kind that is on, labelled with the kind's name: areas, price, rooms and "עוד", each a pill that
// fills with its value in words. No save in the bar (#335). Hiding (#465, #468, point 15): on the saved
// preferences, for a signed-in user, the status line carries "הצגת מוסתרים" and, with it off, "· M
// מוסתרות"; the switch is the tab's, never saved, and absent in a temporary filter, where it would
// change nothing. The list's two other tab-only choices (#543, #544), beside it: "סדר לפי" (for
// everyone) and, for a signed-in user, "רק נצפו", which takes the sort and "הצגת מוסתרים" away while it
// is on. On a phone the bar is `PhoneBar.tsx` (#554).
import { useId, useState, type ReactNode } from 'react'
import {
  OPTIONS,
  OPTION_NAMES,
  areasWords,
  moreCount,
  priceWords,
  roomsWords,
  withOption,
  type Bar,
  type BarStanding,
  type OptionName,
  type SearchOption,
} from '../bar'
import { DEFAULT_SORT, SORTS, SORT_WORDS, type Sort } from '../sort'
import type { AreaGroup } from '../types'
import { Popover, Switch } from './controls'
import { AreasField, MoreFields, PriceField, RangeField } from './fields'
import { PhoneBar } from './PhoneBar'

export const NO_KIND = 'בחרו חדר או דירה שלמה כדי לראות סאבלטים'

export interface BarProps {
  bar: Bar
  onChange: (bar: Bar) => void
  standing: BarStanding
  onReset: () => void
  count: number | null
  error: string | null
  groups: AreaGroup[]
  names: ReadonlyMap<number, string>
  phone: boolean
  /** On the saved preferences only (the server's word): how many cards are hidden, the switch. */
  hidden?: { count: number; show: boolean; onShow: (show: boolean) => void }
  /** The chosen order inside a tier (#543). */
  sort: Sort
  onSort: (sort: Sort) => void
  /** "רק נצפו" (#544): a signed-in user's only; absent for a guest. */
  viewed?: { on: boolean; onChange: (on: boolean) => void }
  /** "הצגת הכל, בלי ההעדפות" (#557): a signed-in user's only; on a phone only. */
  showAll?: { on: boolean; onChange: (on: boolean) => void }
  /** A phone's panel opened or closed over the list. */
  onPanel: (open: boolean) => void
}
type Props = BarProps

export function FilterBar(props: Props) {
  return props.phone ? <PhoneBar {...props} /> : <WideBar {...props} />
}

function WideBar(props: Props) {
  const { bar, onChange } = props
  const noKind = !bar.room.enabled && !bar.whole_apartment.enabled
  const kinds = (
    <div className="kinds">
      {OPTIONS.map((name) => (
        <Switch
          key={name}
          label={OPTION_NAMES[name]}
          checked={bar[name].enabled}
          onChange={(enabled) => onChange(withOption(bar, name, { enabled }))}
        />
      ))}
      <Switch
        label="גם סאבלט"
        checked={bar.include_sublets}
        disabled={noKind}
        describedBy={noKind ? 'no-kind-line' : undefined}
        onChange={(include_sublets) => onChange({ ...bar, include_sublets })}
      />
    </div>
  )
  const noKindLine = noKind && (
    <p className="bar-note" id="no-kind-line">
      {NO_KIND}
    </p>
  )
  const error = props.error && (
    <p className="bar-error" role="alert">
      {props.error}
    </p>
  )

  return (
    <div className="filterbar">
      <div className="shell">
        <div className="bar-row">
          {kinds}
          <Status {...props} />
        </div>
        {noKindLine}
        {OPTIONS.filter((name) => bar[name].enabled).map((name) => (
          <ValuesRow key={name} name={name} {...props} />
        ))}
        {error}
      </div>
    </div>
  )
}

function Status(props: Props) {
  const { standing, count, onReset, hidden } = props
  return (
    <div className="bar-status">
      <span aria-live="polite">
        <strong>{count === null ? 'טוען מודעות…' : `${count} מודעות`}</strong>
        {standing === 'saved' && ' · לפי ההעדפות השמורות'}
        {hidden && !hidden.show && hidden.count > 0 && ` · ${hidden.count} מוסתרות`}
        {standing === 'changed' && ' · סינון זמני, שונה מההעדפות שלך'}
      </span>
      {standing === 'changed' && (
        <button type="button" className="barbtn is-reset" onClick={onReset}>
          ההעדפות שלי
        </button>
      )}
      <ListControls {...props} />
    </div>
  )
}

/** "רק נצפו", "סדר לפי" and "הצגת מוסתרים", in that order from the right: the sort sits immediately
 *  to the right of "הצגת מוסתרים". With "רק נצפו" on, the order is fixed and hidden cards are never
 *  shown, so the other two are not offered (their choices are kept). */
function ListControls({ sort, onSort, viewed, hidden }: Props) {
  const only = viewed?.on === true
  return (
    <>
      {viewed && <Switch label="רק נצפו" checked={viewed.on} onChange={viewed.onChange} />}
      {!only && <SortControl sort={sort} onSort={onSort} />}
      {hidden && <Switch label="הצגת מוסתרים" checked={hidden.show} onChange={hidden.onShow} />}
    </>
  )
}

/** "סדר לפי": a pill with a small panel of five options; off the default it says the chosen order
 *  in words. */
function SortControl({ sort, onSort }: { sort: Sort; onSort: (sort: Sort) => void }) {
  const [open, setOpen] = useState(false)
  const name = useId()
  const chosen = sort !== DEFAULT_SORT
  return (
    <div className="bchip-wrap sortctl">
      <button
        type="button"
        className={chosen ? 'bchip is-held' : 'bchip'}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`סדר לפי: ${SORT_WORDS[sort]}`}
        onClick={() => setOpen((value) => !value)}
      >
        {chosen ? SORT_WORDS[sort] : 'סדר לפי'}
      </button>
      {open && (
        <Popover label="סדר לפי" onClose={() => setOpen(false)}>
          <div className="sortopts" role="radiogroup" aria-label="סדר לפי">
            {SORTS.map((option) => (
              <label key={option} className={option === sort ? 'sortopt is-on' : 'sortopt'}>
                <input
                  type="radio"
                  name={name}
                  checked={option === sort}
                  onChange={() => {
                    onSort(option)
                    setOpen(false)
                  }}
                />
                {SORT_WORDS[option]}
              </label>
            ))}
          </div>
        </Popover>
      )}
    </div>
  )
}

type Control = 'areas' | 'price' | 'rooms' | 'more'

function ValuesRow({ name, bar, onChange, groups, names }: Props & { name: OptionName }) {
  const [open, setOpen] = useState<Control | null>(null)
  const option = bar[name]
  const change = (values: Partial<SearchOption>) => onChange(withOption(bar, name, values))
  const more = moreCount(option)
  const toggle = (control: Control) => setOpen((current) => (current === control ? null : control))
  const close = () => setOpen(null)
  const label = (control: string) => `${control}, ${OPTION_NAMES[name]}`
  return (
    <div className="values" role="group" aria-label={OPTION_NAMES[name]}>
      <span className="values-name">{OPTION_NAMES[name]}:</span>
      <ValueChip
        label="אזורים"
        words={areasWords(option.areas, names)}
        open={open === 'areas'}
        onToggle={() => toggle('areas')}
        onClear={() => change({ areas: [] })}
      >
        <Popover label={label('אזורים')} onClose={close} wide>
          <AreasField option={option} groups={groups} names={names} onChange={change} />
        </Popover>
      </ValueChip>
      <ValueChip
        label="מחיר"
        words={priceWords(option)}
        open={open === 'price'}
        onToggle={() => toggle('price')}
        onClear={() => change({ price_min: null, price_max: null })}
      >
        <Popover label={label('מחיר')} onClose={close}>
          <PriceField option={option} onChange={change} />
        </Popover>
      </ValueChip>
      <ValueChip
        label="חדרים"
        words={roomsWords(option.rooms)}
        open={open === 'rooms'}
        onToggle={() => toggle('rooms')}
        onClear={() => change({ rooms: null })}
      >
        <Popover label={label('חדרים')} onClose={close}>
          <RangeField title="חדרים" scale="rooms" range={option.rooms} onChange={(rooms) => change({ rooms })} />
        </Popover>
      </ValueChip>
      <ValueChip label="עוד" words={more ? `עוד (${more})` : null} open={open === 'more'} onToggle={() => toggle('more')}>
        <Popover label={label('עוד')} onClose={close} wide>
          <div className="more-grid">
            <MoreFields name={name} option={option} onChange={change} />
          </div>
        </Popover>
      </ValueChip>
    </div>
  )
}

function ValueChip({
  label,
  words,
  open,
  onToggle,
  onClear,
  children,
}: {
  label: string
  words: string | null
  open: boolean
  onToggle: () => void
  onClear?: () => void
  children: ReactNode
}) {
  return (
    <div className="bchip-wrap">
      <button
        type="button"
        className={words ? 'bchip is-held' : 'bchip'}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={onToggle}
      >
        {words ?? label}
      </button>
      {words && onClear && (
        <button type="button" className="bchip-clear" onClick={onClear} aria-label={`ניקוי: ${words}`}>
          נקה
        </button>
      )}
      {open && children}
    </div>
  )
}
