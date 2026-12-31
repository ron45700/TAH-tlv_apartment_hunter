// Telegram on the profile page (PHASE_4.md 4.4, point 5 A; DECISIONS.md #453, #565, #571). Not linked: the
// page asks the server for a one-time code and shows it once, as a link that opens the bot with the
// code (t.me), and by itself to type to the bot. The code is valid for 15 minutes; while it is shown
// the page asks every few seconds whether the bot has linked the account. Linked: "התראות פעילות" mutes
// the post alerts and keeps the link; unlinking asks first. The link is a plain navigation the user
// makes: the page itself fetches nothing but the site.
import { useEffect, useState } from 'react'
import { ApiError, api } from '../api'
import { israelTime } from '../format'
import type { TelegramCode, TelegramState } from '../types'
import { ConfirmWindow } from './actions'
import { Switch } from './controls'
import { useInstant } from './useInstant'

const POLL_MS = 4000

type View =
  | { state: 'loading' }
  | { state: 'failed' }
  | { state: 'linked'; since: string; alerts: boolean }
  | { state: 'unlinked' }
  | { state: 'code'; code: TelegramCode }

function viewOf(found: TelegramState): View {
  return found.linked && found.linked_at
    ? { state: 'linked', since: found.linked_at, alerts: found.alerts_on }
    : { state: 'unlinked' }
}

export function TelegramLink({ admin }: { admin: boolean }) {
  const [view, setView] = useState<View>({ state: 'loading' })
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const alerts = useInstant(
    view.state === 'linked' && view.alerts,
    async (on) => {
      try {
        setView(viewOf(await api.telegramAlerts(on)))
      } catch (error) {
        if (!(error instanceof ApiError && error.refusal === 'not_linked')) throw error
        setView({ state: 'unlinked' }) // unlinked meanwhile, by /stop or on another device
        setProblem('החשבון כבר לא מקושר לטלגרם.')
      }
    },
    'לא נשמר. נסו שוב.',
  )

  useEffect(() => {
    api
      .telegram()
      .then((found) => setView(viewOf(found)))
      .catch(() => setView({ state: 'failed' }))
  }, [])

  // While a code is shown: has the bot linked the account yet? Stops when the code expires.
  useEffect(() => {
    if (view.state !== 'code') return
    const expires = new Date(view.code.expires_at).getTime()
    const timer = window.setInterval(() => {
      if (Date.now() > expires) {
        window.clearInterval(timer)
        setView({ state: 'unlinked' })
        setProblem('הקוד פג. צרו קוד חדש.')
        return
      }
      api
        .telegram()
        .then((found) => {
          if (found.linked) setView(viewOf(found))
        })
        .catch(() => undefined)
    }, POLL_MS)
    return () => window.clearInterval(timer)
  }, [view])

  const makeCode = async () => {
    setBusy(true)
    setProblem(null)
    try {
      setView({ state: 'code', code: await api.telegramLink() })
    } catch (error) {
      setProblem(error instanceof ApiError && error.status === 401 ? 'יש להתחבר מחדש.' : 'הקוד לא נוצר. נסו שוב.')
    } finally {
      setBusy(false)
    }
  }

  const unlink = async () => {
    setAsking(false)
    setBusy(true)
    setProblem(null)
    try {
      setView(viewOf(await api.telegramUnlink()))
    } catch {
      setProblem('הקישור לא בוטל. נסו שוב.')
    } finally {
      setBusy(false)
    }
  }

  const said = problem ?? alerts.problem
  return (
    <section className="panel-box telegram" aria-labelledby="telegram-title">
      <h3 id="telegram-title">טלגרם</h3>
      {(view.state === 'linked' || view.state === 'unlinked' || view.state === 'code') && (
        <p className="panel-note tg-about">
          מקבלים הודעה מהבוט בטלגרם על כל מודעה חדשה שמתאימה להעדפות שלך.
          <br />
          {view.state === 'linked'
            ? 'אפשר להשתיק את ההתראות בכל רגע ולהישאר מחובר.'
            : 'אחרי הקישור אפשר להשתיק את ההתראות בכל רגע.'}
        </p>
      )}
      {view.state === 'loading' && <p className="panel-note">טוען…</p>}
      {view.state === 'failed' && <p className="panel-note">מצב הקישור לא נטען.</p>}
      {view.state === 'linked' && (
        <>
          <div className="box-row">
            <Switch label="התראות פעילות" checked={alerts.on} onChange={alerts.press} describedBy="telegram-line" />
            <button type="button" className="barbtn" disabled={busy} onClick={() => setAsking(true)}>
              התנתקות
            </button>
          </div>
          <p className="panel-note" id="telegram-line">
            {alerts.on
              ? `מקושר מאז ${israelTime(view.since)}.`
              : 'ההתראות מושתקות והקישור נשמר. מודעות שנכנסות בזמן ההשתקה לא יישלחו גם אחרי שתפעילו שוב.' +
                (admin ? ' הסיכום היומי והתראות התקלה ממשיכים להגיע.' : '')}
          </p>
        </>
      )}
      {view.state === 'unlinked' && (
        <button type="button" className="mainbtn" disabled={busy} onClick={makeCode}>
          קישור לטלגרם
        </button>
      )}
      {view.state === 'code' && (
        <>
          <a className="mainbtn tg-open" href={view.code.link} target="_blank" rel="noopener noreferrer">
            פתיחת הבוט בטלגרם
          </a>
          <p className="panel-note">בטלגרם לוחצים "התחל" (Start). אפשר גם לשלוח לבוט את הקוד:</p>
          <p className="tg-code" dir="ltr">
            <code>{view.code.code}</code>
          </p>
          <p className="panel-note" role="status">
            הקוד בתוקף 15 דקות. הדף יתעדכן כשהקישור יושלם.
          </p>
        </>
      )}
      {said && (
        <p className="box-problem" role="alert">
          {said}
        </p>
      )}
      {asking && (
        <ConfirmWindow
          title="להתנתק מטלגרם?"
          text="התראות לא יגיעו עד שתקשרו את החשבון שוב."
          action="התנתקות"
          onConfirm={unlink}
          onCancel={() => setAsking(false)}
        />
      )}
    </section>
  )
}
