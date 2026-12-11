"""
Create, list or revoke ESP32 gateway keys.

    python scripts/create_gateway_key.py create --name "PMCC panel gateway"
    python scripts/create_gateway_key.py list
    python scripts/create_gateway_key.py revoke --id 3

The key is printed ONCE at creation. Put it in the gateway's secrets.h as
DEVICE_TOKEN. Only its SHA-256 hash is stored in the database.
"""
import argparse
import os
import sys
from datetime import datetime

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from dotenv import load_dotenv  # noqa: E402

load_dotenv()

from app.database import SessionLocal  # noqa: E402
from app.models.database import GatewayKey  # noqa: E402
from app.services.gateway_auth import generate_key, hash_key  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("create")
    c.add_argument("--name", required=True, help="Where the gateway is, e.g. 'PMCC panel gateway'")
    sub.add_parser("list")
    r = sub.add_parser("revoke")
    r.add_argument("--id", type=int, required=True)
    args = parser.parse_args()

    if SessionLocal is None:
        print("DEV_MODE is on: no database. Set DATABASE_URL and DEV_MODE=false.", file=sys.stderr)
        return 1

    db = SessionLocal()
    try:
        if args.cmd == "create":
            key = generate_key()
            row = GatewayKey(name=args.name.strip(), key_hash=hash_key(key))
            db.add(row)
            db.commit()
            db.refresh(row)
            print(f"Gateway key #{row.id} for {row.name!r}:\n\n  {key}\n")
            print("Copy it now into firmware secrets.h (DEVICE_TOKEN). It cannot be shown again.")
        elif args.cmd == "list":
            for row in db.query(GatewayKey).order_by(GatewayKey.id).all():
                state = f"revoked {row.revoked_at:%Y-%m-%d}" if row.revoked_at else "active"
                used = f"{row.last_used_at:%Y-%m-%d %H:%M}" if row.last_used_at else "never"
                print(f"#{row.id:<4} {row.name:<40} {state:<20} last used {used}")
        elif args.cmd == "revoke":
            row = db.get(GatewayKey, args.id)
            if row is None:
                print(f"No gateway key #{args.id}", file=sys.stderr)
                return 1
            row.revoked_at = datetime.utcnow()
            db.commit()
            print(f"Revoked #{row.id} {row.name!r}. That gateway's readings are now rejected (401).")
        return 0
    finally:
        db.close()


if __name__ == "__main__":
    sys.exit(main())
