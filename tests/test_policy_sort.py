"""The chosen order of a user's list and "רק נצפו" (`policy/order.py`; DECISIONS.md #543, #544):
inside a tier only, the lowest price, the apartment's size, the missing at the end, the newest and
`shown_id` as ties, a card's earliest viewed mark, and that the shared cases
(`frontend/src/order_cases.json`) give the order `frontend/src/paging.ts` also gives."""

import json
from datetime import timedelta

import pytest

from tests.conftest import REPO_ROOT
from tests.test_dedup_stage_b import FIELDS, inputs, key_post
from tests.test_gate_d import PHONE_A, T0
from tests.test_policy import card_and
from tlv_hunter.dedup.stage_b import derive_cards
from tlv_hunter.policy.base import Evaluation
from tlv_hunter.policy.order import SORTS, card_price, card_size, ordered, viewed_only

CASES = json.loads((REPO_ROOT / "frontend/src/order_cases.json").read_text(encoding="utf-8"))[
    "cases"
]


def _state(value):  # a case's value as a Marked
    if value is None:
        return {"state": "not_written", "value": None}
    if value == "unclear":
        return {"state": "unclear", "value": None}
    return {"state": "written", "value": value}


def make(n: int, item: dict):
    """One card of a case: its tier given, its price and size as users see them."""
    corrections = {}
    base_price = item.get("base_price", item.get("price"))
    if "base_price" in item or item.get("price") == "unclear":
        corrections["price"] = _state(item["price"])
    if "size" in item:
        corrections["size_sqm"] = _state(item["size"])
    price = base_price if isinstance(base_price, list) else None
    return card_and(
        n,
        item["tier"],
        price=price,
        published=T0 + timedelta(hours=item["hours"]),
        corrections=corrections or None,
    )


@pytest.mark.parametrize("case", CASES, ids=[case["name"] for case in CASES])
def test_the_shared_cases(case: dict) -> None:
    entries, names, viewed = [], {}, set()
    for n, item in enumerate(case["cards"], start=1):
        card, evaluation = make(n, item)
        entries.append((card, evaluation))
        names[card.shown_id] = item["name"]
        if item["viewed"]:
            viewed.add(card.shown_id)
    result = ordered(reversed(entries), viewed, case["sort"])
    assert [names[card.shown_id] for card, _ in result] == case["expected"]


def test_every_sort_is_known_and_the_default_is_the_old_order() -> None:
    assert SORTS == ("newest", "price_asc", "price_desc", "size_asc", "size_desc")
    a = card_and(1, "preferences_met", published=T0 + timedelta(hours=1))
    b = card_and(2, "preferences_met", published=T0 + timedelta(hours=2))
    assert ordered([a, b], set()) == ordered([a, b], set(), "newest")


def test_the_price_is_the_lowest_and_the_size_is_the_apartments_not_the_rooms() -> None:
    card, _ = card_and(1, "preferences_met", price=[7000, 4500])
    assert card_price(card) == 4500
    unwritten, _ = card_and(2, "preferences_met")
    assert card_price(unwritten) is None
    room_only, _ = card_and(
        3,
        "preferences_met",
        corrections={"room_size_sqm": _state(14)},
    )
    assert card_size(room_only) is None  # room_size_sqm is never the size


def test_ties_end_at_shown_id_and_a_sort_never_changes_a_tier_or_what_is_shown() -> None:
    same = [card_and(n, "critical_met", price=[4000], published=T0) for n in (1, 2, 3)]
    result = ordered(same, set(), "price_asc")
    assert [card.shown_id for card, _ in result] == sorted(card.shown_id for card, _ in same)
    cheap_bottom = card_and(4, "unknown", price=[1])
    pricey_top = card_and(5, "preferences_met", price=[99999])
    hidden = card_and(6, None, price=[2])
    result = ordered([cheap_bottom, hidden, pricey_top], set(), "price_asc")
    assert [card.shown_id for card, _ in result] == [
        pricey_top[0].shown_id,
        cheap_bottom[0].shown_id,
    ]


# --- "רק נצפו" ---


def test_viewed_only_is_the_latest_opened_first_and_mixes_the_colours() -> None:
    """Ron opened card 2, then 1, then 3: the list shows 3, 1, 2 (#544 point 8)."""
    one = card_and(1, "preferences_met", published=T0 + timedelta(hours=9))
    two = card_and(2, "unknown", published=T0)
    three = card_and(3, "critical_met", published=T0 + timedelta(hours=5))
    never = card_and(4, "preferences_met")
    opened = {
        two[0].shown_id: T0 + timedelta(minutes=1),
        one[0].shown_id: T0 + timedelta(minutes=2),
        three[0].shown_id: T0 + timedelta(minutes=3),
    }
    result = viewed_only([one, two, three, never], opened)
    assert [card.shown_id for card, _ in result] == [
        three[0].shown_id,
        one[0].shown_id,
        two[0].shown_id,
    ]


def test_a_card_with_several_marks_takes_its_earliest() -> None:
    """A card of two posts, a mark on each: its place is the earlier mark's (#276, #544)."""
    first = key_post(1, phone=PHONE_A, at=T0, **FIELDS)
    later = key_post(2, phone=PHONE_A, at=T0 + timedelta(hours=3), **FIELDS)
    (tied,) = derive_cards(inputs(first, later))
    assert len(tied.post_ids) == 2
    other, other_evaluation = card_and(3, "critical_met")
    own = Evaluation(**{**vars(other_evaluation), "listing_id": tied.shown_id})
    marks = {
        first.listing_id: T0 + timedelta(minutes=10),
        later.listing_id: T0 + timedelta(minutes=1),
        other.shown_id: T0 + timedelta(minutes=5),
    }
    result = viewed_only([(tied, own), (other, other_evaluation)], marks)
    # the card's earliest mark is minute 1, before the other's minute 5: the other, later, is first
    assert [card.shown_id for card, _ in result] == [other.shown_id, tied.shown_id]


def test_a_reopen_moves_nothing_because_the_first_time_is_kept() -> None:
    """`mark_viewed` keeps the first `viewed_at` (#276), so what `viewed_only` reads never moves."""
    a = card_and(1, "critical_met")
    b = card_and(2, "critical_met")
    marks = {a[0].shown_id: T0, b[0].shown_id: T0 + timedelta(minutes=1)}
    assert [c.shown_id for c, _ in viewed_only([a, b], marks)] == [b[0].shown_id, a[0].shown_id]


def test_viewed_only_ties_go_by_shown_id_and_unshown_cards_are_dropped() -> None:
    a = card_and(1, "critical_met")
    b = card_and(2, "critical_met")
    gone = card_and(3, None)
    marks = {card.shown_id: T0 for card, _ in (a, b, gone)}
    result = viewed_only([b, gone, a], marks)
    assert [card.shown_id for card, _ in result] == sorted([a[0].shown_id, b[0].shown_id])
