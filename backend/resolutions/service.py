"""Resolve a Bet: the Pool checks the request, the Picks supply the answers to judge."""

from picks.service import PickService
from pools.models import Bet, Pool
from pools.requests import parse_resolution
from pools.service import PoolService
from shared.clock import Clock
from users.models import User


class ResolutionService:
    def __init__(self, pools: PoolService, picks: PickService, clock: Clock):
        self._pools = pools
        self._picks = picks
        self._clock = clock

    def resolve_bet(self, pool_id: str, bet_id: str, payload, user: User) -> tuple[Pool, Bet]:
        fields = parse_resolution(payload)
        pool = self._pools.read_pool(pool_id, user.id)
        bet_id = str(bet_id)
        now = self._clock()
        resolved = pool.resolve(bet_id, fields, by=user, pick_ids=lambda: self._picks.pick_ids_to_judge(bet_id), now=now)
        return pool, self._pools.publish_resolution(resolved, now)
