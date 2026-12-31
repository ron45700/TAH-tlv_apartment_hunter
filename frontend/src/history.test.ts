// The site's trail in the tab (DECISIONS #574–#576): the index on every entry, "חזרה", the logo and the
// leave question, over a tab with another site under the first entry.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeTab, type FakeTab } from './testHistory'

let tab: FakeTab
let route: typeof import('./route')
let layer: typeof import('./backEntry')

async function load() {
  route = await import('./route')
  layer = await import('./backEntry')
}
async function open(path: string) {
  vi.resetModules()
  tab = fakeTab(path)
  await load()
}
const back = () => {
  tab.back()
  tab.arrive()
}
/** The logo; whether the list was reached. */
const logo = () => {
  const then = vi.fn()
  route.goHome(then)
  tab.arrive()
  return then
}
const POST = '/post/a'

beforeEach(() => {
  vi.useRealTimers()
  return open('/')
})

describe('the logo: the site\'s first entry, so the next Back leaves the site (#576)', () => {
  it('list > post > Back > post > logo > Back', () => {
    route.navigate(POST)
    back()
    route.navigate('/post/b')
    expect(logo()).toHaveBeenCalledOnce()
    expect([tab.at(), tab.path(), tab.left()]).toEqual([0, '/', false])
    back()
    expect(tab.left()).toBe(true)
  })

  it('a first entry that is not the list becomes it', () => {
    return open('/preferences').then(() => {
      route.navigate('/password')
      logo()
      expect([tab.at(), tab.path()]).toEqual([0, '/'])
    })
  })

  it('works with the list already on the screen, above other entries', () => {
    route.navigate('/preferences')
    route.navigate('/')
    logo()
    expect(tab.at()).toBe(0)
  })

  it('pressed twice fast: once is enough, and the site is not left', () => {
    route.navigate('/preferences')
    route.navigate('/password')
    route.goHome(() => {})
    route.goHome(() => {})
    tab.arrive()
    expect([tab.at(), tab.left()]).toEqual([0, false])
  })

  it('pressed while the panel or the viewer is closing, or open', () => {
    const owner = {}
    route.navigate('/preferences')
    route.navigate('/')
    layer.enterBack(owner, () => {})
    layer.leaveBack(owner) // on its way back
    logo()
    expect([tab.at(), tab.left()]).toEqual([0, false])
    const closed = vi.fn()
    layer.enterBack(owner, closed)
    logo()
    expect(closed).toHaveBeenCalledOnce()
    expect([tab.at(), tab.left()]).toEqual([0, false])
  })

  it('after a reload in the middle of a trail', async () => {
    route.navigate('/preferences')
    route.navigate('/password')
    tab.reload()
    await load()
    logo()
    expect([tab.at(), tab.path(), tab.left()]).toEqual([0, '/', false])
  })

  it('an entry with no index begins a trail of its own: nothing under it is crossed', async () => {
    route.navigate('/preferences')
    history.replaceState(null, '', '/admin') // as an address typed
    tab.reload()
    await load()
    logo()
    expect([tab.at(), tab.path()]).toEqual([1, '/'])
  })

  it('a move that never happens: the list takes the entry on the screen', () => {
    vi.useFakeTimers()
    route.navigate('/preferences')
    history.go = () => {}
    const then = vi.fn()
    route.goHome(then)
    vi.advanceTimersByTime(1100)
    expect(then).toHaveBeenCalledOnce()
    expect([tab.at(), tab.path()]).toEqual([1, '/'])
  })

  it("the user's own Back arrives in the middle of the move, and the move is lost: it is made again", () => {
    vi.useFakeTimers()
    route.navigate('/preferences')
    route.navigate('/password')
    const go = history.go
    history.go = () => {} // the browser drops it for the user's Back
    const then = vi.fn()
    route.goHome(then)
    history.go = go
    back()
    expect([tab.at(), then.mock.calls.length]).toEqual([1, 0])
    vi.advanceTimersByTime(200)
    tab.arrive()
    expect([tab.at(), tab.left(), then.mock.calls.length]).toEqual([0, false, 1])
  })
})

describe('"חזרה" (#575)', () => {
  it('list > profile > password > "חזרה לפרופיל" > "חזרה" > Back', () => {
    route.navigate('/preferences')
    route.navigate('/password')
    route.returnTo('/preferences')
    tab.arrive()
    expect([tab.at(), tab.path()]).toEqual([1, '/preferences'])
    route.returnTo('/')
    tab.arrive()
    expect([tab.at(), tab.path()]).toEqual([0, '/'])
    back()
    expect(tab.left()).toBe(true)
  })

  it('opened by its address, or from another screen: it takes the entry', async () => {
    await open('/password')
    route.returnTo('/preferences')
    tab.arrive()
    route.returnTo('/')
    tab.arrive()
    expect(tab.paths()).toEqual(['/'])
    await open('/admin')
    route.navigate('/preferences')
    route.returnTo('/')
    tab.arrive()
    expect(tab.paths()).toEqual(['/admin', '/'])
  })

  // The bug: a post opened by its address, X, another post opened, Back twice, X: the last X left the site.
  it('a post opened by its address, X, another post, Back twice: the first post is not there to close', async () => {
    await open(POST)
    route.returnTo('/')
    tab.arrive()
    expect(tab.paths()).toEqual(['/']) // the X took the entry (it used to push the list over it)
    route.navigate('/post/b')
    back()
    expect([tab.path(), tab.left()]).toEqual(['/', false])
    back() // the browser's own Back, from the list: this one may leave
    expect(tab.left()).toBe(true)
  })

  it('the same, with the list pushed over the post as it used to be', async () => {
    await open(POST)
    route.navigate('/')
    route.navigate('/post/b')
    back()
    back()
    expect(tab.path()).toBe(POST)
    route.returnTo('/') // the X: it used to go back out of the site
    tab.arrive()
    expect([tab.path(), tab.left()]).toEqual(['/', false])
  })

  it('the index and the address under it stay on a reload and over a panel', async () => {
    layer.enterBack({}, () => {})
    tab.reload()
    await load()
    route.navigate(POST)
    tab.reload()
    await load()
    route.returnTo('/')
    tab.arrive()
    expect([tab.at(), tab.path()]).toEqual([1, '/'])
  })
})

describe('the leave question (#574)', () => {
  let lost: boolean
  const guard = () => {
    lost = true
    route.setLeaveGuard({ dirty: () => lost, text: 'ילך לאיבוד', signOut: '' })
  }
  let asked: () => import('./route').LeaveQuestion | null
  beforeEach(() => {
    asked = () => route.openQuestion()
    route.navigate('/preferences')
    route.navigate('/password')
    guard()
  })

  it('a link asks; "ביטול" stays, "יציאה" goes', () => {
    route.returnTo('/preferences')
    expect(asked()?.text).toBe('ילך לאיבוד')
    expect(tab.path()).toBe('/password')
    asked()?.stay()
    tab.arrive()
    expect([asked(), tab.path()]).toEqual([null, '/password'])
    route.returnTo('/preferences')
    asked()?.leave()
    tab.arrive()
    expect([asked(), tab.path(), tab.at()]).toEqual([null, '/preferences', 1])
  })

  it('Back asks with the address and the history back in place, and the screen never changes', () => {
    tab.back()
    tab.step() // the browser is on the other entry, the question already open
    expect([tab.path(), route.screenPath()]).toEqual(['/preferences', '/password'])
    expect(asked()).not.toBeNull()
    tab.arrive()
    expect(asked()).not.toBeNull()
    expect([tab.at(), tab.path(), tab.paths()]).toEqual([2, '/password', ['/', '/preferences', '/password']])
    asked()?.leave()
    tab.arrive()
    expect([tab.at(), tab.path()]).toEqual([1, '/preferences'])
  })

  it('Back twice while the window is open; "ביטול", then Back again; "יציאה"', () => {
    back()
    back()
    expect([tab.at(), tab.path()]).toEqual([2, '/password'])
    asked()?.stay()
    expect(asked()).toBeNull()
    back()
    expect(asked()).not.toBeNull()
    expect(tab.at()).toBe(2)
    asked()?.leave()
    tab.arrive()
    expect([tab.at(), tab.path()]).toEqual([1, '/preferences'])
  })

  it('two Backs before the page has answered the first', () => {
    vi.useFakeTimers()
    tab.back()
    tab.back()
    tab.arrive()
    vi.advanceTimersByTime(200)
    tab.arrive()
    expect([tab.at(), tab.path(), tab.left()]).toEqual([2, '/password', false])
    expect(asked()).not.toBeNull()
  })

  it('Forward asks too, and its entry is still there', () => {
    lost = false
    route.navigate('/admin')
    back()
    guard()
    tab.forward()
    tab.arrive()
    expect([tab.at(), tab.path(), tab.paths().length]).toEqual([2, '/password', 4])
    asked()?.leave()
    tab.arrive()
    expect(tab.path()).toBe('/admin')
  })

  it('the logo asks once', () => {
    route.goHome(() => {})
    expect(tab.at()).toBe(2)
    asked()?.leave()
    tab.arrive()
    expect([asked(), tab.at(), tab.path()]).toEqual([null, 0, '/'])
  })

  it('nothing to lose: nothing is asked', () => {
    lost = false
    back()
    expect([asked(), tab.path()]).toEqual([null, '/preferences'])
  })
})
