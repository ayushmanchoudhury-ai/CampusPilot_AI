import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { enrichAssignment } from '../services/academicService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validateIdParam } from '../utils/parsers.js';

const router = Router();
router.use(requireAuth);

const assignmentSchema = z.object({
  title: z.string().trim().min(2, 'Title is required').max(150),
  subject: z.string().trim().min(1, 'Subject is required').max(80),
  description: z.string().trim().max(1000).optional().default(''),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Due date must be YYYY-MM-DD'),
  priority: z.enum(['low', 'medium', 'high']).optional().default('medium'),
  status: z.enum(['pending', 'completed']).optional().default('pending'),
});

const updateAssignmentSchema = assignmentSchema.partial();

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const rows = await db
      .prepare('SELECT * FROM assignments WHERE user_id = ? ORDER BY status ASC, due_date ASC, id DESC')
      .all(req.user.id);
    const enriched = rows.map(enrichAssignment);

    const filter = String(req.query.filter || 'all').toLowerCase();
    const subject = String(req.query.subject || '').trim().toLowerCase();

    let filtered = enriched;
    if (filter === 'pending') {
      filtered = filtered.filter((a) => a.status === 'pending');
    } else if (filter === 'completed') {
      filtered = filtered.filter((a) => a.status === 'completed');
    } else if (filter === 'overdue') {
      filtered = filtered.filter((a) => a.is_overdue);
    }

    if (subject) {
      filtered = filtered.filter((a) => a.subject.toLowerCase().includes(subject));
    }

    return res.json({ assignments: filtered });
  })
);

router.post(
  '/',
  validateBody(assignmentSchema),
  asyncHandler(async (req, res) => {
    const { title, subject, description, due_date, priority, status } = req.validated;
    const db = await getDb();
    const completedAt = status === 'completed' ? new Date().toISOString() : null;

    const result = await db
      .prepare(
        `INSERT INTO assignments (user_id, title, subject, description, due_date, priority, status, completed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(req.user.id, title, subject, description, due_date, priority, status, completedAt);

    const created = await db
      .prepare('SELECT * FROM assignments WHERE id = ?')
      .get(Number(result.lastInsertRowid));
    return res.status(201).json({ assignment: enrichAssignment(created) });
  })
);

router.put(
  '/:id',
  validateIdParam('id', 'assignment'),
  validateBody(updateAssignmentSchema),
  asyncHandler(async (req, res) => {
    const id = req.parsedIds.id;
    const db = await getDb();
    const existing = await db
      .prepare('SELECT * FROM assignments WHERE id = ? AND user_id = ?')
      .get(id, req.user.id);

    if (!existing) {
      return res.status(404).json({ error: 'Assignment not found.' });
    }

    const next = { ...existing, ...req.validated };
    const completedAt =
      next.status === 'completed'
        ? existing.completed_at || new Date().toISOString()
        : null;

    await db
      .prepare(
        `UPDATE assignments
         SET title = ?, subject = ?, description = ?, due_date = ?, priority = ?, status = ?, completed_at = ?, updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`
      )
      .run(
        next.title,
        next.subject,
        next.description || '',
        next.due_date,
        next.priority,
        next.status,
        completedAt,
        id,
        req.user.id
      );

    const updated = await db.prepare('SELECT * FROM assignments WHERE id = ?').get(id);
    return res.json({ assignment: enrichAssignment(updated) });
  })
);

router.patch(
  '/:id/toggle',
  validateIdParam('id', 'assignment'),
  asyncHandler(async (req, res) => {
    const id = req.parsedIds.id;
    const db = await getDb();
    const existing = await db
      .prepare('SELECT * FROM assignments WHERE id = ? AND user_id = ?')
      .get(id, req.user.id);

    if (!existing) {
      return res.status(404).json({ error: 'Assignment not found.' });
    }

    const newStatus = existing.status === 'completed' ? 'pending' : 'completed';
    const completedAt = newStatus === 'completed' ? new Date().toISOString() : null;

    await db
      .prepare(
        `UPDATE assignments SET status = ?, completed_at = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`
      )
      .run(newStatus, completedAt, id, req.user.id);

    const updated = await db.prepare('SELECT * FROM assignments WHERE id = ?').get(id);
    return res.json({ assignment: enrichAssignment(updated) });
  })
);

router.delete(
  '/:id',
  validateIdParam('id', 'assignment'),
  asyncHandler(async (req, res) => {
    const id = req.parsedIds.id;
    const db = await getDb();
    const result = await db
      .prepare('DELETE FROM assignments WHERE id = ? AND user_id = ?')
      .run(id, req.user.id);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Assignment not found.' });
    }
    return res.json({ deleted: true, id });
  })
);

export default router;
