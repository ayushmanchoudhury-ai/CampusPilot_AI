import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..', '..');

dotenv.config({ path: path.join(projectRoot, '.env') });
dotenv.config({ path: path.join(__dirname, '..', '.env') });

function cleanEnv(value) {
  return String(value || '')
    .trim()
    .replace(/^["']|["']$/g, '');
}

const nodeEnv = cleanEnv(process.env.NODE_ENV) || 'development';
const isProduction = Boolean(process.env.VERCEL || nodeEnv === 'production');

const rawDbPath = cleanEnv(process.env.DB_PATH) || './data/campuspilot.db';
const resolvedDbPath = path.isAbsolute(rawDbPath)
  ? rawDbPath
  : path.resolve(__dirname, '..', rawDbPath);

const jwtSecret = cleanEnv(process.env.JWT_SECRET);

export function assertJwtSecret() {
  if (!jwtSecret || jwtSecret.length < 16 || jwtSecret.startsWith('replace_with_')) {
    const err = new Error(
      'Server configuration error: JWT_SECRET is missing, shorter than 16 characters, or uses a placeholder value.'
    );
    err.status = 503;
    err.code = 'JWT_SECRET_INVALID';
    throw err;
  }
  return jwtSecret;
}

export const config = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv,
  isProduction,
  jwtSecret,
  clientOrigin: cleanEnv(process.env.CLIENT_ORIGIN) || 'http://localhost:5173',
  dbPath: resolvedDbPath,
  tursoDatabaseUrl: cleanEnv(process.env.TURSO_DATABASE_URL),
  tursoAuthToken: cleanEnv(process.env.TURSO_AUTH_TOKEN),
  geminiApiKey: cleanEnv(process.env.GEMINI_API_KEY),
  geminiModel: cleanEnv(process.env.GEMINI_MODEL) || 'gemini-3.5-flash-lite',
  allowDemoFallback: cleanEnv(process.env.ALLOW_DEMO_FALLBACK).toLowerCase() === 'true',
};
