import { Router } from 'express';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { computeDashboardData } from '../services/academicService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const data = await computeDashboardData(db, req.user.id);
    return res.json(data);
  })
);

router.get(
  '/search',
  asyncHandler(async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q) {
      return res.json({ assignments: [], notices: [], timetable: [], events: [] });
    }
    const like = `%${q}%`;
    const db = await getDb();
    const userId = req.user.id;

    const [assignments, notices, timetable, events] = await Promise.all([
      db
        .prepare(
          `SELECT id, title, subject, due_date, status, priority FROM assignments
           WHERE user_id = ? AND (title LIKE ? OR subject LIKE ? OR description LIKE ?)
           ORDER BY due_date ASC LIMIT 6`
        )
        .all(userId, like, like, like),
      db
        .prepare(
          `SELECT id, title, category, posted_date, is_important FROM notices
           WHERE user_id = ? AND (title LIKE ? OR content LIKE ? OR category LIKE ?)
           ORDER BY posted_date DESC LIMIT 6`
        )
        .all(userId, like, like, like),
      db
        .prepare(
          `SELECT id, day_of_week, subject, start_time, end_time, classroom, faculty_name FROM timetable
           WHERE user_id = ? AND (subject LIKE ? OR classroom LIKE ? OR faculty_name LIKE ?)
           ORDER BY day_of_week ASC, start_time ASC LIMIT 6`
        )
        .all(userId, like, like, like),
      db
        .prepare(
          `SELECT id, title, category, event_date, start_time, location FROM calendar_events
           WHERE user_id = ? AND (title LIKE ? OR description LIKE ? OR location LIKE ?)
           ORDER BY event_date ASC LIMIT 6`
        )
        .all(userId, like, like, like),
    ]);

    return res.json({ assignments, notices, timetable, events });
  })
);

export default router;
