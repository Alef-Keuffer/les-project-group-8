"""US35: Request to join and leave a Pool (ADR 0011)."""

from dataclasses import replace
from datetime import datetime, timedelta, timezone

import pytest

from pools.answers import ChoiceAnswer
from tests.acceptance.steps import bearer, create_bet, create_pool, expired_token, join, pick_payload, sign_in


@pytest.fixture
def pool_of_ana(client, user_repo):
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    pool = create_pool(client, ana_headers)
    return pool, (ana, ana_headers), (bruno, bruno_headers)


def ask(client, pool, headers):
    return client.post(f"/api/pools/{pool['id']}/requests", headers=headers)


def membership(client, pool, headers=None) -> str:
    response = client.get(f"/api/pools/{pool['id']}", headers=headers or {})
    assert response.status_code == 200
    return response.get_json()["membership"]


def requests_seen_by(client, pool, headers):
    return client.get(f"/api/pools/{pool['id']}/requests", headers=headers)


def close(pool_repo, pool):
    passed = datetime.now(timezone.utc) - timedelta(seconds=1)
    pool_repo.pools = [replace(p, deadline=passed) if p.id == pool["id"] else p for p in pool_repo.pools]


@pytest.mark.ac("35.1")
def test_a_request_to_join_is_pending_until_approved(client, pool_of_ana):
    # 35.1 Given an open Pool, and I am logged in but not a Member
    pool, _, (bruno, bruno_headers) = pool_of_ana
    assert membership(client, pool, bruno_headers) == "none"

    # When I click Request to join
    response = ask(client, pool, bruno_headers)

    # Then my Join request is pending and I am not yet a Member
    assert response.status_code == 201
    assert response.get_json() == {
        "pool_id": pool["id"],
        "user": {"id": bruno.id, "name": "Bruno"},
        "status": "requested",
        "created_at": response.get_json()["created_at"],
    }
    assert membership(client, pool, bruno_headers) == "requested"


@pytest.mark.no_ac("API convention: a repeated request is idempotent")
def test_asking_twice_returns_the_same_pending_request(client, pool_of_ana):
    pool, _, (_, bruno_headers) = pool_of_ana
    first = ask(client, pool, bruno_headers)

    again = ask(client, pool, bruno_headers)

    assert again.status_code == 200
    assert again.get_json() == first.get_json()


@pytest.mark.ac("35.2")
def test_the_creator_approves_a_request(client, pool_of_ana):
    # 35.2 Given a pending Join request
    pool, (_, ana_headers), (bruno, bruno_headers) = pool_of_ana
    ask(client, pool, bruno_headers)

    # When the Creator approves it
    response = client.post(f"/api/pools/{pool['id']}/requests/{bruno.id}/approve", headers=ana_headers)

    # Then its User is a Member and can make Picks
    assert response.status_code == 200
    assert response.get_json()["status"] == "member"
    assert membership(client, pool, bruno_headers) == "member"
    assert requests_seen_by(client, pool, ana_headers).get_json() == []
    bet = create_bet(client, pool["id"], ana_headers)
    picked = client.post(
        f"/api/pools/{pool['id']}/bets/{bet['id']}/picks",
        json=pick_payload(bet["options"][0]["id"]),
        headers=bruno_headers,
    )
    assert picked.status_code == 201


@pytest.mark.ac("35.3")
def test_the_creator_rejects_a_request_and_the_user_can_ask_again(client, pool_of_ana):
    # 35.3 Given a pending Join request
    pool, (_, ana_headers), (bruno, bruno_headers) = pool_of_ana
    ask(client, pool, bruno_headers)

    # When the Creator rejects it
    response = client.delete(f"/api/pools/{pool['id']}/requests/{bruno.id}", headers=ana_headers)

    # Then the request is deleted, and its User can ask again
    assert response.status_code == 204
    assert membership(client, pool, bruno_headers) == "none"
    assert ask(client, pool, bruno_headers).status_code == 201


@pytest.mark.ac("35.4")
def test_i_cancel_my_pending_request(client, pool_of_ana):
    # 35.4 Given my pending Join request
    pool, _, (_, bruno_headers) = pool_of_ana
    ask(client, pool, bruno_headers)

    # When I cancel it
    response = client.delete(f"/api/pools/{pool['id']}/requests/me", headers=bruno_headers)

    # Then the request is deleted
    assert response.status_code == 204
    assert membership(client, pool, bruno_headers) == "none"
    again = client.delete(f"/api/pools/{pool['id']}/requests/me", headers=bruno_headers)
    assert again.status_code == 404
    assert again.get_json() == {"error": "Join request not found."}


@pytest.mark.ac("35.5")
def test_a_non_member_cannot_pick(client, pool_of_ana, pick_repo):
    # 35.5 Given I am not a Member of an open Pool, even with a pending request
    pool, (_, ana_headers), (_, bruno_headers) = pool_of_ana
    bet = create_bet(client, pool["id"], ana_headers)
    ask(client, pool, bruno_headers)

    # When I try to make a Pick
    response = client.post(
        f"/api/pools/{pool['id']}/bets/{bet['id']}/picks",
        json=pick_payload(bet["options"][0]["id"]),
        headers=bruno_headers,
    )

    # Then the API refuses with 403 and saves nothing
    assert response.status_code == 403
    assert response.get_json() == {"error": "Only members of this pool can make picks."}
    assert pick_repo.picks == {}


@pytest.mark.ac("35.6")
def test_the_creator_is_a_member_and_cannot_leave(client, pool_of_ana):
    # 35.6 Given I created a Pool
    pool, (_, ana_headers), _ = pool_of_ana

    # When I open it, or try to leave or ask to join it
    seen = membership(client, pool, ana_headers)
    left = client.delete(f"/api/pools/{pool['id']}/members/me", headers=ana_headers)
    asked = ask(client, pool, ana_headers)

    # Then I am a Member, and leaving is refused
    assert seen == "member"
    assert pool["membership"] == "member"
    assert (left.status_code, left.get_json()) == (409, {"error": "The creator can't leave their pool."})
    assert (asked.status_code, asked.get_json()) == (409, {"error": "You are already a member of this pool."})


@pytest.mark.parametrize("closed", [False, True], ids=["before", "after"])
@pytest.mark.ac("35.7")
def test_a_member_leaves_and_keeps_their_picks(client, pool_of_ana, pool_repo, pick_repo, closed):
    # 35.7 Given I am a Member with Picks, before or after the deadline
    pool, (_, ana_headers), (bruno, bruno_headers) = pool_of_ana
    join(client, pool, ana_headers, bruno, bruno_headers)
    bet = create_bet(client, pool["id"], ana_headers)
    option = bet["options"][1]["id"]
    client.post(f"/api/pools/{pool['id']}/bets/{bet['id']}/picks", json=pick_payload(option), headers=bruno_headers)
    if closed:
        close(pool_repo, pool)

    # When I leave the Pool
    response = client.delete(f"/api/pools/{pool['id']}/members/me", headers=bruno_headers)

    # Then I am no longer a Member, and my Picks stay (ADR 0008)
    assert response.status_code == 204
    assert membership(client, pool, bruno_headers) == "none"
    assert pick_repo.get(bet["id"], bruno.id).answer == ChoiceAnswer(option)
    again = client.delete(f"/api/pools/{pool['id']}/members/me", headers=bruno_headers)
    assert (again.status_code, again.get_json()) == (404, {"error": "You are not a member of this pool."})


@pytest.mark.ac("35.8")
def test_joining_needs_a_login(client, pool_of_ana):
    # 35.8 Given I am logged out on an open Pool
    pool, _, _ = pool_of_ana

    # When I ask to join, or open the Pool
    response = client.post(f"/api/pools/{pool['id']}/requests")

    # Then I must log in first, and the Pool shows me as no Member
    assert response.status_code == 401
    assert membership(client, pool) == "none"


@pytest.mark.ac("35.9")
def test_after_the_deadline_requests_stay_but_cannot_be_made_or_approved(client, pool_of_ana, user_repo, pool_repo):
    # 35.9 Given a Pool past its deadline, with a request made before it
    pool, (_, ana_headers), (bruno, bruno_headers) = pool_of_ana
    _, carla_headers = sign_in(user_repo, name="Carla")
    ask(client, pool, bruno_headers)
    close(pool_repo, pool)

    # When someone asks to join, or the Creator approves the pending request
    asked = ask(client, pool, carla_headers)
    approved = client.post(f"/api/pools/{pool['id']}/requests/{bruno.id}/approve", headers=ana_headers)

    # Then both are refused, and the pending request stays listed
    closed = {"error": "Join requests are closed for this pool."}
    assert (asked.status_code, asked.get_json()) == (409, closed)
    assert (approved.status_code, approved.get_json()) == (409, closed)
    assert [item["user"]["id"] for item in requests_seen_by(client, pool, ana_headers).get_json()] == [bruno.id]
    assert client.delete(f"/api/pools/{pool['id']}/requests/me", headers=bruno_headers).status_code == 204


@pytest.mark.ac("35.10")
def test_only_the_creator_sees_and_decides_requests(client, pool_of_ana, user_repo):
    # 35.10 Given pending requests from Bruno then Carla
    pool, (_, ana_headers), (bruno, bruno_headers) = pool_of_ana
    carla, carla_headers = sign_in(user_repo, name="Carla")
    ask(client, pool, bruno_headers)
    ask(client, pool, carla_headers)

    # When the Creator and someone else ask for them
    seen = requests_seen_by(client, pool, ana_headers)
    refused = [
        requests_seen_by(client, pool, bruno_headers),
        client.post(f"/api/pools/{pool['id']}/requests/{carla.id}/approve", headers=bruno_headers),
        client.delete(f"/api/pools/{pool['id']}/requests/{carla.id}", headers=bruno_headers),
    ]

    # Then only the Creator sees them, oldest first, and nobody else decides them
    assert seen.status_code == 200
    assert [(item["user"]["id"], item["user"]["name"]) for item in seen.get_json()] == [
        (bruno.id, "Bruno"), (carla.id, "Carla"),
    ]
    not_creator = {"error": "Only the pool's creator can manage join requests."}
    assert [(r.status_code, r.get_json()) for r in refused] == [(403, not_creator)] * 3
    assert membership(client, pool, carla_headers) == "requested"


@pytest.mark.no_ac("API convention: an unknown Join request is 404")
def test_approving_or_rejecting_an_unknown_request_is_404(client, pool_of_ana):
    pool, (_, ana_headers), (bruno, _) = pool_of_ana

    approved = client.post(f"/api/pools/{pool['id']}/requests/{bruno.id}/approve", headers=ana_headers)
    rejected = client.delete(f"/api/pools/{pool['id']}/requests/{bruno.id}", headers=ana_headers)

    assert [(r.status_code, r.get_json()) for r in (approved, rejected)] == [
        (404, {"error": "Join request not found."}),
    ] * 2


@pytest.mark.no_ac("security: the requester comes from the token")
def test_the_requester_comes_from_the_token_not_the_body(client, pool_of_ana, user_repo):
    pool, _, (bruno, bruno_headers) = pool_of_ana
    carla, _ = sign_in(user_repo, name="Carla")

    response = client.post(f"/api/pools/{pool['id']}/requests", json={"user_id": carla.id}, headers=bruno_headers)

    assert (response.status_code, response.get_json()) == (400, {"error": "Field 'user_id' is not accepted."})


@pytest.mark.no_ac("auth convention: a bad token is 401")
def test_a_bad_token_on_a_pool_read_is_401(client, pool_of_ana):
    pool, (ana, _), _ = pool_of_ana

    response = client.get(f"/api/pools/{pool['id']}", headers=bearer(expired_token(ana.id)))

    assert response.status_code == 401


@pytest.mark.ac("35.1")
def test_the_pool_list_shows_each_pools_membership_for_the_viewer(client, pool_of_ana, user_repo):
    pool, (_, ana_headers), (_, bruno_headers) = pool_of_ana
    ask(client, pool, bruno_headers)

    def listed(headers):
        return [(item["id"], item["membership"]) for item in client.get("/api/pools", headers=headers).get_json()]

    assert listed(ana_headers) == [(pool["id"], "member")]
    assert listed(bruno_headers) == [(pool["id"], "requested")]
    assert listed({}) == [(pool["id"], "none")]


@pytest.mark.no_ac("concurrency: simultaneous requests")
def test_simultaneous_requests_return_the_one_the_database_kept(client, pool_of_ana, pool_repo, monkeypatch):
    # Bruno submits twice at once: both pass the Pool's check before either row is saved.
    pool, (_, ana_headers), (bruno, bruno_headers) = pool_of_ana
    save = pool_repo.add_join_request
    kept = []

    def other_submission_first(pool_id, request):
        if not kept:
            kept.append(save(pool_id, request))
        return save(pool_id, request)

    monkeypatch.setattr(pool_repo, "add_join_request", other_submission_first)

    response = ask(client, pool, bruno_headers)

    # The first submission's row stands, and this one returns it instead of failing
    pending = requests_seen_by(client, pool, ana_headers).get_json()
    assert response.status_code == 200
    assert [item["user"]["id"] for item in pending] == [bruno.id]
    assert response.get_json()["created_at"] == pending[0]["created_at"]
    assert kept[0] is not None


@pytest.mark.no_ac("concurrency: request cancelled while sending")
def test_a_request_cancelled_while_sending_is_made_again(client, pool_of_ana, pool_repo, monkeypatch):
    pool, (_, ana_headers), (bruno, bruno_headers) = pool_of_ana
    save = pool_repo.add_join_request
    calls = []

    def taken_then_free(pool_id, request):
        calls.append(request)
        return None if len(calls) == 1 else save(pool_id, request)

    monkeypatch.setattr(pool_repo, "add_join_request", taken_then_free)

    response = ask(client, pool, bruno_headers)

    assert response.status_code == 201
    assert len(calls) == 2
    assert [item["user"]["id"] for item in requests_seen_by(client, pool, ana_headers).get_json()] == [bruno.id]


@pytest.mark.no_ac("concurrency: request keeps changing")
def test_a_request_that_keeps_changing_is_a_conflict(client, pool_of_ana, pool_repo, monkeypatch):
    pool, _, (_, bruno_headers) = pool_of_ana
    monkeypatch.setattr(pool_repo, "add_join_request", lambda pool_id, request: None)

    response = ask(client, pool, bruno_headers)

    assert (response.status_code, response.get_json()) == (
        409, {"error": "Your join request changed while it was being sent. Try again."},
    )
