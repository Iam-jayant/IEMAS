"""
Gateway (ESP32) authentication for reading ingestion.

Each gateway has its own random key, sent as the `X-Device-Token` header.
Only SHA-256 hashes are stored, so a database leak does not leak usable keys.
Keys are high-entropy random strings (not passwords), so a fast hash is the
right tool here; bcrypt would only add latency to every reading.

Order of checks:
  1. a non-revoked per-gateway key  -> authenticated as that gateway
  2. the legacy shared DEVICE_API_KEY (if still configured) -> authenticated
  3. ALLOW_UNAUTHENTICATED_INGEST=true (local dev / simulators only) -> allowed
  4. otherwise -> 401
"""
from __future__ import annotations

import hashlib
import hmac
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Optional

from sqlalchemy.orm import Session

from app.config import settings
from app.models.database import GatewayKey

KEY_PREFIX = "iemas_gw_"
LAST_USED_WRITE_INTERVAL = timedelta(minutes=5)  # avoid a write on every reading


@dataclass(frozen=True)
class GatewayIdentity:
    gateway_id: Optional[int]
    name: str


def generate_key() -> str:
    """256 bits of randomness with a recognisable prefix (helps secret scanners)."""
    return KEY_PREFIX + secrets.token_urlsafe(32)


def hash_key(key: str) -> str:
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def authenticate_gateway(db: Session, token: Optional[str]) -> Optional[GatewayIdentity]:
    """Return the gateway for this token, or None if it must be rejected."""
    if token:
        row = (
            db.query(GatewayKey)
            .filter(GatewayKey.key_hash == hash_key(token), GatewayKey.revoked_at.is_(None))
            .first()
        )
        if row is not None:
            now = datetime.utcnow()
            if row.last_used_at is None or now - row.last_used_at > LAST_USED_WRITE_INTERVAL:
                row.last_used_at = now
                db.commit()
            return GatewayIdentity(gateway_id=row.id, name=row.name)

        if settings.DEVICE_API_KEY and hmac.compare_digest(token, settings.DEVICE_API_KEY):
            return GatewayIdentity(gateway_id=None, name="legacy shared key")

    if settings.ALLOW_UNAUTHENTICATED_INGEST:
        return GatewayIdentity(gateway_id=None, name="unauthenticated (dev)")
    return None
