import dotenv from 'dotenv';

dotenv.config({ quiet: true });
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().default(3100),
  DATABASE_URL: z.string().min(10, 'DATABASE_URL fehlt'),
  DATABASE_CONNECTION_LIMIT: z.coerce.number().int().min(1).max(100).default(4),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET muss mindestens 32 Zeichen lang sein'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().default(30),
  /** Kommagetrennte Liste erlaubter Web-Origins (z. B. https://spiel.example.de). */
  CORS_ORIGINS: z.string().default(''),
  /** Echtzeit-Takt des Spielzeit-Systems in ms. */
  CLOCK_TICK_MS: z.coerce.number().int().min(100).default(1000),
  /** Wie oft der Uhrzeitfortschritt ohne Tageswechsel gespeichert wird. */
  CLOCK_PERSIST_MS: z.coerce.number().int().min(1000).default(30000),
  /** Maximal nachgeholte Spieltage pro Welt nach einem Serverausfall. */
  CLOCK_MAX_CATCHUP_DAYS: z.coerce.number().int().min(0).default(30),
  CLOCK_ENABLED: z
    .string()
    .default('true')
    .transform((v) => v !== 'false'),
  /** Maximal gespeicherte Ereignisse je Welt (ältere werden monatlich gelöscht – schont Speicherplatz). */
  WORLD_EVENT_RETENTION: z.coerce.number().int().min(100).default(1000),
  TRUST_PROXY: z.coerce.number().int().min(0).default(1),
  MAX_OWNED_WORLDS_PER_USER: z.coerce.number().int().min(1).default(5),
  /** Offline-Modus der EXE: lokaler Einzelspieler-Server auf 127.0.0.1 mit SQLite. */
  LOCAL_MODE: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
  /** Anzeigename des lokalen Spielers im Offline-Modus. */
  LOCAL_PLAYER_NAME: z.string().default('Gründer'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('❌ Ungültige Konfiguration (.env):');
  for (const issue of parsed.error.issues) console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

export const config = {
  ...parsed.data,
  corsOrigins: parsed.data.CORS_ORIGINS.split(',')
    .map((s) => s.trim())
    .filter(Boolean),
};
export type AppConfig = typeof config;
