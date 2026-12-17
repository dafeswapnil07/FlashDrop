import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..', '..', '..');

dotenv.config({ path: path.join(rootDir, '.env') });

export const config = {
  port: Number(process.env.PORT) || 4000,
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL?.trim() || '',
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
