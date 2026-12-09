import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validateIdParam } from '../utils/parsers.js';

const router = Router();
router.use(requireAuth);

const eventSchema = z.object({
  title: z.string().trim().min(2, 'Title is required').max(150),
  category: z.enum(['exam', 'study_session', 'college_event', 'reminder']).default('reminder'),
  event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  start_time: z.string().regex(/^\d{2}:\d{2}$/).optional().default('09:00'),
  end_time: z.string().regex(/^\d{2}:\d{2}$/).optional().default('10:00'),
  description: z.string().trim().max(1000).optional().default(''),
  location: z.string().trim().max(120).optional().default(''),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const [events, assignments] = await Promise.all([
      db
        .prepare('SELECT * FROM calendar_events WHERE user_id = ? ORDER BY event_date ASC, start_time ASC')
        .all(req.user.id),
      db
        .prepare('SELECT id, title, subject, due_date, priority, status FROM assignments WHERE user_id = ?')
        .all(req.user.id),
    ]);

    const assignmentEvents = assignments.map((a) => ({
      id: `assignment-${a.id}`,
      source_id: a.id,
      source_type: 'assignment',
      title: `${a.title} (${a.subject})`,
      category: 'assignment',
      event_date: a.due_date,
      start_time: '23:59',
      end_time: '23:59',
      description: `Assignment priority: ${a.priority} • Status: ${a.status}`,
      location: a.subject,
      status: a.status,
    }));

    const normalizedEvents = events.map((e) => ({
      ...e,
      source_id: e.id,
      source_type: 'calendar_event',
    }));

    return res.json({
      events: normalizedEvents,
      combined: [...normalizedEvents, ...assignmentEvents].sort((a, b) =>
        a.event_date.localeCompare(b.event_date)
      ),
    });
  })
);

router.post(
  '/',
  validateBody(eventSchema),
  asyncHandler(async (req, res) => {
    const { title, category, event_date, start_time, end_time, description, location } = req.validated;
    const db = await getDb();
    const result = await db
      .prepare(
        `INSERT INTO calendar_events (user_id, title, category, event_date, start_time, end_time, description, location)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(req.user.id, title, category, event_date, start_time, end_time, description, location);

    const created = await db
      .prepare('SELECT * FROM calendar_events WHERE id = ?')
      .get(Number(result.lastInsertRowid));
    return res.status(201).json({ event: created });
  })
);

router.put(
  '/:id',
  validateIdParam('id', 'calendar event'),
  validateBody(eventSchema),
  asyncHandler(async (req, res) => {
    const id = req.parsedIds.id;
    const db = await getDb();
    const existing = await db
      .prepare('SELECT * FROM calendar_events WHERE id = ? AND user_id = ?')
      .get(id, req.user.id);
    if (!existing) {
      return res.status(404).json({ error: 'Calendar event not found.' });
    }

    const { title, category, event_date, start_time, end_time, description, location } = req.validated;
    await db
      .prepare(
        `UPDATE calendar_events
         SET title = ?, category = ?, event_date = ?, start_time = ?, end_time = ?, description = ?, location = ?, updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`
      )
      .run(title, category, event_date, start_time, end_time, description, location, id, req.user.id);

    const updated = await db.prepare('SELECT * FROM calendar_events WHERE id = ?').get(id);
    return res.json({ event: updated });
  })
);

router.delete(
  '/:id',
  validateIdParam('id', 'calendar event'),
  asyncHandler(async (req, res) => {
    const id = req.parsedIds.id;
    const db = await getDb();
    const result = await db
      .prepare('DELETE FROM calendar_events WHERE id = ? AND user_id = ?')
      .run(id, req.user.id);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Calendar event not found.' });
    }
    return res.json({ deleted: true, id });
  })
);

export default router;
