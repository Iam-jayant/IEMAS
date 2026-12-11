-- 005: Alert lifecycle (one alert per excursion instead of one per reading).
--
-- Before: every reading above a limit inserted a new alert row, so a meter
-- over its limit for an hour produced hundreds of alerts (and, with push,
-- hundreds of notifications).
-- After: one OPEN alert per (meter, alert_type). Further readings update it;
-- it is resolved when readings return inside the hysteresis band
-- (backend/app/services/alert_service.py).
--
-- Idempotent. Run inside a transaction.

begin;

alter table alerts add column if not exists resolved_at  timestamp;
alter table alerts add column if not exists last_seen_at timestamp;
alter table alerts add column if not exists peak_value   double precision;
alter table alerts add column if not exists occurrences  integer not null default 1;

comment on column alerts.resolved_at  is 'When readings returned to normal. NULL = condition still present. Dismissing does not resolve.';
comment on column alerts.last_seen_at is 'Timestamp of the last reading that violated the limit.';
comment on column alerts.peak_value   is 'Worst value in the excursion: highest kW for HIGH_POWER, lowest PF for LOW_POWER_FACTOR.';
comment on column alerts.occurrences  is 'Number of readings past the limit during this excursion.';

-- Existing storm data: keep the newest unresolved alert per meter and type
-- open; mark older duplicates resolved at their own timestamp.
with ranked as (
  select id,
         row_number() over (partition by meter_id, alert_type order by timestamp desc, id desc) as rn
  from alerts
  where resolved_at is null
)
update alerts a
   set resolved_at = a.timestamp
  from ranked r
 where a.id = r.id and r.rn > 1;

update alerts set last_seen_at = timestamp where last_seen_at is null;
update alerts set peak_value = measured_value where peak_value is null;

-- The database, not just the code, guarantees at most one open alert per
-- meter and type (protects against two readings processed concurrently).
create unique index if not exists uq_alerts_one_open
  on alerts (meter_id, alert_type)
  where resolved_at is null;

commit;
