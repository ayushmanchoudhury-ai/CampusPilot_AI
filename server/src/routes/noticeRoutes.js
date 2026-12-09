import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { aiRateLimiter } from '../middleware/rateLimit.js';
import { analyzeNoticeText } from '../services/academicService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getTodayISO } from '../utils/dateUtils.js';
import { safeJsonParse, validateIdParam } from '../utils/parsers.js';

const router = Router();
router.use(requireAuth);

const noticeSchema = z.object({
  title: z.string().trim().min(2, 'Title is required').max(180),
  content: z.string().trim().min(5, 'Notice content is required').max(5000),
  category: z.enum(['Academic', 'Exam', 'Event', 'Placement', 'General']).default('Academic'),
  is_important: z.boolean().optional().default(false),
  posted_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const analyzeSchema = z.object({
  text: z.string().trim().min(10, 'Please paste notice text (at least 10 characters).').max(6000),
  noticeId: z.number().int().optional(),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const category = String(req.query.category || '').trim();
    const q = String(req.query.q || '').trim().toLowerCase();

    let rows = await db
      .prepare('SELECT * FROM notices WHERE user_id = ? ORDER BY is_important DESC, posted_date DESC, id DESC')
      .all(req.user.id);

    if (category && category !== 'All') {
      rows = rows.filter((n) => n.category === category);
    }
    if (q) {
      rows = rows.filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q) ||
          n.category.toLowerCase().includes(q)
      );
    }

    const parsed = rows.map((n) => ({
      ...n,
      is_important: Boolean(n.is_important),
      is_read: Boolean(n.is_read),
      ai_summary: safeJsonParse(n.ai_summary_json, null),
    }));

    return res.json({ notices: parsed });
  })
);

router.post(
  '/',
  validateBody(noticeSchema),
  asyncHandler(async (req, res) => {
    const { title, content, category, is_important, posted_date } = req.validated;
    const db = await getDb();
    const result = await db
      .prepare(
        `INSERT INTO notices (user_id, title, content, category, is_important, is_read, posted_date)
         VALUES (?, ?, ?, ?, ?, 0, ?)`
      )
      .run(req.user.id, title, content, category, is_important ? 1 : 0, posted_date || getTodayISO());

    const created = await db
      .prepare('SELECT * FROM notices WHERE id = ?')
      .get(Number(result.lastInsertRowid));
    return res.status(201).json({
      notice: {
        ...created,
        is_important: Boolean(created.is_important),
        is_read: Boolean(created.is_read),
        ai_summary: null,
      },
    });
  })
);

router.put(
  '/:id',
  validateIdParam('id', 'notice'),
  validateBody(noticeSchema),
  asyncHandler(async (req, res) => {
    const id = req.parsedIds.id;
    const db = await getDb();
    const existing = await db
      .prepare('SELECT * FROM notices WHERE id = ? AND user_id = ?')
      .get(id, req.user.id);
    if (!existing) {
      return res.status(404).json({ error: 'Notice not found.' });
    }

    const { title, content, category, is_important, posted_date } = req.validated;
    await db
      .prepare(
        `UPDATE notices
         SET title = ?, content = ?, category = ?, is_important = ?, posted_date = ?, updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`
      )
      .run(
        title,
        content,
        category,
        is_important ? 1 : 0,
        posted_date || existing.posted_date,
        id,
        req.user.id
      );

    const updated = await db.prepare('SELECT * FROM notices WHERE id = ?').get(id);
    return res.json({
      notice: {
        ...updated,
        is_important: Boolean(updated.is_important),
        is_read: Boolean(updated.is_read),
        ai_summary: safeJsonParse(updated.ai_summary_json, null),
      },
    });
  })
);

router.patch(
  '/:id/read',
  validateIdParam('id', 'notice'),
  asyncHandler(async (req, res) => {
    const id = req.parsedIds.id;
    const db = await getDb();
    const existing = await db
      .prepare('SELECT * FROM notices WHERE id = ? AND user_id = ?')
      .get(id, req.user.id);
    if (!existing) {
      return res.status(404).json({ error: 'Notice not found.' });
    }

    const nextRead = existing.is_read === 1 ? 0 : 1;
    await db
      .prepare(`UPDATE notices SET is_read = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`)
      .run(nextRead, id, req.user.id);

    return res.json({ id, is_read: Boolean(nextRead) });
  })
);

router.post('/analyze', aiRateLimiter, validateBody(analyzeSchema), async (req, res) => {
  try {
    const analysis = await analyzeNoticeText(req.validated.text);
    if (req.validated.noticeId) {
      const db = await getDb();
      await db
        .prepare(
          `UPDATE notices SET ai_summary_json = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`
        )
        .run(JSON.stringify(analysis), req.validated.noticeId, req.user.id);
    }
    return res.json({ analysis });
  } catch (err) {
    console.error('[CampusPilot Notice Analysis Error]', err.message);
    return res.status(err.statusCode || 500).json({
      error: err.message || 'Failed to analyze notice.',
      code: err.code || 'NOTICE_ANALYSIS_ERROR',
    });
  }
});

router.delete(
  '/:id',
  validateIdParam('id', 'notice'),
  asyncHandler(async (req, res) => {
    const id = req.parsedIds.id;
    const db = await getDb();
    const result = await db
      .prepare('DELETE FROM notices WHERE id = ? AND user_id = ?')
      .run(id, req.user.id);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Notice not found.' });
    }
    return res.json({ deleted: true, id });
  })
);

export default router;
