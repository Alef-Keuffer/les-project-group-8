"""Score use cases: load the Pools and their revealed Picks, then build a Leaderboard or a Record."""

from dataclasses import replace

from picks.service import PickService
from pools.models import Pool
from pools.service import PoolService
from shared.clock import Clock
from shared.errors import ConflictError, ValidationError
from users.service import UserService

from .models import LeaderboardEntry, PlayedPool, PlayedPools, Score, UserRecord, count_scores, leaderboard


class ScoreService:
    def __init__(self, pools: PoolService, picks: PickService, users: UserService, clock: Clock):
        self._pools = pools
        self._picks = picks
        self._users = users
        self._clock = clock

    def get_leaderboard(self, pool_id: str, viewer_id: str | None = None) -> list[LeaderboardEntry]:
        pool = self._pools.read_pool(pool_id, viewer_id)
        now = self._clock()
        if not pool.any_bet_closed(now):
            return []  # AC 31.6, AC 47.8: empty until any Bet is closed
        # Only Picks on closed Bets, so the Leaderboard never shows who has picked on an open one (US47).
        picks = [pick for pick in self._picks.all_picks(pool) if pool.bet_closed(pool.find_bet(pick.bet_id), now)]
        scores = count_scores(pool, picks, now)
        return [
            replace(entry, former_member=pool.is_former_member(entry.score.user.id))
            for entry in leaderboard(scores.values())
        ]

    def get_record(self, user_id: str, pool_ids: list[str], viewer_id: str | None = None) -> UserRecord:
        """Aggregate one User's Record over the selected Pools, counting each Pool once.

        An unlisted Pool the viewer is not a Member of is unknown, even when the viewer is that User (US37).
        """
        scores_by_pool = self._scores_by_pool(pool_ids, viewer_id)
        return UserRecord.of(self._users.get_user(user_id), scores_by_pool, self._clock())

    def played_pools(self, user_id: str, viewer_id: str | None = None) -> PlayedPools:
        """The User, and the closed Pools where they have a Pick that the viewer can read, by name (US34).

        Closed means past the deadline, the Pools `get_record` accepts. The same unlisted rule
        applies: such a Pool shows only to its Members, even when the viewer is that User (US37).
        """
        user = self._users.get_user(user_id)
        now = self._clock()
        played = self._picks.pool_ids_with_picks(user.id)
        viewer_played = self._viewer_pool_ids(user.id, played, viewer_id)
        pools = [pool for pool in self._pools.read_pools(played, viewer_id) if pool.is_past_deadline(now)]
        return PlayedPools(
            user=user,
            pools=tuple(
                PlayedPool(id=pool.id, name=pool.name, listed=pool.listed, viewer_played=pool.id in viewer_played)
                for pool in sorted(pools, key=lambda pool: (pool.name.casefold(), pool.id))
            ),
        )

    def _viewer_pool_ids(self, user_id: str, played: set[str], viewer_id: str | None) -> set[str]:
        """The Pools the viewer has a Pick in: none when logged out, the User's own on their own Record."""
        if viewer_id is None:
            return set()
        return played if viewer_id == user_id else self._picks.pool_ids_with_picks(viewer_id)

    def _scores_by_pool(self, pool_ids: list[str], viewer_id: str | None) -> list[tuple[Pool, dict[str, Score]]]:
        """Each selected Pool's Scores, counting a repeated Pool once.

        Every Pool is loaded before any is counted, so an unknown Pool gets 404
        even when another selected Pool is still open.
        """
        if not pool_ids:
            raise ValidationError("Select at least one pool.")
        selected: dict[str, Pool] = {}
        for pool_id in pool_ids:
            pool = self._pools.read_pool(pool_id, viewer_id)
            selected.setdefault(pool.id, pool)
        scores_by_pool = []
        now = self._clock()
        for pool in selected.values():
            if not pool.is_past_deadline(now):
                raise ConflictError(
                    f"Pool '{pool.name}' is still open; its Record is not available before its deadline."
                )
            scores_by_pool.append((pool, self._scores_in(pool, now)))
        return scores_by_pool

    def _scores_in(self, pool: Pool, now) -> dict[str, Score]:
        return count_scores(pool, self._picks.all_picks(pool), now)
