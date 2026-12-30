// The profile page's saves (DECISIONS.md #565, #567): the draft of the three preference tabs, saved as a
// whole by its button, and "women only", saved at once and alone. The two never cross: they run one after
// the other, and the one that is saved at once starts from the profile the server holds, never from the
// draft, which only takes the same value. No React here, so profileSaver.test.ts covers it.
import { barOf, sameBar, withWomenHidden, type Bar } from './bar'

export interface ProfileServer {
  profile: () => Promise<Bar>
  saveProfile: (bar: Bar) => Promise<Bar>
}

export class ProfileSaver {
  draft: Bar
  saved: Bar
  private readonly server: ProfileServer
  private readonly changed: () => void
  private last: Promise<unknown> = Promise.resolve()

  /** `changed` runs after the draft or the saved profile changed. */
  constructor(server: ProfileServer, saved: Bar, changed: () => void) {
    this.server = server
    this.saved = saved
    this.draft = saved
    this.changed = changed
  }

  edit(draft: Bar): void {
    this.draft = draft
    this.changed()
  }

  /** The whole draft. What the user changes meanwhile stays an unsaved change. */
  saveDraft(): Promise<void> {
    return this.queue(async () => {
      const sent = this.draft
      this.saved = barOf(await this.server.saveProfile(sent))
      if (sameBar(this.draft, sent)) this.draft = this.saved
    })
  }

  /** "לנשים בלבד" for both kinds, at once. */
  saveWomenHidden(hide: boolean): Promise<void> {
    return this.queue(async () => {
      const stored = barOf(await this.server.profile())
      const now = barOf(await this.server.saveProfile(withWomenHidden(stored, hide)))
      this.draft = sameBar(this.draft, this.saved) ? now : withWomenHidden(this.draft, hide)
      this.saved = now
    })
  }

  private queue(save: () => Promise<void>): Promise<void> {
    const run = this.last.then(save).then(() => this.changed())
    this.last = run.catch(() => undefined)
    return run
  }
}
