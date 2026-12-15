"""Regex helpers for literal text filters sent to Postgres."""

_METACHARACTERS = set("\\.^$|?*+()[]{}")


def literal_pattern(text: str) -> str:
    """A POSIX regex matching `text` literally, for case-insensitive contains with `imatch`."""
    return "".join(f"\\{char}" if char in _METACHARACTERS else char for char in text)
