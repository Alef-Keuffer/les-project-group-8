"""Read a request's JSON body into the typed values the Pool takes (§6.8 of docs/design/6-code-smells.md).

Only the shape is checked here: a JSON object, the fields an endpoint reads,
and the JSON type of each field. What a value must be, such as a deadline in
the future or a name of at most 120 characters, is a rule of the Pool, its
Bets or their answer strategies, and they check it.
"""

from datetime import datetime, timezone

from shared.errors import ValidationError
from shared.validation import accept_only, require_json_object

from .answers import AnswerInput, AnswerType, ResolutionInput
from .models import (
    OPTIONS_RULE,
    UNSET,
    BetChangesInput,
    BetInput,
    BetPresentation,
    PickVisibility,
    PoolInput,
)


def parse_new_pool(payload) -> PoolInput:
    payload = require_json_object(payload)
    # The creator and decider come from the token, and Bets are added separately.
    accept_only(
        payload, "name", "description", "deadline", "listed", "lock_at", "pick_visibility", "reveal_at"
    )
    return PoolInput(
        name=_text(payload.get("name"), "name"),
        description=_string(payload.get("description", ""), "description"),
        deadline=_timestamp(payload.get("deadline")),
        lock_at=_optional_timestamp(payload.get("lock_at"), "lock_at"),
        pick_visibility=_required_choice(payload["pick_visibility"], PickVisibility, "pick_visibility")
        if "pick_visibility" in payload
        else None,
        reveal_at=_optional_timestamp(payload.get("reveal_at"), "reveal_at"),
        # New Pools are unlisted unless the Creator says otherwise (ADR 0011).
        listed=_boolean(payload.get("listed", False), "listed"),
    )


def parse_pool_changes(payload) -> PoolInput:
    """A field left out keeps its value; `lock_at` and `reveal_at` sent as null clear them (US46, US48)."""
    payload = require_json_object(payload)
    accept_only(
        payload, "name", "description", "listed", "deadline", "lock_at", "pick_visibility", "reveal_at"
    )
    if not payload:
        raise ValidationError("Send at least one field to change.")
    return PoolInput(
        name=_text(payload["name"], "name") if "name" in payload else None,
        description=_string(payload["description"], "description") if "description" in payload else None,
        deadline=_timestamp(payload["deadline"]) if "deadline" in payload else None,
        listed=_boolean(payload["listed"], "listed") if "listed" in payload else None,
        lock_at=_optional_timestamp(payload["lock_at"], "lock_at") if "lock_at" in payload else UNSET,
        pick_visibility=_required_choice(payload["pick_visibility"], PickVisibility, "pick_visibility")
        if "pick_visibility" in payload
        else None,
        reveal_at=_optional_timestamp(payload["reveal_at"], "reveal_at")
        if "reveal_at" in payload
        else UNSET,
    )


def parse_new_bet(payload) -> BetInput:
    payload = require_json_object(payload)
    accept_only(payload, "statement", "options", "presentation", "answer_type", "lock_at", "deadline")
    return BetInput(
        statement=_text(payload.get("statement"), "statement"),
        answer_type=_choice(payload.get("answer_type"), AnswerType, "answer_type") or AnswerType.CHOICE,
        options=_options(payload["options"]) if "options" in payload else None,
        presentation=_choice(payload["presentation"], BetPresentation, "presentation")
        if "presentation" in payload
        else None,
        lock_at=_optional_timestamp(payload.get("lock_at"), "lock_at"),
        deadline=_optional_timestamp(payload.get("deadline"), "deadline"),
    )


def parse_bet_changes(payload) -> BetChangesInput:
    """A field left out keeps its value (US50); `lock_at` and `deadline` sent as null clear them (US47)."""
    payload = require_json_object(payload)
    accept_only(payload, "statement", "answer_type", "options", "presentation", "lock_at", "deadline")
    if not payload:
        raise ValidationError("Send at least one field to change.")
    return BetChangesInput(
        statement=_text(payload["statement"], "statement") if "statement" in payload else None,
        answer_type=_required_choice(payload["answer_type"], AnswerType, "answer_type")
        if "answer_type" in payload
        else None,
        options=_options(payload["options"]) if "options" in payload else None,
        presentation=_required_choice(payload["presentation"], BetPresentation, "presentation")
        if "presentation" in payload
        else None,
        lock_at=_optional_timestamp(payload["lock_at"], "lock_at") if "lock_at" in payload else UNSET,
        deadline=_optional_timestamp(payload["deadline"], "deadline") if "deadline" in payload else UNSET,
    )


def parse_answer(payload) -> AnswerInput:
    # The participant is the logged-in User, so a `user_id` is refused too.
    payload = require_json_object(payload)
    accept_only(payload, "outcome_id", "answer_text")
    return AnswerInput(
        outcome_id=_outcome_id(payload["outcome_id"], "outcome_id") if "outcome_id" in payload else None,
        answer_text=_text(payload["answer_text"], "answer_text") if "answer_text" in payload else None,
    )


def parse_resolution(payload) -> ResolutionInput:
    payload = require_json_object(payload)
    accept_only(payload, "winning_outcome_id", "judgements")
    judgements = payload.get("judgements")
    if "judgements" in payload and (
        not isinstance(judgements, dict) or not all(isinstance(value, bool) for value in judgements.values())
    ):
        raise ValidationError("Field 'judgements' must map Pick IDs to booleans.")
    return ResolutionInput(
        winning_outcome_id=_outcome_id(payload["winning_outcome_id"], "winning_outcome_id")
        if "winning_outcome_id" in payload
        else None,
        judgements=judgements,
    )


def _text(raw, field: str) -> str:
    if not isinstance(raw, str):
        raise ValidationError(f"Field '{field}' cannot be empty.")
    return raw


def _string(raw, field: str) -> str:
    if not isinstance(raw, str):
        raise ValidationError(f"Field '{field}' must be a string.")
    return raw


def _boolean(raw, field: str) -> bool:
    if not isinstance(raw, bool):
        raise ValidationError(f"Field '{field}' must be true or false.")
    return raw


def _timestamp(raw, field: str = "deadline") -> datetime:
    if not isinstance(raw, str):
        raise ValidationError(f"Field '{field}' must be an ISO-8601 string.")
    try:
        moment = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        raise ValidationError(f"Field '{field}' is not a valid ISO-8601 timestamp.")
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(timezone.utc)


def _optional_timestamp(raw, field: str) -> datetime | None:
    return None if raw is None else _timestamp(raw, field)


def _choice(raw, kind: type[AnswerType] | type[BetPresentation] | type[PickVisibility], field: str):
    if raw is None:
        return None
    if not isinstance(raw, str) or raw.lower() not in [item.value for item in kind]:
        raise _choice_error(kind, field)
    return kind(raw.lower())


def _choice_error(
    kind: type[AnswerType] | type[BetPresentation] | type[PickVisibility], field: str
) -> ValidationError:
    allowed = " or ".join(f"'{item.value}'" for item in kind)
    return ValidationError(f"Field '{field}' must be {allowed}.")


def _required_choice(
    raw, kind: type[AnswerType] | type[BetPresentation] | type[PickVisibility], field: str
):
    """A value that was sent: null is refused, since leaving the field out is how to keep it."""
    if raw is None:
        raise _choice_error(kind, field)
    return _choice(raw, kind, field)


def _options(raw) -> tuple[str, ...]:
    """The Bet checks how many there are and what each says."""
    if not isinstance(raw, list) or not all(isinstance(option, str) for option in raw):
        raise ValidationError(OPTIONS_RULE)
    return tuple(raw)


def _outcome_id(raw, field: str) -> str:
    if not isinstance(raw, str):
        raise ValidationError(f"Field '{field}' must be one of the bet's options.")
    return raw
