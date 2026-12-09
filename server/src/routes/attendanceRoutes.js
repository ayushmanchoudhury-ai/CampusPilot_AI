import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { calculateAttendanceMetrics } from '../services/academicService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { validateIdParam } from '../utils/parsers.js';

const router = Router();
router.use(requireAuth);

const attendanceSchema = z
  .object({
    subject: z.string().trim().min(1, 'Subject is required').max(100),
    subject_code: z.string().trim().max(30).optional().default(''),
    total_classes: z.number().int().min(0).max(1000),
    present_classes: z.number().int().min(0).max(1000),
    target_percentage: z.number().min(1).max(100).optional().default(75),
  })
  .refine((data) => data.present_classes <= data.total_classes, {
    message: 'Present classes cannot exceed total classes.',
    path: ['present_classes'],
  });

const markSchema = z.object({
  status: z.enum(['present', 'absent']),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const rows = await db
      .prepare('SELECT * FROM attendance WHERE user_id = ? ORDER BY subject ASC')
      .all(req.user.id);
    const targetOverride = req.query.target ? Number(req.query.target) : null;
    const records = rows.map((r) => calculateAttendanceMetrics(r, targetOverride));

    const totalSum = records.reduce((s, r) => s + r.total_classes, 0);
    const presentSum = records.reduce((s, r) => s + r.present_classes, 0);
    const overall = calculateAttendanceMetrics(
      {
        subject: 'Overall Attendance',
        total_classes: totalSum,
        present_classes: presentSum,
        target_percentage: targetOverride || req.user.target_attendance || 75,
      },
      targetOverride
    );

    return res.json({ records, overall });
  })
);

router.post(
  '/',
  validateBody(attendanceSchema),
  asyncHandler(async (req, res) => {
    const { subject, subject_code, total_classes, present_classes, target_percentage } = req.validated;
    const db = await getDb();
    const result = await db
      .prepare(
        `INSERT INTO attendance (user_id, subject, subject_code, total_classes, present_classes, target_percentage)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(req.user.id, subject, subject_code, total_classes, present_classes, target_percentage);

    const created = await db
      .prepare('SELECT * FROM attendance WHERE id = ?')
      .get(Number(result.lastInsertRowid));
    return res.status(201).json({ record: calculateAttendanceMetrics(created) });
  })
);

router.put(
  '/:id',
  validateIdParam('id', 'attendance record'),
  validateBody(attendanceSchema),
  asyncHandler(async (req, res) => {
    const id = req.parsedIds.id;
    const db = await getDb();
    const existing = await db
      .prepare('SELECT * FROM attendance WHERE id = ? AND user_id = ?')
      .get(id, req.user.id);
    if (!existing) {
      return res.status(404).json({ error: 'Attendance record not found.' });
    }

    const { subject, subject_code, total_classes, present_classes, target_percentage } = req.validated;
    await db
      .prepare(
        `UPDATE attendance
         SET subject = ?, subject_code = ?, total_classes = ?, present_classes = ?, target_percentage = ?, updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`
      )
      .run(subject, subject_code, total_classes, present_classes, target_percentage, id, req.user.id);

    const updated = await db.prepare('SELECT * FROM attendance WHERE id = ?').get(id);
    return res.json({ record: calculateAttendanceMetrics(updated) });
  })
);

router.post(
  '/:id/mark',
  validateIdParam('id', 'attendance record'),
  validateBody(markSchema),
  asyncHandler(async (req, res) => {
    const id = req.parsedIds.id;
    const db = await getDb();
    const existing = await db
      .prepare('SELECT * FROM attendance WHERE id = ? AND user_id = ?')
      .get(id, req.user.id);
    if (!existing) {
      return res.status(404).json({ error: 'Attendance record not found.' });
    }

    const nextTotal = existing.total_classes + 1;
    const nextPresent =
      req.validated.status === 'present' ? existing.present_classes + 1 : existing.present_classes;

    await db
      .prepare(
        `UPDATE attendance SET total_classes = ?, present_classes = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`
      )
      .run(nextTotal, nextPresent, id, req.user.id);

    const updated = await db.prepare('SELECT * FROM attendance WHERE id = ?').get(id);
    return res.json({ record: calculateAttendanceMetrics(updated) });
  })
);

router.delete(
  '/:id',
  validateIdParam('id', 'attendance record'),
  asyncHandler(async (req, res) => {
    const id = req.parsedIds.id;
    const db = await getDb();
    const result = await db
      .prepare('DELETE FROM attendance WHERE id = ? AND user_id = ?')
      .run(id, req.user.id);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Attendance record not found.' });
    }
    return res.json({ deleted: true, id });
  })
);

export default router;
