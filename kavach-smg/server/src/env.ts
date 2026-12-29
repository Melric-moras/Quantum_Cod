import { existsSync } from 'node:fs';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

export const env = {
  DATABASE_URL: process.env.DATABASE_URL ?? '',
  DIRECT_URL: process.env.DIRECT_URL ?? '',
  PORT: Number(process.env.PORT ?? 4000),
  CLIENT_ORIGIN: process.env.CLIENT_ORIGIN ?? 'https://localhost:5173',
  JWT_SECRET: process.env.JWT_SECRET || 'dev-jwt-secret-change-me',
  QR_SECRET: process.env.QR_SECRET || 'dev-qr-secret-change-me',
  FILE_URL_SECRET: process.env.FILE_URL_SECRET || 'dev-file-url-secret-change-me',
  SEED_PASSWORD: process.env.SEED_PASSWORD ?? '',
  DEMO_MODE: process.env.DEMO_MODE === 'true',
  STORAGE_DRIVER: (process.env.STORAGE_DRIVER === 'supabase' ? 'supabase' : 'local') as 'local' | 'supabase',
  SUPABASE_URL: process.env.SUPABASE_URL ?? '',
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY ?? '',
  GEMINI_MODEL: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  QR_MAX_DISTANCE_M: Number(process.env.QR_MAX_DISTANCE_M ?? 150),
  CHECKIN_MAX_DISTANCE_M: Number(process.env.CHECKIN_MAX_DISTANCE_M ?? 500),
  POLL_SECONDS: Number(process.env.POLL_SECONDS ?? 15),
};
