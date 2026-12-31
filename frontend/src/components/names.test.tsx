// Label in Name (WCAG 2.5.3, #374): a control's accessible name starts with the text it shows. The
// "i" is drawn by CSS, with a short name of its own; the logo's two words are separated;
// the user pill's name starts with the username. Rendered to static markup in Node (no DOM).
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Header } from './Header'
import { emptyBar } from '../bar'
import type { CardData } from '../types'
import { WhyButton } from './Why'

describe('Label in Name (#374)', () => {
  it('the "i" holds no text of its own: a short name, and its details are a window of their own (#580)', () => {
    const html = renderToStaticMarkup(<WhyButton card={{} as CardData} asked={emptyBar()} />)
    expect(html).toContain('aria-label="למה המודעה מדורגת כך" aria-haspopup="dialog" aria-expanded="false"')
    expect(html).not.toMatch(/>i</)
  })

  it('the logo\'s visible words are "TLV Apartment Hunter", as its name starts', () => {
    const html = renderToStaticMarkup(<Header user={null} onProfile={() => {}} onSignOut={() => {}} onHome={() => {}} />)
    expect(html).toContain('aria-label="TLV Apartment Hunter, לעמוד הראשי"')
    expect(html).toMatch(/TLV<\/span> <span class="w2">Apartment Hunter/)
  })

  it("the user pill's name starts with the username it shows", () => {
    const user = { username: 'dana', is_admin: false, must_change_password: false }
    const html = renderToStaticMarkup(<Header user={user} onProfile={() => {}} onSignOut={() => {}} onHome={() => {}} />)
    expect(html).toContain('href="/preferences" aria-label="dana, הפרופיל שלי"')
    expect(html).toContain('aria-label="תפריט החשבון"')
    // the avatar's letter is drawn by CSS: no text before the username
    expect(html).toContain('data-letter="D"></span>')
  })
})
