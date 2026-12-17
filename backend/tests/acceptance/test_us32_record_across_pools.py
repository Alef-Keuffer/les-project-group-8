"""US32: A participant sees one User's Record over the Pools they select."""

import uuid
from dataclasses import replace
from datetime import datetime, timedelta, timezone

import pytest

from tests.acceptance.steps import create_bet, create_pool, seed_pick, seed_record, sign_in


def close(pool_repo, *pools) -> None:
    """Move each Pool's deadline into the past, so its Record is viewable."""
    passed = datetime.now(timezone.utc) - timedelta(seconds=1)
    ids = {pool["id"] for pool in pools}
    pool_repo.pools = [
        replace(stored, deadline=passed) if stored.id in ids else stored
        for stored in pool_repo.pools
    ]


def record_response(client, user, *pools):
    return client.get(
        f"/api/users/{user.id}/record",
        query_string=[("pool", pool["id"]) for pool in pools],
    )


@pytest.fixture
def pools_and_user(client, user_repo):
    """A creator, Ana, and three empty Pools. Tests seed Records and close the Pools they select."""
    _, headers = sign_in(user_repo, "Creator")
    ana, _ = sign_in(user_repo, "Ana")
    pools = {
        name: create_pool(client, headers, name=name)
        for name in ("Pool A", "Pool B", "Pool C")
    }
    return headers, ana, pools


@pytest.mark.ac("32.1")
def test_selected_pool_records_are_summed_and_named(client, pool_repo, pick_repo, pools_and_user):
    # AC 32.1: A is 2/1, B is 1/2, unselected C is 7/0; the combined Record is 3/3.
    headers, ana, pools = pools_and_user
    seed_record(client, pool_repo, pick_repo, ana, pools["Pool A"], headers, 2, 1)
    seed_record(client, pool_repo, pick_repo, ana, pools["Pool B"], headers, 1, 2)
    seed_record(client, pool_repo, pick_repo, ana, pools["Pool C"], headers, 7, 0)
    close(pool_repo, pools["Pool A"], pools["Pool B"], pools["Pool C"])

    response = record_response(client, ana, pools["Pool A"], pools["Pool B"])

    assert response.status_code == 200
    assert response.get_json() == {
        "user": {"id": ana.id, "name": "Ana"},
        "pools": [
            {"id": pools["Pool A"]["id"], "name": "Pool A"},
            {"id": pools["Pool B"]["id"], "name": "Pool B"},
        ],
        "wins": 3,
        "losses": 3,
        "pools_resolved": 2,
        "pools_won": 2,
    }


@pytest.mark.ac("32.2")
def test_only_resolved_answered_picks_count(client, pool_repo, pick_repo, pools_and_user):
    # AC 32.2: one win, one loss, two unresolved Picks and an unanswered resolved Bet.
    headers, ana, pools = pools_and_user
    pool = pools["Pool A"]
    seed_pick(client, pool_repo, pick_repo, ana, pool, headers, winner=0)
    seed_pick(client, pool_repo, pick_repo, ana, pool, headers, winner=1)
    for _ in range(2):
        seed_pick(client, pool_repo, pick_repo, ana, pool, headers)
    unanswered = create_bet(client, pool["id"], headers)
    pool_repo.resolve_bet(pool["id"], unanswered["id"], unanswered["options"][0]["id"])
    close(pool_repo, pool)

    response = record_response(client, ana, pool)

    assert response.status_code == 200
    assert response.get_json()["wins"] == 1
    assert response.get_json()["losses"] == 1


@pytest.mark.ac("32.3")
def test_user_without_resolved_picks_has_zero_record(client, pool_repo, pick_repo, pools_and_user):
    # AC 32.3
    headers, ana, pools = pools_and_user
    pool = pools["Pool A"]
    seed_pick(client, pool_repo, pick_repo, ana, pool, headers)
    close(pool_repo, pool)

    response = record_response(client, ana, pool)

    assert response.status_code == 200
    assert response.get_json()["wins"] == 0
    assert response.get_json()["losses"] == 0


@pytest.mark.ac("32.4")
def test_pool_listed_twice_is_counted_once(client, pool_repo, pick_repo, pools_and_user):
    # AC 32.4
    headers, ana, pools = pools_and_user
    pool = pools["Pool A"]
    seed_record(client, pool_repo, pick_repo, ana, pool, headers, 2, 1)
    close(pool_repo, pool)

    response = record_response(client, ana, pool, pool)

    body = response.get_json()
    assert response.status_code == 200
    assert body["wins"] == 2
    assert body["losses"] == 1
    assert body["pools"] == [{"id": pool["id"], "name": "Pool A"}]


@pytest.mark.ac("32.5")
def test_removing_a_pool_leaves_only_the_selected_record(client, pool_repo, pick_repo, pools_and_user):
    # AC 32.5
    headers, ana, pools = pools_and_user
    seed_record(client, pool_repo, pick_repo, ana, pools["Pool A"], headers, 2, 1)
    seed_record(client, pool_repo, pick_repo, ana, pools["Pool B"], headers, 1, 2)
    close(pool_repo, pools["Pool A"], pools["Pool B"])

    combined = record_response(client, ana, pools["Pool A"], pools["Pool B"])
    only_a = record_response(client, ana, pools["Pool A"])

    assert (combined.get_json()["wins"], combined.get_json()["losses"]) == (3, 3)
    assert only_a.status_code == 200
    assert (only_a.get_json()["wins"], only_a.get_json()["losses"]) == (2, 1)
    assert only_a.get_json()["pools"] == [{"id": pools["Pool A"]["id"], "name": "Pool A"}]


@pytest.mark.ac("34.12")  # replaces 32.6
def test_no_selected_pools_returns_an_explanation(client, user_repo):
    # AC 34.12: no Record of no Pools can be asked for (32.6 said no aggregate is presented as an all-Pool Record).
    ana, _ = sign_in(user_repo, "Ana")

    response = client.get(f"/api/users/{ana.id}/record")

    assert response.status_code == 400
    assert response.get_json() == {"error": "Select at least one pool."}


@pytest.mark.parametrize("pool_id", [str(uuid.uuid4()), "invalid"])
@pytest.mark.ac("32.7")
def test_unknown_pool_is_rejected(client, pool_repo, user_repo, pool_id):
    # AC 32.7
    ana, _ = sign_in(user_repo, "Ana")

    response = client.get(f"/api/users/{ana.id}/record?pool={pool_id}")

    assert response.status_code == 404
    assert response.get_json() == {"error": "Pool not found."}


@pytest.mark.ac("32.7")
def test_open_pool_is_rejected_with_an_explanation(client, user_repo, pools_and_user):
    # AC 32.7: still before its deadline.
    _, ana, pools = pools_and_user

    response = record_response(client, ana, pools["Pool A"])

    assert response.status_code == 409
    assert response.get_json() == {
        "error": "Pool 'Pool A' is still open; its Record is not available before its deadline."
    }


@pytest.mark.ac("32.7")
def test_one_open_pool_rejects_the_whole_selection(client, pool_repo, pick_repo, pools_and_user):
    # AC 32.7: no Record including the other, closed Pool is disclosed either.
    headers, ana, pools = pools_and_user
    seed_record(client, pool_repo, pick_repo, ana, pools["Pool A"], headers, 2, 1)
    close(pool_repo, pools["Pool A"])

    response = record_response(client, ana, pools["Pool A"], pools["Pool B"])

    assert response.status_code == 409
    assert set(response.get_json()) == {"error"}


@pytest.mark.ac("32.7")
def test_unknown_user_is_rejected(client, pool_repo, pools_and_user):
    # AC 32.7: the selected User must exist, and no Record is returned.
    _, _, pools = pools_and_user
    close(pool_repo, pools["Pool A"])

    response = client.get(
        f"/api/users/{uuid.uuid4()}/record",
        query_string=[("pool", pools["Pool A"]["id"])],
    )

    assert response.status_code == 404
    assert response.get_json() == {"error": "User not found."}
