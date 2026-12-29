"""The order of one user's list (`PHASE_3.md` 3.6 (e); `BASELINE.md` §8; DECISIONS.md #62, #253,
#276, #295 point 10). Pure: nothing written, no model call.
"""

from collections.abc import Collection, Iterable, Mapping
from datetime import datetime
from typing import Literal, get_args

from tlv_hunter.dedup.stage_b import Card
from tlv_hunter.policy.base import TIER_RANK, Evaluation

Sort = Literal["newest", "price_asc", "price_desc", "size_asc", "size_desc"]
"""The list's chosen order (DECISIONS.md #543): the tab's choice, never saved. It works only inside
a tier; "newest" is the order before it existed."""
SORTS: tuple[str, ...] = get_args(Sort)


def card_price(card: Card) -> int | None:
    """The card's price as users see it (corrections applied): the lowest of several, `None` when
    not written or unclear (#543 point 4)."""
    price = card.shown.seen.listing.price
    return min(price.value) if price.value else None


def card_size(card: Card) -> float | None:
    """`size_sqm`, the apartment's size, never `room_size_sqm`; `None` when not written or unclear
    (#543 point 5)."""
    return card.shown.seen.listing.size_sqm.value


def _chosen(card: Card, sort: Sort) -> tuple[int, float]:
    """The sort's key inside a tier: a card with no value comes after those with one, whichever
    way the values run."""
    if sort == "newest":
        return (0, 0.0)
    value = card_price(card) if sort.startswith("price") else card_size(card)
    if value is None:
        return (1, 0.0)
    return (0, float(value) if sort.endswith("_asc") else -float(value))


def card_viewed(card: Card, viewed_ids: Collection[str]) -> bool:
    """Viewed when any post of the card has the user's mark, so a card stays viewed when a further
    publication joins it (#253; SCHEMA.md `ViewedPost`)."""
    return any(listing_id in viewed_ids for listing_id in card.post_ids)


def card_hidden(card: Card, hidden_ids: Collection[str]) -> bool:
    """Hidden when any post of the card has the user's mark, so a later publication grouped into
    it keeps it hidden, as viewed (#253; #468, appendix A point 11). Not an order: a hidden card
    that is shown keeps its place (point 14)."""
    return any(listing_id in hidden_ids for listing_id in card.post_ids)


def ordered(
    entries: Iterable[tuple[Card, Evaluation]],
    viewed_ids: Collection[str],
    sort: Sort = "newest",
) -> list[tuple[Card, Evaluation]]:
    """Drops what is not shown; then every unviewed card before every viewed one (#62); inside
    each, the tiers of §8, never mixed; inside a tier, the chosen `sort` (#543), then the newest
    last publication first, then `shown_id`. Each evaluation must be of its card's shown post."""
    return sorted(
        _shown(entries),
        key=lambda entry: (
            card_viewed(entry[0], viewed_ids),
            TIER_RANK[entry[1].tier or "unknown"],
            _chosen(entry[0], sort),
            -entry[0].last_published_at.timestamp(),
            entry[0].shown_id,
        ),
    )


def viewed_only(
    entries: Iterable[tuple[Card, Evaluation]], viewed_at: Mapping[str, datetime]
) -> list[tuple[Card, Evaluation]]:
    """ "רק נצפו" (#544): only the shown cards the user has viewed, the latest opened first: each
    card's time is its earliest mark (a reopen moves nothing, #276), then `shown_id`. No tiers: the
    colours mix here, on purpose."""
    opened = []
    for card, evaluation in _shown(entries):
        marks = [viewed_at[post_id] for post_id in card.post_ids if post_id in viewed_at]
        if marks:
            opened.append((-min(marks).timestamp(), card.shown_id, card, evaluation))
    opened.sort(key=lambda item: item[:2])
    return [(card, evaluation) for _, _, card, evaluation in opened]


def _shown(entries: Iterable[tuple[Card, Evaluation]]) -> list[tuple[Card, Evaluation]]:
    shown = []
    for card, evaluation in entries:
        if evaluation.listing_id != card.shown_id:
            raise ValueError(f"the evaluation of {evaluation.listing_id} is not of {card.shown_id}")
        if evaluation.shown:
            shown.append((card, evaluation))
    return shown
