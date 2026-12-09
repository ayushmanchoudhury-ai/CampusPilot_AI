import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { getDb } from '../db/database.js';
import { DEMO_ACCOUNT, ensureDemoUser, seedDemoDataForUser } from '../db/seed.js';
import {
  clearAuthCookie,
  requireAuth,
  sanitizeUser,
  setAuthCookie,
  signAuthToken,
} from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { authRateLimiter } from '../middleware/rateLimit.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { hashPassword, verifyPassword } from '../utils/crypto.js';
import { getTodayISO } from '../utils/dateUtils.js';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Please enter a valid email address').toLowerCase(),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  university: z.string().trim().max(120).optional(),
  major: z.string().trim().max(120).optional(),
  semester: z.string().trim().max(40).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

const profileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  university: z.string().trim().min(2).max(120),
  major: z.string().trim().min(2).max(120),
  semester: z.string().trim().min(1).max(40),
  target_attendance: z.number().min(50).max(100),
  daily_study_goal: z.number().min(0.5).max(16),
});

router.post(
  '/register',
  authRateLimiter,
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    const { name, email, password, university, major, semester } = req.validated;
    const db = await getDb();

    const existing = await db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(email);
    if (existing) {
      console.info(`[Auth] POST /api/auth/register -> 409 duplicate email=${email}`);
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = hashPassword(password);
    const result = await db
      .prepare(
        `INSERT INTO users (name, email, password_hash, university, major, semester, target_attendance, daily_study_goal)
         VALUES (?, ?, ?, ?, ?, ?, 75, 4)`
      )
      .run(
        name,
        email,
        passwordHash,
        university || 'Nova Institute of Technology',
        major || 'Computer Science',
        semester || 'Semester 1'
      );

    const userId = Number(result.lastInsertRowid);

    // Create starter welcome notice & conversation so the new account feels ready
    await db
      .prepare(
        `INSERT INTO notices (user_id, title, content, category, is_important, is_read, posted_date)
         VALUES (?, ?, ?, 'General', 0, 0, ?)`
      )
      .run(
        userId,
        'Welcome to CampusPilot AI',
        'Your workspace is ready. Add your subjects in Attendance and Timetable, or ask CampusPilot AI Agent to create assignments, track attendance, and plan your weekly study schedule.',
        getTodayISO()
      );

    const conv = await db
      .prepare('INSERT INTO conversations (user_id, title) VALUES (?, ?)')
      .run(userId, 'CampusPilot Command Center');

    await db
      .prepare(
        `INSERT INTO chat_messages (conversation_id, user_id, role, content, engine_mode)
         VALUES (?, ?, 'assistant', ?, ?)`
      )
      .run(
        Number(conv.lastInsertRowid),
        userId,
        `Welcome to CampusPilot AI, ${name}! Ask me to add assignments, build a study plan, check attendance, or add calendar events.`,
        config.geminiApiKey ? 'gemini' : 'demo'
      );

    const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    const token = signAuthToken(user);
    setAuthCookie(res, token);

    return res.status(201).json({
      user: sanitizeUser(user),
      token,
    });
  })
);

router.post(
  '/login',
  authRateLimiter,
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.validated;
    const db = await getDb();
    let user = await db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email);

    if (
      email === DEMO_ACCOUNT.email &&
      (!user || !verifyPassword(DEMO_ACCOUNT.password, user.password_hash))
    ) {
      await ensureDemoUser(db);
      user = await db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email);
    }

    if (!user || !verifyPassword(password, user.password_hash)) {
      console.info(
        `[Auth] POST /api/auth/login -> 401 reason=${!user ? 'user_not_found' : 'password_mismatch'} email=${email}`
      );
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    console.info(`[Auth] POST /api/auth/login -> 200 userId=${user.id}`);
    const token = signAuthToken(user);
    setAuthCookie(res, token);

    return res.json({
      user: sanitizeUser(user),
      token,
    });
  })
);

router.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  return res.json({ message: 'Logged out successfully.' });
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

router.put(
  '/profile',
  requireAuth,
  validateBody(profileSchema),
  asyncHandler(async (req, res) => {
    const { name, university, major, semester, target_attendance, daily_study_goal } = req.validated;
    const db = await getDb();

    await db
      .prepare(
        `UPDATE users
         SET name = ?, university = ?, major = ?, semester = ?, target_attendance = ?, daily_study_goal = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(name, university, major, semester, target_attendance, daily_study_goal, req.user.id);

    const updated = await db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    return res.json({ user: sanitizeUser(updated) });
  })
);

router.post(
  '/reset-demo',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (config.isProduction) {
      return res.status(403).json({
        error: 'Automatic demo workspace reset is disabled in production to protect persisted data.',
      });
    }
    if (req.user.email !== DEMO_ACCOUNT.email) {
      return res.status(403).json({ error: 'Demo reset is only available on the demo student account.' });
    }
    const db = await getDb();
    await seedDemoDataForUser(db, req.user.id);
    return res.json({ message: 'Demo workspace restored to initial hackathon state.' });
  })
);

export default router;
