"""Who is calling: verifies Supabase access tokens and guards routes that need a logged-in User.

Tokens are checked locally against Supabase's public signing keys (ADR 0001).
"""

import os
from collections.abc import Callable
from functools import wraps
from typing import Any

import jwt
from dotenv import load_dotenv
from flask import request

from .errors import AuthenticationError, ForbiddenError, NotFoundError

ALGORITHM = "ES256"
AUDIENCE = "authenticated"

Route = Callable[..., Any]
# Takes a User id; returns the User or raises NotFoundError. Typed loosely: shared imports no module.
LoadUser = Callable[[str], Any]
LoginGuard = Callable[[Route], Route]
ViewerGuard = Callable[[Route], Route]


class TokenVerifier:
    """Checks a token's signature, expiry and audience, and returns its `sub`: the User's id."""

    def __init__(self, signing_key_for):
        self._signing_key_for = signing_key_for

    @classmethod
    def for_public_key(cls, public_key) -> "TokenVerifier":
        """Trusts one fixed key, e.g. a throwaway key pair in tests."""
        return cls(lambda _token: public_key)

    @classmethod
    def for_jwks(cls, jwks_url: str) -> "TokenVerifier":
        """Trusts the published key set. It is cached (refreshed at most every 5 min); an unknown `kid`
        refetches it, at most once every 30 s (PyJWKClient's cooldown, so bogus `kid`s can't flood Supabase)."""
        return cls.for_jwks_client(jwt.PyJWKClient(jwks_url))

    @classmethod
    def for_jwks_client(cls, client: Any) -> "TokenVerifier":
        """Trusts a PyJWKClient-compatible object, e.g. the Workers one that fetches with Workers `fetch`."""
        return cls(lambda token: client.get_signing_key_from_jwt(token).key)

    @classmethod
    def from_env(cls) -> "TokenVerifier":
        load_dotenv()
        url = os.environ.get("JWKS_URL")
        if not url:
            raise RuntimeError("JWKS_URL must be set (see backend/.env.example).")
        return cls.for_jwks(url)

    def user_id(self, token: str) -> str:
        try:
            claims = jwt.decode(
                token,
                self._signing_key_for(token),
                algorithms=[ALGORITHM],
                audience=AUDIENCE,
                options={"require": ["exp", "aud", "sub"]},
            )
        except jwt.PyJWKClientConnectionError:
            raise  # Supabase unreachable: our failure, not the caller's, so not a 401.
        except jwt.PyJWTError as err:
            raise AuthenticationError() from err
        return claims["sub"]


def create_login_guard(verifier: TokenVerifier, load_user: LoadUser) -> LoginGuard:
    """Builds `@login_required`: the route runs only for a logged-in User, passed in as `current_user`."""

    def login_required(route: Route) -> Route:
        @wraps(route)
        def guarded(*args, **kwargs):
            user_id = verifier.user_id(_bearer_token())
            try:
                user = load_user(user_id)
            except NotFoundError as err:
                raise ForbiddenError("No user exists for this account.") from err
            return route(*args, current_user=user, **kwargs)

        return guarded

    return login_required


def create_viewer_guard(verifier: TokenVerifier, load_user: LoadUser) -> ViewerGuard:
    """Builds `@viewer_optional`: the route runs for anyone, with the logged-in User as `viewer`,
    or None when no token is sent or its Account has no User. A bad token is still a 401."""

    def viewer_optional(route: Route) -> Route:
        @wraps(route)
        def guarded(*args, **kwargs):
            viewer = None
            if request.headers.get("Authorization"):
                try:
                    viewer = load_user(verifier.user_id(_bearer_token()))
                except NotFoundError:
                    viewer = None
            return route(*args, viewer=viewer, **kwargs)

        return guarded

    return viewer_optional


def _bearer_token() -> str:
    scheme, _, token = request.headers.get("Authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise AuthenticationError()
    return token.strip()
