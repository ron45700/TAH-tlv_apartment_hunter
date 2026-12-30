// A signed-in user's actions on a post (PHASE_3.md 3.7 (c) rows 31–33, (i); build step 6): the one
// report window of both kinds, "המודעה משקרת" (#300) and "סיווג שגוי" (#254, #277: the fields as
// Hebrew labels, a note of up to 500 characters), opened by "דיווח" everywhere (#551); the phone's
// row of actions in the opened post's top bar (#550); and the notice that says, in words, what a
// write did (#330 point 21). Colour plus words only (#323): no glyphs.
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { ApiError } from '../api'
import type { ReportableField } from '../types'

export const NOTE_LIMIT = 500 // characters (#277)

/** "פעולות" in the top bar of a phone's opened post (#550): pressed, it opens to its right, in the same
 *  row, and shows the buttons themselves; open, it is a chevron that closes it, by the same motion turned
 *  round (#553). The row stays open after a press on them, so what changed ("הסתר" to "בטל הסתרה") is
 *  seen; "דיווח", a press outside, Escape and the post's scrolling close it. */
export function ActionRow({
  onUnview,
  hide,
  onReport,
}: {
  /** Absent: not offered. */
  onUnview?: () => void
  hide?: { label: string; run: () => void }
  onReport: () => void
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const rowId = useId()
  useDismiss(open, setOpen, box, toggle)
  useEffect(() => {
    const post = box.current?.closest('.sheet')
    if (!open || !post) return
    const close = () => setOpen(false)
    post.addEventListener('scroll', close, { passive: true })
    return () => post.removeEventListener('scroll', close)
  }, [open])
  // a button that leaves the row, or closes it, hands the focus to the one that stays
  const keepFocus = () => toggle.current?.focus({ preventScroll: true })
  return (
    <div className={open ? 'actrow is-open' : 'actrow'} ref={box}>
      <div className="actrow-window" id={rowId} inert={!open}>
        <div className="actrow-items" role="group" aria-label="פעולות">
          {onUnview && (
            <button
              type="button"
              className="btn-o btn-act"
              onClick={() => {
                keepFocus()
                onUnview()
              }}
            >
              סימון כלא נצפה
            </button>
          )}
          {hide && (
            <button type="button" className="btn-o btn-act" onClick={hide.run}>
              {hide.label}
            </button>
          )}
          <button
            type="button"
            className="btn-o btn-act btn-rep"
            aria-haspopup="dialog"
            onClick={() => {
              keepFocus()
              setOpen(false)
              onReport()
            }}
          >
            דיווח
          </button>
        </div>
      </div>
      <button
        ref={toggle}
        type="button"
        className="btn-o btn-act actrow-toggle"
        aria-expanded={open}
        aria-controls={rowId}
        aria-label={open ? 'סגירת הפעולות' : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="actrow-chev" aria-hidden="true" />
        <span className="actrow-word">פעולות</span>
      </button>
    </div>
  )
}

/** Closes on a press outside `box` and on Escape (the focus back on `button`); Escape stops there,
 *  so an opened post behind the menu stays open. */
function useDismiss(
  open: boolean,
  setOpen: (open: boolean) => void,
  box: RefObject<HTMLElement | null>,
  button: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open, setOpen, box, button])
}

/** A small modal over everything: the focus starts on the `data-initial` control; Escape and the
 *  backdrop cancel; the focus goes back where it was. */
function Modal({
  label,
  describedBy,
  onCancel,
  children,
}: {
  label: string
  /** A question: small, and read out with the text of this id. */
  describedBy?: string
  onCancel: () => void
  children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const cancel = useRef(onCancel)
  cancel.current = onCancel
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    // the page behind does not scroll; an opened post under the window has locked it already
    const alreadyLocked = document.body.classList.contains('locked')
    document.body.classList.add('locked')
    // the heading stays in view: focusing a control must not scroll the box
    box.current?.querySelector<HTMLElement>('[data-initial]')?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      cancel.current()
    }
    const onTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !box.current) return
      const controls = [...box.current.querySelectorAll<HTMLElement>('button, input, textarea')].filter(
        (el) => !el.matches(':disabled') && el.checkVisibility(),
      )
      const [first, last] = [controls[0], controls[controls.length - 1]]
      const at = document.activeElement
      if (box.current.contains(at) && at !== (event.shiftKey ? first : last)) return
      event.preventDefault()
      ;(event.shiftKey ? last : first)?.focus()
    }
    document.addEventListener('keydown', onTab)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onTab)
      document.removeEventListener('keydown', onKey, true)
      if (!alreadyLocked) document.body.classList.remove('locked')
      previous?.focus?.({ preventScroll: true })
    }
  }, [])
  return (
    <div
      className="modal"
      role={describedBy ? 'alertdialog' : 'dialog'}
      aria-modal="true"
      aria-label={label}
      aria-describedby={describedBy}
    >
      <div className="modal-backdrop" onClick={onCancel} aria-hidden="true" />
      <div className={describedBy ? 'modal-box is-question' : 'modal-box'} ref={box}>
        {children}
      </div>
    </div>
  )
}

/** A question before something that is awkward to undo (#568): what happens, a red button and "ביטול",
 *  where the focus starts. Over everything, whatever box it is asked from. */
export function ConfirmWindow({
  title,
  text,
  action,
  onConfirm,
  onCancel,
}: {
  title: string
  text: string
  action: string
  onConfirm: () => void
  onCancel: () => void
}) {
  const textId = useId()
  return createPortal(
    <Modal label={title} describedBy={textId} onCancel={onCancel}>
      <h2 className="modal-title">{title}</h2>
      <p className="modal-text" id={textId}>
        {text}
      </p>
      <div className="modal-actions">
        <button type="button" className="btn danger" onClick={onConfirm}>
          {action}
        </button>
        <button type="button" className="btn" onClick={onCancel} data-initial>
          ביטול
        </button>
      </div>
    </Modal>,
    document.body,
  )
}

export type ReportKind = 'lied' | 'misclassified'

const REPORT_KINDS: { kind: ReportKind; name: string; about: string }[] = [
  {
    kind: 'lied',
    name: 'המודעה משקרת',
    about: 'המודעה תוסר מהרשימה של כל המשתמשים ותעבור לבדיקת המנהל. אם היא פורסמה כמה פעמים, כל הפרסומים שלה יסומנו.',
  },
  {
    kind: 'misclassified',
    name: 'סיווג שגוי',
    about: 'פרט במודעה מוצג לא נכון. המודעה תוסר מהרשימה עד שהמנהל יבדוק ויתקן אותה.',
  },
]

/** Why a report cannot be sent yet, in words; null when it can. */
export function reportMissing(kind: ReportKind | null, picked: readonly string[]): string | null {
  if (kind === null) return 'בחרו על מה לדווח: המודעה משקרת או סיווג שגוי.'
  if (kind === 'misclassified' && !picked.length) return 'בחרו לפחות פרט אחד שסווג לא נכון.'
  return null
}

/** The one report window (#551). Choosing "המודעה משקרת" and sending is its confirmation; "סיווג שגוי"
 *  shows the fields, one or more, and an optional note. */
export function ReportWindow({
  fields,
  onLied,
  onMisclassified,
  onCancel,
}: {
  fields: ReportableField[]
  onLied: () => Promise<void>
  onMisclassified: (fields: string[], note: string | null) => Promise<void>
  onCancel: () => void
}) {
  const [kind, setKind] = useState<ReportKind | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const id = useId()
  const choose = (next: ReportKind) => {
    setKind(next)
    setProblem(null)
  }
  const toggle = (field: string) => {
    setPicked((current) => (current.includes(field) ? current.filter((f) => f !== field) : [...current, field]))
    setProblem(null)
  }
  const send = () => {
    const missing = reportMissing(kind, picked)
    setProblem(missing)
    if (missing !== null || busy) return
    setBusy(true)
    const inOrder = fields.map((f) => f.field).filter((f) => picked.includes(f))
    const sent = kind === 'lied' ? onLied() : onMisclassified(inOrder, note.trim() ? note.trim() : null)
    sent.catch((error) => setProblem(reportProblem(error))).finally(() => setBusy(false))
  }
  return (
    <Modal label="דיווח על המודעה" onCancel={onCancel}>
      <h2 className="modal-title">דיווח על המודעה</h2>
      <div className="rkinds" role="radiogroup" aria-label="סוג הדיווח">
        {REPORT_KINDS.map((each, i) => (
          <label key={each.kind} className={kind === each.kind ? 'rkind is-picked' : 'rkind'}>
            <input
              type="radio"
              name={`${id}-kind`}
              value={each.kind}
              checked={kind === each.kind}
              disabled={busy}
              aria-describedby={`${id}-${each.kind}`}
              onChange={() => choose(each.kind)}
              data-initial={i === 0 ? true : undefined}
            />
            <span className="rkind-name">{each.name}</span>
            <span className="rkind-about" id={`${id}-${each.kind}`}>
              {each.about}
            </span>
          </label>
        ))}
      </div>
      {kind === 'misclassified' && (
        <>
          <fieldset className="report-fields" disabled={busy}>
            <legend>מה לא נכון?</legend>
            <div className="rtiles">
              {fields.map(({ field, label }) => (
                <label key={field} className={picked.includes(field) ? 'rtile is-picked' : 'rtile'}>
                  <input
                    type="checkbox"
                    name={`report-${field}`}
                    checked={picked.includes(field)}
                    onChange={() => toggle(field)}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="report-note">
            <label htmlFor={`${id}-note`}>הערה (לא חובה)</label>
            <textarea
              id={`${id}-note`}
              name="report-note"
              dir="auto"
              rows={3}
              maxLength={NOTE_LIMIT}
              value={note}
              disabled={busy}
              onChange={(event) => setNote(event.target.value)}
              placeholder="למשל: המחיר במודעה הוא לחדר, לא לדירה"
            />
            <span className="report-count">
              {note.length}/{NOTE_LIMIT}
            </span>
          </div>
        </>
      )}
      <div className="modal-actions">
        {problem && (
          <p className="formerror" role="alert">
            {problem}
          </p>
        )}
        <button type="button" className="btn danger" onClick={send} disabled={busy}>
          {busy
            ? 'שולח…'
            : kind === 'misclassified' && picked.length
              ? `שליחת הדיווח (${picked.length})`
              : 'שליחת הדיווח'}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          ביטול
        </button>
      </div>
    </Modal>
  )
}

export function reportProblem(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.refusal === 'already_reported') return 'כבר דיווחת על המודעה הזו, והדיווח עדיין פתוח אצל המנהל.'
    if (error.status === 422) return 'הדיווח לא תקין: בחרו פרט אחד לפחות, והערה של עד 500 תווים.'
    if (error.status === 401) return 'צריך להתחבר כדי לדווח.'
  }
  return 'הדיווח לא נשלח. בדקו את החיבור ונסו שוב.'
}

export interface Notice {
  text: string
  retry?: { label: string; run: () => void }
  /** An undo, not a retry of a failure: it leaves by itself as a plain notice does (#468). */
  undo?: boolean
}

/** What a write did, in words, at the foot of the screen. It leaves by itself after a while,
 *  unless it offers a retry of a failed write. */
export function NoticeBar({ notice, onDismiss }: { notice: Notice | null; onDismiss: () => void }) {
  useEffect(() => {
    if (!notice || (notice.retry && !notice.undo)) return
    const timer = window.setTimeout(onDismiss, 7000)
    return () => window.clearTimeout(timer)
  }, [notice, onDismiss])
  return (
    <div className="notice-slot" role="status" aria-live="polite">
      {notice && (
        <div className="notice">
          <span className="notice-text">{notice.text}</span>
          {notice.retry && (
            <button type="button" className="notice-btn" onClick={notice.retry.run}>
              {notice.retry.label}
            </button>
          )}
          <button type="button" className="notice-btn is-quiet" onClick={onDismiss}>
            סגירה
          </button>
        </div>
      )}
    </div>
  )
}
