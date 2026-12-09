import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..', '..');

dotenv.config({ path: path.join(projectRoot, '.env') });
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = Boolean(process.env.VERCEL || nodeEnv === 'production');

const rawDbPath = (process.env.DB_PATH || '').trim() || './data/campuspilot.db';
const resolvedDbPath = path.isAbsolute(rawDbPath)
  ? rawDbPath
  : path.resolve(__dirname, '..', rawDbPath);

const jwtSecret = (process.env.JWT_SECRET || '').trim();
if (!jwtSecret || jwtSecret.length < 16 || jwtSecret.startsWith('replace_with_')) {
  throw new Error(
    'FATAL: JWT_SECRET environment variable is missing or uses an example placeholder. Copy .env.example to .env and set a strong random JWT_SECRET (at least 32 characters).'
  );
}

export const config = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv,
  isProduction,
  jwtSecret,
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  dbPath: resolvedDbPath,
  tursoDatabaseUrl: (process.env.TURSO_DATABASE_URL || '').trim(),
  tursoAuthToken: (process.env.TURSO_AUTH_TOKEN || '').trim(),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
  allowDemoFallback: String(process.env.ALLOW_DEMO_FALLBACK || 'false').toLowerCase() === 'true',
};
