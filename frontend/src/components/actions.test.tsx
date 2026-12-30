// The report window (DECISIONS.md #551) and the phone's row of actions (#550), as first drawn, and what
// stops a send. Rendered to static markup in Node (no DOM).
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ActionRow, ReportWindow, reportMissing } from './actions'

describe('the report window', () => {
  const markup = renderToStaticMarkup(
    <ReportWindow
      fields={[{ field: 'price', label: 'מחיר' }]}
      onLied={() => Promise.resolve()}
      onMisclassified={() => Promise.resolve()}
      onCancel={() => {}}
    />,
  )

  it('opens with both kinds and neither chosen; the fields and the note wait for "סיווג שגוי"', () => {
    expect(markup).toContain('>דיווח על המודעה</h2>')
    expect([...markup.matchAll(/class="rkind-name">([^<]*)</g)].map((m) => m[1])).toEqual(['המודעה משקרת', 'סיווג שגוי'])
    expect(markup).not.toContain('checked')
    expect(markup).not.toContain('מחיר')
    expect(markup).not.toContain('textarea')
  })

  it('says what is missing, and sends nothing until it is chosen', () => {
    expect(reportMissing(null, [])).toContain('בחרו על מה לדווח')
    expect(reportMissing('misclassified', [])).toContain('לפחות פרט אחד')
    expect(reportMissing('misclassified', ['price'])).toBeNull()
    expect(reportMissing('lied', [])).toBeNull()
  })
})

describe("the phone's row of actions", () => {
  it('starts closed: a chevron to the right of the word "פעולות", the row out of reach', () => {
    const markup = renderToStaticMarkup(<ActionRow onUnview={() => {}} onReport={() => {}} />)
    expect(markup).toContain('aria-expanded="false"')
    expect(markup).toMatch(/class="actrow-chev"[^>]*><\/span><span class="actrow-word">פעולות</)
    expect(markup).toMatch(/class="actrow-window"[^>]* inert=""/)
  })
})
