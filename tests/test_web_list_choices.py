"""The list's two tab-only choices (DECISIONS.md #543, #544): `sort` inside a tier, for everyone,
and "רק נצפו" (`viewed_only`), a signed-in user's: only their viewed cards, the latest opened
first, no tiers, never a hidden card, the same rule on a later page. Neither is saved or writes.
Temporary stores only, hashes made with `profiles.CHEAPEST`."""

import sqlite3
from contextlib import closing
from datetime import timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from tests.test_gate_d import add, make_member
from tests.test_userdata_store import ADMIN_ID
from tests.test_web import (
    NOW,
    _event_loop_self_pipe,  # noqa: F401  (#344: the same one exception)
    bar,
)
from tests.test_web_accounts import HASHER, ORIGIN, Clock, sign_in, write
from tests.test_web_writes import TiedStore
from tlv_hunter.web.app import create_app, site_over

TIER_RANK = {"preferences_met": 0, "critical_met": 1, "unknown": 2}


class FourCards(TiedStore):
    """`TiedStore`'s two cards, plus two more with prices 3000 and 9000."""

    def __init__(self, root: Path) -> None:
        super().__init__(root)
        cheap = make_member(8, price=[3000], rooms=1.0, areas=[30])
        dear = make_member(9, price=[9000], rooms=4.0, areas=[30])
        for member in (cheap, dear):
            add(self.repository, member)
        self.cheap, self.dear = cheap.listing_id, dear.listing_id


@pytest.fixture
def store(tmp_path: Path) -> FourCards:
    return FourCards(tmp_path / "store")


@pytest.fixture
def site(store: FourCards):
    return site_over(store.db, store.root, clock=Clock(), hasher=HASHER)


def client_of(site) -> TestClient:
    return TestClient(create_app(site), base_url=ORIGIN)


@pytest.fixture
def guest(site) -> TestClient:
    return client_of(site)


@pytest.fixture
def ron(site) -> TestClient:
    client = client_of(site)
    assert sign_in(client).status_code == 200
    return client


def listing(client: TestClient, **extra):
    response = client.post("/api/cards", json={**bar(), **extra})
    assert response.status_code == 200, response.text
    return response.json()


def ids(answer: dict) -> list[str]:
    return answer["order"]


def prices(answer: dict) -> list[int]:
    return [min(card["price"]["value"]) for card in answer["cards"]]


# --- the sort ---


@pytest.mark.parametrize("sort", ["price_asc", "price_desc"])
def test_a_guest_can_sort_by_price_inside_a_tier(guest: TestClient, sort: str) -> None:
    answer = listing(guest, sort=sort)
    assert len(answer["cards"]) == 4
    tiers = [TIER_RANK[card["evaluation"]["tier"]] for card in answer["cards"]]
    assert tiers == sorted(tiers)  # the tiers never mix
    for tier in set(tiers):
        inside = [
            min(c["price"]["value"])
            for c in answer["cards"]
            if TIER_RANK[c["evaluation"]["tier"]] == tier
        ]
        assert inside == sorted(inside, reverse=sort == "price_desc")


def test_the_default_sort_is_the_old_order_and_a_sort_changes_nothing_shown(
    guest: TestClient,
) -> None:
    default = listing(guest)
    assert listing(guest, sort="newest") == default
    sorted_ = listing(guest, sort="size_asc")
    assert sorted(ids(sorted_)) == sorted(ids(default))
    assert sorted_["count"] == default["count"]
    by_id = {card["id"]: card["evaluation"] for card in default["cards"]}
    assert all(card["evaluation"] == by_id[card["id"]] for card in sorted_["cards"])


def test_an_unknown_sort_is_refused(guest: TestClient) -> None:
    assert guest.post("/api/cards", json={**bar(), "sort": "rooms_asc"}).status_code == 422


def test_the_sort_is_a_read_that_writes_nothing(ron: TestClient, store: FourCards) -> None:
    before = store.db.read_bytes()
    listing(ron, sort="price_desc", viewed_only=True)
    assert store.db.read_bytes() == before


def test_unviewed_stay_before_viewed_under_a_sort(ron: TestClient, store: FourCards) -> None:
    store.userdata.mark_viewed(ADMIN_ID, store.dear, NOW)
    answer = listing(ron, sort="price_desc")
    assert ids(answer)[-1] == store.dear  # the dearest, but viewed: below the unviewed


# --- "רק נצפו" ---


def open_in_order(store: FourCards, *listing_ids: str) -> None:
    for minute, listing_id in enumerate(listing_ids, start=1):
        store.userdata.mark_viewed(ADMIN_ID, listing_id, NOW + timedelta(minutes=minute))


def test_viewed_only_is_the_latest_opened_first_and_only_viewed(
    ron: TestClient, store: FourCards
) -> None:
    """Opened other, then cheap, then dear: the list shows dear, cheap, other (#544 point 8)."""
    open_in_order(store, store.other, store.cheap, store.dear)
    answer = listing(ron, viewed_only=True)
    assert ids(answer) == [store.dear, store.cheap, store.other]
    assert answer["count"] == 3
    assert all(card["viewed"] for card in answer["cards"])
    assert listing(ron, viewed_only=True, sort="price_asc")["order"] == ids(answer)  # fixed order


def test_a_reopen_moves_nothing(ron: TestClient, store: FourCards) -> None:
    open_in_order(store, store.other, store.cheap)
    store.userdata.mark_viewed(ADMIN_ID, store.other, NOW + timedelta(hours=1))  # a reopen
    assert ids(listing(ron, viewed_only=True)) == [store.cheap, store.other]


def test_a_card_viewed_through_any_post_is_listed_once_at_its_earliest(
    ron: TestClient, store: FourCards
) -> None:
    first, second = sorted((store.active, store.tied))
    store.userdata.mark_viewed(ADMIN_ID, store.cheap, NOW + timedelta(minutes=5))
    store.userdata.mark_viewed(ADMIN_ID, second, NOW + timedelta(minutes=9))
    store.userdata.mark_viewed(ADMIN_ID, first, NOW + timedelta(minutes=1))
    answer = listing(ron, viewed_only=True)
    assert ids(answer) == [store.cheap, first]  # the card's earliest mark is minute 1


def test_a_guests_viewed_only_is_ignored(guest: TestClient, store: FourCards) -> None:
    assert listing(guest, viewed_only=True) == listing(guest)


def test_nothing_viewed_is_an_empty_list(ron: TestClient) -> None:
    answer = listing(ron, viewed_only=True)
    assert (answer["count"], answer["order"], answer["cards"]) == (0, [], [])


def test_a_hidden_card_is_never_in_viewed_only_whatever_show_hidden_says(
    ron: TestClient, store: FourCards
) -> None:
    open_in_order(store, store.other, store.cheap)
    store.userdata.hide(ADMIN_ID, store.cheap, NOW)
    assert ids(listing(ron, viewed_only=True)) == [store.other]
    assert ids(listing(ron, viewed_only=True, show_hidden=True)) == [store.other]
    temporary = {**bar(), "include_sublets": True, "viewed_only": True, "show_hidden": True}
    assert ids(ron.post("/api/cards", json=temporary).json()) == [store.other]


def test_viewed_only_also_follows_the_current_filter(ron: TestClient, store: FourCards) -> None:
    open_in_order(store, store.other, store.cheap, store.dear)
    in_area_30 = {**bar(whole_apartment__areas=[30], room__areas=[30]), "viewed_only": True}
    answer = ron.post("/api/cards", json=in_area_30).json()
    assert ids(answer) == [store.dear, store.cheap]  # `other`, in area 52, is outside the filter


def test_later_pages_apply_the_same_rule_and_skip_nor_repeat(
    ron: TestClient, store: FourCards
) -> None:
    open_in_order(store, store.other, store.cheap, store.dear)
    first = listing(ron, viewed_only=True, first=1)
    assert len(first["cards"]) == 1
    rest = first["order"][1:]
    page = ron.post(
        "/api/cards/by-id", json={"bar": bar(), "ids": rest, "viewed_only": True}
    ).json()
    drawn = [card["id"] for card in first["cards"]] + [card["id"] for card in page["cards"]]
    assert drawn == first["order"]
    assert page["gone"] == []
    # an unviewed card or a hidden one asked for leaves the page
    store.userdata.hide(ADMIN_ID, store.cheap, NOW)
    asked = [store.cheap, store.active, store.dear]
    page = ron.post(
        "/api/cards/by-id", json={"bar": bar(), "ids": asked, "viewed_only": True}
    ).json()
    assert [card["id"] for card in page["cards"]] == [store.dear]
    assert set(page["gone"]) == {store.cheap, store.active}


def test_by_id_ignores_a_guests_viewed_only(guest: TestClient, store: FourCards) -> None:
    page = guest.post(
        "/api/cards/by-id",
        json={"bar": bar(), "ids": [store.other, store.cheap], "viewed_only": True},
    ).json()
    assert [card["id"] for card in page["cards"]] == [store.other, store.cheap]


def test_the_viewed_time_the_store_reads_is_the_first_one(store: FourCards) -> None:
    store.userdata.mark_viewed(ADMIN_ID, store.other, NOW)
    store.userdata.mark_viewed(ADMIN_ID, store.other, NOW + timedelta(days=1))
    assert store.userdata.viewed_times(ADMIN_ID) == {store.other: NOW}
    with closing(sqlite3.connect(store.db)) as conn:
        (count,) = conn.execute("SELECT COUNT(*) FROM viewed_posts").fetchone()
    assert count == 1
    assert store.userdata.viewed_times("9" * 32) == {}


def test_the_choices_are_not_in_a_saved_profile(ron: TestClient, store: FourCards) -> None:
    before = store.userdata.get_profile(ADMIN_ID)
    listing(ron, sort="price_asc", viewed_only=True)
    assert store.userdata.get_profile(ADMIN_ID) == before
    assert write(ron, "PUT", "/api/profile", {**bar(), "sort": "price_asc"}).status_code == 422
