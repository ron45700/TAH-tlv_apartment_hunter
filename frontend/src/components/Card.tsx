// The closed card (PHASE_3.md 3.7 (c)): built of fixed slots, so every card is the same height and
// nothing moves whatever it holds (#341): the photo, the kind line, the price, three lines of text,
// two lines of location, the four stats, one row of chips, and a foot of two rows. The glow and the
// colours are the API's (#308, #309, #322); only the green chips are shown closed (#326), with the
// red "women only" icon, the important-missing badge and the orange location line.
import type { MouseEvent } from 'react'
import type { Bar } from '../bar'
import {
  closedChips,
  formatEntry,
  withoutEntryWord,
  formatFloor,
  formatPrice,
  kindLine,
  locationLine,
  publishedTimes,
  relativeTime,
  roomsClosed,
  SOURCE_WORDS,
  sizeClosed,
  type StatText,
} from '../format'
import { hideOffer } from '../paging'
import { postPath } from '../route'
import type { CardData, Colour, Kind } from '../types'
import { Carousel } from './Carousel'
import { WhyButton } from './Why'

/** A signed-in user's actions (build step 6); absent for a guest, who has no report button. */
export interface CardActions {
  /** "דיווח": opens the report window over the list; the post is not opened or viewed (#551). */
  onReport: (id: string) => void
  /** "הסתר" and "בטל הסתרה" (#464–#466, #468). */
  onHide: (id: string) => void
  onUnhide: (id: string) => void
}

interface Props {
  card: CardData
  /** The filter the card was evaluated with (#580). */
  asked: Bar
  now: Date
  onOpen: (id: string) => void
  actions?: CardActions
  /** A viewed card looks faded (#467), except in "רק נצפו", where every card is viewed (#544). */
  faded?: boolean
}

/** How a colour reads to a screen reader: the state in words (#323). */
export const COLOUR_WORDS: Record<Colour, string> = {
  green: 'חיובי',
  red: 'לא מתאים להעדפה שלך',
  grey: 'לא צוין במודעה',
  orange: 'לא ברור',
  plain: '',
  missing: 'חסר',
}

export function Card({ card, asked, now, onOpen, actions, faded = true }: Props) {
  const kind = card.apartment_kind.value
  const corrected = new Set(card.evaluation.corrected)
  const line = kindLine(kind, card.evaluation.kind_marked, card.evaluation.option, card.post_nature === 'sublet_offer')
  const price = formatPrice(card.price)
  const entry = formatEntry(card)
  const chips = closedChips(card, card.colours)
  const reposts = publishedTimes(card.publications)
  const sizeField = kind === 'room' && card.room_size_sqm.state === 'written' ? 'room_size_sqm' : 'size_sqm'
  const offer = actions ? hideOffer(card) : null
  const open = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
    event.preventDefault()
    onOpen(card.id)
  }

  return (
    <article
      data-card={card.id}
      className={`card ${card.glow ? `glow-${card.glow}` : 'glow-none'}${card.viewed && faded ? ' is-viewed' : ''}${card.hidden ? ' is-hidden' : ''}`}
    >
      <a
        className="open"
        href={postPath(card.id)}
        draggable={false}
        onClick={open}
        aria-label={`פתיחת המודעה${card.viewed ? ', נצפתה' : ''}${card.hidden ? ', מוסתרת' : ''}${card.tier_label ? `. ${card.tier_label}` : ''}`}
      />
      <div className="media">
        <Carousel photos={card.photos} videos={card.videos} variant="card" source={card.source} />
        {card.tier_words && <WhyButton card={card} asked={asked} />}
        {/* "הסתר" on the photo's top-right corner, opposite the "i", so the foot stays as it is
            (#341, #351; #468, appendix A point 12); "בטל הסתרה" in the same place */}
        {offer && actions && (
          <button
            type="button"
            className="hidepill"
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              if (offer === 'hide') actions.onHide(card.id)
              else actions.onUnhide(card.id)
            }}
          >
            {offer === 'hide' ? 'הסתר' : 'בטל הסתרה'}
          </button>
        )}
      </div>
      <div className="body">
        <div className="kindrow">
          <span className={line.unclear ? 'kind kind-unclear' : 'kind'}>{line.text}</span>
          {/* The tags, the source last (#500, #533): at the row's far end, or, when they do not fit
              beside the kind, together in a free place of the card (#562) */}
          <span className="tags">
            {card.hidden && <span className="seen hidden-tag">מוסתרת</span>}
            {card.viewed && <span className="seen">נצפה</span>}
            <span className={`src src-${card.source}`}>{SOURCE_WORDS[card.source]}</span>
          </span>
        </div>
        <div className="pricerow">
          {price === null ? (
            <span className="missing">אין מחיר</span>
          ) : (
            <span className={`price c-${card.colours.price}`}>{price}</span>
          )}
          {corrected.has('price') && <Fixed />}
        </div>
        <p className="txt clamp" dir="auto">
          {card.text}
        </p>
        <p className={`loc c-${card.colours.areas}`}>
          {locationLine(card, card.source)}
          {corrected.has('areas') && <Fixed />}
        </p>
        <dl className="stats">
          <Stat label="חדרים" value={roomsClosed(kind, card.rooms)} colour={card.colours.rooms} fixed={corrected.has('rooms')} />
          <Stat
            label="מ״ר"
            value={sizeClosed(kind, card.size_sqm, card.room_size_sqm)}
            colour={card.colours[sizeField]}
            fixed={corrected.has('size_sqm') || corrected.has('room_size_sqm')}
          />
          <Stat
            label="קומה"
            value={formatFloor(card.floor, card.building_floors)}
            colour={card.colours.floor}
            fixed={corrected.has('floor')}
          />
          <div className="stat">
            <dt>כניסה</dt>
            <dd>
              {entry === null ? (
                <span className="missing sm">אין תאריך כניסה</span>
              ) : (
                <span className={`one c-${card.colours.entry_date}`}>{withoutEntryWord(entry)}</span>
              )}
              {corrected.has('entry_date') && <Fixed />}
            </dd>
          </div>
        </dl>
        <p className="phoneline">
          <span className={`c-${card.colours.rooms}`}>{roomsLine(kind, card)}</span>
          <span className="sep" aria-hidden="true" />
          {entry === null ? (
            <span className="missing sm">אין תאריך כניסה</span>
          ) : (
            <span className={`one c-${card.colours.entry_date}`}>
              {entry.startsWith('כניסה') ? entry : `כניסה: ${entry}`}
            </span>
          )}
        </p>
        <div className="feats">
          {card.evaluation.women_only_icon && <span className="chip chip-women">נשים בלבד</span>}
          {chips.map((chip) => (
            <span key={chip.field} className="chip c-green" aria-label={`${chip.text}, ${COLOUR_WORDS.green}`}>
              {chip.text}
              {corrected.has(chip.field) && <Fixed />}
            </span>
          ))}
        </div>
        <div className="foot">
          <span className="when">{relativeTime(card.last_published_at, now)}</span>
          {/* The buttons pack to the left with no reserved place (#351, amending #341 for this row):
              from the left, report, WhatsApp, Facebook; an absent one (a guest's report, a post
              with no mobile number's WhatsApp) leaves no gap. In the right-to-left row the first
              in order sits furthest right, so the report button comes last (#328, #338). */}
          <div className="acts">
            <LinkOut className="btn-o btn-fb" href={card.permalink} words={SOURCE_WORDS[card.source]} />
            {card.whatsapp && (
              <LinkOut className="btn-o btn-wa" href={card.whatsapp} words="וואטסאפ" />
            )}
            {actions && (
              <button
                type="button"
                className="btn-o btn-rep"
                aria-haspopup="dialog"
                onClick={() => actions.onReport(card.id)}
              >
                דיווח
              </button>
            )}
          </div>
          <span className="reposts">{reposts}</span>
        </div>
      </div>
    </article>
  )
}

/** A link that leaves the site (#581): a small outward arrow to the right of its word. */
function LinkOut({ className, href, words }: { className: string; href: string; words: string }) {
  return (
    <a
      className={className}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${words}, נפתח בכרטיסייה חדשה`}
    >
      <svg className="ext" viewBox="0 0 10 10" aria-hidden="true">
        <path d="M1.5 8.5 8.3 1.7M3.4 1.6h5v5" />
      </svg>
      {words}
    </a>
  )
}

function Stat({ label, value, colour, fixed }: { label: string; value: StatText; colour: Colour; fixed: boolean }) {
  return (
    <div className="stat">
      <dt>{label}</dt>
      <dd>
        <span className={value.missing ? 'ns' : `c-${colour}`}>{value.text}</span>
        {fixed && <Fixed />}
        {value.note && <span className="note">{value.note}</span>}
      </dd>
    </div>
  )
}

/** The phone's line beside the photo (3.7 (c), rows 7 and 18): the rooms, then the entry date. */
function roomsLine(kind: Kind | null, card: CardData): string {
  const rooms = roomsClosed(kind, card.rooms)
  if (kind === 'room') return rooms.note ? `חדר · ${rooms.note}` : `${rooms.text} חדרים`
  return rooms.missing ? 'חדרים: לא צוין' : `${rooms.text} חדרים`
}

/** "Corrected by hand" beside a corrected item (#256): "תוקן" on the card, "תוקן ידנית" inside. */
export function Fixed({ long = false }: { long?: boolean }) {
  return <span className="fixed">{long ? 'תוקן ידנית' : 'תוקן'}</span>
}
