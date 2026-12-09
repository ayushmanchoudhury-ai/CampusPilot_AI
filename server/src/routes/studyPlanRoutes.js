import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { aiRateLimiter } from '../middleware/rateLimit.js';
import { generateAndSaveStudyPlan } from '../services/academicService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { safeJsonParse, validateIdParam } from '../utils/parsers.js';

const router = Router();
router.use(requireAuth);

const generatePlanSchema = z.object({
  title: z.string().trim().max(150).optional(),
  focusSubject: z.string().trim().max(100).optional().default(''),
  subjects: z.array(z.string().trim().min(1)).optional().default([]),
  dailyHours: z.number().min(0.5).max(16).optional().default(3),
  examDate: z.string().optional().default(''),
  priorities: z.record(z.enum(['low', 'medium', 'high'])).optional().default({}),
});

const updatePlanSchema = z.object({
  title: z.string().trim().min(2).max(150),
  summary: z.string().trim().max(1000).optional().default(''),
  daily_hours: z.number().min(0.5).max(16).optional(),
});

const sessionSchema = z.object({
  day_label: z.string().trim().min(1).max(30),
  session_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  subject: z.string().trim().min(1).max(100),
  topic: z.string().trim().min(1).max(200),
  start_time: z.string().regex(/^\d{2}:\d{2}$/),
  duration_minutes: z.number().int().min(10).max(360),
  session_type: z.enum(['study', 'revision', 'break']).default('study'),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const plans = await db
      .prepare('SELECT * FROM study_plans WHERE user_id = ? ORDER BY created_at DESC, id DESC')
      .all(req.user.id);

    const sessions = await db
      .prepare('SELECT * FROM study_sessions WHERE user_id = ? ORDER BY session_date ASC, start_time ASC')
      .all(req.user.id);

    const enriched = plans.map((p) => ({
      ...p,
      subjects: safeJsonParse(p.subjects_json, []),
      sessions: sessions.filter((s) => s.plan_id === p.id),
    }));

    return res.json({ plans: enriched });
  })
);

router.post('/generate', aiRateLimiter, validateBody(generatePlanSchema), async (req, res) => {
  try {
    const db = await getDb();
    const plan = await generateAndSaveStudyPlan(db, req.user.id, req.validated);
    return res.status(201).json({ plan });
  } catch (err) {
    console.error('[CampusPilot Study Plan Error]', err.message);
    return res.status(err.statusCode || 500).json({
      error: err.message || 'Failed to generate study plan.',
      code: err.code || 'STUDY_PLAN_ERROR',
    });
  }
});

router.put(
  '/:id',
  validateIdParam('id', 'study plan'),
  validateBody(updatePlanSchema),
  asyncHandler(async (req, res) => {
    const id = req.parsedIds.id;
    const db = await getDb();
    const existing = await db
      .prepare('SELECT * FROM study_plans WHERE id = ? AND user_id = ?')
      .get(id, req.user.id);
    if (!existing) {
      return res.status(404).json({ error: 'Study plan not found.' });
    }

    await db
      .prepare(
        `UPDATE study_plans SET title = ?, summary = ?, daily_hours = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`
      )
      .run(
        req.validated.title,
        req.validated.summary ?? existing.summary,
        req.validated.daily_hours ?? existing.daily_hours,
        id,
        req.user.id
      );

    const updated = await db.prepare('SELECT * FROM study_plans WHERE id = ?').get(id);
    const sessions = await db
      .prepare('SELECT * FROM study_sessions WHERE plan_id = ? ORDER BY session_date ASC, start_time ASC')
      .all(id);
    return res.json({
      plan: { ...updated, subjects: safeJsonParse(updated.subjects_json, []), sessions },
    });
  })
);

router.delete(
  '/:id',
  validateIdParam('id', 'study plan'),
  asyncHandler(async (req, res) => {
    const id = req.parsedIds.id;
    const db = await getDb();
    await db
      .prepare('DELETE FROM study_sessions WHERE plan_id = ? AND user_id = ?')
      .run(id, req.user.id);
    const result = await db
      .prepare('DELETE FROM study_plans WHERE id = ? AND user_id = ?')
      .run(id, req.user.id);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Study plan not found.' });
    }
    return res.json({ deleted: true, id });
  })
);

router.post(
  '/:planId/sessions',
  validateIdParam('planId', 'study plan'),
  validateBody(sessionSchema),
  asyncHandler(async (req, res) => {
    const planId = req.parsedIds.planId;
    const db = await getDb();
    const plan = await db
      .prepare('SELECT id FROM study_plans WHERE id = ? AND user_id = ?')
      .get(planId, req.user.id);
    if (!plan) {
      return res.status(404).json({ error: 'Study plan not found.' });
    }

    const s = req.validated;
    const result = await db
      .prepare(
        `INSERT INTO study_sessions (plan_id, user_id, day_label, session_date, subject, topic, start_time, duration_minutes, session_type, priority, completed)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
      )
      .run(
        planId,
        req.user.id,
        s.day_label,
        s.session_date,
        s.subject,
        s.topic,
        s.start_time,
        s.duration_minutes,
        s.session_type,
        s.priority
      );

    const created = await db
      .prepare('SELECT * FROM study_sessions WHERE id = ?')
      .get(Number(result.lastInsertRowid));
    return res.status(201).json({ session: created });
  })
);

router.patch(
  '/sessions/:sessionId/toggle',
  validateIdParam('sessionId', 'study session'),
  asyncHandler(async (req, res) => {
    const sessionId = req.parsedIds.sessionId;
    const db = await getDb();
    const existing = await db
      .prepare('SELECT * FROM study_sessions WHERE id = ? AND user_id = ?')
      .get(sessionId, req.user.id);
    if (!existing) {
      return res.status(404).json({ error: 'Study session not found.' });
    }

    const nextCompleted = existing.completed === 1 ? 0 : 1;
    await db
      .prepare(
        `UPDATE study_sessions SET completed = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`
      )
      .run(nextCompleted, sessionId, req.user.id);

    const updated = await db.prepare('SELECT * FROM study_sessions WHERE id = ?').get(sessionId);
    return res.json({ session: updated });
  })
);

router.delete(
  '/sessions/:sessionId',
  validateIdParam('sessionId', 'study session'),
  asyncHandler(async (req, res) => {
    const sessionId = req.parsedIds.sessionId;
    const db = await getDb();
    const result = await db
      .prepare('DELETE FROM study_sessions WHERE id = ? AND user_id = ?')
      .run(sessionId, req.user.id);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Study session not found.' });
    }
    return res.json({ deleted: true, id: sessionId });
  })
);

export default router;
