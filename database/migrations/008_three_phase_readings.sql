-- 008: Bring meter_readings in line with the backend model (3-phase meters).
--
-- schema.sql still defines the original single-phase table with NOT NULL
-- `voltage` and `current`. Migration 002 added the 3-phase columns, but the
-- backend (app/models/database.py) never writes the old two, so every insert
-- on a database built from the repo failed. This drops them and makes sure the
-- 3-phase columns exist (no-ops after 002) with non-negative checks.
--
-- Idempotent: safe on a fresh install and on a database already patched by hand.

begin;

-- The views select meter_readings.*; they must go before columns change.
drop view if exists latest_meter_readings;

alter table meter_readings
  add column if not exists current_r      real not null default 0 check (current_r >= 0),
  add column if not exists current_y      real not null default 0 check (current_y >= 0),
  add column if not exists current_b      real not null default 0 check (current_b >= 0),
  add column if not exists current_avg    real not null default 0 check (current_avg >= 0),
  add column if not exists voltage_ry     real not null default 0 check (voltage_ry >= 0),
  add column if not exists voltage_yb     real not null default 0 check (voltage_yb >= 0),
  add column if not exists voltage_br     real not null default 0 check (voltage_br >= 0),
  add column if not exists voltage_ll_avg real not null default 0 check (voltage_ll_avg >= 0),
  add column if not exists voltage_rn     real not null default 0 check (voltage_rn >= 0),
  add column if not exists voltage_yn     real not null default 0 check (voltage_yn >= 0),
  add column if not exists voltage_bn     real not null default 0 check (voltage_bn >= 0),
  add column if not exists voltage_ln_avg real not null default 0 check (voltage_ln_avg >= 0);

-- Defaults only existed to backfill old rows; new rows must supply real values.
alter table meter_readings
  alter column current_r drop default, alter column current_y drop default,
  alter column current_b drop default, alter column current_avg drop default,
  alter column voltage_ry drop default, alter column voltage_yb drop default,
  alter column voltage_br drop default, alter column voltage_ll_avg drop default,
  alter column voltage_rn drop default, alter column voltage_yn drop default,
  alter column voltage_bn drop default, alter column voltage_ln_avg drop default;

-- Single-phase columns the backend never writes.
alter table meter_readings drop column if exists voltage;
alter table meter_readings drop column if exists current;

create view latest_meter_readings with (security_invoker = true) as
select distinct on (meter_id)
    meter_readings.*,
    meters.name as meter_name,
    meters.location as meter_location,
    case when meter_readings.timestamp > now() - interval '5 minutes' then 'online' else 'offline' end as status
from meter_readings
join meters on meter_readings.meter_id = meters.meter_id
order by meter_id, timestamp desc;

comment on view latest_meter_readings is 'Latest reading for each meter with online/offline status';
revoke all on latest_meter_readings from anon, authenticated;

commit;
