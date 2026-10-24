"""Verify Supabase access tokens and expose the authenticated user context."""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any
from uuid import UUID

import jwt
from dotenv import load_dotenv
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient
from jwt.exceptions import PyJWKClientError, PyJWTError

load_dotenv(Path(__file__).with_name(".env"))

SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_JWT_SECRET = os.getenv("SUPABASE_JWT_SECRET")
JWT_ISSUER = f"{SUPABASE_URL}/auth/v1" if SUPABASE_URL else ""
JWT_AUDIENCE = os.getenv("SUPABASE_JWT_AUDIENCE", "authenticated")
JWT_JWKS_URL = f"{JWT_ISSUER}/.well-known/jwks.json" if JWT_ISSUER else ""

bearer_scheme = HTTPBearer(auto_error=False, bearerFormat="JWT")


@dataclass(frozen=True)
class AuthenticatedUser:
    id: UUID
    organization_id: UUID | None = None


@lru_cache(maxsize=1)
def _jwks_client() -> PyJWKClient:
    if not JWT_JWKS_URL:
        raise RuntimeError("SUPABASE_URL is required for JWT verification.")
    return PyJWKClient(JWT_JWKS_URL)


def _decode_access_token(token: str) -> dict[str, Any]:
    if not JWT_ISSUER:
        raise RuntimeError("SUPABASE_URL is required for JWT verification.")

    header = jwt.get_unverified_header(token)
    algorithm = header.get("alg")

    if algorithm == "HS256":
        if not SUPABASE_JWT_SECRET:
            raise PyJWTError("Legacy HS256 verification is not configured.")
        signing_key: Any = SUPABASE_JWT_SECRET
        allowed_algorithms = ["HS256"]
    elif algorithm in {"ES256", "RS256"}:
        signing_key = _jwks_client().get_signing_key_from_jwt(token).key
        allowed_algorithms = [algorithm]
    else:
        raise PyJWTError("Unsupported token signing algorithm.")

    return jwt.decode(
        token,
        signing_key,
        algorithms=allowed_algorithms,
        audience=JWT_AUDIENCE,
        issuer=JWT_ISSUER,
        options={"require": ["exp", "iss", "aud", "sub"]},
        leeway=30,
    )


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> AuthenticatedUser:
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="A valid Supabase access token is required.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise unauthorized

    try:
        claims = _decode_access_token(credentials.credentials)
        if claims.get("role") != "authenticated":
            raise PyJWTError("Token is not an authenticated-user token.")
        user_id = UUID(claims["sub"])

        # Organization context may only come from signed, server-controlled
        # claims. Never trust user_metadata or a user-supplied request body.
        app_metadata = claims.get("app_metadata") or {}
        organization_value = claims.get("organization_id") or app_metadata.get("organization_id")
        organization_id = UUID(organization_value) if organization_value else None
        return AuthenticatedUser(id=user_id, organization_id=organization_id)
    except (PyJWTError, PyJWKClientError, KeyError, TypeError, ValueError, RuntimeError) as exc:
        if isinstance(exc, RuntimeError) and not JWT_ISSUER:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Supabase JWT verification is not configured on this server.",
            ) from exc
        raise unauthorized from exc
    except Exception as exc:
        # Network/JWKS retrieval errors must fail closed and never disclose token data.
        raise unauthorized from exc
