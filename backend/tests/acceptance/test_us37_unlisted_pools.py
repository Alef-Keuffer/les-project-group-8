"""US37: Unlisted Pools (ADR 0011)."""

import uuid
from dataclasses import replace
from datetime import datetime, timedelta, timezone

import pytest

from tests.acceptance.steps import create_bet, create_pool, join, seed_record, sign_in

NOT_FOUND = (404, {"error": "Pool not found."})


@pytest.fixture
def unlisted(client, user_repo):
    """Ana's unlisted Pool, Bruno its Member, and Carla, who is not."""
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    _, carla_headers = sign_in(user_repo, name="Carla")
    pool = create_pool(client, ana_headers, name="Secret derby", listed=False)
    join(client, pool, ana_headers, bruno, bruno_headers)
    return pool, (ana, ana_headers), (bruno, bruno_headers), carla_headers


def close(pool_repo, pool):
    passed = datetime.now(timezone.utc) - timedelta(seconds=1)
    pool_repo.pools = [replace(p, deadline=passed) if p.id == pool["id"] else p for p in pool_repo.pools]


def read(client, path, headers=None):
    response = client.get(f"/api/{path}", headers=headers or {})
    return response.status_code, response.get_json()


def preview(pool, creator, *, membership: str = "none") -> dict:
    return {
        "view": "preview",
        "id": pool["id"],
        "name": "Secret derby",
        "description": pool["description"],
        "deadline": pool["deadline"],
        "status": "OPEN",
        "creator": {"id": creator.id, "name": creator.name},
        "listed": False,
        "membership": membership,
    }


@pytest.mark.ac("37.1")
def test_a_new_pool_is_unlisted_unless_the_creator_lists_it(client, user_repo):
    # 37.1 Given I am creating a Pool
    _, headers = sign_in(user_repo, name="Ana")

    # When I leave "Listed" unticked, or tick it
    default = client.post(
        "/api/pools", json={"name": "Quiet", "deadline": "2099-01-01T00:00:00Z"}, headers=headers
    )
    listed = create_pool(client, headers, name="Open to all", listed=True)

    # Then the first Pool is unlisted and the second listed
    assert default.status_code == 201
    assert (default.get_json()["listed"], listed["listed"]) == (False, True)


@pytest.mark.no_ac("input validation: listed must be a boolean")
def test_listed_must_be_a_boolean(client, user_repo):
    _, headers = sign_in(user_repo, name="Ana")

    response = client.post(
        "/api/pools", json={"name": "Quiet", "deadline": "2099-01-01T00:00:00Z", "listed": "yes"}, headers=headers
    )

    assert (response.status_code, response.get_json()) == (400, {"error": "Field 'listed' must be true or false."})


@pytest.mark.parametrize("logged_in", [True, False], ids=["non-member", "logged-out"])
@pytest.mark.ac("37.2")
def test_a_non_member_sees_only_the_preview(client, unlisted, logged_in):
    # 37.2 Given an unlisted Pool, and I am not a Member (logged out included)
    pool, (ana, _), _, carla_headers = unlisted

    # When I open its link
    status, body = read(client, f"pools/{pool['id']}", carla_headers if logged_in else None)

    # Then I see only what I need to ask to join
    assert status == 200
    assert body == preview(pool, ana)


@pytest.mark.ac("37.2", "37.3")
def test_a_pending_requester_sees_only_the_preview_and_gets_404_for_details(client, unlisted, pool_repo):
    # Given an unlisted Pool, and Carla has a pending Join request (a row in memberships)
    pool, (ana, _), (bruno, _), carla_headers = unlisted
    assert client.post(f"/api/pools/{pool['id']}/requests", headers=carla_headers).status_code == 201

    # When she opens its link
    status, body = read(client, f"pools/{pool['id']}", carla_headers)

    # Then she still sees only the preview, with membership "requested"
    assert status == 200
    assert body == preview(pool, ana, membership="requested")

    # And Leaderboard, Picks and Record return 404 both while open and after closing
    hidden = (
        f"pools/{pool['id']}/leaderboard",
        f"pools/{pool['id']}/picks",
        f"users/{bruno.id}/record?pool={pool['id']}",
    )
    assert [read(client, path, carla_headers) for path in hidden] == [NOT_FOUND] * 3
    close(pool_repo, pool)
    assert [read(client, path, carla_headers) for path in hidden] == [NOT_FOUND] * 3


@pytest.mark.no_ac("counterpart of 37.2: a Member gets the full view")
def test_a_member_reads_all_of_it(client, unlisted):
    pool, _, (_, bruno_headers), _ = unlisted

    status, body = read(client, f"pools/{pool['id']}", bruno_headers)

    assert (status, body["view"], body["membership"]) == (200, "full", "member")


@pytest.mark.ac("37.3")
def test_a_non_member_gets_404_for_the_leaderboard_and_picks(client, unlisted, pool_repo):
    # 37.3 Given an unlisted Pool past its deadline, and I am not a Member
    pool, _, (_, bruno_headers), carla_headers = unlisted
    close(pool_repo, pool)

    # When I ask the API for its Leaderboard or Picks
    refused = [
        read(client, f"pools/{pool['id']}/leaderboard", carla_headers),
        read(client, f"pools/{pool['id']}/leaderboard"),
        read(client, f"pools/{pool['id']}/picks", carla_headers),
    ]

    # Then I get 404, as for an unknown Pool, while a Member reads both
    assert refused == [NOT_FOUND] * 3
    assert read(client, f"pools/{pool['id']}/leaderboard", bruno_headers)[0] == 200
    assert read(client, f"pools/{pool['id']}/picks", bruno_headers)[0] == 200


@pytest.mark.ac("37.4")
def test_a_former_member_sees_the_preview_and_their_picks_still_count(client, unlisted, pool_repo, pick_repo):
    # 37.4 Given Bruno has a winning Pick in an unlisted Pool, and leaves it
    pool, (_, ana_headers), (bruno, bruno_headers), _ = unlisted
    seed_record(client, pool_repo, pick_repo, bruno, pool, ana_headers, wins=1, losses=0)
    assert client.delete(f"/api/pools/{pool['id']}/members/me", headers=bruno_headers).status_code == 204
    close(pool_repo, pool)

    # When he opens its link
    status, body = read(client, f"pools/{pool['id']}", bruno_headers)

    # Then he sees the preview, and his Pick still counts for the Members
    assert (status, body["view"], body["membership"]) == (200, "preview", "none")
    _, board = read(client, f"pools/{pool['id']}/leaderboard", ana_headers)
    assert [(entry["user"]["name"], entry["wins"]) for entry in board] == [("Bruno", 1)]


@pytest.mark.ac("37.5")
def test_a_record_leaves_out_unlisted_pools_the_viewer_is_not_in(client, unlisted, pool_repo, pick_repo):
    # 37.5 Given Bruno played in an unlisted Pool, and left it
    pool, (_, ana_headers), (bruno, bruno_headers), carla_headers = unlisted
    seed_record(client, pool_repo, pick_repo, bruno, pool, ana_headers, wins=1, losses=0)
    close(pool_repo, pool)
    path = f"users/{bruno.id}/record?pool={pool['id']}"
    assert read(client, path, ana_headers)[0] == 200
    client.delete(f"/api/pools/{pool['id']}/members/me", headers=bruno_headers)

    # When someone who is not a Member asks for his Record over it, Bruno included
    refused = [read(client, path, carla_headers), read(client, path), read(client, path, bruno_headers)]

    # Then the Pool counts as unknown
    assert refused == [NOT_FOUND] * 3


@pytest.mark.ac("37.5")
def test_an_open_unlisted_pool_returns_404_not_409_for_record_to_non_members(client, user_repo, unlisted):
    # Given an open unlisted Pool, a non-Member, a pending requester, and a logged-out viewer
    pool, _, (bruno, bruno_headers), carla_headers = unlisted
    _, diogo_headers = sign_in(user_repo, name="Diogo")
    assert client.post(f"/api/pools/{pool['id']}/requests", headers=carla_headers).status_code == 201
    path = f"users/{bruno.id}/record?pool={pool['id']}"

    # When non-Members ask for Bruno's Record on the open Pool
    refused = [read(client, path, diogo_headers), read(client, path, carla_headers), read(client, path)]

    # Then they get 404 instead of the 409 "still open" explanation a Member gets
    assert refused == [NOT_FOUND] * 3
    assert read(client, path, bruno_headers) == (
        409,
        {"error": "Pool 'Secret derby' is still open; its Record is not available before its deadline."},
    )


@pytest.mark.ac("37.6")
def test_a_listed_pool_is_readable_by_anyone(client, user_repo, pool_repo):
    # 37.6 Given a listed Pool
    _, ana_headers = sign_in(user_repo, name="Ana")
    pool = create_pool(client, ana_headers, listed=True)
    close(pool_repo, pool)

    # When anyone opens it, logged out included
    status, body = read(client, f"pools/{pool['id']}")

    # Then they can read all of it
    assert (status, body["view"]) == (200, "full")
    assert read(client, f"pools/{pool['id']}/leaderboard") == (200, [])


@pytest.mark.ac("37.7")
def test_an_unlisted_pool_is_not_in_the_list(client, unlisted, user_repo):
    # 37.7 Given an unlisted Pool and a listed one
    _, (_, ana_headers), (_, bruno_headers), _ = unlisted
    listed = create_pool(client, ana_headers, name="Open to all", listed=True)

    # When anyone lists the Pools, its Members included
    seen = [read(client, "pools", headers)[1] for headers in (ana_headers, bruno_headers, None)]

    # Then only the listed Pool is there
    assert [[pool["id"] for pool in pools] for pools in seen] == [[listed["id"]]] * 3


@pytest.mark.no_ac("extends the 404-not-403 rule of 37.3 to resolving a Bet")
def test_a_non_member_gets_404_when_resolving_a_bet_in_an_unlisted_pool(client, unlisted, pool_repo):
    # Given an unlisted Pool with a Bet and a listed Pool with a Bet
    pool, (_, ana_headers), (_, bruno_headers), carla_headers = unlisted
    unlisted_bet = create_bet(client, pool["id"], ana_headers)
    listed = create_pool(client, ana_headers, name="Open to all", listed=True)
    listed_bet = create_bet(client, listed["id"], ana_headers)
    close(pool_repo, pool)
    close(pool_repo, listed)

    def attempt(target_pool, bet_id, headers, outcome_id):
        response = client.post(
            f"/api/pools/{target_pool['id']}/bets/{bet_id}/resolve",
            json={"winning_outcome_id": outcome_id},
            headers=headers,
        )
        return response.status_code, response.get_json()

    # When a non-Member tries to resolve a real or unknown Bet on the unlisted Pool
    unlisted_real = attempt(pool, unlisted_bet["id"], carla_headers, unlisted_bet["options"][0]["id"])
    unlisted_unknown = attempt(pool, str(uuid.uuid4()), carla_headers, unlisted_bet["options"][0]["id"])
    # While a non-Creator on a listed Pool (or a non-Creator Member) still gets 403
    listed_real = attempt(listed, listed_bet["id"], carla_headers, listed_bet["options"][0]["id"])
    member_real = attempt(pool, unlisted_bet["id"], bruno_headers, unlisted_bet["options"][0]["id"])

    forbidden = (403, {"error": "Only the pool's decider can resolve its bets."})
    assert (unlisted_real, unlisted_unknown) == (NOT_FOUND, NOT_FOUND)
    assert (listed_real, member_real) == (forbidden, forbidden)
