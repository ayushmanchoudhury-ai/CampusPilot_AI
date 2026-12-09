import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { getDb, isTursoConfigured } from './db/database.js';
import { ensureDemoUser } from './db/seed.js';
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

let devSeeded = false;
async function ensureDatabaseReady() {
  const db = await getDb();
  // Never auto-seed or overwrite user data in production/Vercel
  if (!config.isProduction && !devSeeded) {
    await ensureDemoUser(db);
    devSeeded = true;
  }
  return db;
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

    if (
      !origin ||
      isSameHost ||
      allowedOrigins.includes(normalized) ||
      normalized.startsWith('http://localhost:') ||
      normalized.startsWith('http://127.0.0.1:')
    ) {
      return callback(null, { origin: true, credentials: true });
    }
    return callback(new Error('Not allowed by CORS'));
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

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

app.use((err, _req, res, _next) => {
  console.error('[CampusPilot API Error]', err);
  res.status(err.status || err.statusCode || 500).json({
    error: err.message || 'Internal server error',
  });
});

export default app;
