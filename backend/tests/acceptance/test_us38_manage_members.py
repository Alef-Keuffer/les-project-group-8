"""US38: Manage Members (ADR 0008)."""

from dataclasses import replace
from datetime import datetime, timedelta, timezone

import pytest

from tests.acceptance.steps import create_pool, join, pick_payload, record, seed_record, sign_in

NOT_CREATOR = (403, {"error": "Only the pool's creator can manage members."})


@pytest.fixture
def pool_of_ana(client, user_repo):
    """Ana's Pool, with Bruno a Member who has won one resolved Bet, and Carla a Member too."""
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    carla, carla_headers = sign_in(user_repo, name="Carla")
    pool = create_pool(client, ana_headers)
    join(client, pool, ana_headers, bruno, bruno_headers)
    join(client, pool, ana_headers, carla, carla_headers)
    return pool, (ana, ana_headers), (bruno, bruno_headers), (carla, carla_headers)


def close(pool_repo, pool):
    passed = datetime.now(timezone.utc) - timedelta(seconds=1)
    pool_repo.pools = [replace(p, deadline=passed) if p.id == pool["id"] else p for p in pool_repo.pools]


def remove(client, pool, user, headers, picks=None):
    query = f"?picks={picks}" if picks else ""
    return client.delete(f"/api/pools/{pool['id']}/members/{user.id}{query}", headers=headers)


def board(client, pool, headers):
    return client.get(f"/api/pools/{pool['id']}/leaderboard", headers=headers).get_json()


@pytest.mark.ac("38.1")
def test_anyone_who_reads_the_pool_sees_its_members(client, pool_of_ana, user_repo):
    # 38.1 Given a listed Pool I can read (Member, non-Member, or logged out)
    pool, (ana, _), (bruno, _), (carla, carla_headers) = pool_of_ana
    _, dan_headers = sign_in(user_repo, name="Dan")
    expected = [
        {"id": ana.id, "name": "Ana"}, {"id": bruno.id, "name": "Bruno"}, {"id": carla.id, "name": "Carla"},
    ]

    # When I open it
    for headers in (carla_headers, dan_headers, {}):
        body = client.get(f"/api/pools/{pool['id']}", headers=headers).get_json()

        # Then I see its Members, the Creator first
        assert (body["view"], body["members"]) == ("full", expected)


@pytest.mark.ac("38.1")
def test_an_unlisted_pool_hides_members_from_non_members(client, user_repo):
    # 38.1 Given an unlisted Pool, Bruno a Member, and Dan a non-Member
    ana, ana_headers = sign_in(user_repo, name="Ana")
    bruno, bruno_headers = sign_in(user_repo, name="Bruno")
    _, dan_headers = sign_in(user_repo, name="Dan")
    pool = create_pool(client, ana_headers, listed=False)
    join(client, pool, ana_headers, bruno, bruno_headers)

    # When a Member opens it, they see its Members
    member_body = client.get(f"/api/pools/{pool['id']}", headers=bruno_headers).get_json()
    assert (member_body["view"], member_body["members"]) == (
        "full", [{"id": ana.id, "name": "Ana"}, {"id": bruno.id, "name": "Bruno"}],
    )

    # When a non-Member or logged-out visitor opens it, they see only the preview without Members
    for headers in (dan_headers, {}):
        preview_body = client.get(f"/api/pools/{pool['id']}", headers=headers).get_json()
        assert preview_body["view"] == "preview"
        assert "members" not in preview_body


@pytest.mark.ac("38.2")
def test_removing_keeps_the_picks_by_default(client, pool_of_ana, pool_repo, pick_repo):
    # 38.2 Given Bruno, a Member with a winning Pick
    pool, (_, ana_headers), (bruno, bruno_headers), _ = pool_of_ana
    seed_record(client, pool_repo, pick_repo, bruno, pool, ana_headers, wins=1, losses=0)
    bet_id = next(iter(pick_repo.picks))[0]

    # When the Creator removes him
    response = remove(client, pool, bruno, ana_headers)

    # Then he is no longer a Member, his Pick still counts and can't change
    assert response.status_code == 204
    members = client.get(f"/api/pools/{pool['id']}", headers=ana_headers).get_json()["members"]
    assert bruno.id not in [member["id"] for member in members]
    changed = client.post(
        f"/api/pools/{pool['id']}/bets/{bet_id}/picks", json=pick_payload("any"), headers=bruno_headers
    )
    assert (changed.status_code, changed.get_json()) == (403, {"error": "Only members of this pool can make picks."})
    close(pool_repo, pool)
    assert board(client, pool, ana_headers) == [record(bruno, 1, 0, former_member=True)]


@pytest.mark.ac("38.3")
def test_removing_can_delete_the_picks(client, pool_of_ana, pool_repo, pick_repo):
    # 38.3 Given Bruno, a Member with a Pick
    pool, (_, ana_headers), (bruno, _), _ = pool_of_ana
    seed_record(client, pool_repo, pick_repo, bruno, pool, ana_headers, wins=1, losses=0)

    # When the Creator removes him and deletes his Picks
    response = remove(client, pool, bruno, ana_headers, picks="delete")

    # Then he is no longer a Member and his Picks are gone
    assert response.status_code == 204
    assert pick_repo.picks == {}


@pytest.mark.ac("38.4")
def test_the_creator_cannot_be_removed(client, pool_of_ana):
    # 38.4 Given I am the Creator
    pool, (ana, ana_headers), _, _ = pool_of_ana

    # When I try to remove myself
    response = remove(client, pool, ana, ana_headers)

    # Then it is refused
    assert (response.status_code, response.get_json()) == (409, {"error": "The creator can't be removed from their pool."})


@pytest.mark.ac("38.5")
def test_the_creator_lists_former_members_and_deletes_their_picks_after_resolution(
    client, pool_of_ana, pool_repo, pick_repo
):
    # 38.5 Given Bruno left after a resolved Bet he won, and Carla is still a Member with Picks
    pool, (_, ana_headers), (bruno, bruno_headers), (carla, _) = pool_of_ana
    seed_record(client, pool_repo, pick_repo, bruno, pool, ana_headers, wins=2, losses=0)
    seed_record(client, pool_repo, pick_repo, carla, pool, ana_headers, wins=0, losses=1)
    client.delete(f"/api/pools/{pool['id']}/members/me", headers=bruno_headers)
    close(pool_repo, pool)

    # When the Creator lists former Members, and deletes Bruno's Picks
    listed = client.get(f"/api/pools/{pool['id']}/former-members", headers=ana_headers)
    deleted = client.delete(f"/api/pools/{pool['id']}/former-members/{bruno.id}/picks", headers=ana_headers)

    # Then Bruno was listed with his Picks, and the Leaderboard no longer counts them
    assert listed.get_json() == [{"user": {"id": bruno.id, "name": "Bruno"}, "picks": 2}]
    assert deleted.status_code == 204
    assert board(client, pool, ana_headers) == [record(carla, 0, 1)]
    assert client.get(f"/api/pools/{pool['id']}/former-members", headers=ana_headers).get_json() == []


@pytest.mark.ac("38.6")
def test_former_members_are_flagged_on_the_leaderboard_and_picks(client, pool_of_ana, pool_repo, pick_repo):
    # 38.6 Given Bruno was removed with his Picks kept, and Carla is a Member
    pool, (_, ana_headers), (bruno, _), (carla, carla_headers) = pool_of_ana
    seed_record(client, pool_repo, pick_repo, bruno, pool, ana_headers, wins=1, losses=0)
    seed_record(client, pool_repo, pick_repo, carla, pool, ana_headers, wins=0, losses=1)
    remove(client, pool, bruno, ana_headers)
    close(pool_repo, pool)

    # When anyone sees the Leaderboard, or the Picks after the deadline
    entries = board(client, pool, carla_headers)
    picks = client.get(f"/api/pools/{pool['id']}/picks", headers=carla_headers).get_json()["picks"]

    # Then only Bruno is flagged
    assert [(entry["user"]["name"], entry["former_member"]) for entry in entries] == [("Bruno", True), ("Carla", False)]
    assert sorted((pick["user"]["name"], pick["former_member"]) for pick in picks) == [
        ("Bruno", True), ("Carla", False),
    ]


@pytest.mark.ac("38.7")
def test_a_removed_user_can_ask_to_join_again(client, pool_of_ana):
    # 38.7 Given I was removed from a Pool
    pool, (_, ana_headers), (bruno, bruno_headers), _ = pool_of_ana
    remove(client, pool, bruno, ana_headers)

    # When I request to join again
    response = client.post(f"/api/pools/{pool['id']}/requests", headers=bruno_headers)

    # Then it works as for anyone else
    assert (response.status_code, response.get_json()["status"]) == (201, "requested")


@pytest.mark.no_ac("authorization: only the Creator manages Members")
def test_only_the_creator_manages_members(client, pool_of_ana):
    pool, _, (bruno, bruno_headers), (carla, _) = pool_of_ana

    refused = [
        remove(client, pool, carla, bruno_headers),
        client.get(f"/api/pools/{pool['id']}/former-members", headers=bruno_headers),
        client.delete(f"/api/pools/{pool['id']}/former-members/{carla.id}/picks", headers=bruno_headers),
    ]

    assert [(r.status_code, r.get_json()) for r in refused] == [NOT_CREATOR] * 3


@pytest.mark.no_ac("input validation: unknown Member or former Member, bad picks choice")
def test_removal_and_deletion_need_a_member_or_former_member(client, pool_of_ana, user_repo, pool_repo, pick_repo):
    pool, (_, ana_headers), _, (carla, _) = pool_of_ana
    dan, _ = sign_in(user_repo, name="Dan")
    seed_record(client, pool_repo, pick_repo, carla, pool, ana_headers, wins=1, losses=0)

    not_member = remove(client, pool, dan, ana_headers)
    bad_choice = remove(client, pool, carla, ana_headers, picks="maybe")
    still_member = client.delete(f"/api/pools/{pool['id']}/former-members/{carla.id}/picks", headers=ana_headers)
    no_picks = client.delete(f"/api/pools/{pool['id']}/former-members/{dan.id}/picks", headers=ana_headers)

    assert (not_member.status_code, not_member.get_json()) == (404, {"error": "Member not found."})
    assert (bad_choice.status_code, bad_choice.get_json()) == (
        400, {"error": "Query parameter 'picks' must be 'keep' or 'delete'."},
    )
    assert [(r.status_code, r.get_json()) for r in (still_member, no_picks)] == [
        (404, {"error": "Former member not found."}),
    ] * 2


@pytest.mark.no_ac("input validation: malformed user id")
def test_deleting_former_member_picks_rejects_non_uuid_without_querying_picks(
    client, pool_of_ana, pool_repo, pick_repo, monkeypatch
):
    pool, (_, ana_headers), (bruno, _), _ = pool_of_ana
    seed_record(client, pool_repo, pick_repo, bruno, pool, ana_headers, wins=1, losses=0)

    def must_not_query(*_args):
        raise AssertionError("delete_user_picks should not be called for a non-UUID user id")

    monkeypatch.setattr(pick_repo, "delete_user_picks", must_not_query)

    response = client.delete(f"/api/pools/{pool['id']}/former-members/not-a-uuid/picks", headers=ana_headers)

    assert (response.status_code, response.get_json()) == (404, {"error": "Former member not found."})


@pytest.mark.no_ac("input validation: id case must not bypass the current-Member check")
def test_deleting_former_member_picks_rejects_uppercase_uuid_of_current_member(
    client, pool_of_ana, pool_repo, pick_repo, monkeypatch
):
    pool, (_, ana_headers), _, (carla, _) = pool_of_ana
    seed_record(client, pool_repo, pick_repo, carla, pool, ana_headers, wins=1, losses=0)

    def must_not_query(*_args):
        raise AssertionError("delete_user_picks should not be called for a current member")

    monkeypatch.setattr(pick_repo, "delete_user_picks", must_not_query)

    response = client.delete(
        f"/api/pools/{pool['id']}/former-members/{carla.id.upper()}/picks", headers=ana_headers
    )

    assert (response.status_code, response.get_json()) == (404, {"error": "Former member not found."})
