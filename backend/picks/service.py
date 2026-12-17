"""Business rules for picks."""

from dataclasses import replace

from pools.models import Pool, TextResolution
from pools.requests import parse_answer
from pools.service import PoolService
from shared.clock import Clock
from shared.errors import ConflictError, NotFoundError, ValidationError
from shared.validation import normalize_uuid, require_uuid
from users.models import User

from .models import FormerMember, Pick


class PickService:
    def __init__(self, repository, pools: PoolService, clock: Clock):
        self._repository = repository
        self._pools = pools
        self._clock = clock

    def list_picks(self, pool_id, viewer_id: str | None) -> list[Pick]:
        """The viewer's own Picks always, and everyone's on revealed Bets (US15, US16, US48)."""
        pool = self._pools.read_pool(pool_id, viewer_id)
        return self._visible_picks(pool, viewer_id, self._clock())

    def remove_member(self, pool_id, user_id, picks: str, creator: User) -> None:
        """The Creator ends a membership, keeping the User's Picks (ADR 0008) or deleting them (US38)."""
        if picks not in ("keep", "delete"):
            raise ValidationError("Query parameter 'picks' must be 'keep' or 'delete'.")
        pool = self._pools.get_pool(pool_id)
        self._pools.remove_member(pool, str(user_id), creator)
        if picks == "delete" and pool.bets:
            self._repository.delete_user_picks(_bet_ids(pool), str(user_id))

    def former_members(self, pool_id, creator: User) -> list[FormerMember]:
        """The Users with Picks here who are no longer Members, by name, for the Creator (US38)."""
        pool = self._pools.get_pool(pool_id)
        pool.require_member_manager(creator)
        if not pool.bets:
            return []
        counts: dict[str, FormerMember] = {}
        for pick in self._repository.list_all_picks(_bet_ids(pool)):
            if pool.is_former_member(pick.user_id):
                known = counts.get(pick.user_id)
                counts[pick.user_id] = FormerMember(pick.user, known.picks + 1 if known else 1)
        return sorted(counts.values(), key=lambda item: (item.user.name.casefold(), item.user.id))

    def delete_former_member_picks(self, pool_id, user_id, creator: User) -> None:
        """The Creator deletes a former Member's Picks, at any time, even after Resolutions (US38)."""
        pool = self._pools.get_pool(pool_id)
        pool.require_member_manager(creator)
        normalized_user_id = normalize_uuid(user_id)
        deleted = 0
        if pool.bets and normalized_user_id is not None and pool.is_former_member(normalized_user_id):
            deleted = self._repository.delete_user_picks(_bet_ids(pool), normalized_user_id)
        if not deleted:
            raise NotFoundError("Former member not found.")

    def pool_ids_with_picks(self, user_id: str) -> set[str]:
        """The ids of the Pools where the User has at least one Pick, closed or not (US34)."""
        return self._repository.pool_ids_with_picks(user_id)

    def all_picks(self, pool: Pool) -> list[Pick]:
        """Every User's Picks in `pool` with their judgements, for Scores to filter by revealed Bet."""
        return self._all_picks(pool)

    def _visible_picks(self, pool: Pool, viewer_id: str | None, now) -> list[Pick]:
        if not pool.bets:
            return []
        visible: list[Pick] = []
        for pick in self._all_picks(pool):
            bet = pool.find_bet(pick.bet_id)
            own = pick.user_id == viewer_id
            result_visible = pool.reveals_bet_to(bet, viewer_id, now)
            if not own and not result_visible:
                continue
            visible.append(replace(
                pick,
                is_correct=pick.is_correct if result_visible else None,
                former_member=pool.is_former_member(pick.user_id),
                # US48: a resolved Pick whose result is still hidden until the reveal.
                results_at_reveal=bet.resolution is not None and not result_visible,
            ))
        return visible

    def _all_picks(self, pool: Pool) -> list[Pick]:
        if not pool.bets:
            return []
        picks = self._repository.list_all_picks(tuple(bet.id for bet in pool.bets))
        judgements = {
            bet.id: bet.resolution.judgements
            for bet in pool.bets
            if isinstance(bet.resolution, TextResolution)
        }
        return [
            replace(pick, is_correct=judgements[pick.bet_id].get(pick.id))
            if pick.bet_id in judgements else pick
            for pick in picks
        ]

    def pick_ids_to_judge(self, bet_id: str) -> set[str]:
        """The ids of the text Picks on `bet_id`, which its Resolution must judge."""
        pick_ids, total = self._repository.text_pick_ids_for_resolution(bet_id)
        # Every Pick on the Bet must be a text Pick this Resolution judges.
        if total != len(pick_ids):
            raise ValidationError("Classify every answer to this bet.")
        return pick_ids

    def withdraw_pick(self, pool_id, bet_id, user: User) -> None:
        pool = self._pools.get_pool(pool_id)
        bet_id = require_uuid(bet_id, "Bet not found.")
        pool.require_pick_withdrawal(bet_id, by=user, now=self._clock())

        deleted = self._repository.withdraw_pick(pool.id, bet_id, user.id, self._clock)
        if deleted is None:
            current = self._pools.get_pool(pool.id)
            current.require_pick_withdrawal(bet_id, by=user, now=self._clock())
            # The Pool can reopen after a concurrent lock refused the withdrawal.
            raise ConflictError("This pool changed while your pick was being withdrawn. Try again.")
        if not deleted:
            raise NotFoundError("Pick not found.")

    def save_pick(self, pool_id, bet_id, payload, user: User) -> Pick:
        fields = parse_answer(payload)

        try:
            pool = self._pools.get_pool(pool_id)
        except NotFoundError:
            raise ValidationError("Field 'pool_id' must be the id of an existing pool.")

        bet_id = str(bet_id)
        # Raises before anything is written, so an invalid answer keeps the saved Pick.
        now = self._clock()
        answer = pool.answer(bet_id, fields, by=user, now=now)
        saved = self._repository.create_or_replace(bet_id, user.id, answer, now)
        if saved is not None:
            return saved

        current = self._pools.get_pool(pool_id)
        bet = current.pickable_bet(bet_id, by=user, now=self._clock())
        try:
            bet.parse_answer(fields)
        except ValidationError as error:
            raise ConflictError("This bet changed while your pick was being saved. Try again.") from error
        raise ConflictError("This pool changed while your pick was being saved. Try again.")


def _bet_ids(pool: Pool) -> tuple[str, ...]:
    return tuple(bet.id for bet in pool.bets)
