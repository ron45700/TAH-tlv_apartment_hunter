// The profile page, "הפרופיל שלי", at /preferences (DECISIONS.md #564–#569; PHASE_3.md 3.7 (e)(iii)): the
// only place preferences are saved (#335). Four tabs: "כללי", then under the heading "העדפות שלי" the
// two kinds and the sublets. "כללי" shows the preferences as saved, "women only" for both kinds and the
// Telegram alerts, each saved at once, and the account's own actions; it has no save button. The three
// preference tabs edit one draft: the live count (#330 point 24) and the save stay in sight at the
// foot, and the save takes the whole draft whichever of the three is open. Leaving with unsaved changes
// asks first; moving between the tabs does not.
import { useEffect, useId, useReducer, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ApiError, api } from '../api'
import {
  OPTIONS,
  OPTION_NAMES,
  copyFromOther,
  other,
  refusalWords,
  sameBar,
  summaryRows,
  withOption,
  type Bar,
  type OptionName,
  type SearchOption,
} from '../bar'
import { MUST_HIDES, Switch } from '../components/controls'
import { AreasField, EntryField, FeaturesField, PriceField, RangeField } from '../components/fields'
import { TelegramLink } from '../components/TelegramLink'
import { useGlide } from '../components/useGlide'
import { useInstant } from '../components/useInstant'
import { ProfileSaver } from '../profileSaver'
import { navigate, returnTo, setLeaveGuard } from '../route'
import type { AreaGroup } from '../types'

interface Props {
  saved: Bar
  onSaved: (saved: Bar) => void
  groups: AreaGroup[]
  names: ReadonlyMap<number, string>
  admin: boolean
  /** Moves on when the account button is pressed: the page goes to "כללי". */
  visit: number
  onSignOut: () => void
}

type Tab = 'general' | OptionName | 'sublet'
const PREFERENCE_TABS: readonly { tab: Tab; name: string }[] = [
  { tab: 'whole_apartment', name: 'דירה שלמה' },
  { tab: 'room', name: 'חדר בשותפים' },
  { tab: 'sublet', name: 'סאבלט' },
]
const TABS = [{ tab: 'general' as Tab, name: 'כללי' }, ...PREFERENCE_TABS]
/** The kinds in the order of their tabs. */
const KINDS: readonly OptionName[] = [...OPTIONS].reverse()

type Saving = { state: 'idle' } | { state: 'saving' } | { state: 'saved' } | { state: 'failed'; words: string }

export function Profile({ saved, onSaved, groups, names, admin, visit, onSignOut }: Props) {
  const [tab, setTab] = useState<Tab>('general')
  const [saving, setSaving] = useState<Saving>({ state: 'idle' })
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const tell = useRef(onSaved)
  tell.current = onSaved
  const [saver] = useState(() => {
    const made: ProfileSaver = new ProfileSaver(api, saved, () => {
      redraw()
      if (made.saved !== told.current) tell.current((told.current = made.saved))
    })
    return made
  })
  const told = useRef(saver.saved)
  const { draft } = saver
  const dirty = !sameBar(draft, saver.saved)

  useEffect(() => {
    setLeaveGuard({
      dirty: () => !sameBar(saver.draft, saver.saved),
      text: 'השינויים בהעדפות לא יישמרו.',
      signOut: 'יש בפרופיל שינויים שלא נשמרו, והם יאבדו.',
    })
    return () => setLeaveGuard(null)
  }, [saver])
  useEffect(() => setTab('general'), [visit])

  const edit = (next: Bar) => {
    saver.edit(next)
    setSaving((current) => (current.state === 'saving' ? current : { state: 'idle' }))
  }
  const save = async () => {
    setSaving({ state: 'saving' })
    try {
      await saver.saveDraft()
      setSaving({ state: 'saved' })
    } catch (error) {
      const words =
        error instanceof ApiError && error.status === 422
          ? refusalWords(error.detail).replace('הסינון', 'ההעדפות')
          : 'לא נשמר. נסו שוב.'
      setSaving({ state: 'failed', words })
    }
  }

  const ids = useId()
  const panel = (name: Tab, children: ReactNode) => (
    <div
      role="tabpanel"
      id={`${ids}-panel-${name}`}
      aria-labelledby={`${ids}-${name}`}
      className={`profile-panel is-${name}`}
      hidden={tab !== name}
    >
      {children}
    </div>
  )
  return (
    <main className="profile">
      <ProfileTop />
      <div className="shell profile-body">
        <ProfileTabs ids={ids} tab={tab} onTab={setTab} />
        {/* always drawn: a link code on the screen, or a save on its way, outlives a look at another tab */}
        {panel(
          'general',
          <>
            <Summary saved={saver.saved} dirty={dirty} names={names} />
            <div className="profile-side">
              <WomenBox saved={saver.saved} save={(hide) => saver.saveWomenHidden(hide)} />
              <h2 className="profile-sub">הגדרות</h2>
              <TelegramLink admin={admin} />
              <section className="panel-box" aria-labelledby={`${ids}-own`}>
                <h3 id={`${ids}-own`}>אישי</h3>
                <div className="box-row is-packed">
                  <button type="button" className="barbtn is-amber" onClick={() => navigate('/password')}>
                    שינוי סיסמה
                  </button>
                  <button type="button" className="barbtn is-red" aria-haspopup="dialog" onClick={onSignOut}>
                    התנתק
                  </button>
                </div>
              </section>
            </div>
          </>,
        )}
        {KINDS.map(
          (name) =>
            tab === name && (
              <KindPanel key={name} name={name} draft={draft} onEdit={edit} groups={groups} names={names} wrap={panel} />
            ),
        )}
        {tab === 'sublet' &&
          panel(
            'sublet',
            <section className="panel-box">
              <Switch
                label="הצגת סאבלטים"
                checked={draft.include_sublets}
                onChange={(include_sublets) => edit({ ...draft, include_sublets })}
                describedBy={`${ids}-sublets`}
              />
              <p className="panel-note" id={`${ids}-sublets`}>
                סאבלטים מוצגים בחיפושים שהפעלת.
              </p>
            </section>,
          )}
      </div>
      {tab !== 'general' && <SaveFoot draft={draft} dirty={dirty} saving={saving} onSave={save} />}
    </main>
  )
}

/** The page's own title row, at the top while the page scrolls. On a phone it stands in the site's
 *  header's place (#572), so it is drawn while the profile loads, or fails to, as well. */
export function ProfileTop() {
  return (
    <div className="profile-top">
      <div className="shell">
        <button type="button" className="barbtn" onClick={() => returnTo('/')}>
          <span className="chev-back" aria-hidden="true" />
          חזרה
        </button>
        <h1>הפרופיל שלי</h1>
      </div>
    </div>
  )
}

/** The four tabs. "העדפות שלי" is a heading over the last three, on one ground with them (#564); it is
 *  read out with each of them. */
function ProfileTabs({ ids, tab, onTab }: { ids: string; tab: Tab; onTab: (tab: Tab) => void }) {
  const { row, pill } = useGlide(tab)
  const onKey = (event: KeyboardEvent) => {
    // right to left: the next tab lies to the left
    const step = event.key === 'ArrowLeft' ? 1 : event.key === 'ArrowRight' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const next = TABS[(TABS.findIndex((each) => each.tab === tab) + step + TABS.length) % TABS.length].tab
    onTab(next)
    document.getElementById(`${ids}-${next}`)?.focus()
  }
  const button = ({ tab: name, name: words }: { tab: Tab; name: string }) => (
    <button
      key={name}
      type="button"
      role="tab"
      id={`${ids}-${name}`}
      className="panel-tab"
      aria-selected={tab === name}
      aria-controls={tab === name ? `${ids}-panel-${name}` : undefined}
      aria-describedby={name === 'general' ? undefined : `${ids}-heading`}
      tabIndex={tab === name ? 0 : -1}
      data-on={tab === name}
      onClick={() => onTab(name)}
    >
      {words}
    </button>
  )
  return (
    <div className="glide panel-tabs profile-tabs" role="tablist" aria-label="הפרופיל שלי" ref={row} onKeyDown={onKey}>
      <span className="glide-pill" ref={pill} aria-hidden="true" />
      {button(TABS[0])}
      <div className="tab-group" role="presentation">
        <span className="tab-heading" id={`${ids}-heading`} aria-hidden="true">
          העדפות שלי
        </span>
        {PREFERENCE_TABS.map(button)}
      </div>
    </div>
  )
}

function Summary({ saved, dirty, names }: { saved: Bar; dirty: boolean; names: ReadonlyMap<number, string> }) {
  return (
    <section className="panel-box summary" aria-labelledby="summary-title">
      <h2 id="summary-title">סיכום ההעדפות שלי</h2>
      {KINDS.map((name) => {
        const rows = saved[name].enabled ? summaryRows(saved[name], names) : []
        return (
          <section key={name} className="summary-kind" aria-labelledby={`summary-${name}`}>
            <h3 id={`summary-${name}`}>{OPTION_NAMES[name]}</h3>
            {rows.length ? (
              <dl>
                {rows.map(({ label, value }) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p>{saved[name].enabled ? 'בלי סינון' : 'החיפוש כבוי'}</p>
            )}
          </section>
        )
      })}
      <dl className="summary-sublets">
        <div>
          <dt>סאבלטים</dt>
          <dd>{saved.include_sublets ? 'מוצגים' : 'לא מוצגים'}</dd>
        </div>
      </dl>
      {dirty && <p className="panel-note is-unsaved">יש שינויים שלא נשמרו בלשוניות ההעדפות. הסיכום מציג את מה ששמור.</p>}
    </section>
  )
}

/** One switch for both kinds, saved at once (#565). Two stored values that differ are said in words, and
 *  stay as they are until it is pressed. */
function WomenBox({ saved, save }: { saved: Bar; save: (hide: boolean) => Promise<void> }) {
  const { room, whole_apartment: whole } = saved
  const differ = room.hide_women_only !== whole.hide_women_only
  const women = useInstant(room.hide_women_only && whole.hide_women_only, save, 'לא נשמר. נסו שוב.')
  const [hiding, showing] = room.hide_women_only
    ? [OPTION_NAMES.room, OPTION_NAMES.whole_apartment]
    : [OPTION_NAMES.whole_apartment, OPTION_NAMES.room]
  return (
    <section className="panel-box" aria-labelledby="women-title">
      <h2 id="women-title">לנשים בלבד</h2>
      <Switch
        label="הסתרת מודעות לנשים בלבד"
        checked={women.on}
        onChange={women.press}
        describedBy={differ ? 'women-differ' : undefined}
      />
      {differ && (
        <p className="panel-note" id="women-differ">
          כרגע הן מוסתרות רק בחיפוש "{hiding}", ובחיפוש "{showing}" הן מוצגות. הפעלת המתג תסתיר אותן בשניהם.
        </p>
      )}
      {women.problem && (
        <p className="box-problem" role="alert">
          {women.problem}
        </p>
      )}
    </section>
  )
}

function KindPanel({
  name,
  draft,
  onEdit,
  groups,
  names,
  wrap,
}: {
  name: OptionName
  draft: Bar
  onEdit: (draft: Bar) => void
  groups: AreaGroup[]
  names: ReadonlyMap<number, string>
  wrap: (tab: Tab, children: ReactNode) => ReactNode
}) {
  const option = draft[name]
  const from = OPTION_NAMES[other(name)]
  const change = (values: Partial<SearchOption>) => onEdit(withOption(draft, name, values))
  return wrap(
    name,
    <>
      <section className="panel-box is-wide">
        <div className="box-row">
          <Switch label="החיפוש הזה פעיל" checked={option.enabled} onChange={(enabled) => change({ enabled })} />
          <button type="button" className="barbtn" onClick={() => onEdit(copyFromOther(draft, name))}>
            העתקה מ{name === 'room' ? from : 'חדר'}
          </button>
        </div>
        <p className="panel-note">
          {option.enabled
            ? `ההעתקה לוקחת את כל הערכים מ${from}, מלבד ההפעלה` +
              (name === 'room' ? ' והגודל במ״ר, שאין בחיפוש חדר.' : '. הגודל במ״ר של דירה שלמה נשאר כמו שהוא.')
            : 'החיפוש כבוי: הערכים נשמרים, אבל מודעות מהסוג הזה לא יוצגו.'}
        </p>
        <p className="panel-note">{MUST_HIDES}</p>
      </section>
      <section className="panel-box">
        <AreasField option={option} groups={groups} names={names} onChange={change} />
      </section>
      <div className="profile-side">
        <section className="panel-box">
          <PriceField option={option} onChange={change} full />
        </section>
        <section className="panel-box">
          <RangeField title="חדרים" scale="rooms" range={option.rooms} onChange={(rooms) => change({ rooms })} full />
        </section>
        <section className="panel-box">
          <RangeField
            title="קומה"
            scale="floor"
            range={option.floor}
            onChange={(floor) => change({ floor })}
            hint="-1 מרתף, 0 קרקע"
            full
          />
        </section>
        {name === 'whole_apartment' && (
          <section className="panel-box">
            <RangeField
              title="גודל (מ״ר)"
              scale="size"
              range={option.size_sqm}
              onChange={(size_sqm) => change({ size_sqm })}
              full
            />
          </section>
        )}
        <section className="panel-box">
          <EntryField entry={option.entry_date} onChange={(entry_date) => change({ entry_date })} />
        </section>
        <section className="panel-box">
          <FeaturesField option={option} onChange={change} tiles />
        </section>
      </div>
    </>,
  )
}

/** The live count of the draft, a moment after the last change, and the save. */
function SaveFoot({
  draft,
  dirty,
  saving,
  onSave,
}: {
  draft: Bar
  dirty: boolean
  saving: Saving
  onSave: () => void
}) {
  const [count, setCount] = useState<number | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      api
        .cards(draft, 0, controller.signal) // the count alone (#378)
        .then((list) => {
          setCount(list.count)
          setProblem(null)
        })
        .catch((error) => {
          if (error instanceof DOMException) return
          setCount(null)
          setProblem(
            error instanceof ApiError && error.status === 422 ? refusalWords(error.detail) : 'הספירה לא נטענה.',
          )
        })
    }, 350)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [draft])
  return (
    <div className="profile-foot">
      <div className="shell">
        <p className="livecount" aria-live="polite">
          {problem ?? (count === null ? 'סופר מודעות…' : `עם ההעדפות האלה: ${count} מודעות`)}
        </p>
        <p className={saving.state === 'failed' ? 'savestate is-failed' : 'savestate'} role="status">
          {saving.state === 'saved' && !dirty && 'ההעדפות נשמרו.'}
          {saving.state === 'failed' && saving.words}
          {saving.state === 'idle' && dirty && 'יש שינויים שלא נשמרו.'}
        </p>
        <button type="button" className="mainbtn" disabled={!dirty || saving.state === 'saving'} onClick={onSave}>
          {saving.state === 'saving' ? 'שומר…' : 'שמירת ההעדפות'}
        </button>
      </div>
    </div>
  )
}
