import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..', '..', '..');

dotenv.config({ path: path.join(rootDir, '.env') });

/**
 * Normalizes DATABASE_URL in case a hosting env var includes wrapping quotes,
 * a `DATABASE_URL=` prefix, or Neon's `psql '...'` snippet.
 */
export function normalizeDatabaseUrl(rawValue) {
  if (!rawValue || typeof rawValue !== 'string') return '';
  let cleaned = rawValue.trim();

  // Extract postgres:// or postgresql:// URI if wrapped in `psql '...'` or `DATABASE_URL=...`
  const match = cleaned.match(/postgres(?:ql)?:\/\/[^\s'"]+/i);
  if (match) {
    return match[0];
  }

  cleaned = cleaned.replace(/^['"]|['"]$/g, '').trim();
  return cleaned;
}

export const config = {
  port: Number(process.env.PORT) || 4000,
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: normalizeDatabaseUrl(process.env.DATABASE_URL),
  sqlitePath:
    process.env.SQLITE_PATH?.trim() ||
    path.join(rootDir, 'server', 'data', 'flashdrop.db'),
  corsOrigin: process.env.CORS_ORIGIN?.trim() || '*',
  clientDistPath: path.join(rootDir, 'client', 'dist'),
  jwtSecret:
    process.env.JWT_SECRET?.trim() || 'flashdrop-dev-jwt-secret-change-in-production',
  adminEmail: process.env.ADMIN_EMAIL?.trim() || 'admin@flashdrop.io',
  adminPassword: process.env.ADMIN_PASSWORD?.trim() || 'FlashDrop@Admin2026',
  reservationTtlMs: Number(process.env.RESERVATION_TTL_MS) || 10 * 60 * 1000,
  expiryWorkerIntervalMs: Number(process.env.EXPIRY_WORKER_INTERVAL_MS) || 15 * 1000,
};
