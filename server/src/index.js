import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { getDb } from './db/database.js';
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

// Initialize SQLite database & seed demo student account on startup
const db = getDb();
ensureDemoUser(db);

app.use(
  helmet({
    contentSecurityPolicy: false,
  })
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || origin === config.clientOrigin || origin.startsWith('http://localhost:')) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'CampusPilot AI Backend',
    aiEngine: getAiEngineMode(),
    geminiConfigured: isGeminiConfigured(),
    geminiModel: config.geminiModel,
    timestamp: new Date().toISOString(),
  });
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

// Serve built frontend in production if present
const clientDist = path.resolve(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    return res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  console.error('[CampusPilot API Error]', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
  });
});

app.listen(config.port, () => {
  const mode = getAiEngineMode();
  const modeLabel =
    mode === 'gemini'
      ? `Live Google Gemini (${config.geminiModel})`
      : mode === 'demo'
        ? 'Deterministic Demo AI Engine (fallback enabled)'
        : `Gemini API Key Required (${config.geminiModel} configured, GEMINI_API_KEY missing)`;
  console.log(`[CampusPilot AI] Server listening on http://localhost:${config.port} | AI Mode: ${modeLabel}`);
});
