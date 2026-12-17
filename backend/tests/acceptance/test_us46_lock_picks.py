"""US46: Lock picks (ADR 0009)."""

from datetime import datetime, timedelta, timezone

import pytest

from pools.models import PoolChanges
from tests.acceptance.steps import (
    CREATOR_POOL_KEYS,
    bet_payload,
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


def set_lock(client, pool, headers, lock_at: str | None):
    return client.patch(f"/api/pools/{pool['id']}", json={"lock_at": lock_at}, headers=headers)


def lock_picks_now(client, pool, headers):
    return client.post(f"/api/pools/{pool['id']}/lock", headers=headers)


@pytest.mark.ac("46.1", "46.2")
@pytest.mark.parametrize("lock_days, status", [(2, 201), (8, 400)])
def test_creator_can_schedule_a_pick_lock_when_creating_the_pool(client, user_repo, clock, now, lock_days, status):
    # Given the Creator sets a deadline one week away
    _, headers = sign_in(user_repo, name="Ana")
    lock_at = now + timedelta(days=lock_days)

    # When the Creator submits a Pick lock before or after that deadline
    response = client.post(
        "/api/pools",
        json={"name": "Derby", "deadline": iso(now + timedelta(days=7)), "lock_at": iso(lock_at)},
        headers=headers,
    )

    # Then only a valid lock is saved, and it takes effect at the selected time
    assert response.status_code == status
    body = response.get_json()
    if status == 400:
        assert body == {"error": "Field 'lock_at' must be no later than the deadline."}
    else:
        assert (body["lock_at"], body["status"]) == (iso(lock_at), "OPEN")
        clock.now = lock_at
        assert stored_pool(client, body, headers)["status"] == "LOCKED"


@pytest.mark.ac("46.1")
def test_creator_sets_lock_time_and_pool_locks_when_that_time_arrives(client, pool_of_ana, clock, now):
    # 46.1 Given my open Pool
    pool, ana, _ = pool_of_ana
    assert pool["lock_at"] is None
    assert pool["status"] == "OPEN"
    lock_time = now + timedelta(days=2)

    # When I set a lock time no later than the deadline
    response = set_lock(client, pool, ana, iso(lock_time))

    # Then the Pool returns it and is OPEN before it, LOCKED from that time, and CLOSED at the deadline
    body = response.get_json()
    assert response.status_code == 200
    assert set(body) == CREATOR_POOL_KEYS
    assert (body["lock_at"], body["status"]) == (iso(lock_time), "OPEN")

    clock.now = lock_time
    assert stored_pool(client, pool, ana)["status"] == "LOCKED"

    clock.now = now + timedelta(days=7)
    assert stored_pool(client, pool, ana)["status"] == "CLOSED"


@pytest.mark.ac("46.1")
def test_lock_time_equal_to_deadline_is_accepted(client, pool_of_ana, now):
    # 46.1 Given my open Pool
    pool, ana, _ = pool_of_ana

    # When I set the lock time equal to the deadline
    response = set_lock(client, pool, ana, pool["deadline"])

    # Then it is accepted, since it is no later than the deadline
    assert response.status_code == 200
    assert response.get_json()["lock_at"] == pool["deadline"]


@pytest.mark.ac("46.2")
def test_lock_time_later_than_deadline_is_refused(client, pool_of_ana, now):
    # 46.2 Given a lock time later than the deadline
    pool, ana, _ = pool_of_ana
    too_late = iso(now + timedelta(days=8))

    # When I save
    response = set_lock(client, pool, ana, too_late)

    # Then it is refused with an error and lock_at stays unchanged
    assert response.status_code == 400
    assert response.get_json() == {"error": "Field 'lock_at' must be no later than the deadline."}
    assert stored_pool(client, pool, ana)["lock_at"] is None


@pytest.mark.ac("46.2")
def test_moving_deadline_earlier_than_existing_lock_time_is_refused(client, pool_of_ana, now):
    # 46.2 Given my open Pool with a lock time on day 5
    pool, ana, _ = pool_of_ana
    assert set_lock(client, pool, ana, iso(now + timedelta(days=5))).status_code == 200

    # When I move the deadline to day 3 without changing the lock time
    response = client.patch(
        f"/api/pools/{pool['id']}",
        json={"deadline": iso(now + timedelta(days=3))},
        headers=ana,
    )

    # Then it is refused with an error
    assert response.status_code == 400
    assert response.get_json() == {"error": "Field 'lock_at' must be no later than the deadline."}


@pytest.mark.no_ac("API convention: lock_at must be an ISO timestamp")
@pytest.mark.parametrize("raw", [12345, "not-a-timestamp"], ids=["not string", "bad iso"])
def test_invalid_lock_at_value_is_refused(client, pool_of_ana, raw):
    # Given my open Pool
    pool, ana, _ = pool_of_ana

    # When I save a lock_at that is not an ISO timestamp
    response = client.patch(f"/api/pools/{pool['id']}", json={"lock_at": raw}, headers=ana)

    # Then it is refused
    assert response.status_code == 400


@pytest.mark.ac("46.3")
def test_lock_picks_now_locks_pool_while_picks_stay_hidden_until_deadline(client, pool_of_ana, clock, now):
    # 46.3 Given my open Pool where Bruno has a Pick
    pool, ana, (bruno, bruno_headers) = pool_of_ana
    join(client, pool, ana, bruno, bruno_headers)
    bet = create_bet(client, pool["id"], ana)
    saved = client.post(
        f"/api/pools/{pool['id']}/bets/{bet['id']}/picks",
        json=pick_payload(bet["options"][0]["id"]),
        headers=bruno_headers,
    )
    assert saved.status_code == 201

    # When I click "Lock picks now"
    response = lock_picks_now(client, pool, ana)

    # Then the Pool is LOCKED, lock_at is now, and Picks stay hidden until the deadline
    body = response.get_json()
    assert response.status_code == 200
    assert set(body) == CREATOR_POOL_KEYS
    assert (body["lock_at"], body["status"]) == (iso(now), "LOCKED")
    assert client.get(f"/api/pools/{pool['id']}/picks", headers=ana).get_json()["picks"] == []
    assert client.get(f"/api/pools/{pool['id']}/leaderboard").get_json() == []

    # Once the deadline passes, Picks become public
    clock.now = now + timedelta(days=7)
    picks = client.get(f"/api/pools/{pool['id']}/picks", headers=ana).get_json()["picks"]
    assert [pick["user_id"] for pick in picks] == [bruno.id]


@pytest.mark.ac("46.3")
def test_lock_picks_now_refused_when_already_locked_or_closed(client, pool_of_ana, clock, now):
    # Given my Pool that I already locked
    pool, ana, _ = pool_of_ana
    assert lock_picks_now(client, pool, ana).status_code == 200

    # When I lock picks again, and again after the deadline
    again = lock_picks_now(client, pool, ana)
    clock.now = now + timedelta(days=8)
    closed = lock_picks_now(client, pool, ana)

    # Then both are refused, as already locked and as closed
    assert again.status_code == 409
    assert again.get_json() == {"error": "Picks are already locked for this pool."}
    assert closed.status_code == 409
    assert closed.get_json() == {"error": "This pool is closed, and a closed pool never reopens."}


@pytest.mark.ac("46.4")
def test_locked_pool_refuses_saving_or_changing_a_pick(client, pool_of_ana, now):
    # 46.4 Given a Locked Pool
    pool, ana, (bruno, bruno_headers) = pool_of_ana
    join(client, pool, ana, bruno, bruno_headers)
    bet = create_bet(client, pool["id"], ana)
    assert client.post(
        f"/api/pools/{pool['id']}/bets/{bet['id']}/picks",
        json=pick_payload(bet["options"][0]["id"]),
        headers=bruno_headers,
    ).status_code == 201
    assert lock_picks_now(client, pool, ana).status_code == 200

    # When a Member tries to save or change a Pick
    response = client.post(
        f"/api/pools/{pool['id']}/bets/{bet['id']}/picks",
        json=pick_payload(bet["options"][1]["id"]),
        headers=bruno_headers,
    )

    # Then the API refuses it
    assert response.status_code == 400
    assert response.get_json() == {"error": "Picks are locked for this pool."}


@pytest.mark.ac("46.5")
def test_locked_pool_refuses_adding_bet_but_allows_deleting_moving_deadline_closing_and_resolving(
    client, pool_of_ana, now
):
    # 46.5 Given a Locked Pool with two Bets
    pool, ana, _ = pool_of_ana
    bet_keep = create_bet(client, pool["id"], ana, statement="Keep this bet")
    bet_delete = create_bet(client, pool["id"], ana, statement="Delete this bet")
    assert lock_picks_now(client, pool, ana).status_code == 200

    # Adding a Bet is refused
    add_res = client.post(f"/api/pools/{pool['id']}/bets", json=bet_payload(statement="Late bet"), headers=ana)
    assert add_res.status_code == 400
    assert add_res.get_json() == {"error": "Bets cannot be added while picks are locked."}

    # Resolution before deadline is still refused
    early_resolve = client.post(
        f"/api/pools/{pool['id']}/bets/{bet_keep['id']}/resolve",
        json={"winning_outcome_id": bet_keep["options"][0]["id"]},
        headers=ana,
    )
    assert early_resolve.status_code == 400

    # Deleting a Bet still works
    del_res = client.delete(f"/api/bets/{bet_delete['id']}", headers=ana)
    assert del_res.status_code == 204

    # Moving the deadline still works
    moved = client.patch(
        f"/api/pools/{pool['id']}",
        json={"deadline": iso(now + timedelta(days=10))},
        headers=ana,
    )
    assert moved.status_code == 200
    assert moved.get_json()["status"] == "LOCKED"

    # Closing picking now still works, and then Resolution works
    closed = client.post(f"/api/pools/{pool['id']}/close", headers=ana)
    assert closed.status_code == 200
    assert closed.get_json()["status"] == "CLOSED"

    resolved = client.post(
        f"/api/pools/{pool['id']}/bets/{bet_keep['id']}/resolve",
        json={"winning_outcome_id": bet_keep["options"][0]["id"]},
        headers=ana,
    )
    assert resolved.status_code == 200


@pytest.mark.ac("46.5")
def test_locked_pool_accepts_statement_and_presentation_edits_but_refuses_structural_edits(client, pool_of_ana):
    # 46.5 Given a Locked Pool and a Bet without Picks
    pool, ana, _ = pool_of_ana
    bet = create_bet(client, pool["id"], ana, statement="Who wins?", presentation="radio")
    assert lock_picks_now(client, pool, ana).status_code == 200
    path = f"/api/bets/{bet['id']}"

    # When the Creator edits the statement and presentation, then tries to change the answer
    edited = client.patch(path, json={"statement": "Who wins the final?", "presentation": "dropdown"}, headers=ana)
    changed_outcomes = client.patch(path, json={"options": ["A", "B"]}, headers=ana)
    changed_type = client.patch(path, json={"answer_type": "text"}, headers=ana)

    # Then only the statement and presentation change
    assert edited.status_code == 200
    assert edited.get_json()["statement"] == "Who wins the final?"
    assert edited.get_json()["presentation"] == "dropdown"
    assert edited.get_json()["options"] == bet["options"]
    assert changed_outcomes.status_code == changed_type.status_code == 409


@pytest.mark.ac("46.6")
def test_locked_pool_refuses_join_requests_and_approvals(client, pool_of_ana, user_repo, now):
    # 46.6 Given a Locked Pool with one pending request from Bruno and another User Carla
    pool, ana, (bruno, bruno_headers) = pool_of_ana
    _, carla_headers = sign_in(user_repo, name="Carla")
    assert client.post(f"/api/pools/{pool['id']}/requests", headers=bruno_headers).status_code == 201
    assert lock_picks_now(client, pool, ana).status_code == 200

    # Asking to join is refused
    ask = client.post(f"/api/pools/{pool['id']}/requests", headers=carla_headers)
    assert ask.status_code == 409
    assert ask.get_json() == {"error": "Join requests are closed while picks are locked."}

    # Approving one or approving all is refused
    approve_one = client.post(f"/api/pools/{pool['id']}/requests/{bruno.id}/approve", headers=ana)
    assert approve_one.status_code == 409
    assert approve_one.get_json() == {"error": "Join requests are closed while picks are locked."}

    approve_all = client.post(f"/api/pools/{pool['id']}/requests/approve", headers=ana)
    assert approve_all.status_code == 409
    assert approve_all.get_json() == {"error": "Join requests are closed while picks are locked."}


@pytest.mark.ac("46.7")
def test_moving_lock_later_or_clearing_it_before_deadline_unlocks_picks(client, pool_of_ana, now):
    # 46.7 Given my Locked Pool before its deadline
    pool, ana, (bruno, bruno_headers) = pool_of_ana
    join(client, pool, ana, bruno, bruno_headers)
    bet = create_bet(client, pool["id"], ana)
    assert lock_picks_now(client, pool, ana).status_code == 200
    assert stored_pool(client, pool, ana)["status"] == "LOCKED"

    # When I move the lock later (still <= deadline), Picks unlock
    later = set_lock(client, pool, ana, iso(now + timedelta(days=3)))
    assert later.status_code == 200
    assert later.get_json()["status"] == "OPEN"
    assert client.post(
        f"/api/pools/{pool['id']}/bets/{bet['id']}/picks",
        json=pick_payload(bet["options"][0]["id"]),
        headers=bruno_headers,
    ).status_code == 201

    # Lock again, then clear lock_at with null -> Picks unlock again
    assert lock_picks_now(client, pool, ana).status_code == 200
    cleared = set_lock(client, pool, ana, None)
    assert cleared.status_code == 200
    assert (cleared.get_json()["lock_at"], cleared.get_json()["status"]) == (None, "OPEN")
    assert client.post(
        f"/api/pools/{pool['id']}/bets/{bet['id']}/picks",
        json=pick_payload(bet["options"][1]["id"]),
        headers=bruno_headers,
    ).status_code == 201


@pytest.mark.ac("46.8")
def test_pool_with_no_lock_time_locks_at_deadline(client, pool_of_ana, clock, now):
    # 46.8 Given a Pool with no lock time
    pool, ana, _ = pool_of_ana
    assert pool["lock_at"] is None

    # When time passes up to just before the deadline, it stays OPEN
    clock.now = now + timedelta(days=7) - timedelta(seconds=1)
    assert stored_pool(client, pool, ana)["status"] == "OPEN"

    # At the deadline, it becomes CLOSED
    clock.now = now + timedelta(days=7)
    assert stored_pool(client, pool, ana)["status"] == "CLOSED"


@pytest.mark.ac("46.9")
def test_home_open_filter_lists_locked_pools(client, pool_of_ana, now):
    # 46.9 Given a Locked Pool
    pool, ana, _ = pool_of_ana
    assert lock_picks_now(client, pool, ana).status_code == 200

    # When someone filters home by Open Pools
    open_list = client.get("/api/pools?scope=explore&status=open").get_json()
    closed_list = client.get("/api/pools?scope=explore&status=closed").get_json()

    # Then the Locked Pool is listed as Open and not as Closed
    assert [(p["id"], p["status"]) for p in open_list] == [(pool["id"], "LOCKED")]
    assert closed_list == []


@pytest.mark.ac("45.3")
def test_closing_early_clears_future_planned_lock_at(client, pool_of_ana, now):
    # Given my open Pool with a lock time planned on day 2
    pool, ana, _ = pool_of_ana
    assert set_lock(client, pool, ana, iso(now + timedelta(days=2))).status_code == 200

    # When I close picking now
    closed = client.post(f"/api/pools/{pool['id']}/close", headers=ana)

    # Then the Pool is Closed and the planned lock time is cleared
    assert closed.status_code == 200
    assert (closed.get_json()["status"], closed.get_json()["lock_at"]) == ("CLOSED", None)


@pytest.mark.ac("46.1", "46.3")
def test_only_creator_can_lock_picks_or_edit_lock_at(client, pool_of_ana, now):
    # Given Ana's Pool where Bruno is a Member
    pool, ana, (bruno, bruno_headers) = pool_of_ana
    join(client, pool, ana, bruno, bruno_headers)

    # When Bruno sets a lock time or locks picks now
    set_by_member = set_lock(client, pool, bruno_headers, iso(now + timedelta(days=1)))
    locked_by_member = lock_picks_now(client, pool, bruno_headers)

    # Then both are forbidden
    assert set_by_member.status_code == 403
    assert locked_by_member.status_code == 403


@pytest.mark.ac("45.5", "46.7")
def test_closed_pool_refuses_changing_or_clearing_lock_at(client, pool_of_ana, clock, now):
    # Given my Pool past its deadline
    pool, ana, _ = pool_of_ana
    clock.now = now + timedelta(days=8)

    # When I change or clear its lock time
    changed = set_lock(client, pool, ana, iso(now + timedelta(days=1)))
    cleared = set_lock(client, pool, ana, None)

    # Then both are refused, since a Closed Pool never reopens
    assert changed.status_code == 409
    assert cleared.status_code == 409


@pytest.mark.ac("46.3")
def test_pool_closed_while_locking_stays_closed(client, pool_of_ana, pool_repo, now, monkeypatch):
    # Given my open Pool that another request closes between read and write
    pool, ana, _ = pool_of_ana
    update_pool = pool_repo.update_pool

    def closed_first(pool_id, changes, at):
        update_pool(pool_id, PoolChanges(deadline=at), at)
        return update_pool(pool_id, changes, at)

    monkeypatch.setattr(pool_repo, "update_pool", closed_first)

    # When I click "Lock picks now"
    response = lock_picks_now(client, pool, ana)

    # Then it is refused as closed and the Pool stays Closed
    assert response.status_code == 409
    assert response.get_json() == {"error": "This pool is closed, and a closed pool never reopens."}
    assert stored_pool(client, pool, ana)["status"] == "CLOSED"


@pytest.mark.ac("46.4")
def test_pick_saved_while_another_request_locks_picks_is_refused(
    client, pool_of_ana, pool_repo, pick_repo, now, monkeypatch
):
    # 46.4 Given an open Pool that the Creator locks between the Member's read and the Pick's write
    pool, ana, (bruno, bruno_headers) = pool_of_ana
    join(client, pool, ana, bruno, bruno_headers)
    bet = create_bet(client, pool["id"], ana)
    create_or_replace = pick_repo.create_or_replace

    def locked_first(bet_id, user_id, answer, at):
        pool_repo.update_pool(pool["id"], PoolChanges(lock_at=at, require_unlocked=True), at)
        return create_or_replace(bet_id, user_id, answer, at)

    monkeypatch.setattr(pick_repo, "create_or_replace", locked_first)

    # When the Member saves a Pick
    response = client.post(
        f"/api/pools/{pool['id']}/bets/{bet['id']}/picks",
        json=pick_payload(bet["options"][0]["id"]),
        headers=bruno_headers,
    )

    # Then the API refuses it as locked and saves nothing
    assert response.status_code == 400
    assert response.get_json() == {"error": "Picks are locked for this pool."}
    assert pick_repo.picks == {}


@pytest.mark.ac("46.4")
def test_pick_saved_while_the_lock_moves_and_moves_back_asks_to_try_again(
    client, pool_of_ana, pool_repo, pick_repo, now, monkeypatch
):
    # 46.4 Given an open Pool the Creator locks during the Pick's write and unlocks right after
    pool, ana, (bruno, bruno_headers) = pool_of_ana
    join(client, pool, ana, bruno, bruno_headers)
    bet = create_bet(client, pool["id"], ana)
    create_or_replace = pick_repo.create_or_replace

    def locked_during_write(bet_id, user_id, answer, at):
        pool_repo.update_pool(pool["id"], PoolChanges(lock_at=at, require_unlocked=True), at)
        saved = create_or_replace(bet_id, user_id, answer, at)
        pool_repo.update_pool(pool["id"], PoolChanges(lock_at=None), at)
        return saved

    monkeypatch.setattr(pick_repo, "create_or_replace", locked_during_write)

    # When the Member saves a Pick
    response = client.post(
        f"/api/pools/{pool['id']}/bets/{bet['id']}/picks",
        json=pick_payload(bet["options"][0]["id"]),
        headers=bruno_headers,
    )

    # Then nothing is saved and the API asks them to try again, as the Pool now allows Picks
    assert response.status_code == 409
    assert response.get_json() == {"error": "This pool changed while your pick was being saved. Try again."}
    assert pick_repo.picks == {}


@pytest.mark.ac("45.3")
def test_lock_planned_while_closing_asks_to_try_again(client, pool_of_ana, pool_repo, now, monkeypatch):
    # Given my open Pool with no lock, where another request plans a lock between read and write
    pool, ana, _ = pool_of_ana
    planned_lock = now + timedelta(days=2)
    update_pool = pool_repo.update_pool

    def lock_planned_first(pool_id, changes, at):
        update_pool(pool_id, PoolChanges(lock_at=planned_lock), at)
        return update_pool(pool_id, changes, at)

    monkeypatch.setattr(pool_repo, "update_pool", lock_planned_first)

    # When I close picking now
    response = client.post(f"/api/pools/{pool['id']}/close", headers=ana)

    # Then the API asks me to try again, since the Pool is still open, and nothing else changed
    assert response.status_code == 409
    assert response.get_json() == {"error": "This pool changed while it was being saved. Try again."}
    assert stored_pool(client, pool, ana)["status"] == "OPEN"


@pytest.mark.ac("46.3")
def test_pool_already_locked_while_locking_returns_409_and_keeps_original_lock(
    client, pool_of_ana, pool_repo, now, monkeypatch
):
    # Given my open Pool that another request locks between read and write
    pool, ana, _ = pool_of_ana
    earlier_lock = now - timedelta(seconds=10)
    update_pool = pool_repo.update_pool

    def locked_first(pool_id, changes, at):
        update_pool(pool_id, PoolChanges(lock_at=earlier_lock), at)
        return update_pool(pool_id, changes, at)

    monkeypatch.setattr(pool_repo, "update_pool", locked_first)

    # When I click "Lock picks now"
    response = lock_picks_now(client, pool, ana)

    # Then the API refuses it with 409 and preserves the original lock time
    assert response.status_code == 409
    assert response.get_json()["error"] == "Picks are already locked for this pool."
    assert stored_pool(client, pool, ana)["lock_at"] == iso(earlier_lock)


@pytest.mark.ac("46.2")
def test_moving_deadline_earlier_than_concurrently_set_lock_is_refused(
    client, pool_of_ana, pool_repo, now, monkeypatch
):
    # Given my open Pool where another request sets lock_at to day 4 before my deadline edit writes
    pool, ana, _ = pool_of_ana
    concurrent_lock = now + timedelta(days=4)
    earlier_deadline = now + timedelta(days=2)
    update_pool = pool_repo.update_pool

    def lock_first(pool_id, changes, at):
        update_pool(pool_id, PoolChanges(lock_at=concurrent_lock), at)
        return update_pool(pool_id, changes, at)

    monkeypatch.setattr(pool_repo, "update_pool", lock_first)

    # When I move the deadline to day 2
    response = client.patch(
        f"/api/pools/{pool['id']}",
        json={"deadline": iso(earlier_deadline)},
        headers=ana,
    )

    # Then the API refuses it with 400 instead of violating lock_at <= deadline
    assert response.status_code == 400
    assert response.get_json()["error"] == "Field 'lock_at' must be no later than the deadline."
    assert stored_pool(client, pool, ana)["deadline"] == pool["deadline"]


@pytest.mark.ac("46.2")
def test_setting_lock_later_than_concurrently_moved_deadline_is_refused(
    client, pool_of_ana, pool_repo, now, monkeypatch
):
    # Given my open Pool where another request moves deadline to day 2 before my lock_at edit writes
    pool, ana, _ = pool_of_ana
    earlier_deadline = now + timedelta(days=2)
    later_lock = now + timedelta(days=4)
    update_pool = pool_repo.update_pool

    def move_deadline_first(pool_id, changes, at):
        update_pool(pool_id, PoolChanges(deadline=earlier_deadline), at)
        return update_pool(pool_id, changes, at)

    monkeypatch.setattr(pool_repo, "update_pool", move_deadline_first)

    # When I set lock_at to day 4
    response = set_lock(client, pool, ana, iso(later_lock))

    # Then the API refuses it with 400 and does not save lock_at past the deadline
    assert response.status_code == 400
    assert response.get_json()["error"] == "Field 'lock_at' must be no later than the deadline."
    assert stored_pool(client, pool, ana)["lock_at"] is None
