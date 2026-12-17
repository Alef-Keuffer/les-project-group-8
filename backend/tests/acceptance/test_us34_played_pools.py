"""US34: A User's Record over the Pools they played, with Pool wins."""

import uuid
from dataclasses import replace
from datetime import datetime, timedelta, timezone

import pytest

from tests.acceptance.steps import create_bet, create_pool, join, seed_pick, seed_record, sign_in


@pytest.fixture
def people(user_repo):
    """Ana creates the Pools; Bruno and Carla play in them.

    Equal Records sort by user_id ascending, so Bruno's id is after Carla's.
    A rank that crowns only the first row then omits him from their tie.
    """
    carla_id = "10000000-0000-4000-8000-000000000001"
    bruno_id = "20000000-0000-4000-8000-000000000002"
    return (
        sign_in(user_repo, "Ana"),
        sign_in(user_repo, "Bruno", user_id=bruno_id),
        sign_in(user_repo, "Carla", user_id=carla_id),
    )


def close(pool_repo, *pools) -> None:
    passed = datetime.now(timezone.utc) - timedelta(seconds=1)
    ids = {pool["id"] for pool in pools}
    pool_repo.pools = [replace(stored, deadline=passed) if stored.id in ids else stored for stored in pool_repo.pools]


def played_pools(client, user, headers=None) -> list[dict]:
    """The Pools the Record page offers for `user`, to the viewer the headers sign in."""
    response = client.get(f"/api/users/{user.id}/record/pools", headers=headers or {})
    assert response.status_code == 200
    return response.get_json()["pools"]


def played(pool, *, listed=True, viewer_played=False) -> dict:
    return {"id": pool["id"], "name": pool["name"], "listed": listed, "viewer_played": viewer_played}


@pytest.mark.ac("34.1")
def test_only_closed_pools_with_a_pick_are_listed_by_name(client, pool_repo, pick_repo, people):
    # 34.1 Given Bruno has Picks in closed Pools A and B, none in closed Pool C, and one in open Pool D
    (_, ana_headers), (bruno, _), _ = people
    pool_b, pool_a, pool_c, pool_d = (create_pool(client, ana_headers, name=name) for name in "BACD")
    for pool in (pool_a, pool_b, pool_d):
        seed_pick(client, pool_repo, pick_repo, bruno, pool, ana_headers)
    close(pool_repo, pool_a, pool_b, pool_c)

    # When anyone lists his played Pools
    # Then they get A and B, ordered by name
    assert played_pools(client, bruno) == [played(pool_a), played(pool_b)]


@pytest.mark.ac("34.1")
def test_a_pool_counts_once_however_many_picks(client, pool_repo, pick_repo, people):
    (_, ana_headers), (bruno, _), _ = people
    pool = create_pool(client, ana_headers, name="A")
    seed_record(client, pool_repo, pick_repo, bruno, pool, ana_headers, wins=2, losses=1)
    close(pool_repo, pool)

    assert played_pools(client, bruno) == [played(pool)]


@pytest.mark.ac("34.2")
def test_a_user_without_a_pick_in_a_closed_pool_is_named_with_none(client, pool_repo, pick_repo, people):
    # 34.2 Given Bruno has a Pick only in an open Pool
    (_, ana_headers), (bruno, _), _ = people
    seed_pick(client, pool_repo, pick_repo, bruno, create_pool(client, ana_headers), ana_headers)

    # When anyone lists his played Pools
    response = client.get(f"/api/users/{bruno.id}/record/pools")

    # Then he is named, so his Record page can say he has none
    assert (response.status_code, response.get_json()) == (
        200,
        {"user": {"id": bruno.id, "name": "Bruno"}, "pools": []},
    )


@pytest.mark.parametrize("user_id", [str(uuid.uuid4()), "not-a-uuid"])
@pytest.mark.no_ac("API convention: an unknown or malformed user id is 404")
def test_an_unknown_user_gets_404(client, user_id):
    response = client.get(f"/api/users/{user_id}/record/pools")

    assert (response.status_code, response.get_json()) == (404, {"error": "User not found."})


@pytest.mark.ac("34.5", "37.5")
def test_an_unlisted_pool_shows_only_to_its_members(client, pool_repo, pick_repo, people):
    # 34.5 Given Bruno played in Ana's closed unlisted Pool, and Carla is not a Member
    (ana, ana_headers), (bruno, bruno_headers), (_, carla_headers) = people
    pool = create_pool(client, ana_headers, name="Secret derby", listed=False)
    join(client, pool, ana_headers, bruno, bruno_headers)
    seed_pick(client, pool_repo, pick_repo, bruno, pool, ana_headers)
    close(pool_repo, pool)

    # Then its Member Ana sees it; Carla and a logged-out visitor do not
    assert played_pools(client, bruno, ana_headers) == [played(pool, listed=False)]
    assert played_pools(client, bruno, carla_headers) == []
    assert played_pools(client, bruno) == []

    # And once Bruno leaves it, his own list leaves it out too (ADR 0008)
    assert client.delete(f"/api/pools/{pool['id']}/members/me", headers=bruno_headers).status_code == 204
    assert played_pools(client, bruno, bruno_headers) == []


@pytest.mark.ac("34.6")
def test_viewer_played_marks_the_pools_played_together(client, pool_repo, pick_repo, people):
    # 34.6 Given Bruno played closed Pools A and B, and Carla played B only
    (_, ana_headers), (bruno, bruno_headers), (carla, carla_headers) = people
    pool_a, pool_b = (create_pool(client, ana_headers, name=name) for name in "AB")
    for pool in (pool_a, pool_b):
        seed_pick(client, pool_repo, pick_repo, bruno, pool, ana_headers)
    seed_pick(client, pool_repo, pick_repo, carla, pool_b, ana_headers)
    close(pool_repo, pool_a, pool_b)

    # Then on Bruno's list, Carla played B with him; on his own, he played both
    assert played_pools(client, bruno, carla_headers) == [played(pool_a), played(pool_b, viewer_played=True)]
    assert played_pools(client, bruno, bruno_headers) == [
        played(pool_a, viewer_played=True),
        played(pool_b, viewer_played=True),
    ]


@pytest.mark.ac("34.10")
def test_pool_wins_count_first_place_in_resolved_pools(client, pool_repo, pick_repo, people):
    # 34.10 Given, against Carla, Bruno is first alone in one resolved Pool, tied first in
    # another, second in a third, and leads a Pool with a Bet still unresolved
    (_, ana_headers), (bruno, _), (carla, _) = people
    records = {  # Pool: (Bruno's wins, losses), (Carla's wins, losses)
        "Alone": ((2, 0), (1, 0)),
        "Tied": ((1, 0), (1, 0)),
        "Second": ((0, 1), (1, 0)),
        "Unresolved": ((1, 0), (0, 1)),
    }
    pools = {name: create_pool(client, ana_headers, name=name) for name in records}
    for name, ((bruno_wins, bruno_losses), (carla_wins, carla_losses)) in records.items():
        seed_record(client, pool_repo, pick_repo, bruno, pools[name], ana_headers, bruno_wins, bruno_losses)
        seed_record(client, pool_repo, pick_repo, carla, pools[name], ana_headers, carla_wins, carla_losses)
    create_bet(client, pools["Unresolved"]["id"], ana_headers)
    # And a closed Pool with no Bets, which is never resolved
    pools["Empty"] = create_pool(client, ana_headers, name="Empty")
    close(pool_repo, *pools.values())

    # When his Record covers all five
    response = client.get(
        f"/api/users/{bruno.id}/record",
        query_string=[("pool", pool["id"]) for pool in pools.values()],
    )

    # Then he has 2 Pool wins of 3 resolved Pools
    body = response.get_json()
    assert response.status_code == 200
    assert (body["pools_resolved"], body["pools_won"]) == (3, 2)
