import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { assertJwtSecret, config } from './config.js';
import { getDb, isTursoConfigured } from './db/database.js';
import { ensureDemoUser } from './db/seed.js';
import { apiRateLimiter } from './middleware/rateLimit.js';
import aiRoutes from './routes/aiRoutes.js';
import assignmentRoutes from './routes/assignmentRoutes.js';
import attendanceRoutes from './routes/attendanceRoutes.js';
import authRoutes from './routes/authRoutes.js';
import calendarRoutes from './routes/calendarRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import noticeRoutes from './routes/noticeRoutes.js';
import studyPlanRoutes from './routes/studyPlanRoutes.js';
import timetableRoutes from './routes/timetableRoutes.js';
import { getAiEngineMode, isGeminiConfigured } from './services/geminiClient.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

let demoEnsured = false;
let demoEnsurePromise = null;
async function ensureDatabaseReady() {
  const db = await getDb();
  // Seed demo student once only if missing; never overwrite or reseed existing user data
  if (!demoEnsured) {
    if (!demoEnsurePromise) {
      demoEnsurePromise = ensureDemoUser(db)
        .then(() => {
          demoEnsured = true;
        })
        .catch((err) => {
          demoEnsurePromise = null;
          throw err;
        });
    }
    await demoEnsurePromise;
  }
  return db;
}

function redactSecrets(message) {
  let msg = String(message || 'Internal server error');
  const secrets = [config.tursoAuthToken, config.jwtSecret, config.geminiApiKey].filter(Boolean);
  for (const secret of secrets) {
    msg = msg.split(secret).join('[REDACTED]');
  }
  return msg;
}

app.use(
  helmet({
    contentSecurityPolicy: false,
  })
);

const allowedOrigins = config.clientOrigin
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const vercelDeploymentHosts = [
  process.env.VERCEL_URL,
  process.env.VERCEL_BRANCH_URL,
  process.env.VERCEL_PROJECT_PRODUCTION_URL,
]
  .filter(Boolean)
  .map((host) => `https://${String(host).trim().replace(/^https?:\/\//, '').replace(/\/+$/, '')}`);

app.use(
  cors((req, callback) => {
    const origin = req.headers.origin;
    const normalized = origin ? origin.replace(/\/+$/, '') : '';
    const host = req.headers['x-forwarded-host'] || req.headers.host || '';
    const isSameHost = Boolean(
      normalized &&
        host &&
        (normalized === `https://${host}` || normalized === `http://${host}`)
    );
    const isLocalOrigin =
      !process.env.VERCEL &&
      (normalized.startsWith('http://localhost:') || normalized.startsWith('http://127.0.0.1:'));

    if (
      !origin ||
      isSameHost ||
      vercelDeploymentHosts.includes(normalized) ||
      allowedOrigins.includes(normalized) ||
      isLocalOrigin
    ) {
      return callback(null, { origin: true, credentials: true });
    }
    const corsErr = new Error('Origin not allowed by CORS');
    corsErr.status = 403;
    corsErr.code = 'CORS_FORBIDDEN';
    return callback(corsErr);
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use('/api', apiRateLimiter);

// Ensure database & schema are initialized before handling any /api route
app.use('/api', async (_req, _res, next) => {
  try {
    await ensureDatabaseReady();
    return next();
  } catch (err) {
    return next(err);
  }
});

app.get('/api/health', async (_req, res, next) => {
  try {
    assertJwtSecret();
    const db = await ensureDatabaseReady();
    await db.prepare('SELECT 1 as ok').get();
    return res.json({
      status: 'ok',
      service: 'CampusPilot AI Backend',
      database: isTursoConfigured() ? 'turso-libsql' : 'local-sqlite',
      aiEngine: getAiEngineMode(),
      geminiConfigured: isGeminiConfigured(),
      geminiModel: config.geminiModel,
      runtime: process.env.VERCEL ? 'vercel-serverless' : 'node-server',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return next(err);
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/assignments', assignmentRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/timetable', timetableRoutes);
app.use('/api/study-plans', studyPlanRoutes);
app.use('/api/notices', noticeRoutes);
app.use('/api/calendar', calendarRoutes);
app.use('/api/ai', aiRoutes);

app.use('/api/*', (_req, res) => {
  return res.status(404).json({ error: 'API endpoint not found.', code: 'API_NOT_FOUND' });
});

// Serve built frontend locally in single-server production mode (Vercel CDN serves client/dist directly)
if (!process.env.VERCEL) {
  const clientDist = path.resolve(__dirname, '..', '..', 'client', 'dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      return res.sendFile(path.join(clientDist, 'index.html'));
    });
  }
}

app.use((err, req, res, _next) => {
  const status = err.status || err.statusCode || 500;
  const safeMessage = redactSecrets(err.message);
  console.error(
    `[CampusPilot API Error] ${req.method} ${req.originalUrl} status=${status} name=${err.name || 'Error'} code=${err.code || 'NONE'} message=${safeMessage}`
  );
  res.status(status).json({
    error: safeMessage,
    code: err.code || 'INTERNAL_SERVER_ERROR',
  });
});

export default app;
