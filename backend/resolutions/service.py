"""Resolve a Bet: the Pool checks the request, the Picks supply the answers to judge."""

from picks.service import PickService
from pools.models import Bet
from pools.requests import parse_resolution_input
from pools.service import PoolService
from shared.clock import Clock
from users.models import User


class ResolutionService:
    def __init__(self, pools: PoolService, picks: PickService, clock: Clock):
        self._pools = pools
        self._picks = picks
        self._clock = clock

    def resolve_bet(self, pool_id: str, bet_id: str, payload, user: User) -> Bet:
        pool = self._pools.read_pool(pool_id, user.id)
        bet_id = str(bet_id)
        now = self._clock()
        pool.require_resolvable_bet(bet_id, by=user, now=now)
        resolution_input = parse_resolution_input(payload)
        resolved = pool.resolve(
            bet_id, resolution_input, by=user, pick_ids=lambda: self._picks.pick_ids_to_judge(bet_id), now=now
        )
        return self._pools.publish_resolution(resolved)
