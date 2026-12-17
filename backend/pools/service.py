"""Pool use cases: load from the repository, call the Pool, save what it returns."""

from datetime import datetime

from shared.clock import Clock
from shared.errors import AuthenticationError, ConflictError, NotFoundError, ValidationError
from shared.validation import require_uuid
from users.models import User

from .listing import PoolListItem, PoolQuery, Scope
from .models import (
    Bet,
    Membership,
    MembershipStatus,
    Pool,
    PoolChanges,
    TextResolution,
    UserSummary,
    new_pool,
)
from .requests import parse_bet_changes, parse_new_bet, parse_new_pool, parse_pool_changes


class PoolService:
    def __init__(self, repository, clock: Clock):
        self._repository = repository
        self._clock = clock

    def list_pools(self, query: PoolQuery, viewer_id: str | None) -> list[PoolListItem]:
        """Home's list (US39, filtered by Creator in US41 and Member in US42); it never holds a Pool the viewer may not read."""
        if query.scope is Scope.MINE and viewer_id is None:
            raise AuthenticationError()
        items = self._repository.list_pools(
            mine_of=viewer_id if query.scope is Scope.MINE else None,
            viewer_id=viewer_id,
            search=query.search,
            creator_id=query.creator,
            member_id=query.member,
        )
        if items is None:
            raise ValidationError("Invalid search pattern")
        now = self._clock()
        return [item for item in items if query.matches(item.pool, viewer_id, now)]

    def get_pool(self, pool_id) -> Pool:
        pool = self._repository.get_pool(require_uuid(pool_id, "Pool not found."))
        if pool is None:
            raise NotFoundError("Pool not found.")
        return pool

    def pick_counts_for_creator(self, pool: Pool, viewer_id: str | None) -> dict[str, int]:
        if viewer_id != pool.creator.id or not pool.bets:
            return {}
        return self._repository.get_pick_counts(pool.id, viewer_id)

    def read_pools(self, pool_ids: set[str], viewer_id: str | None) -> list[Pool]:
        """The Pools among `pool_ids` the viewer may read; the rest are left out, as if unknown (US37)."""
        return [pool for pool in self._repository.get_pools(pool_ids) if pool.readable_by(viewer_id)]

    def read_pool(self, pool_id, viewer_id: str | None) -> Pool:
        """The Pool, for a viewer allowed to read all of it; to anyone else it is unknown (US37)."""
        pool = self.get_pool(pool_id)
        if not pool.readable_by(viewer_id):
            raise NotFoundError("Pool not found.")
        return pool

    def create_pool(self, payload, creator: User) -> Pool:
        """`creator` is the logged-in User; they also become the decider."""
        fields = parse_new_pool(payload)
        return self._repository.create_pool(new_pool(fields, creator=UserSummary.of(creator), now=self._clock()))

    def delete_pool(self, pool_id: str, creator: User) -> None:
        """Delete Pool (US52): the Creator's Pool, with its Bets, Outcomes and Picks, while no Bet is resolved."""
        pool = self.get_pool(pool_id)
        pool.require_deletion(by=creator)
        if not self._repository.delete_pool(pool.id, creator.id):
            # The Pool was deleted, or one of its Bets resolved, after it was read.
            self.get_pool(pool.id).require_deletion(by=creator)
            raise ConflictError("This pool changed while it was being deleted. Try again.")

    def create_bet(self, pool_id, payload, creator: User) -> tuple[Pool, Bet]:
        fields = parse_new_bet(payload)
        pool = self.get_pool(pool_id)
        bet = self._repository.create_bet(pool.id, pool.add_bet(fields, by=creator, now=self._clock()))
        return pool, bet

    def update_bet(self, bet_id, payload, editor: User) -> Bet:
        """Edit a Bet while it is open (US50); with Picks only statement and presentation change."""
        fields = parse_bet_changes(payload)
        return self._save_bet(
            bet_id,
            lambda pool, bet_id, now: pool.bet_changes_from(
                bet_id, fields, by=editor, now=now, has_picks=self._has_picks(pool, bet_id)
            ),
        )

    def lock_bet(self, bet_id, creator: User) -> Bet:
        """Lock picks now on one Bet (US47): its own `lock_at` becomes `now`; the Pool's other Bets stay open."""
        return self._save_bet(bet_id, lambda pool, bet_id, now: pool.lock_bet(bet_id, by=creator, now=now))

    def close_bet(self, bet_id, creator: User) -> Bet:
        """Close picking now on one Bet (US47): its own deadline becomes `now`; the Pool's other Bets stay open."""
        return self._save_bet(bet_id, lambda pool, bet_id, now: pool.close_bet(bet_id, by=creator, now=now))

    def _save_bet(self, bet_id, decide) -> Bet:
        """Save what `decide(pool, bet_id, now)` returns, or say why the Bet now refuses it."""
        bet_id = require_uuid(bet_id, "Bet not found.")
        pool, now = self._pool_for_bet(bet_id), self._clock()
        saved = self._repository.update_bet(pool.id, bet_id, decide(pool, bet_id, now), now)
        if saved is None:
            # A Pick, a Resolution or the deadline came after the Pool was read: say which.
            decide(self._pool_for_bet(bet_id), bet_id, self._clock())
            raise ConflictError("This bet changed while it was being edited. Try again.")
        return saved

    def _pool_for_bet(self, bet_id: str) -> Pool:
        pool = self._repository.get_pool_for_bet(bet_id)
        if pool is None:
            raise NotFoundError("Bet not found.")
        return pool

    def _has_picks(self, pool: Pool, bet_id: str) -> bool:
        return self._repository.get_pick_counts(pool.id, pool.creator.id).get(bet_id, 0) > 0

    def delete_bet(self, bet_id: str, creator: User) -> None:
        bet_id = require_uuid(bet_id, "Bet not found.")
        pool = self._repository.get_pool_for_bet(bet_id)
        if pool is None:
            raise NotFoundError("Bet not found.")
        pool.require_bet_deletion(bet_id, by=creator, now=self._clock())
        if not self._repository.delete_unresolved_bet(pool.id, bet_id):
            current_pool = self._repository.get_pool_for_bet(bet_id)
            if current_pool is None:
                raise NotFoundError("Bet not found.")
            current_pool.require_bet_deletion(bet_id, by=creator, now=self._clock())
            raise ConflictError("This bet changed while it was being deleted. Try again.")

    def update_pool(self, pool_id, payload, editor: User) -> Pool:
        """Edit Pool (US45, US46, US49): name, description and listed at any time; deadline and lock_at before it."""
        fields = parse_pool_changes(payload)
        pool, now = self.get_pool(pool_id), self._clock()
        return self._save(
            pool,
            pool.changes_from(fields, by=editor, now=now),
            now,
            recheck=lambda current: current.changes_from(fields, by=editor, now=self._clock()),
        )

    def close_picking(self, pool_id, creator: User) -> Pool:
        """Close picking now (US45): the deadline becomes `now`, so the Pool is Closed."""
        pool, now = self.get_pool(pool_id), self._clock()
        return self._save(
            pool,
            pool.close_picking(by=creator, now=now),
            now,
            recheck=lambda current: current.close_picking(by=creator, now=self._clock()),
        )

    def lock_picks(self, pool_id, creator: User) -> Pool:
        """Lock picks now (US46): `lock_at` becomes `now`, so the Pool is Locked."""
        pool, now = self.get_pool(pool_id), self._clock()
        return self._save(
            pool,
            pool.lock_picks(by=creator, now=now),
            now,
            recheck=lambda current: current.lock_picks(by=creator, now=self._clock()),
        )

    def reveal_now(self, pool_id, creator: User) -> Pool:
        """Reveal now (US48): closed Bets reveal at once, open ones at their deadline."""
        pool, now = self.get_pool(pool_id), self._clock()
        return self._save(
            pool,
            pool.reveal_now(by=creator, now=now),
            now,
            recheck=lambda current: current.reveal_now(by=creator, now=self._clock()),
        )

    def _save(self, pool: Pool, changes: PoolChanges, now: datetime, *, recheck) -> Pool:
        # The deadline may pass, or another request change the Pool, after it was read.
        saved = self._repository.update_pool(pool.id, changes, now)
        if saved is None:
            current = self._repository.get_pool(pool.id)
            if current is None:
                raise NotFoundError("Pool not found.")
            # Raises if the Pool now refuses the change (closed, locked, lock past the deadline).
            recheck(current)
            raise ConflictError("This pool changed while it was being saved. Try again.")
        return saved

    def request_join(self, pool_id, user: User) -> tuple[Membership, bool]:
        """The User's pending Join request, and whether this call created it.

        Simultaneous submissions can all pass the Pool's check; the database keeps the first, and
        the others read the Pool again and return that row. A request cancelled in between is made
        again, once.
        """
        for _ in range(2):
            pool = self.get_pool(pool_id)
            request = pool.request_join(by=user, now=self._clock())
            if request is None:
                return next(item for item in pool.memberships if item.user.id == user.id), False
            saved = self._repository.add_join_request(pool.id, request)
            if saved is not None:
                return saved, True
        raise ConflictError("Your join request changed while it was being sent. Try again.")

    def cancel_request(self, pool_id, user: User) -> None:
        pool = self.get_pool(pool_id)
        pool.cancel_request(by=user)
        self._delete(pool.id, user.id, MembershipStatus.REQUESTED, "Join request not found.")

    def list_requests(self, pool_id, user: User) -> tuple[Membership, ...]:
        return self.get_pool(pool_id).pending_requests(by=user)

    def approve_request(self, pool_id, user_id, creator: User) -> Membership:
        pool = self.get_pool(pool_id)
        approved = pool.approve(str(user_id), by=creator, now=self._clock())
        saved = self._repository.approve_join_request(pool.id, approved.user.id)
        if saved is None:
            raise NotFoundError("Join request not found.")
        return saved

    def approve_all_requests(self, pool_id, creator: User) -> list[Membership]:
        pool = self.get_pool(pool_id)
        pool.approve_all(by=creator, now=self._clock())
        return self._repository.approve_all_join_requests(pool.id)

    def reject_request(self, pool_id, user_id, creator: User) -> None:
        pool = self.get_pool(pool_id)
        pool.reject(str(user_id), by=creator)
        self._delete(pool.id, str(user_id), MembershipStatus.REQUESTED, "Join request not found.")

    def leave(self, pool_id, user: User) -> None:
        pool = self.get_pool(pool_id)
        pool.leave(by=user)
        self._delete(pool.id, user.id, MembershipStatus.MEMBER, "You are not a member of this pool.")

    def remove_member(self, pool: Pool, user_id: str, creator: User) -> None:
        """End a Member's membership as the Creator; their Picks are the caller's to keep or delete."""
        pool.remove(user_id, by=creator)
        self._delete(pool.id, user_id, MembershipStatus.MEMBER, "Member not found.")

    def _delete(self, pool_id: str, user_id: str, status: MembershipStatus, missing: str) -> None:
        # Another request may have changed the row since the Pool was read.
        if not self._repository.delete_membership(pool_id, user_id, status):
            raise NotFoundError(missing)

    def publish_resolution(self, resolved: Bet, now: datetime) -> Bet:
        """Save a Bet returned by `Pool.resolve` at `now`."""
        resolution = resolved.resolution
        if isinstance(resolution, TextResolution):
            saved = self._repository.resolve_text_bet(resolved.pool_id, resolved.id, resolution.judgements, now)
        else:
            saved = self._repository.resolve_bet(resolved.pool_id, resolved.id, resolution.winning_outcome_id, now)
        if saved is None:
            # Resolved, deleted or reopened by an edit after the Pool was read: say which.
            current = self._pool_for_bet(resolved.id)
            current.bet_state(current.find_bet(resolved.id), self._clock()).require_resolution()
            raise ConflictError("This bet changed while it was being resolved. Try again.")
        return saved
