"""Parse HTTP JSON request bodies into typed commands for the pools domain."""

from collections.abc import Callable
from datetime import datetime, timezone

from shared.errors import ValidationError
from shared.validation import accept_only, require_json_object, required_text

from .answers import (
    UNSET,
    AnswerType,
    ResolutionInput,
)
from .models import (
    MAX_DESCRIPTION_LENGTH,
    MAX_NAME_LENGTH,
    MAX_OPTION_LENGTH,
    MAX_OPTIONS,
    MAX_STATEMENT_LENGTH,
    MIN_OPTIONS,
    BetPresentation,
    NewBet,
    NewPool,
    PoolChanges,
    UserSummary,
)


def parse_new_pool(payload, creator: UserSummary, now: datetime) -> NewPool:
    payload = require_json_object(payload)
    # The creator and decider come from the token, and Bets are added separately.
    accept_only(payload, "name", "description", "deadline", "listed")
    return NewPool(
        name=required_text(payload, "name", MAX_NAME_LENGTH),
        description=_description(payload.get("description", "")),
        deadline=_future_deadline(payload.get("deadline"), now),
        creator=creator,
        decider=creator,
        listed=_listed(payload.get("listed", False)),
    )


def parse_pool_changes(
    payload,
    now: datetime,
    *,
    before_deadline: Callable[[], None] | None = None,
) -> PoolChanges:
    """Parse an edit-Pool JSON payload into `PoolChanges`.

    `before_deadline` runs only when `"deadline"` is present, before its value is
    parsed, so a closed Pool reports 409 before a malformed deadline reports 400.
    """
    payload = require_json_object(payload)
    accept_only(payload, "name", "description", "listed", "deadline")
    if not payload:
        raise ValidationError("Send at least one field to change.")
    deadline = None
    if "deadline" in payload:
        if before_deadline is not None:
            before_deadline()
        deadline = _future_deadline(payload["deadline"], now)
    return PoolChanges(
        name=required_text(payload, "name", MAX_NAME_LENGTH) if "name" in payload else None,
        description=_description(payload["description"]) if "description" in payload else None,
        listed=_listed(payload["listed"]) if "listed" in payload else None,
        deadline=deadline,
    )


def parse_new_bet(payload) -> NewBet:
    payload = require_json_object(payload)
    accept_only(payload, "statement", "options", "presentation", "answer_type")
    statement = required_text(payload, "statement", MAX_STATEMENT_LENGTH)
    answer_type = _answer_type(payload.get("answer_type"))
    if answer_type == AnswerType.TEXT:
        for field in ("options", "presentation"):
            if field in payload:
                raise ValidationError(f"Field '{field}' is not accepted for a text bet.")
        return NewBet(statement=statement, options=(), answer_type=answer_type)
    return NewBet(
        statement=statement,
        options=_options(payload.get("options")),
        presentation=_presentation(payload.get("presentation")),
        answer_type=answer_type,
    )


def parse_resolution_input(payload) -> ResolutionInput:
    """Parse a Bet resolution JSON payload into a typed `ResolutionInput`."""
    payload = require_json_object(payload)
    accept_only(payload, "winning_outcome_id", "judgements")
    return ResolutionInput(
        winning_outcome_id=payload["winning_outcome_id"] if "winning_outcome_id" in payload else UNSET,
        judgements=payload["judgements"] if "judgements" in payload else UNSET,
    )


def _listed(raw) -> bool:
    """New Pools are unlisted unless the Creator says otherwise (ADR 0011)."""
    if not isinstance(raw, bool):
        raise ValidationError("Field 'listed' must be true or false.")
    return raw


def _description(raw) -> str:
    if not isinstance(raw, str):
        raise ValidationError("Field 'description' must be a string.")
    description = raw.strip()
    if len(description) > MAX_DESCRIPTION_LENGTH:
        raise ValidationError(f"Field 'description' must be at most {MAX_DESCRIPTION_LENGTH} characters.")
    return description


def _future_deadline(raw, now: datetime) -> datetime:
    if not isinstance(raw, str):
        raise ValidationError("Field 'deadline' must be an ISO-8601 string.")
    try:
        deadline = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        raise ValidationError("Field 'deadline' is not a valid ISO-8601 timestamp.")
    if deadline.tzinfo is None:
        deadline = deadline.replace(tzinfo=timezone.utc)
    if deadline <= now:
        raise ValidationError("Field 'deadline' must be in the future.")
    return deadline.astimezone(timezone.utc)


def _options(raw) -> tuple[str, ...]:
    error = ValidationError(
        f"A bet must have between {MIN_OPTIONS} and {MAX_OPTIONS} unique, non-empty options."
    )
    if not isinstance(raw, list) or not MIN_OPTIONS <= len(raw) <= MAX_OPTIONS:
        raise error
    if not all(isinstance(option, str) and option.strip() for option in raw):
        raise error
    options = tuple(option.strip() for option in raw)
    if any(len(option) > MAX_OPTION_LENGTH for option in options):
        raise ValidationError(f"Each option must be at most {MAX_OPTION_LENGTH} characters.")
    if len({option.casefold() for option in options}) != len(options):
        raise error
    return options


def _answer_type(raw) -> AnswerType:
    if raw is None:
        return AnswerType.CHOICE
    if not isinstance(raw, str) or raw.lower() not in {item.value for item in AnswerType}:
        raise ValidationError("Field 'answer_type' must be 'choice' or 'text'.")
    return AnswerType(raw.lower())


def _presentation(raw) -> BetPresentation:
    if raw is None:
        return BetPresentation.RADIO
    if not isinstance(raw, str) or raw.lower() not in {item.value for item in BetPresentation}:
        raise ValidationError("Field 'presentation' must be 'radio' or 'dropdown'.")
    return BetPresentation(raw.lower())
