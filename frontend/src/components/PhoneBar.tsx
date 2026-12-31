// The bar on a phone (DECISIONS #554–#558): one row of three equal parts, "סוג חיפוש", "סינון (N)" and
// "סדר לפי". The first slides the three kind switches in over the other two; the other two each open a
// panel downward from under the bar, which stays in sight and does not move. The filter panel holds the
// bar's values in four tabs; the count and what is in force are on a line above the cards (`ListLine`).
// Everything the bar holds and does is `bar.ts`'s and App's: this only lays it out.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { enterBack, leaveBack } from '../backEntry'
import { OPTIONS, OPTION_NAMES, barHeldCount, withOption, type OptionName, type SearchOption } from '../bar'
import { listLine, type ListState } from '../listLine'
import { DEFAULT_SORT, SORTS, SORT_WORDS } from '../sort'
import { Switch } from './controls'
import { AreasField, MoreFields, PriceField, RangeField } from './fields'
import { NO_KIND, type BarProps } from './FilterBar'
import { useGlide } from './useGlide'
import { usePresence } from './usePresence'

type Panel = 'filter' | 'sort'
const FILTER_MS = 360 // as `.bardrop` in phonebar.css
const SORT_MS = 320

export function PhoneBar(props: BarProps) {
  const { bar, sort, onSort, viewed, onPanel } = props
  const [types, setTypes] = useState(false)
  const [panel, setPanel] = useState<Panel | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const typesButton = useRef<HTMLButtonElement>(null)
  const filterButton = useRef<HTMLButtonElement>(null)
  const sortButton = useRef<HTMLButtonElement>(null)
  const ids = useId()
  const owner = useRef({}).current
  const now = useRef<Panel | null>(null)

  const show = useCallback(
    (next: Panel | null) => {
      const was = now.current
      if (was === next) return
      now.current = next
      setPanel(next)
      if (next && !was) {
        enterBack(owner, () => show(null)) // the phone's Back closes the panel
        onPanel(true)
      }
      if (!next && was) {
        leaveBack(owner)
        const opener = was === 'filter' ? filterButton : sortButton
        opener.current?.focus({ preventScroll: true })
        onPanel(false)
      }
    },
    [owner, onPanel],
  )
  // the bar goes while a panel is open (the phone turned to a tablet's width): no entry stays behind
  useEffect(
    () => () => {
      if (leaveBack(owner)) onPanel(false)
    },
    [owner, onPanel],
  )

  const filter = usePresence<HTMLDivElement>(panel === 'filter', FILTER_MS)
  const order = usePresence<HTMLDivElement>(panel === 'sort', SORT_MS)
  const drawn = filter.drawn || order.drawn
  useStillPage(root, panel !== null, drawn)

  useEffect(() => {
    if (!panel && !types) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (panel) show(null)
      else {
        setTypes(false)
        typesButton.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [panel, types, show])

  const press = (which: Panel) => show(now.current === which ? null : which)
  const held = barHeldCount(bar)
  const only = viewed?.on === true
  const chosen = sort !== DEFAULT_SORT
  return (
    <div className={drawn ? 'filterbar is-phone is-over' : 'filterbar is-phone'} ref={root}>
      {panel && <div className="bar-cover" onClick={() => show(null)} aria-hidden="true" />}
      <div className="shell">
        <div className={types ? 'barrow is-types' : 'barrow'}>
          <button
            ref={typesButton}
            type="button"
            className="bartab bartab-types"
            aria-expanded={types}
            aria-controls={`${ids}-types`}
            onClick={() => {
              show(null)
              setTypes((open) => !open)
            }}
          >
            <span>סוג חיפוש</span>
            <span className="tri" aria-hidden="true" />
          </button>
          <button
            ref={filterButton}
            type="button"
            className="bartab"
            aria-expanded={panel === 'filter'}
            aria-haspopup="dialog"
            inert={types}
            onClick={() => press('filter')}
          >
            <span>{held ? `סינון (${held})` : 'סינון'}</span>
            <span className="tri is-down" aria-hidden="true" />
          </button>
          <button
            ref={sortButton}
            type="button"
            className={`bartab${chosen ? ' is-marked' : ''}${only ? ' is-gone' : ''}`}
            aria-expanded={panel === 'sort'}
            aria-haspopup="dialog"
            aria-label={`סדר לפי: ${SORT_WORDS[sort]}`}
            inert={types || only}
            onClick={() => press('sort')}
          >
            <span>סדר לפי</span>
            <span className="tri is-down" aria-hidden="true" />
          </button>
          <div className="bartypes" id={`${ids}-types`} role="group" aria-label="סוג חיפוש" inert={!types}>
            <KindSwitches {...props} />
          </div>
        </div>
      </div>

      {filter.drawn && (
        <Drop box={filter.box} shown={filter.shown} label="סינון">
          <FilterPanel {...props} onClose={() => show(null)} />
        </Drop>
      )}
      {order.drawn && (
        <Drop box={order.box} shown={order.shown} label="סדר לפי" sort onOutside={() => show(null)}>
          <div className="sortlist">
            {SORTS.map((option) => (
              <button
                key={option}
                type="button"
                className="sortrow"
                aria-pressed={option === sort}
                data-first={option === sort ? true : undefined}
                onClick={() => {
                  if (option !== sort) onSort(option)
                  show(null)
                }}
              >
                {SORT_WORDS[option]}
              </button>
            ))}
          </div>
        </Drop>
      )}
    </div>
  )
}

/** In the strip a name takes two lines at most and its switch is exactly as wide as they are, so the
 *  three stand at equal gaps (#562): the space that must not break is a hard one. */
const STRIP_NAMES: Record<OptionName, string> = { ...OPTION_NAMES, room: 'חדר\u00a0בדירת שותפים' }

/** The three kind switches: in the bar's strip as on a computer, in "כללי" in the order of its tabs. */
function KindSwitches({ bar, onChange, inPanel = false }: BarProps & { inPanel?: boolean }) {
  return (
    <>
      {(inPanel ? [...OPTIONS].reverse() : OPTIONS).map((name) => (
        <Switch
          key={name}
          label={inPanel ? OPTION_NAMES[name] : STRIP_NAMES[name]}
          checked={bar[name].enabled}
          onChange={(enabled) => onChange(withOption(bar, name, { enabled }))}
        />
      ))}
      <SubletSwitch bar={bar} onChange={onChange} label={inPanel ? 'סאבלט' : 'גם סאבלט'} />
    </>
  )
}

function SubletSwitch({ bar, onChange, label }: Pick<BarProps, 'bar' | 'onChange'> & { label: string }) {
  const note = useId()
  const noKind = !bar.room.enabled && !bar.whole_apartment.enabled
  return (
    <>
      <Switch
        label={label}
        checked={bar.include_sublets}
        disabled={noKind}
        describedBy={noKind ? note : undefined}
        onChange={(include_sublets) => onChange({ ...bar, include_sublets })}
      />
      {noKind && (
        <p className="bar-note" id={note}>
          {NO_KIND}
        </p>
      )}
    </>
  )
}

/** The page under an open panel: it does not scroll, and keeps its height, so a list that gets shorter
 *  does not pull the bar down. The panel reaches from the bar to the foot of the screen. */
function useStillPage(root: React.RefObject<HTMLDivElement | null>, open: boolean, drawn: boolean) {
  useLayoutEffect(() => {
    if (!open) return
    document.body.classList.add('locked')
    return () => document.body.classList.remove('locked')
  }, [open])
  useLayoutEffect(() => {
    if (!drawn) return
    const page = document.documentElement.style
    page.setProperty('--bar-hold', `${window.scrollY + window.innerHeight}px`)
    const measure = () => {
      const bottom = root.current?.getBoundingClientRect().bottom ?? 0
      root.current?.style.setProperty('--bar-bottom', `${bottom}px`)
    }
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, { passive: true })
    return () => {
      page.removeProperty('--bar-hold')
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure)
    }
  }, [root, drawn])
}

/** A panel under the bar. The focus starts on its `data-first` control and stays inside. */
function Drop({
  box,
  shown,
  label,
  sort = false,
  onOutside,
  children,
}: {
  box: React.RefObject<HTMLDivElement | null>
  shown: boolean
  label: string
  sort?: boolean
  onOutside?: () => void
  children: ReactNode
}) {
  useEffect(() => {
    if (shown) box.current?.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true })
  }, [box, shown])
  const keepInside = (event: KeyboardEvent) => {
    if (event.key !== 'Tab' || !box.current) return
    const controls = [
      ...box.current.querySelectorAll<HTMLElement>('button, input, summary, a[href], [tabindex="0"]'),
    ].filter((el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.checkVisibility())
    const [first, last] = [controls[0], controls[controls.length - 1]]
    const at = document.activeElement
    if (event.shiftKey ? at !== first : at !== last) return
    event.preventDefault()
    ;(event.shiftKey ? last : first)?.focus()
  }
  return (
    <div
      className={`bardrop${sort ? ' is-sort' : ''}${shown ? ' is-open' : ''}`}
      ref={box}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      inert={!shown}
      onKeyDown={keepInside}
      onClick={(event) => event.target === event.currentTarget && onOutside?.()}
    >
      <div className="bardrop-in">{children}</div>
    </div>
  )
}

type Tab = 'general' | OptionName | 'sublet'
const TABS: readonly { tab: Tab; name: string }[] = [
  { tab: 'general', name: 'כללי' },
  { tab: 'whole_apartment', name: 'דירה שלמה' },
  { tab: 'room', name: 'חדר בשותפים' },
  { tab: 'sublet', name: 'סאבלט' },
]

function FilterPanel(props: BarProps & { onClose: () => void }) {
  const { bar, onChange, standing, onReset, count, error, groups, names, viewed, hidden, showAll, onClose } = props
  const [tab, setTab] = useState<Tab>('general')
  const { row, pill } = useGlide(tab)
  const body = useRef<HTMLDivElement>(null)
  const ids = useId()
  const choose = (next: Tab) => {
    setTab(next)
    if (body.current) body.current.scrollTop = 0
  }
  const onKey = (event: KeyboardEvent) => {
    // right to left: the next tab lies to the left
    const step = event.key === 'ArrowLeft' ? 1 : event.key === 'ArrowRight' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const at = TABS.findIndex((each) => each.tab === tab)
    const next = TABS[(at + step + TABS.length) % TABS.length].tab
    choose(next)
    document.getElementById(`${ids}-${next}`)?.focus()
  }
  return (
    <>
      <div className="panel-body" ref={body}>
        <div className="glide panel-tabs" role="tablist" aria-label="סינון" ref={row} onKeyDown={onKey}>
          <span className="glide-pill" ref={pill} aria-hidden="true" />
          {TABS.map((each) => (
            <button
              key={each.tab}
              type="button"
              role="tab"
              id={`${ids}-${each.tab}`}
              className="panel-tab"
              aria-selected={tab === each.tab}
              aria-controls={`${ids}-panel`}
              tabIndex={tab === each.tab ? 0 : -1}
              data-on={tab === each.tab}
              data-first={tab === each.tab ? true : undefined}
              onClick={() => choose(each.tab)}
            >
              {each.name}
            </button>
          ))}
        </div>
        {(viewed || hidden) && (
          <div className="panel-box panel-list">
            {viewed && <Switch label="רק נצפו" checked={viewed.on} onChange={viewed.onChange} />}
            {hidden && <Switch label="הצגת מוסתרים" checked={hidden.show} onChange={hidden.onShow} />}
          </div>
        )}
        <div role="tabpanel" id={`${ids}-panel`} aria-labelledby={`${ids}-${tab}`}>
          {tab === 'general' && (
            <>
              <section className="panel-box panel-lines">
                <h2>מה להציג</h2>
                <KindSwitches {...props} inPanel />
              </section>
              {showAll && (
                <section className="panel-box">
                  <Switch
                    label="הצגת הכל, בלי ההעדפות"
                    checked={showAll.on}
                    describedBy={`${ids}-all`}
                    onChange={showAll.onChange}
                  />
                  <p className="panel-note" id={`${ids}-all`}>
                    מציג את כל המודעות, כולל סאבלטים.
                    <br />
                    מודעות לנשים בלבד מוצגות רק לפי מה שהגדרת בפרופיל שלך.
                  </p>
                </section>
              )}
              {standing === 'changed' && (
                <section className="panel-box panel-reset">
                  <p className="panel-note">הסינון הזה זמני, ושונה מההעדפות השמורות.</p>
                  <button type="button" className="barbtn is-reset" onClick={onReset}>
                    ההעדפות שלי
                  </button>
                </section>
              )}
            </>
          )}
          {tab === 'sublet' && (
            <section className="panel-box">
              <SubletSwitch bar={bar} onChange={onChange} label="הצגת סאבלטים" />
            </section>
          )}
          {OPTIONS.filter((name) => name === tab).map((name) => {
            const option = bar[name]
            const change = (values: Partial<SearchOption>) => onChange(withOption(bar, name, values))
            const chosen = option.areas.length
            if (!option.enabled) {
              return (
                <p key={name} className="panel-box panel-off">
                  החיפוש "{OPTION_NAMES[name]}" כבוי. הערכים שלו נשמרים ויחזרו כשתפעילו אותו בלשונית "כללי".
                </p>
              )
            }
            return (
              <div key={name}>
                <details className="panel-box sheet-areas">
                  <summary>{chosen ? `אזורים: ${chosen} נבחרו` : 'אזורים: כל האזורים'}</summary>
                  <AreasField option={option} groups={groups} names={names} onChange={change} />
                </details>
                <section className="panel-box panel-fields">
                  <PriceField option={option} onChange={change} />
                  <RangeField title="חדרים" scale="rooms" range={option.rooms} onChange={(rooms) => change({ rooms })} />
                  <MoreFields name={name} option={option} onChange={change} />
                </section>
              </div>
            )
          })}
        </div>
      </div>
      <div className="panel-foot">
        {error && (
          <p className="bar-error" role="alert">
            {error}
          </p>
        )}
        <button type="button" className="mainbtn" onClick={onClose}>
          {count === null ? 'טוען…' : `הצגת ${count} מודעות`}
        </button>
      </div>
    </>
  )
}

/** Above the cards, scrolling away with them (#558). */
export function ListLine({ error, onReset, ...state }: ListState & { error: string | null; onReset: () => void }) {
  return (
    <>
      <div className="listline">
        <p aria-live="polite">{listLine(state)}</p>
        {state.standing === 'changed' && (
          <button type="button" className="barbtn is-reset" onClick={onReset}>
            ההעדפות שלי
          </button>
        )}
      </div>
      {error && (
        <p className="bar-error" role="alert">
          {error}
        </p>
      )}
    </>
  )
}
