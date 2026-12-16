"""Small input checks reused by every module's service."""

import uuid

from .errors import NotFoundError, ValidationError


def normalize_uuid(value) -> str | None:
    """Return the canonical lowercase UUID string, or None when `value` is not a UUID."""
    try:
        return str(uuid.UUID(str(value)))
    except ValueError:
        return None


def require_uuid(value, missing: str) -> str:
    """Return the canonical lowercase UUID string, or raise NotFoundError(missing)."""
    normalized = normalize_uuid(value)
    if normalized is None:
        raise NotFoundError(missing)
    return normalized


def is_uuid(value) -> bool:
    return normalize_uuid(value) is not None


def require_json_object(payload) -> dict:
    if not isinstance(payload, dict):
        raise ValidationError("Request body must be a JSON object.")
    return payload


def accept_only(payload: dict, *fields: str) -> None:
    """Refuse any field the endpoint does not read, so a client never thinks it was used."""
    for field in payload:
        if field not in fields:
            raise ValidationError(f"Field '{field}' is not accepted.")


def required_text(payload: dict, field: str, max_length: int) -> str:
    return valid_text(payload.get(field), field, max_length)


def valid_text(value, field: str, max_length: int) -> str:
    """Return `value` trimmed, or raise ValidationError naming `field`."""
    if not isinstance(value, str) or not value.strip():
        raise ValidationError(f"Field '{field}' cannot be empty.")
    value = value.strip()
    # Python's len counts code points, the unit our length limits use.
    if len(value) > max_length:
        raise ValidationError(f"Field '{field}' must be at most {max_length} characters.")
    if not _storable(value):
        raise ValidationError(f"Field '{field}' contains characters that cannot be saved.")
    return value


def _storable(value: str) -> bool:
    """Postgres text refuses NUL, and UTF-8 cannot encode a lone surrogate."""
    if "\x00" in value:
        return False
    try:
        value.encode("utf-8")
    except UnicodeEncodeError:
        return False
    return True
