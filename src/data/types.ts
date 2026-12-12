/**
 * The seam between UI and data. Screens and hooks depend on this interface,
 * never on fetch or on the simulator directly. Two implementations exist:
 *
 *  - LiveDataSource: FastAPI backend over HTTPS + WebSocket
 *  - DemoDataSource: deterministic in-app simulator (offline demos, tests,
 *    App Store review, and development while the backend is down)
 *
 * See docs/adr/0003-data-source-abstraction.md.
 */
import type { HistoryPoint } from '@/domain/history';
import type {
  Alert,
  AssistantAnswer,
  Health,
  Meter,
  MeterStatus,
  RealtimeMessage,
  Reading,
  Threshold,
  ThresholdInput,
} from '@/domain/models';

export type DataSourceKind = 'live' | 'demo';

export interface ReadingsQuery {
  meterId: string;
  from: Date;
  to?: Date;
  /** Backend caps at 10,000. */
  limit?: number;
}

export interface HistoryQuery {
  meterId?: string;
  from: Date;
  bucketMinutes: number;
}

export interface AlertsQuery {
  meterId?: string;
  activeOnly?: boolean;
  limit?: number;
}

export type ConnectionState = 'connecting' | 'open' | 'closed' | 'paused';

export interface RealtimeHandlers {
  onMessage: (message: RealtimeMessage) => void;
  onState: (state: ConnectionState) => void;
}

export interface RealtimeConnection {
  /** Idempotent. Opens (or re-opens) the stream. */
  start(): void;
  /** Idempotent. Closes the stream and cancels any pending reconnect. */
  stop(reason: 'background' | 'offline' | 'unmount'): void;
}

export interface DataSource {
  readonly kind: DataSourceKind;
  health(signal?: AbortSignal): Promise<Health>;
  listMeters(signal?: AbortSignal): Promise<Meter[]>;
  getMeter(meterId: string, signal?: AbortSignal): Promise<Meter>;
  getMeterStatus(meterId: string, signal?: AbortSignal): Promise<MeterStatus>;
  /** Most recent reading per meter. */
  latestReadings(signal?: AbortSignal): Promise<Reading[]>;
  /** Returned in ascending time order, ready to chart. */
  readings(query: ReadingsQuery, signal?: AbortSignal): Promise<Reading[]>;
  /** Averaged per meter and time bucket, oldest first. For charts. */
  history(query: HistoryQuery, signal?: AbortSignal): Promise<HistoryPoint[]>;
  /** Returned newest first. */
  listAlerts(query: AlertsQuery, signal?: AbortSignal): Promise<Alert[]>;
  acknowledgeAlert(alertId: number): Promise<void>;
  dismissAlert(alertId: number): Promise<void>;
  /** `null` when the meter has no thresholds configured yet. */
  getThreshold(meterId: string, signal?: AbortSignal): Promise<Threshold | null>;
  saveThreshold(meterId: string, input: ThresholdInput): Promise<Threshold>;
  ask(query: string, meterId?: string, signal?: AbortSignal): Promise<AssistantAnswer>;
  createRealtime(handlers: RealtimeHandlers): RealtimeConnection;
}
