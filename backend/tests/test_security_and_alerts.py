"""
Tests for the three hardening changes:

  1. Alert lifecycle  - one alert per excursion, hysteresis, idle PF ignored
  2. Gateway keys     - POST /api/readings requires a valid, non-revoked key
  3. User auth        - Supabase JWT required on the REST API and WebSocket

Runs against an in-memory SQLite database and the real FastAPI app.
"""
import asyncio
import time
from datetime import datetime, timedelta

import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from jose import jwk, jwt
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from starlette.websockets import WebSocketDisconnect

import app.auth as auth
import app.database as database
from app.config import settings
from app.database import Base, get_db
from app.main import app
from app.models.database import Alert, GatewayKey, Meter, Threshold
from app.models.schemas import MeterReadingCreate
from app.services import alert_service as svc
from app.services.gateway_auth import generate_key, hash_key

SUPABASE_URL = "https://test-project.supabase.co"
SECRET = "test-hs256-secret-at-least-32-characters-long"


# --------------------------------------------------------------------------- fixtures


@pytest.fixture
def db(monkeypatch):
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    session = Session()

    def override():
        s = Session()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = override
    # Background alert evaluation opens its own session.
    monkeypatch.setattr(database, "SessionLocal", Session)
    # Production-like settings: auth on, no unauthenticated ingest.
    monkeypatch.setattr(settings, "DEV_MODE", False)
    monkeypatch.setattr(settings, "AUTH_DISABLED", False)
    monkeypatch.setattr(settings, "ALLOW_UNAUTHENTICATED_INGEST", False)
    monkeypatch.setattr(settings, "DEVICE_API_KEY", "")
    monkeypatch.setattr(settings, "SUPABASE_URL", SUPABASE_URL)
    monkeypatch.setattr(settings, "SUPABASE_JWT_SECRET", SECRET)
    yield session
    session.close()
    app.dependency_overrides.clear()


@pytest.fixture
def client(db):
    return TestClient(app)


@pytest.fixture
def gateway_key(db):
    key = generate_key()
    db.add(GatewayKey(name="PMCC panel gateway", key_hash=hash_key(key)))
    db.commit()
    return key


def make_token(**overrides):
    now = int(time.time())
    claims = {
        "sub": "8c4c1c2e-7a59-4a8e-9d3b-0d6c9a8e1f00",
        "email": "ravi@plant.example",
        "aud": "authenticated",
        "iss": f"{SUPABASE_URL}/auth/v1",
        "role": "authenticated",
        "iat": now,
        "exp": now + 3600,
    }
    claims.update(overrides)
    return jwt.encode(claims, SECRET, algorithm="HS256")


def reading(meter_id="PMCC_01", power=100.0, pf=0.95, t=None):
    return {
        "meter_id": meter_id,
        "timestamp": (t or datetime(2026, 12, 12, 10, 0, 0)).isoformat(),
        "current_r": 10, "current_y": 10, "current_b": 10, "current_avg": 10,
        "voltage_ry": 415, "voltage_yb": 415, "voltage_br": 415, "voltage_ll_avg": 415,
        "voltage_rn": 240, "voltage_yn": 240, "voltage_bn": 240, "voltage_ln_avg": 240,
        "active_power": power, "reactive_power": 10, "apparent_power": max(power, 1),
        "power_factor": pf, "frequency": 50, "cumulative_energy": 1000,
    }


# --------------------------------------------------------------------------- 1. alert lifecycle (pure rules)


class TestClassify:
    def test_high_power_with_hysteresis(self):
        assert svc.classify("HIGH_POWER", 101, 100, 101, 100) == "violation"
        assert svc.classify("HIGH_POWER", 97, 100, 97, 100) == "hold"  # between 95% and limit
        assert svc.classify("HIGH_POWER", 95, 100, 95, 100) == "clear"

    def test_power_factor_with_hysteresis(self):
        assert svc.classify("LOW_POWER_FACTOR", 0.80, 0.85, 50, 100) == "violation"
        assert svc.classify("LOW_POWER_FACTOR", 0.86, 0.85, 50, 100) == "hold"
        assert svc.classify("LOW_POWER_FACTOR", 0.87, 0.85, 50, 100) == "clear"

    def test_power_factor_ignored_on_idle_meter(self):
        # 0.3 kW is below max(0.5 kW, 5% of 100 kW) -> not applicable
        assert svc.classify("LOW_POWER_FACTOR", 0.0, 0.85, 0.3, 100) == "clear"
        assert svc.classify("LOW_POWER_FACTOR", 0.0, 0.85, 4.9, 100) == "clear"
        assert svc.classify("LOW_POWER_FACTOR", 0.5, 0.85, 5.1, 100) == "violation"

    def test_capacitive_power_factor_uses_magnitude(self):
        assert svc.classify("LOW_POWER_FACTOR", -0.95, 0.85, 50, 100) == "clear"

    def test_peak_tracking(self):
        assert svc.worse("HIGH_POWER", 120, 130) == 130
        assert svc.worse("HIGH_POWER", 130, 120) == 130
        assert svc.worse("LOW_POWER_FACTOR", 0.7, 0.6) == 0.6
        assert svc.worse("LOW_POWER_FACTOR", None, 0.8) == 0.8


# --------------------------------------------------------------------------- 1. alert lifecycle (service + DB)


def evaluate(db, **kw):
    r = MeterReadingCreate(**reading(**kw))
    return asyncio.run(svc.AlertService(db).evaluate_reading(r, r.meter_id))


@pytest.fixture
def meter_with_threshold(db):
    db.add(Meter(meter_id="PMCC_01", name="PMCC-01", modbus_config={"type": "RTU"}))
    db.add(Threshold(meter_id="PMCC_01", high_power_threshold=100, low_power_factor_threshold=0.85))
    db.commit()


class TestAlertLifecycle:
    def test_one_alert_per_excursion(self, db, meter_with_threshold, monkeypatch):
        broadcasts = []

        async def fake_broadcast(data):
            broadcasts.append(data)

        monkeypatch.setattr("app.websocket.broadcast_alert_to_clients", fake_broadcast)
        t0 = datetime(2026, 12, 12, 10, 0, 0)
        powers = [110, 130, 120, 101, 97]  # 4 readings over, then one in the hysteresis band
        opened = [evaluate(db, power=p, t=t0 + timedelta(seconds=5 * i)) for i, p in enumerate(powers)]

        alerts = db.query(Alert).filter(Alert.alert_type == "HIGH_POWER").all()
        assert len(alerts) == 1, "storm: one alert per reading"
        a = alerts[0]
        assert a.occurrences == 4
        assert a.peak_value == 130
        assert a.resolved_at is None  # 97 kW is in the band: still open
        assert sum(len(o) for o in opened) == 1
        assert len(broadcasts) == 1  # only the opening is pushed to clients

    def test_resolves_then_reopens_as_new_alert(self, db, meter_with_threshold, monkeypatch):
        async def noop(*_a, **_k):
            return None

        monkeypatch.setattr("app.websocket.broadcast_alert_to_clients", noop)
        monkeypatch.setattr("app.websocket.manager.broadcast_system_message", noop)
        t0 = datetime(2026, 12, 12, 10, 0, 0)
        evaluate(db, power=120, t=t0)
        evaluate(db, power=90, t=t0 + timedelta(seconds=5))  # below 95 -> resolved
        evaluate(db, power=125, t=t0 + timedelta(seconds=10))  # new excursion
        alerts = db.query(Alert).order_by(Alert.id).all()
        assert len(alerts) == 2
        assert alerts[0].resolved_at == t0 + timedelta(seconds=5)
        assert alerts[1].resolved_at is None

    def test_dismissing_does_not_reopen_while_still_over(self, db, meter_with_threshold, monkeypatch):
        async def noop(*_a, **_k):
            return None

        monkeypatch.setattr("app.websocket.broadcast_alert_to_clients", noop)
        t0 = datetime(2026, 12, 12, 10, 0, 0)
        evaluate(db, power=120, t=t0)
        a = db.query(Alert).one()
        a.dismissed = True
        db.commit()
        evaluate(db, power=121, t=t0 + timedelta(seconds=5))
        assert db.query(Alert).count() == 1

    def test_idle_meter_never_raises_power_factor(self, db, meter_with_threshold, monkeypatch):
        async def noop(*_a, **_k):
            return None

        monkeypatch.setattr("app.websocket.broadcast_alert_to_clients", noop)
        for i in range(5):
            evaluate(db, power=0.2, pf=0.0, t=datetime(2026, 12, 12, 2, 0, i))
        assert db.query(Alert).count() == 0


# --------------------------------------------------------------------------- 2. gateway keys


class TestGatewayIngest:
    def test_rejects_missing_and_wrong_keys(self, client):
        assert client.post("/api/readings", json=reading()).status_code == 401
        bad = {"X-Device-Token": "iemas_gw_not-a-real-key"}
        assert client.post("/api/readings", json=reading(), headers=bad).status_code == 401

    def test_valid_key_stores_and_auto_registers(self, client, db, gateway_key):
        res = client.post("/api/readings", json=reading("NEW_09"), headers={"X-Device-Token": gateway_key})
        assert res.status_code == 201, res.text
        meter = db.query(Meter).filter(Meter.meter_id == "NEW_09").one()
        assert meter.modbus_config["registered_by_gateway"] == "PMCC panel gateway"
        assert db.query(GatewayKey).one().last_used_at is not None

    def test_revoked_key_is_rejected(self, client, db, gateway_key):
        row = db.query(GatewayKey).one()
        row.revoked_at = datetime.utcnow()
        db.commit()
        assert client.post("/api/readings", json=reading(), headers={"X-Device-Token": gateway_key}).status_code == 401

    def test_only_hashes_are_stored(self, db, gateway_key):
        assert gateway_key not in [r.key_hash for r in db.query(GatewayKey).all()]

    def test_legacy_shared_key_still_accepted(self, client, monkeypatch):
        monkeypatch.setattr(settings, "DEVICE_API_KEY", "legacy-shared")
        res = client.post("/api/readings", json=reading(), headers={"X-Device-Token": "legacy-shared"})
        assert res.status_code == 201

    def test_dev_escape_hatch(self, client, monkeypatch):
        monkeypatch.setattr(settings, "ALLOW_UNAUTHENTICATED_INGEST", True)
        assert client.post("/api/readings", json=reading()).status_code == 201


# --------------------------------------------------------------------------- 3. user auth


class TestUserAuth:
    def test_rest_requires_a_token(self, client):
        res = client.get("/api/meters")
        assert res.status_code == 401
        assert res.headers.get("www-authenticate") == "Bearer"

    def test_valid_token_passes(self, client):
        res = client.get("/api/meters", headers={"Authorization": f"Bearer {make_token()}"})
        assert res.status_code == 200

    @pytest.mark.parametrize(
        "token",
        [
            make_token(exp=int(time.time()) - 10),  # expired
            make_token(aud="anon"),  # wrong audience
            make_token(iss="https://evil.example/auth/v1"),  # other project
            jwt.encode({"sub": "x", "aud": "authenticated"}, "wrong-secret-wrong-secret-wrong!", algorithm="HS256"),
            "not.a.jwt",
        ],
    )
    def test_bad_tokens_are_rejected(self, client, token):
        assert client.get("/api/meters", headers={"Authorization": f"Bearer {token}"}).status_code == 401

    def test_asymmetric_tokens_verified_against_jwks(self, client, monkeypatch):
        # Supabase's current default: ES256 signing keys published as JWKS.
        priv = ec.generate_private_key(ec.SECP256R1())
        signing = jwk.construct(priv, algorithm="ES256")
        public = jwk.construct(priv.public_key(), algorithm="ES256").to_dict()
        public["kid"] = "key-1"

        async def fake_jwks(force=False):
            return {"keys": [public]}

        monkeypatch.setattr(auth, "_get_jwks", fake_jwks)
        claims = {
            "sub": "u1", "aud": "authenticated", "iss": f"{SUPABASE_URL}/auth/v1",
            "exp": int(time.time()) + 600,
        }
        token = jwt.encode(claims, signing.to_pem().decode(), algorithm="ES256", headers={"kid": "key-1"})
        assert client.get("/api/meters", headers={"Authorization": f"Bearer {token}"}).status_code == 200

    def test_acknowledge_records_the_real_user(self, client, db, meter_with_threshold):
        db.add(Alert(meter_id="PMCC_01", alert_type="HIGH_POWER", measured_value=120, threshold_value=100,
                     timestamp=datetime(2026, 12, 12, 10)))
        db.commit()
        alert_id = db.query(Alert).one().id
        res = client.post(f"/api/alerts/{alert_id}/acknowledge", headers={"Authorization": f"Bearer {make_token()}"})
        assert res.status_code == 200, res.text
        db.expire_all()
        assert db.query(Alert).one().acknowledged_by == "8c4c1c2e-7a59-4a8e-9d3b-0d6c9a8e1f00"

    def test_health_stays_public(self, client):
        assert client.get("/api/health/ping").status_code == 200

    def test_websocket_requires_token(self, client):
        with client.websocket_connect("/ws/alerts") as ws:
            with pytest.raises(WebSocketDisconnect) as exc:
                ws.receive_text()
        assert exc.value.code == 4401

    def test_websocket_accepts_valid_token(self, client):
        with client.websocket_connect(f"/ws/alerts?token={make_token()}") as ws:
            assert '"connected"' in ws.receive_text()
