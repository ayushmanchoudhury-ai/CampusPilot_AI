import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { enrichTimetableToday } from '../services/academicService.js';
import { getDayName } from '../utils/dateUtils.js';

const router = Router();
router.use(requireAuth);

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const timetableSchema = z
  .object({
    day_of_week: z.enum(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']),
    subject: z.string().trim().min(1, 'Subject is required').max(100),
    start_time: z.string().regex(/^\d{2}:\d{2}$/, 'Start time must be HH:MM'),
    end_time: z.string().regex(/^\d{2}:\d{2}$/, 'End time must be HH:MM'),
    classroom: z.string().trim().max(60).optional().default(''),
    faculty_name: z.string().trim().max(80).optional().default(''),
  })
  .refine((data) => data.end_time > data.start_time, {
    message: 'End time must be after start time.',
    path: ['end_time'],
  });

router.get('/', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM timetable WHERE user_id = ? ORDER BY start_time ASC')
    .all(req.user.id);

  const todayName = getDayName();
  const scheduleByDay = {};
  for (const day of DAYS) {
    const dayRows = rows.filter((r) => r.day_of_week === day);
    scheduleByDay[day] = day === todayName ? enrichTimetableToday(dayRows) : dayRows;
  }

  const todayClasses = scheduleByDay[todayName] || [];
  const currentClass = todayClasses.find((c) => c.time_state === 'current') || null;
  const nextClass = todayClasses.find((c) => c.time_state === 'upcoming') || null;

  return res.json({
    entries: rows,
    scheduleByDay,
    todayName,
    currentClass,
    nextClass,
  });
});

router.post('/', validateBody(timetableSchema), (req, res) => {
  const { day_of_week, subject, start_time, end_time, classroom, faculty_name } = req.validated;
  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO timetable (user_id, day_of_week, subject, start_time, end_time, classroom, faculty_name)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(req.user.id, day_of_week, subject, start_time, end_time, classroom, faculty_name);

  const created = db.prepare('SELECT * FROM timetable WHERE id = ?').get(Number(result.lastInsertRowid));
  return res.status(201).json({ entry: created });
});

router.put('/:id', validateBody(timetableSchema), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM timetable WHERE id = ? AND user_id = ?')
    .get(id, req.user.id);
  if (!existing) {
    return res.status(404).json({ error: 'Timetable entry not found.' });
  }

  const { day_of_week, subject, start_time, end_time, classroom, faculty_name } = req.validated;
  db.prepare(
    `UPDATE timetable
     SET day_of_week = ?, subject = ?, start_time = ?, end_time = ?, classroom = ?, faculty_name = ?, updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(day_of_week, subject, start_time, end_time, classroom, faculty_name, id, req.user.id);

  const updated = db.prepare('SELECT * FROM timetable WHERE id = ?').get(id);
  return res.json({ entry: updated });
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const result = db.prepare('DELETE FROM timetable WHERE id = ? AND user_id = ?').run(id, req.user.id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Timetable entry not found.' });
  }
  return res.json({ deleted: true, id });
});

export default router;
