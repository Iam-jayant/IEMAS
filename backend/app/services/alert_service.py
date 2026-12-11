"""
Alert Evaluation Service
Evaluates meter readings against thresholds and generates alerts
"""
import logging
from datetime import datetime
from typing import List, Literal, Optional, Dict

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.database import Alert, Threshold, MeterReading
from app.models.schemas import MeterReadingCreate, AlertResponse

logger = logging.getLogger("iemas.alerts")

# Hysteresis: an alert clears only when the value is clearly back in range, so a
# meter hovering at its limit does not open and close an alert every reading.
RESOLVE_POWER_RATIO = 0.95  # HIGH_POWER clears at or below 95% of the limit
RESOLVE_PF_MARGIN = 0.02  # LOW_POWER_FACTOR clears at limit + 0.02 or better
# Power factor is meaningless with (almost) no load: an idle motor reads PF ~0.
PF_MIN_LOAD_FRACTION = 0.05  # of the meter's high power limit
PF_MIN_LOAD_KW = 0.5

State = Literal["violation", "clear", "hold"]


def pf_min_load_kw(high_power_limit: float) -> float:
    return max(PF_MIN_LOAD_KW, PF_MIN_LOAD_FRACTION * high_power_limit)


def classify(kind: str, value: float, limit: float, active_power: float, high_power_limit: float) -> State:
    """Pure rule: is this reading a violation, clearly back in range, or in between?"""
    if kind == "HIGH_POWER":
        if value > limit:
            return "violation"
        return "clear" if value <= limit * RESOLVE_POWER_RATIO else "hold"
    # LOW_POWER_FACTOR: compare magnitude (capacitive loads report negative PF)
    if active_power < pf_min_load_kw(high_power_limit):
        return "clear"  # not applicable while idle; closes any open PF alert
    pf = abs(value)
    if pf < limit:
        return "violation"
    return "clear" if pf >= limit + RESOLVE_PF_MARGIN else "hold"


def worse(kind: str, current: Optional[float], value: float) -> float:
    """Peak of an excursion: highest power, lowest power factor."""
    if current is None:
        return value
    if kind == "HIGH_POWER":
        return max(current, value)
    return value if abs(value) < abs(current) else current


async def evaluate_reading_in_new_session(reading: MeterReadingCreate, meter_id: str) -> None:
    """Background-task entry point with its own DB session."""
    from app.database import SessionLocal

    if SessionLocal is None:  # DEV_MODE: no database
        return
    db = SessionLocal()
    try:
        await AlertService(db).evaluate_reading(reading, meter_id)
    except Exception:
        db.rollback()
        logger.exception("Alert evaluation failed for meter %s", meter_id)
    finally:
        db.close()


class AlertService:
    """Service for alert evaluation and management"""
    
    def __init__(self, db: Session):
        self.db = db
    
    async def evaluate_reading(self, reading: MeterReadingCreate, meter_id: str) -> List[AlertResponse]:
        """
        Evaluate a reading against the meter's thresholds using an alert
        lifecycle instead of one alert per reading:

          * first reading past a limit      -> open ONE alert, broadcast it
          * further readings past the limit -> update last_seen / peak / count
          * reading back inside the band    -> resolve the alert (hysteresis)
          * power factor on an idle meter   -> not evaluated (meaningless)

        Returns the alerts opened by this reading (usually none).
        """
        threshold = self.get_threshold(meter_id)
        if not threshold:
            return []

        opened: List[Alert] = []
        resolved: List[Alert] = []
        checks = (
            ("HIGH_POWER", reading.active_power, threshold.high_power_threshold),
            ("LOW_POWER_FACTOR", reading.power_factor, threshold.low_power_factor_threshold),
        )
        for kind, value, limit in checks:
            state = classify(kind, value, limit, reading.active_power, threshold.high_power_threshold)
            current = self.get_open_alert(meter_id, kind)

            if state == "violation":
                if current is not None:
                    current.last_seen_at = reading.timestamp
                    current.occurrences = (current.occurrences or 1) + 1
                    current.peak_value = worse(kind, current.peak_value, value)
                    self.db.commit()
                else:
                    alert = Alert(
                        meter_id=meter_id,
                        alert_type=kind,
                        measured_value=value,
                        threshold_value=limit,
                        timestamp=reading.timestamp,
                        last_seen_at=reading.timestamp,
                        peak_value=value,
                        occurrences=1,
                        acknowledged=False,
                        dismissed=False,
                    )
                    self.db.add(alert)
                    try:
                        self.db.commit()
                    except IntegrityError:
                        # A concurrent reading opened the same alert first
                        # (unique index uq_alerts_one_open, migration 005).
                        self.db.rollback()
                        continue
                    self.db.refresh(alert)
                    opened.append(alert)
            elif state == "clear" and current is not None:
                current.resolved_at = reading.timestamp
                self.db.commit()
                resolved.append(current)
            # "hold": inside the hysteresis band, keep whatever state we have

        await self._broadcast(opened, resolved)
        return [AlertResponse.model_validate(a) for a in opened]

    def get_open_alert(self, meter_id: str, alert_type: str) -> Optional[Alert]:
        """The unresolved alert for this meter and type, if any. Dismissing an
        alert does not resolve it: the excursion is still happening."""
        return (
            self.db.query(Alert)
            .filter(Alert.meter_id == meter_id, Alert.alert_type == alert_type, Alert.resolved_at.is_(None))
            .order_by(Alert.timestamp.desc())
            .first()
        )

    async def _broadcast(self, opened: List[Alert], resolved: List[Alert]) -> None:
        from app.websocket import broadcast_alert_to_clients, manager

        for alert in opened:
            try:
                await broadcast_alert_to_clients({
                    "id": alert.id,
                    "meter_id": alert.meter_id,
                    "alert_type": alert.alert_type,
                    "measured_value": alert.measured_value,
                    "threshold_value": alert.threshold_value,
                    "timestamp": alert.timestamp.isoformat() if alert.timestamp else None,
                })
            except Exception as e:
                logger.warning("Failed to broadcast alert %s: %s", alert.id, e)
        for alert in resolved:
            try:
                await manager.broadcast_system_message("alert_resolved", {
                    "id": alert.id,
                    "meter_id": alert.meter_id,
                    "alert_type": alert.alert_type,
                    "resolved_at": alert.resolved_at.isoformat() if alert.resolved_at else None,
                })
            except Exception as e:
                logger.warning("Failed to broadcast resolution of %s: %s", alert.id, e)

    def get_threshold(self, meter_id: str) -> Optional[Threshold]:
        """
        Get threshold configuration for a specific meter
        
        Args:
            meter_id: Meter identifier
            
        Returns:
            Threshold object or None if not configured
        """
        return self.db.query(Threshold).filter(Threshold.meter_id == meter_id).first()
    
    def create_alert(
        self,
        meter_id: str,
        alert_type: str,
        measured_value: float,
        threshold_value: float,
        timestamp: datetime
    ) -> AlertResponse:
        """
        Create and store a new alert
        
        Args:
            meter_id: Meter identifier
            alert_type: Type of alert (HIGH_POWER, LOW_POWER_FACTOR)
            measured_value: Measured value that triggered alert
            threshold_value: Threshold value that was exceeded
            timestamp: Timestamp of the reading that triggered alert
            
        Returns:
            Created alert object
        """
        alert = Alert(
            meter_id=meter_id,
            alert_type=alert_type,
            measured_value=measured_value,
            threshold_value=threshold_value,
            timestamp=timestamp,
            acknowledged=False,
            dismissed=False
        )
        
        self.db.add(alert)
        self.db.commit()
        self.db.refresh(alert)
        
        return AlertResponse.model_validate(alert)
    
    def get_active_alerts(self, meter_id: Optional[str] = None) -> List[AlertResponse]:
        """
        Get all active (non-dismissed) alerts
        
        Args:
            meter_id: Optional meter ID filter
            
        Returns:
            List of active alerts
        """
        query = self.db.query(Alert).filter(Alert.dismissed == False)
        
        if meter_id:
            query = query.filter(Alert.meter_id == meter_id)
        
        query = query.order_by(Alert.timestamp.desc())
        
        alerts = query.all()
        
        return [AlertResponse.model_validate(alert) for alert in alerts]
    
    def get_alert_history(
        self,
        meter_id: Optional[str] = None,
        start_time: Optional[datetime] = None,
        end_time: Optional[datetime] = None,
        limit: int = 100
    ) -> List[AlertResponse]:
        """
        Get alert history with optional filters
        
        Args:
            meter_id: Optional meter ID filter
            start_time: Optional start time filter
            end_time: Optional end time filter
            limit: Maximum number of alerts to return
            
        Returns:
            List of alerts matching filters
        """
        query = self.db.query(Alert)
        
        if meter_id:
            query = query.filter(Alert.meter_id == meter_id)
        if start_time:
            query = query.filter(Alert.timestamp >= start_time)
        if end_time:
            query = query.filter(Alert.timestamp <= end_time)
        
        query = query.order_by(Alert.timestamp.desc()).limit(limit)
        
        alerts = query.all()
        
        return [AlertResponse.model_validate(alert) for alert in alerts]
    
    def acknowledge_alert(self, alert_id: int, user_id: str) -> Optional[AlertResponse]:
        """
        Acknowledge an alert
        
        Args:
            alert_id: Alert ID to acknowledge
            user_id: User ID performing acknowledgment
            
        Returns:
            Updated alert or None if not found
        """
        alert = self.db.query(Alert).filter(Alert.id == alert_id).first()
        
        if not alert:
            return None
        
        alert.acknowledged = True
        alert.acknowledged_at = datetime.utcnow()
        alert.acknowledged_by = user_id
        
        self.db.commit()
        self.db.refresh(alert)
        
        return AlertResponse.model_validate(alert)
    
    def dismiss_alert(self, alert_id: int, user_id: str) -> Optional[AlertResponse]:
        """
        Dismiss an alert
        
        Args:
            alert_id: Alert ID to dismiss
            user_id: User ID performing dismissal
            
        Returns:
            Updated alert or None if not found
        """
        alert = self.db.query(Alert).filter(Alert.id == alert_id).first()
        
        if not alert:
            return None
        
        alert.dismissed = True
        alert.dismissed_at = datetime.utcnow()
        alert.dismissed_by = user_id
        
        self.db.commit()
        self.db.refresh(alert)
        
        return AlertResponse.model_validate(alert)
    
    def update_threshold(
        self,
        meter_id: str,
        high_power_threshold: Optional[float] = None,
        low_power_factor_threshold: Optional[float] = None
    ) -> Threshold:
        """
        Update or create threshold configuration for a meter
        
        Args:
            meter_id: Meter identifier
            high_power_threshold: High power threshold value (optional)
            low_power_factor_threshold: Low power factor threshold value (optional)
            
        Returns:
            Updated or created threshold object
        """
        threshold = self.db.query(Threshold).filter(Threshold.meter_id == meter_id).first()
        
        if threshold:
            # Update existing threshold
            if high_power_threshold is not None:
                threshold.high_power_threshold = high_power_threshold
            if low_power_factor_threshold is not None:
                threshold.low_power_factor_threshold = low_power_factor_threshold
            threshold.updated_at = datetime.utcnow()
        else:
            # Create new threshold with defaults
            threshold = Threshold(
                meter_id=meter_id,
                high_power_threshold=high_power_threshold or 10000.0,
                low_power_factor_threshold=low_power_factor_threshold or 0.8
            )
            self.db.add(threshold)
        
        self.db.commit()
        self.db.refresh(threshold)
        
        return threshold
