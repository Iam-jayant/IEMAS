/**
 * Domain models and the runtime schemas that guard the network boundary.
 *
 * Every response from the backend is parsed with these schemas. TypeScript
 * types alone vanish at runtime; if the backend changes a field we want a clear
 * `ParseError` at the edge, not a `NaN` rendered three screens later.
 *
 * Field names mirror the FastAPI Pydantic models (snake_case) so the contract
 * is easy to diff against `backend/app/models/schemas.py`.
 */
import { z } from 'zod';

/**
 * Backend timestamps are UTC. Older rows were written without a timezone
 * suffix, so a naive "2026-01-01T10:00:00" must be read as UTC, not as the
 * phone's local time.
 */
export const IsoDate = z.string().transform((value, ctx) => {
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(value);
  const date = new Date(hasZone ? value : `${value}Z`);
  if (Number.isNaN(date.getTime())) {
    ctx.addIssue({ code: 'custom', message: `Invalid timestamp: ${value}` });
    return z.NEVER;
  }
  return date.toISOString();
});

const num = z.number().finite();
const nonNeg = num.min(0);

export const ModbusConfigSchema = z
  .object({
    type: z.enum(['RTU', 'TCP']).catch('RTU'),
    baudrate: z.number().optional(),
    slave_id: z.number().optional(),
  })
  .passthrough();

export const MeterSchema = z.object({
  meter_id: z.string().min(1),
  name: z.string(),
  location: z
    .string()
    .nullish()
    .transform((v) => v ?? null),
  modbus_config: ModbusConfigSchema.catch({ type: 'RTU' }),
  created_at: IsoDate,
  updated_at: IsoDate,
});
export type Meter = z.infer<typeof MeterSchema>;

export const ReadingSchema = z.object({
  id: z.number().int(),
  meter_id: z.string(),
  timestamp: IsoDate,
  created_at: IsoDate.optional(),
  current_r: nonNeg,
  current_y: nonNeg,
  current_b: nonNeg,
  current_avg: nonNeg,
  voltage_ry: nonNeg,
  voltage_yb: nonNeg,
  voltage_br: nonNeg,
  voltage_ll_avg: nonNeg,
  voltage_rn: nonNeg,
  voltage_yn: nonNeg,
  voltage_bn: nonNeg,
  voltage_ln_avg: nonNeg,
  active_power: nonNeg,
  line1_power: nonNeg.nullish().transform((v) => v ?? 0),
  line2_power: nonNeg.nullish().transform((v) => v ?? 0),
  line3_power: nonNeg.nullish().transform((v) => v ?? 0),
  reactive_power: num,
  apparent_power: nonNeg,
  power_factor: num.min(-1).max(1),
  frequency: nonNeg,
  cumulative_energy: nonNeg,
  firmware_version: z.string().nullish(),
  uptime_seconds: z.number().int().nullish(),
  wifi_rssi: z.number().int().nullish(),
});
export type Reading = z.infer<typeof ReadingSchema>;

export const MeterStatusSchema = z.object({
  meter_id: z.string(),
  status: z.enum(['online', 'offline']),
  last_reading: IsoDate.nullish().transform((v) => v ?? null),
  firmware_version: z.string().nullish(),
  uptime_seconds: z.number().int().nullish(),
});
export type MeterStatus = z.infer<typeof MeterStatusSchema>;

export const AlertTypeSchema = z.enum(['HIGH_POWER', 'LOW_POWER_FACTOR']);
export type AlertType = z.infer<typeof AlertTypeSchema>;

export const AlertSchema = z.object({
  id: z.number().int(),
  meter_id: z.string(),
  alert_type: AlertTypeSchema,
  measured_value: num,
  threshold_value: num,
  timestamp: IsoDate,
  acknowledged: z.boolean().default(false),
  acknowledged_at: IsoDate.nullish(),
  acknowledged_by: z.string().nullish(),
  dismissed: z.boolean().default(false),
  dismissed_at: IsoDate.nullish(),
  dismissed_by: z.string().nullish(),
  created_at: IsoDate.optional(),
  // Lifecycle (backend migration 005): one alert per excursion.
  resolved_at: IsoDate.nullish(),
  last_seen_at: IsoDate.nullish(),
  peak_value: num.nullish(),
  occurrences: z.number().int().nullish(),
});
export type Alert = z.infer<typeof AlertSchema>;

export const ThresholdSchema = z.object({
  meter_id: z.string(),
  high_power_threshold: num.positive(),
  low_power_factor_threshold: num.min(0).max(1),
  updated_at: IsoDate.optional(),
});
export type Threshold = z.infer<typeof ThresholdSchema>;

/** Client-side validation for the threshold form; mirrors backend rules. */
export const ThresholdInputSchema = z.object({
  high_power_threshold: z.coerce
    .number({ message: 'Enter a number' })
    .positive('Must be greater than 0')
    .max(100_000, 'That is above any meter on site'),
  low_power_factor_threshold: z.coerce
    .number({ message: 'Enter a number' })
    .min(0, 'Must be between 0 and 1')
    .max(1, 'Must be between 0 and 1'),
});
export type ThresholdInput = z.infer<typeof ThresholdInputSchema>;

export const HealthSchema = z.object({
  status: z.string(),
  service: z.string().optional(),
  version: z.string().optional(),
  timestamp: IsoDate.optional(),
  database_connected: z.boolean().nullish(),
});
export type Health = z.infer<typeof HealthSchema>;

export const AssistantAnswerSchema = z.object({
  query: z.string(),
  query_type: z.string(),
  response: z.string(),
  data_used: z.record(z.string(), z.unknown()).catch({}),
  timestamp: z.string(),
});
export type AssistantAnswer = z.infer<typeof AssistantAnswerSchema>;

/** Matches the backend's 1..500 character limit on AI queries. */
export const ASSISTANT_MAX_QUERY = 500;

/** Messages pushed over `/ws/alerts`. Unknown types are ignored, not fatal. */
export const RealtimeMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('connected'), message: z.string().optional() }),
  z.object({ type: z.literal('pong') }),
  z.object({
    type: z.literal('alert'),
    timestamp: z.string().optional(),
    alert: AlertSchema.partial({
      acknowledged: true,
      dismissed: true,
    }).extend({ id: z.number().int() }),
  }),
  // Sent when a meter returns to normal; the alert row gets resolved_at.
  z.object({
    type: z.literal('alert_resolved'),
    timestamp: z.string().optional(),
    data: z.object({ id: z.number().int(), meter_id: z.string() }).passthrough(),
  }),
  z.object({
    type: z.literal('new_reading'),
    timestamp: z.string().optional(),
    data: ReadingSchema.partial().extend({ meter_id: z.string() }),
  }),
]);
export type RealtimeMessage = z.infer<typeof RealtimeMessageSchema>;

export type TimeRange = '1h' | '6h' | '24h' | '7d';
export const TIME_RANGES: readonly TimeRange[] = ['1h', '6h', '24h', '7d'] as const;
export const TIME_RANGE_MS: Record<TimeRange, number> = {
  '1h': 3_600_000,
  '6h': 6 * 3_600_000,
  '24h': 24 * 3_600_000,
  '7d': 7 * 24 * 3_600_000,
};
