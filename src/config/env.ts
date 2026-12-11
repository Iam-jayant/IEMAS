/**
 * Runtime configuration.
 *
 * Expo inlines `EXPO_PUBLIC_*` variables at bundle time, but ONLY when they are
 * read as literal `process.env.EXPO_PUBLIC_X` member expressions. Destructuring
 * `process.env` or reading it dynamically yields `undefined` in a release build,
 * so every variable is listed explicitly below.
 *
 * Everything here ships inside the app binary: never put a secret in an
 * `EXPO_PUBLIC_*` variable. The Supabase anon key is safe to ship because Row
 * Level Security, not the key, protects the data.
 */
import { z } from 'zod';

const optionalUrl = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined))
  .pipe(z.string().url().optional());

const EnvSchema = z.object({
  appEnv: z.enum(['development', 'preview', 'production']).default('development'),
  /** `live` talks to the FastAPI backend; `demo` runs the in-app simulator. */
  defaultDataSource: z.enum(['live', 'demo']).default('demo'),
  apiUrl: z.string().url().default('https://iemas.onrender.com'),
  /** Derived from apiUrl when not set (http -> ws, https -> wss). */
  wsUrl: optionalUrl,
  supabaseUrl: optionalUrl,
  supabaseAnonKey: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined)),
  /** Where Help > Contact support and account deletion requests go. */
  supportEmail: z
    .string()
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(z.string().email().optional()),
  /** How long a request may run before it is aborted. */
  requestTimeoutMs: z.coerce.number().int().positive().default(20_000),
});

export type Env = z.infer<typeof EnvSchema>;

function readEnv(): Env {
  const parsed = EnvSchema.safeParse({
    appEnv: process.env.EXPO_PUBLIC_APP_ENV,
    defaultDataSource: process.env.EXPO_PUBLIC_DATA_SOURCE,
    apiUrl: process.env.EXPO_PUBLIC_API_URL || undefined,
    wsUrl: process.env.EXPO_PUBLIC_WS_URL,
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
    supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
    supportEmail: process.env.EXPO_PUBLIC_SUPPORT_EMAIL,
    requestTimeoutMs: process.env.EXPO_PUBLIC_REQUEST_TIMEOUT_MS || undefined,
  });

  if (!parsed.success) {
    // Fail loudly at startup instead of failing quietly on the first request.
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid app configuration:\n${issues}`);
  }
  return parsed.data;
}

export const env = readEnv();

/** Strip trailing slashes so `${base}${path}` never produces `//`. */
export const apiBaseUrl = env.apiUrl.replace(/\/+$/, '');

export function deriveWsUrl(base: string, explicit?: string): string {
  if (explicit) return explicit.replace(/\/+$/, '');
  return base.replace(/^http/i, 'ws').replace(/\/+$/, '') + '/ws/alerts';
}

export const wsAlertsUrl = deriveWsUrl(apiBaseUrl, env.wsUrl);

export const isSupabaseConfigured = Boolean(env.supabaseUrl && env.supabaseAnonKey);
