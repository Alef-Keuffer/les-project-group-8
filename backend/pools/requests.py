"""Read a request's JSON body into the typed values the Pool takes (§6.8 of design.md).

Only the shape is checked here: a JSON object, the fields an endpoint reads,
and the JSON type of each field. What a value must be, such as a deadline in
the future or a name of at most 120 characters, is a rule of the Pool, its
Bets or their answer strategies, and they check it.
"""

from datetime import datetime, timezone

from shared.errors import ValidationError
from shared.validation import accept_only, require_json_object

from .answers import AnswerInput, AnswerType, ResolutionInput
from .models import OPTIONS_RULE, BetInput, BetPresentation, PickVisibility, PoolInput


def parse_new_pool(payload) -> PoolInput:
    payload = require_json_object(payload)
    # The creator and decider come from the token, and Bets are added separately.
    accept_only(payload, "name", "description", "deadline", "listed", "pick_visibility", "reveal_at")
    return PoolInput(
        name=_text(payload.get("name"), "name"),
        description=_string(payload.get("description", ""), "description"),
        deadline=_timestamp(payload.get("deadline"), "deadline"),
        # New Pools are unlisted unless the Creator says otherwise (ADR 0011).
        listed=_boolean(payload.get("listed", False), "listed"),
        pick_visibility=_pick_visibility(payload["pick_visibility"])
        if "pick_visibility" in payload
        else None,
        reveal_at=_timestamp(payload["reveal_at"], "reveal_at") if payload.get("reveal_at") is not None else None,
    )


def parse_pool_changes(payload) -> PoolInput:
    """A field left out keeps its value."""
    payload = require_json_object(payload)
    accept_only(payload, "name", "description", "listed", "deadline", "pick_visibility", "reveal_at")
    if not payload:
        raise ValidationError("Send at least one field to change.")
    reveal_at_given = "reveal_at" in payload
    return PoolInput(
        name=_text(payload["name"], "name") if "name" in payload else None,
        description=_string(payload["description"], "description") if "description" in payload else None,
        deadline=_timestamp(payload["deadline"], "deadline") if "deadline" in payload else None,
        listed=_boolean(payload["listed"], "listed") if "listed" in payload else None,
        pick_visibility=_pick_visibility(payload["pick_visibility"])
        if "pick_visibility" in payload
        else None,
        reveal_at=_timestamp(payload["reveal_at"], "reveal_at")
        if reveal_at_given and payload["reveal_at"] is not None
        else None,
        reveal_at_given=reveal_at_given,
    )


def parse_new_bet(payload) -> BetInput:
    payload = require_json_object(payload)
    accept_only(payload, "statement", "options", "presentation", "answer_type")
    return BetInput(
        statement=_text(payload.get("statement"), "statement"),
        answer_type=_choice(payload.get("answer_type"), AnswerType, "answer_type") or AnswerType.CHOICE,
        options=_options(payload["options"]) if "options" in payload else None,
        presentation=_choice(payload["presentation"], BetPresentation, "presentation")
        if "presentation" in payload
        else None,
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


def _timestamp(raw, field: str) -> datetime:
    if not isinstance(raw, str):
        raise ValidationError(f"Field '{field}' must be an ISO-8601 string.")
    try:
        moment = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        raise ValidationError(f"Field '{field}' is not a valid ISO-8601 timestamp.")
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(timezone.utc)


def _pick_visibility(raw) -> PickVisibility:
    if raw is None:
        values = [f"'{item.value}'" for item in PickVisibility]
        raise ValidationError(f"Field 'pick_visibility' must be {' or '.join(values)}.")
    return _choice(raw, PickVisibility, "pick_visibility")


def _choice(raw, kind: type[AnswerType] | type[BetPresentation] | type[PickVisibility], field: str):
    if raw is None:
        return None
    values = [item.value for item in kind]
    if not isinstance(raw, str) or raw.lower() not in values:
        allowed = " or ".join(f"'{value}'" for value in values)
        raise ValidationError(f"Field '{field}' must be {allowed}.")
    return kind(raw.lower())


def _options(raw) -> tuple[str, ...]:
    """The Bet checks how many there are and what each says."""
    if not isinstance(raw, list) or not all(isinstance(option, str) for option in raw):
        raise ValidationError(OPTIONS_RULE)
    return tuple(raw)


def _outcome_id(raw, field: str) -> str:
    if not isinstance(raw, str):
        raise ValidationError(f"Field '{field}' must be one of the bet's options.")
    return raw
