"""How a Bet reads what is submitted for it: one strategy per answer type (Strategy pattern).

Every Bet holds the strategy for its answer type, given to it by whoever builds the
Bet (the repositories, through `answer_strategy_for`). Callers ask the Bet for a
Pick's answer with `Bet.parse_answer`, or for its Resolution with `Bet.resolve`, and
never see the strategy. A new answer type adds a strategy here and an entry in
`_STRATEGIES`.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import Callable
from dataclasses import dataclass
from enum import Enum
from typing import TYPE_CHECKING

from shared.errors import ValidationError
from shared.validation import valid_text

if TYPE_CHECKING:
    from .models import Bet

MAX_TEXT_ANSWER_LENGTH = 500

_ANSWER_FIELDS = ("outcome_id", "answer_text")
_RESOLUTION_FIELDS = ("winning_outcome_id", "judgements")


@dataclass(frozen=True)
class AnswerInput:
    """A Pick's answer as a request sends it, checked only for type; None when left out."""

    outcome_id: str | None = None
    answer_text: str | None = None


@dataclass(frozen=True)
class ResolutionInput:
    """A Resolution as a request sends it, checked only for type; None when left out."""

    winning_outcome_id: str | None = None
    judgements: dict[str, bool] | None = None


class AnswerType(str, Enum):
    """What kind of answer a Bet accepts, independently of how it is presented."""

    CHOICE = "choice"
    TEXT = "text"


@dataclass(frozen=True)
class ChoiceAnswer:
    """An answer to a multiple-choice Bet: one of its Outcomes."""

    outcome_id: str


@dataclass(frozen=True)
class TextAnswer:
    """An answer to an open-ended Bet: trimmed, non-empty free text."""

    text: str


Answer = ChoiceAnswer | TextAnswer


@dataclass(frozen=True)
class ChoiceResolution:
    """Resolution of a multiple-choice Bet: the winning Outcome."""

    winning_outcome_id: str


@dataclass(frozen=True)
class TextResolution:
    """Resolution of an open-ended Bet: correctness by Pick ID."""

    judgements: dict[str, bool]


Resolution = ChoiceResolution | TextResolution


class AnswerStrategy(ABC):
    """The Strategy interface. Every answer type implements it by subclassing."""

    answer_type: AnswerType

    @abstractmethod
    def parse_answer(self, fields: AnswerInput, bet: Bet) -> Answer:
        """Return the Pick's answer in `fields` for `bet`, or raise ValidationError."""

    @abstractmethod
    def parse_resolution(
        self, fields: ResolutionInput, bet: Bet, pick_ids: Callable[[], set[str]]
    ) -> Resolution:
        """Return the Resolution in `fields` for `bet`, or raise ValidationError.

        `pick_ids` returns the ids of the Picks to judge, for a type whose Resolution judges each Pick.
        """


class ChoiceAnswerStrategy(AnswerStrategy):
    """A choice answer, like a choice Resolution, is the id of one of the Bet's own Outcomes."""

    answer_type = AnswerType.CHOICE

    def parse_answer(self, fields: AnswerInput, bet: Bet) -> ChoiceAnswer:
        _refuse_other_fields(fields, _ANSWER_FIELDS, "outcome_id", "a multiple-choice bet")
        outcome_id = fields.outcome_id
        if not isinstance(outcome_id, str) or outcome_id not in {
            option.id for option in bet.options
        }:
            raise ValidationError("Field 'outcome_id' must be one of the bet's options.")
        return ChoiceAnswer(outcome_id)

    def parse_resolution(
        self, fields: ResolutionInput, bet: Bet, pick_ids: Callable[[], set[str]]
    ) -> ChoiceResolution:
        _refuse_other_fields(fields, _RESOLUTION_FIELDS, "winning_outcome_id", "a multiple-choice bet")
        outcome_id = fields.winning_outcome_id
        if not isinstance(outcome_id, str) or not any(option.id == outcome_id for option in bet.options):
            raise ValidationError("Field 'winning_outcome_id' must be one of the bet's options.")
        return ChoiceResolution(outcome_id)


class TextAnswerStrategy(AnswerStrategy):
    """A text answer is plain text of 1 to 500 code points after trimming.

    The limit is fixed because the `picks_answer_text_check` constraint owns it too.
    Its Resolution judges every text Pick on the Bet as correct or not.
    """

    answer_type = AnswerType.TEXT

    def parse_answer(self, fields: AnswerInput, bet: Bet) -> TextAnswer:
        _refuse_other_fields(fields, _ANSWER_FIELDS, "answer_text", "a text bet")
        return TextAnswer(valid_text(fields.answer_text, "answer_text", MAX_TEXT_ANSWER_LENGTH))

    def parse_resolution(
        self, fields: ResolutionInput, bet: Bet, pick_ids: Callable[[], set[str]]
    ) -> TextResolution:
        _refuse_other_fields(fields, _RESOLUTION_FIELDS, "judgements", "a text bet")
        judgements = fields.judgements
        if judgements is None:
            raise ValidationError("Field 'judgements' must map Pick IDs to booleans.")
        # Called only now, once the fields are valid.
        if judgements.keys() != pick_ids():
            raise ValidationError("Classify every answer to this bet.")
        return TextResolution(judgements)


# The strategies hold no state, so every Bet of a type shares one instance.
CHOICE_ANSWER = ChoiceAnswerStrategy()
TEXT_ANSWER = TextAnswerStrategy()

_STRATEGIES: dict[AnswerType, AnswerStrategy] = {
    strategy.answer_type: strategy for strategy in (CHOICE_ANSWER, TEXT_ANSWER)
}

_missing = set(AnswerType) - set(_STRATEGIES)
if _missing:
    # Fail at startup rather than on the first Bet of that answer type.
    raise ValueError(f"No answer strategy for {sorted(t.value for t in _missing)}.")


def answer_strategy_for(answer_type: AnswerType) -> AnswerStrategy:
    return _STRATEGIES[answer_type]


def _refuse_other_fields(
    fields: AnswerInput | ResolutionInput, names: tuple[str, ...], expected: str, bet_kind: str
) -> None:
    for field in names:
        if field != expected and getattr(fields, field) is not None:
            raise ValidationError(f"Field '{field}' is not accepted for {bet_kind}.")
