"""
Authentication: Supabase JWT verification for users, API keys for gateways.

Users (web dashboard, LEM mobile app) send `Authorization: Bearer <access token>`
issued by Supabase Auth. Tokens are verified locally:

  * asymmetric keys (ES256/RS256, Supabase's current default) against the
    project's public JWKS at {SUPABASE_URL}/auth/v1/.well-known/jwks.json,
    cached for 10 minutes and refreshed when an unknown key id appears;
  * legacy HS256 tokens against SUPABASE_JWT_SECRET, if configured.

Audience must be "authenticated", issuer must be this project, expiry is
enforced. No network call per request once the JWKS is cached.

Local development without Supabase: set AUTH_DISABLED=true (or DEV_MODE=true,
which also runs without a database). A mock admin is returned and a warning is
logged at startup. Never set either in production.
"""
from __future__ import annotations

import logging
import time
from typing import Any, Dict, Optional

import httpx
from fastapi import Depends, HTTPException, WebSocket, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt

from app.config import settings

logger = logging.getLogger("iemas.auth")

security = HTTPBearer(auto_error=False)

MOCK_USER: Dict[str, Any] = {
    "id": "dev-user-123",
    "email": "dev@iemas.local",
    "role": "admin",
    "user_metadata": {},
    "app_metadata": {},
}

JWKS_TTL_SECONDS = 600
JWKS_MIN_REFRESH_SECONDS = 60  # bound refetches triggered by unknown key ids
_jwks_cache: Dict[str, Any] = {"keys": None, "fetched_at": 0.0}


class AuthenticationError(Exception):
    """Token missing, malformed, expired or not issued by this project."""


def auth_disabled() -> bool:
    return bool(settings.DEV_MODE or settings.AUTH_DISABLED)


if auth_disabled():
    logger.warning(
        "AUTHENTICATION DISABLED (DEV_MODE=%s, AUTH_DISABLED=%s): every request runs as a mock admin. "
        "Never use this setting in production.",
        settings.DEV_MODE,
        settings.AUTH_DISABLED,
    )


def _issuer() -> str:
    return settings.SUPABASE_URL.rstrip("/") + "/auth/v1"


async def _get_jwks(force: bool = False) -> Optional[Dict[str, Any]]:
    now = time.monotonic()
    cached = _jwks_cache["keys"]
    age = now - _jwks_cache["fetched_at"]
    if cached and not force and age < JWKS_TTL_SECONDS:
        return cached
    if cached and force and age < JWKS_MIN_REFRESH_SECONDS:
        return cached
    if not settings.SUPABASE_URL:
        return None
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            res = await client.get(f"{_issuer()}/.well-known/jwks.json")
            res.raise_for_status()
            keys = res.json()
        _jwks_cache.update(keys=keys, fetched_at=now)
        return keys
    except Exception as e:  # network or JSON error: keep serving the old keys if any
        logger.error("Could not fetch Supabase JWKS: %s", e)
        return cached


async def verify_access_token(token: str) -> Dict[str, Any]:
    """Return the user for a valid Supabase access token, else raise AuthenticationError."""
    if not token:
        raise AuthenticationError("missing token")
    try:
        header = jwt.get_unverified_header(token)
    except JWTError as e:
        raise AuthenticationError("malformed token") from e

    alg = header.get("alg")
    options = {"verify_aud": True, "verify_iss": bool(settings.SUPABASE_URL), "verify_exp": True}
    issuer = _issuer() if settings.SUPABASE_URL else None

    try:
        if alg == "HS256":
            if not settings.SUPABASE_JWT_SECRET:
                raise AuthenticationError("HS256 token but SUPABASE_JWT_SECRET is not configured")
            claims = jwt.decode(
                token, settings.SUPABASE_JWT_SECRET, algorithms=["HS256"],
                audience="authenticated", issuer=issuer, options=options,
            )
        elif alg in ("ES256", "RS256"):
            jwks = await _get_jwks()
            kid = header.get("kid")
            if jwks and kid and not any(k.get("kid") == kid for k in jwks.get("keys", [])):
                jwks = await _get_jwks(force=True)  # key rotation
            if not jwks:
                raise AuthenticationError("signing keys unavailable")
            claims = jwt.decode(
                token, jwks, algorithms=[alg],
                audience="authenticated", issuer=issuer, options=options,
            )
        else:
            raise AuthenticationError(f"unsupported algorithm {alg!r}")
    except JWTError as e:
        raise AuthenticationError(str(e)) from e

    if not claims.get("sub"):
        raise AuthenticationError("token has no subject")
    app_meta = claims.get("app_metadata") or {}
    return {
        "id": claims["sub"],
        "email": claims.get("email"),
        # Plant role (operator / engineer / admin) set by an administrator in app_metadata.
        "role": app_meta.get("role") or claims.get("role", "authenticated"),
        "user_metadata": claims.get("user_metadata") or {},
        "app_metadata": app_meta,
    }


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> Dict[str, Any]:
    """FastAPI dependency: the signed-in user, or 401."""
    if auth_disabled():
        return MOCK_USER
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized("Not authenticated")
    try:
        return await verify_access_token(credentials.credentials)
    except AuthenticationError as e:
        logger.info("Rejected token: %s", e)
        # Do not echo the reason: it helps attackers more than users.
        raise _unauthorized("Invalid or expired token")


async def get_current_user_optional(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> Optional[Dict[str, Any]]:
    if auth_disabled():
        return MOCK_USER
    if credentials is None:
        return None
    try:
        return await verify_access_token(credentials.credentials)
    except AuthenticationError:
        return None


async def authenticate_websocket(websocket: WebSocket) -> Optional[Dict[str, Any]]:
    """
    Browsers cannot set headers on a WebSocket, so the access token comes as
    `?token=`. Returns the user, or closes the socket with 4401 and returns None.
    Call before the connection manager accepts the socket.
    """
    if auth_disabled():
        return MOCK_USER
    token = websocket.query_params.get("token") or ""
    try:
        return await verify_access_token(token)
    except AuthenticationError as e:
        logger.info("Rejected WebSocket: %s", e)
        # Accept, then close with an application code: clients can tell
        # "token expired, refresh and retry" apart from a network failure.
        await websocket.accept()
        await websocket.close(code=4401, reason="unauthorized")
        return None


def require_role(required_role: str):
    """Dependency factory: user must have `required_role` (or be admin)."""

    async def role_checker(user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
        if auth_disabled():
            return user
        if user.get("role") not in (required_role, "admin"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied. Required role: {required_role}",
            )
        return user

    return role_checker
