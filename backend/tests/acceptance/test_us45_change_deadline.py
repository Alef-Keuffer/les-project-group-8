"""US45: Change the deadline and close picking early (ADR 0009)."""

from datetime import datetime, timedelta, timezone

import pytest

from pools.models import PoolChanges
from tests.acceptance.steps import (
    CREATOR_POOL_KEYS,
    create_bet,
    create_pool,
    iso,
    join,
    pick_payload,
    sign_in,
    stored_pool,
)


@pytest.fixture
def now(clock):
    clock.now = datetime.now(timezone.utc).replace(microsecond=0)
    return clock.now


@pytest.fixture
def pool_of_ana(client, user_repo, now):
    _, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    pool = create_pool(client, ana_headers, deadline=iso(now + timedelta(days=7)))
    return pool, ana_headers, (bruno, bruno_headers)


def move_deadline(client, pool, headers, deadline: str):
    return client.patch(f"/api/pools/{pool['id']}", json={"deadline": deadline}, headers=headers)


def close_picking(client, pool, headers):
    return client.post(f"/api/pools/{pool['id']}/close", headers=headers)


# Both ways a Creator changes the deadline, for the rules they share.
CHANGES = {
    "move the deadline": lambda client, pool, headers, now: move_deadline(
        client, pool, headers, iso(now + timedelta(days=1))
    ),
    "close picking now": lambda client, pool, headers, now: close_picking(client, pool, headers),
}


@pytest.mark.ac("45.1")
@pytest.mark.parametrize("days", [14, 1], ids=["later", "earlier"])
def test_the_creator_moves_an_open_pools_deadline(client, pool_of_ana, now, days):
    # 45.1 Given my open Pool
    pool, ana, _ = pool_of_ana

    # When I set its deadline to another future time, later or earlier
    response = move_deadline(client, pool, ana, iso(now + timedelta(days=days)))

    # Then the Pool has the new deadline and stays open
    body = response.get_json()
    assert response.status_code == 200
    assert set(body) == CREATOR_POOL_KEYS
    assert (body["deadline"], body["status"]) == (iso(now + timedelta(days=days)), "OPEN")
    assert stored_pool(client, pool, ana)["deadline"] == body["deadline"]


@pytest.mark.ac("45.2")
@pytest.mark.parametrize("seconds", [-60, 0], ids=["past", "now"])
def test_a_deadline_that_is_not_in_the_future_is_refused(client, pool_of_ana, now, seconds):
    # 45.2 Given my open Pool
    pool, ana, _ = pool_of_ana

    # When I set its deadline to a time already past, or to this very moment
    response = move_deadline(client, pool, ana, iso(now + timedelta(seconds=seconds)))

    # Then it is refused and the deadline stays
    assert response.status_code == 400
    assert response.get_json() == {"error": "Field 'deadline' must be in the future."}
    assert stored_pool(client, pool, ana)["deadline"] == pool["deadline"]


@pytest.mark.no_ac("API convention: a PATCH body must hold at least one accepted field")
@pytest.mark.parametrize(
    "body, error",
    [({}, "Send at least one field to change."), ({"creator_id": "someone"}, "Field 'creator_id' is not accepted.")],
    ids=["empty", "unknown field"],
)
def test_an_edit_must_change_a_field_it_accepts(client, pool_of_ana, body, error):
    # Given my open Pool
    pool, ana, _ = pool_of_ana

    # When I send no change, or one this request doesn't take
    response = client.patch(f"/api/pools/{pool['id']}", json=body, headers=ana)

    # Then it is refused
    assert response.status_code == 400
    assert response.get_json() == {"error": error}


@pytest.mark.ac("45.3", "45.7")
def test_closing_picking_now_closes_the_pool_and_reveals_its_picks(client, pool_of_ana, now):
    # 45.3 Given my open Pool, where Bruno has a Pick
    pool, ana, (bruno, bruno_headers) = pool_of_ana
    join(client, pool, ana, bruno, bruno_headers)
    bet = create_bet(client, pool["id"], ana)
    picked = client.post(
        f"/api/pools/{pool['id']}/bets/{bet['id']}/picks",
        json=pick_payload(bet["options"][0]["id"]),
        headers=bruno_headers,
    )
    assert picked.status_code == 201, picked.get_json()

    # When I close picking now
    response = close_picking(client, pool, ana)

    # Then the deadline becomes now, the Pool is Closed, and its Picks are public
    body = response.get_json()
    assert response.status_code == 200
    assert set(body) == CREATOR_POOL_KEYS
    assert (body["deadline"], body["status"]) == (iso(now), "CLOSED")
    picks = client.get(f"/api/pools/{pool['id']}/picks", headers=ana).get_json()["picks"]
    assert [pick["user_id"] for pick in picks] == [bruno.id]


@pytest.mark.ac("45.5")
@pytest.mark.parametrize("change", CHANGES.values(), ids=CHANGES.keys())
def test_a_closed_pools_deadline_never_changes(client, pool_of_ana, clock, now, change):
    # 45.5 Given my Pool, past its deadline
    pool, ana, _ = pool_of_ana
    clock.now = now + timedelta(days=8)

    # When I move its deadline, or close picking again
    response = change(client, pool, ana, clock.now)

    # Then it is refused, and the Closed Pool keeps its deadline
    assert response.status_code == 409
    assert response.get_json() == {"error": "This pool is closed, and a closed pool never reopens."}
    assert stored_pool(client, pool, ana)["deadline"] == pool["deadline"]


@pytest.mark.ac("45.6")
@pytest.mark.parametrize("change", CHANGES.values(), ids=CHANGES.keys())
def test_only_the_creator_changes_the_deadline(client, pool_of_ana, now, change):
    # 45.6 Given a Pool I didn't create, even one I am a Member of
    pool, ana, (bruno, bruno_headers) = pool_of_ana
    join(client, pool, ana, bruno, bruno_headers)

    # When I call the API to change its deadline
    response = change(client, pool, bruno_headers, now)

    # Then it refuses with 403
    assert response.status_code == 403
    assert response.get_json() == {"error": "Only the pool's creator can edit the pool."}
    assert stored_pool(client, pool, ana)["deadline"] == pool["deadline"]


@pytest.mark.ac("45.5", "45.7")
def test_a_pool_closed_while_its_deadline_was_moving_stays_closed(client, pool_of_ana, pool_repo, now, monkeypatch):
    # Given my open Pool, which another request closes after mine has read it
    pool, ana, _ = pool_of_ana
    update_pool = pool_repo.update_pool

    def closed_first(pool_id, changes, at):
        update_pool(pool_id, PoolChanges(deadline=at), at)
        return update_pool(pool_id, changes, at)

    monkeypatch.setattr(pool_repo, "update_pool", closed_first)

    # When I move its deadline
    response = move_deadline(client, pool, ana, iso(now + timedelta(days=14)))

    # Then it is refused, and the Pool stays Closed
    assert response.status_code == 409
    assert stored_pool(client, pool, ana)["status"] == "CLOSED"
