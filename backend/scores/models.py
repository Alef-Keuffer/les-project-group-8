"""Scores, a Pool's Leaderboard and a User's Record, with the counting and ranking that build them."""

from collections.abc import Iterable
from dataclasses import dataclass, replace
from datetime import datetime

from picks.models import Pick
from pools.answers import ChoiceAnswer
from pools.models import ChoiceResolution, Pool, Resolution, TextResolution
from users.models import User


@dataclass(frozen=True)
class Score:
    """One User's wins and losses over the resolved Bets of one Pool."""

    user_id: str
    user_name: str
    wins: int = 0
    losses: int = 0

    def counting(self, correct: bool | None) -> "Score":
        if correct is True:
            return replace(self, wins=self.wins + 1)
        if correct is False:
            return replace(self, losses=self.losses + 1)
        return self


def count_scores(pool: Pool, picks: Iterable[Pick]) -> dict[str, Score]:
    """Every User with a Pick in `pool`, by id, counting only Bets with a Resolution."""
    resolutions = {bet.id: bet.resolution for bet in pool.bets}
    scores: dict[str, Score] = {}
    for pick in picks:
        score = scores.get(pick.user_id, Score(pick.user_id, pick.user.name))
        scores[pick.user_id] = score.counting(_is_correct(pick, resolutions[pick.bet_id]))
    return scores


def _is_correct(pick: Pick, resolution: Resolution | None) -> bool | None:
    if isinstance(resolution, ChoiceResolution):
        return pick.answer == ChoiceAnswer(resolution.winning_outcome_id)
    if isinstance(resolution, TextResolution):
        return pick.is_correct
    return None


@dataclass(frozen=True)
class LeaderboardEntry:
    score: Score
    rank: int
    former_member: bool = False


def leaderboard(scores: Iterable[Score]) -> list[LeaderboardEntry]:
    """Order by wins descending and losses ascending; equal Scores share a rank (1, 2, 2, 4)."""
    ordered = sorted(scores, key=lambda score: (-score.wins, score.losses, score.user_id))
    entries: list[LeaderboardEntry] = []
    for position, score in enumerate(ordered, start=1):
        tied = entries and _same_result(entries[-1].score, score)
        entries.append(LeaderboardEntry(score, entries[-1].rank if tied else position))
    return entries


def _same_result(a: Score, b: Score) -> bool:
    return (a.wins, a.losses) == (b.wins, b.losses)


@dataclass(frozen=True)
class RecordPool:
    """A Pool the user chose to include in a combined Record."""

    id: str
    name: str


@dataclass(frozen=True)
class PlayedPool:
    """A closed Pool the User has a Pick in, as the Record page offers it (US34)."""

    id: str
    name: str
    listed: bool
    viewer_played: bool


@dataclass(frozen=True)
class PlayedPools:
    """A User and their played Pools; the User is named even when there are none to show."""

    user_id: str
    user_name: str
    pools: tuple[PlayedPool, ...]


@dataclass(frozen=True)
class UserRecord:
    """A User's wins and losses over the resolved Bets in the selected Pools, and their Pool wins there."""

    user_id: str
    user_name: str
    pools: tuple[RecordPool, ...]
    wins: int
    losses: int
    pools_resolved: int
    pools_won: int

    @classmethod
    def of(cls, user: User, scores_by_pool: list[tuple[Pool, dict[str, Score]]], now: datetime) -> "UserRecord":
        scores = [scores[user.id] for _, scores in scores_by_pool if user.id in scores]
        resolved = [scores for pool, scores in scores_by_pool if pool.is_resolved(now)]
        return cls(
            user_id=user.id,
            user_name=user.name,
            pools=tuple(RecordPool(id=pool.id, name=pool.name) for pool, _ in scores_by_pool),
            wins=sum(score.wins for score in scores),
            losses=sum(score.losses for score in scores),
            pools_resolved=len(resolved),
            pools_won=sum(1 for pool_scores in resolved if _is_first(user.id, pool_scores)),
        )


def _is_first(user_id: str, scores: dict[str, Score]) -> bool:
    """A Pool win: the User is first on the Pool's Leaderboard, alone or tied."""
    return any(entry.rank == 1 and entry.score.user_id == user_id for entry in leaderboard(scores.values()))
