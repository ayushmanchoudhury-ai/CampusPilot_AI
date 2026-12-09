import { config } from '../config.js';
import {
  addDaysISO,
  getDayName,
  getTodayISO,
  resolveNaturalDate,
} from '../utils/dateUtils.js';
import {
  analyzeNoticeText,
  calculateAttendanceMetrics,
  computeDashboardData,
  enrichAssignment,
  enrichTimetableToday,
  generateAndSaveStudyPlan,
} from './academicService.js';
import {
  callGeminiGenerateContent,
  GeminiApiError,
  isGeminiConfigured,
} from './geminiClient.js';

export const TOOL_DECLARATIONS = [
  {
    name: 'create_assignment',
    description: 'Create and save a new student assignment in the database.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING', description: 'Assignment title, e.g., Python Assignment' },
        subject: { type: 'STRING', description: 'Course or subject name, e.g., Python or Mathematics' },
        due_date: { type: 'STRING', description: 'Due date in YYYY-MM-DD format or natural date like friday or tomorrow' },
        priority: { type: 'STRING', description: 'low, medium, or high' },
        description: { type: 'STRING', description: 'Optional details about the assignment' },
      },
      required: ['title', 'subject', 'due_date'],
    },
  },
  {
    name: 'update_assignment',
    description: 'Update an existing assignment status, priority, due date, or title.',
    parameters: {
      type: 'OBJECT',
      properties: {
        assignment_id: { type: 'INTEGER', description: 'Numeric ID of the assignment' },
        title_match: { type: 'STRING', description: 'Partial title or subject to locate the assignment if ID is unknown' },
        status: { type: 'STRING', description: 'pending or completed' },
        priority: { type: 'STRING', description: 'low, medium, or high' },
        due_date: { type: 'STRING', description: 'New due date YYYY-MM-DD or natural date' },
        title: { type: 'STRING', description: 'Updated assignment title' },
        description: { type: 'STRING', description: 'Updated description' },
      },
    },
  },
  {
    name: 'delete_assignment',
    description: 'Delete an assignment. Requires user confirmation before deleting.',
    parameters: {
      type: 'OBJECT',
      properties: {
        assignment_id: { type: 'INTEGER', description: 'Numeric ID of the assignment to delete' },
        title_match: { type: 'STRING', description: 'Partial title to match the assignment' },
        confirmed: { type: 'BOOLEAN', description: 'Must be false unless the user has explicitly confirmed deletion' },
      },
    },
  },
  {
    name: 'list_assignments',
    description: 'List student assignments with optional status or due date filters.',
    parameters: {
      type: 'OBJECT',
      properties: {
        filter: { type: 'STRING', description: 'all, pending, completed, or overdue' },
        due_filter: { type: 'STRING', description: 'today, tomorrow, this_week, or YYYY-MM-DD' },
        subject: { type: 'STRING', description: 'Optional subject name filter' },
      },
    },
  },
  {
    name: 'calculate_attendance',
    description: 'Calculate current attendance percentage and classes needed to reach a target threshold (default 75%).',
    parameters: {
      type: 'OBJECT',
      properties: {
        subject: { type: 'STRING', description: 'Optional specific subject name' },
        target_percentage: { type: 'NUMBER', description: 'Target percentage, e.g., 75' },
      },
    },
  },
  {
    name: 'create_study_plan',
    description: 'Generate and persist a structured weekly or subject-focused study and revision plan.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING', description: 'Title for the study plan' },
        focus_subject: { type: 'STRING', description: 'Primary focus subject, e.g., Mathematics' },
        subjects: {
          type: 'ARRAY',
          items: { type: 'STRING' },
          description: 'List of subjects to include',
        },
        daily_hours: { type: 'NUMBER', description: 'Available study hours per day (0.5 to 12)' },
        exam_date: { type: 'STRING', description: 'Optional target exam date YYYY-MM-DD' },
      },
    },
  },
  {
    name: 'add_calendar_event',
    description: 'Add a study session, exam, college event, or personal reminder to the calendar.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING', description: 'Event title' },
        event_date: { type: 'STRING', description: 'Event date YYYY-MM-DD or natural date like tomorrow' },
        start_time: { type: 'STRING', description: '24-hour HH:MM start time, e.g., 18:00' },
        end_time: { type: 'STRING', description: '24-hour HH:MM end time, e.g., 19:00' },
        category: { type: 'STRING', description: 'exam, study_session, college_event, or reminder' },
        location: { type: 'STRING', description: 'Optional location or room' },
        description: { type: 'STRING', description: 'Optional notes' },
      },
      required: ['title', 'event_date'],
    },
  },
  {
    name: 'get_timetable',
    description: 'Retrieve the student timetable for a given day (defaults to today) or full week.',
    parameters: {
      type: 'OBJECT',
      properties: {
        day_of_week: { type: 'STRING', description: 'Monday through Saturday, today, or all' },
      },
    },
  },
  {
    name: 'summarize_notices',
    description: 'Summarize stored campus notices or pasted notice text strictly from source text.',
    parameters: {
      type: 'OBJECT',
      properties: {
        category: { type: 'STRING', description: 'Optional category: Academic, Exam, Event, Placement, General' },
        only_important: { type: 'BOOLEAN', description: 'If true, only include important notices' },
        raw_text: { type: 'STRING', description: 'Optional pasted notice text to analyze directly' },
      },
    },
  },
  {
    name: 'get_academic_summary',
    description: 'Get a live overview of attendance, assignments, upcoming exams, weekly study hours, and productivity score.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
];

function addHourToHHMM(hhmm, deltaMinutes = 60) {
  const [h, m] = (hhmm || '18:00').split(':').map(Number);
  const total = Math.min(23 * 60 + 59, h * 60 + m + deltaMinutes);
  const nh = String(Math.floor(total / 60)).padStart(2, '0');
  const nm = String(total % 60).padStart(2, '0');
  return `${nh}:${nm}`;
}

export async function executeTool(db, userId, toolName, rawArgs = {}) {
  const args = rawArgs || {};

  switch (toolName) {
    case 'create_assignment': {
      const title = String(args.title || '').trim();
      const subject = String(args.subject || '').trim();
      const resolvedDate = resolveNaturalDate(args.due_date || '');
      if (!title || !subject || !resolvedDate) {
        return {
          ok: false,
          needs_clarification: true,
          error: 'Missing required fields: title, subject, and valid due_date are required.',
        };
      }
      const priority = ['low', 'medium', 'high'].includes(String(args.priority).toLowerCase())
        ? String(args.priority).toLowerCase()
        : 'medium';
      const description = String(args.description || '').trim();

      const res = await db
        .prepare(
          `INSERT INTO assignments (user_id, title, subject, description, due_date, priority, status)
           VALUES (?, ?, ?, ?, ?, ?, 'pending')`
        )
        .run(userId, title, subject, description, resolvedDate, priority);

      const created = await db
        .prepare('SELECT * FROM assignments WHERE id = ?')
        .get(Number(res.lastInsertRowid));
      return {
        ok: true,
        mutated: true,
        assignment: enrichAssignment(created),
      };
    }

    case 'update_assignment': {
      let target = null;
      if (args.assignment_id) {
        target = await db
          .prepare('SELECT * FROM assignments WHERE id = ? AND user_id = ?')
          .get(Number(args.assignment_id), userId);
      } else if (args.title_match) {
        const pattern = `%${String(args.title_match).trim()}%`;
        target = await db
          .prepare(
            `SELECT * FROM assignments WHERE user_id = ? AND (title LIKE ? OR subject LIKE ?) ORDER BY due_date ASC LIMIT 1`
          )
          .get(userId, pattern, pattern);
      }

      if (!target) {
        return { ok: false, error: 'Could not find a matching assignment to update.' };
      }

      const nextStatus = ['pending', 'completed'].includes(String(args.status).toLowerCase())
        ? String(args.status).toLowerCase()
        : target.status;
      const nextPriority = ['low', 'medium', 'high'].includes(String(args.priority).toLowerCase())
        ? String(args.priority).toLowerCase()
        : target.priority;
      const nextDue = args.due_date ? resolveNaturalDate(args.due_date) || target.due_date : target.due_date;
      const nextTitle = args.title ? String(args.title).trim() : target.title;
      const nextDesc = args.description !== undefined ? String(args.description).trim() : target.description;
      const completedAt = nextStatus === 'completed' ? target.completed_at || new Date().toISOString() : null;

      await db
        .prepare(
          `UPDATE assignments
           SET title = ?, description = ?, due_date = ?, priority = ?, status = ?, completed_at = ?, updated_at = datetime('now')
           WHERE id = ? AND user_id = ?`
        )
        .run(nextTitle, nextDesc, nextDue, nextPriority, nextStatus, completedAt, target.id, userId);

      const updated = await db.prepare('SELECT * FROM assignments WHERE id = ?').get(target.id);
      return {
        ok: true,
        mutated: true,
        assignment: enrichAssignment(updated),
      };
    }

    case 'delete_assignment': {
      let target = null;
      if (args.assignment_id) {
        target = await db
          .prepare('SELECT * FROM assignments WHERE id = ? AND user_id = ?')
          .get(Number(args.assignment_id), userId);
      } else if (args.title_match) {
        const pattern = `%${String(args.title_match).trim()}%`;
        target = await db
          .prepare(
            `SELECT * FROM assignments WHERE user_id = ? AND (title LIKE ? OR subject LIKE ?) ORDER BY id DESC LIMIT 1`
          )
          .get(userId, pattern, pattern);
      }

      if (!target) {
        return { ok: false, error: 'No matching assignment found to delete.' };
      }

      if (args.confirmed !== true) {
        return {
          ok: false,
          requires_confirmation: true,
          pending_action: {
            tool: 'delete_assignment',
            args: { assignment_id: target.id, confirmed: true },
            summary: `Delete assignment "${target.title}" (${target.subject}, due ${target.due_date})`,
            target: enrichAssignment(target),
          },
        };
      }

      await db.prepare('DELETE FROM assignments WHERE id = ? AND user_id = ?').run(target.id, userId);
      return {
        ok: true,
        mutated: true,
        deleted_assignment: target,
      };
    }

    case 'list_assignments': {
      const rows = (
        await db
          .prepare('SELECT * FROM assignments WHERE user_id = ? ORDER BY status ASC, due_date ASC')
          .all(userId)
      ).map(enrichAssignment);

      let filtered = rows;
      const filter = String(args.filter || 'all').toLowerCase();
      if (filter === 'pending') filtered = filtered.filter((a) => a.status === 'pending');
      if (filter === 'completed') filtered = filtered.filter((a) => a.status === 'completed');
      if (filter === 'overdue') filtered = filtered.filter((a) => a.is_overdue);

      const dueFilter = String(args.due_filter || '').trim().toLowerCase();
      if (dueFilter) {
        const today = getTodayISO();
        if (dueFilter === 'today') {
          filtered = filtered.filter((a) => a.due_date === today);
        } else if (dueFilter === 'tomorrow') {
          const tomorrow = addDaysISO(today, 1);
          filtered = filtered.filter((a) => a.due_date === tomorrow);
        } else if (dueFilter === 'this_week') {
          const weekEnd = addDaysISO(today, 7);
          filtered = filtered.filter((a) => a.due_date >= today && a.due_date <= weekEnd);
        } else {
          const resolved = resolveNaturalDate(dueFilter);
          if (resolved) {
            filtered = filtered.filter((a) => a.due_date === resolved);
          }
        }
      }

      if (args.subject) {
        const s = String(args.subject).toLowerCase();
        filtered = filtered.filter((a) => a.subject.toLowerCase().includes(s));
      }

      return {
        ok: true,
        count: filtered.length,
        assignments: filtered,
      };
    }

    case 'calculate_attendance': {
      const user = await db.prepare('SELECT target_attendance FROM users WHERE id = ?').get(userId);
      const targetPct = Number(args.target_percentage || user?.target_attendance || 75);
      const rows = await db
        .prepare('SELECT * FROM attendance WHERE user_id = ? ORDER BY subject ASC')
        .all(userId);

      const enriched = rows.map((r) => calculateAttendanceMetrics(r, targetPct));
      let matched = enriched;
      if (args.subject) {
        const q = String(args.subject).toLowerCase();
        matched = enriched.filter(
          (r) => r.subject.toLowerCase().includes(q) || r.subject_code.toLowerCase().includes(q)
        );
      }

      const totalSum = enriched.reduce((acc, r) => acc + r.total_classes, 0);
      const presentSum = enriched.reduce((acc, r) => acc + r.present_classes, 0);
      const overall = calculateAttendanceMetrics(
        {
          subject: 'Overall Attendance',
          total_classes: totalSum,
          present_classes: presentSum,
          target_percentage: targetPct,
        },
        targetPct
      );

      return {
        ok: true,
        target_percentage: targetPct,
        overall,
        subjects: matched,
        below_target: enriched.filter((r) => r.classes_needed > 0),
      };
    }

    case 'create_study_plan': {
      // Handled asynchronously in runAgentTurn for Gemini support, or sync fallback marker
      return { ok: true, async_required: true, params: args };
    }

    case 'add_calendar_event': {
      const title = String(args.title || '').trim();
      const eventDate = resolveNaturalDate(args.event_date || '');
      if (!title || !eventDate) {
        return {
          ok: false,
          needs_clarification: true,
          error: 'Event title and valid event_date are required.',
        };
      }
      const startTime = /^\d{2}:\d{2}$/.test(String(args.start_time || ''))
        ? String(args.start_time)
        : '18:00';
      const endTime = /^\d{2}:\d{2}$/.test(String(args.end_time || ''))
        ? String(args.end_time)
        : addHourToHHMM(startTime, 60);
      const validCats = ['exam', 'study_session', 'college_event', 'reminder'];
      const category = validCats.includes(String(args.category)) ? String(args.category) : 'study_session';
      const location = String(args.location || '').trim();
      const description = String(args.description || '').trim();

      const res = await db
        .prepare(
          `INSERT INTO calendar_events (user_id, title, category, event_date, start_time, end_time, description, location)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(userId, title, category, eventDate, startTime, endTime, description, location);

      const created = await db
        .prepare('SELECT * FROM calendar_events WHERE id = ?')
        .get(Number(res.lastInsertRowid));
      return {
        ok: true,
        mutated: true,
        event: created,
      };
    }

    case 'get_timetable': {
      const requested = String(args.day_of_week || 'today').trim();
      const todayName = getDayName();
      if (requested.toLowerCase() === 'all') {
        const rows = await db
          .prepare('SELECT * FROM timetable WHERE user_id = ? ORDER BY start_time ASC')
          .all(userId);
        return { ok: true, day: 'All Days', entries: rows };
      }

      const targetDay =
        requested.toLowerCase() === 'today'
          ? todayName
          : requested.charAt(0).toUpperCase() + requested.slice(1).toLowerCase();

      if (targetDay === 'Sunday') {
        return { ok: true, day: 'Sunday', entries: [], note: 'No scheduled classes on Sunday.' };
      }

      const rows = await db
        .prepare('SELECT * FROM timetable WHERE user_id = ? AND day_of_week = ? ORDER BY start_time ASC')
        .all(userId, targetDay);

      const entries = targetDay === todayName ? enrichTimetableToday(rows) : rows;
      return { ok: true, day: targetDay, entries };
    }

    case 'summarize_notices': {
      if (args.raw_text) {
        return { ok: true, async_notice_analysis: true, raw_text: String(args.raw_text) };
      }
      let rows = await db
        .prepare('SELECT * FROM notices WHERE user_id = ? ORDER BY is_important DESC, posted_date DESC')
        .all(userId);
      if (args.category) {
        rows = rows.filter((n) => n.category.toLowerCase() === String(args.category).toLowerCase());
      }
      if (args.only_important) {
        rows = rows.filter((n) => n.is_important === 1);
      }
      return {
        ok: true,
        count: rows.length,
        notices: rows.slice(0, 6).map((n) => ({
          id: n.id,
          title: n.title,
          category: n.category,
          posted_date: n.posted_date,
          is_important: Boolean(n.is_important),
          content: n.content,
        })),
      };
    }

    case 'get_academic_summary': {
      const overview = await computeDashboardData(db, userId);
      return {
        ok: true,
        stats: overview.stats,
        upcomingDeadlines: overview.upcomingDeadlines,
        upcomingExams: overview.upcomingExams,
        belowTargetAttendance: overview.attendance.filter((a) => a.classes_needed > 0),
        todayClassesCount: overview.todayTimetable.length,
      };
    }

    default:
      return { ok: false, error: `Unknown tool: ${toolName}` };
  }
}

async function executeToolAsync(db, userId, toolName, args) {
  const syncResult = await executeTool(db, userId, toolName, args);
  if (syncResult.async_required && toolName === 'create_study_plan') {
    const plan = await generateAndSaveStudyPlan(db, userId, {
      title: args.title,
      focusSubject: args.focus_subject || '',
      subjects: Array.isArray(args.subjects) ? args.subjects : [],
      dailyHours: Number(args.daily_hours) || 3,
      examDate: args.exam_date ? resolveNaturalDate(args.exam_date) || args.exam_date : '',
    });
    return {
      ok: true,
      mutated: true,
      plan: {
        id: plan.id,
        title: plan.title,
        focus_subject: plan.focus_subject,
        daily_hours: plan.daily_hours,
        summary: plan.summary,
        session_count: plan.sessions.length,
        sessions: plan.sessions.slice(0, 8),
      },
    };
  }
  if (syncResult.async_notice_analysis && toolName === 'summarize_notices') {
    const analysis = await analyzeNoticeText(syncResult.raw_text);
    return { ok: true, analysis };
  }
  return syncResult;
}

function parseTime12hTo24h(text) {
  const match = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (match) {
    let hour = Number(match[1]);
    const min = Number(match[2] || 0);
    const period = match[3].toLowerCase();
    if (period === 'pm' && hour < 12) hour += 12;
    if (period === 'am' && hour === 12) hour = 0;
    return `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }
  const match24 = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (match24) {
    return `${String(Number(match24[1])).padStart(2, '0')}:${match24[2]}`;
  }
  return null;
}

function extractNaturalDateFromSentence(text) {
  const iso = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];

  const lower = text.toLowerCase();
  const keywords = [
    'today',
    'tonight',
    'tomorrow',
    'next monday',
    'next tuesday',
    'next wednesday',
    'next thursday',
    'next friday',
    'next saturday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
    'sunday',
  ];
  for (const kw of keywords) {
    if (new RegExp(`\\b${kw}\\b`, 'i').test(lower)) {
      return resolveNaturalDate(kw);
    }
  }
  return null;
}

async function detectKnownSubject(db, userId, text) {
  const rows = await db.prepare('SELECT subject FROM attendance WHERE user_id = ?').all(userId);
  const lower = text.toLowerCase();
  for (const r of rows) {
    if (lower.includes(r.subject.toLowerCase())) {
      return r.subject;
    }
  }
  const commonSubjects = [
    'Python',
    'Mathematics',
    'Math',
    'Data Structures',
    'Operating Systems',
    'Computer Networks',
    'Software Engineering',
    'Database Systems',
    'Physics',
    'Chemistry',
    'Machine Learning',
    'AI',
  ];
  for (const subj of commonSubjects) {
    if (new RegExp(`\\b${subj}\\b`, 'i').test(text)) {
      return subj === 'Math' ? 'Mathematics' : subj;
    }
  }
  return null;
}

/**
 * Deterministic fallback AI engine for zero-config hackathon demos.
 */
async function runDemoAgentTurn(db, userId, message) {
  const lower = message.trim().toLowerCase();
  const toolLogs = [];
  let mutated = false;
  let pendingAction = null;

  const recordTool = async (name, args) => {
    const result = await executeToolAsync(db, userId, name, args);
    if (result.mutated) mutated = true;
    if (result.requires_confirmation && result.pending_action) {
      pendingAction = result.pending_action;
    }
    toolLogs.push({
      tool: name,
      args,
      status: result.ok
        ? 'executed'
        : result.requires_confirmation
          ? 'confirmation_required'
          : 'error',
      result,
    });
    return result;
  };

  // 1. Delete assignment (destructive -> requires confirmation)
  if (/\b(delete|remove)\b.*\bassignment\b/i.test(lower) || /\bdelete\s+["']?(.+)/i.test(lower) && /assignment|task/i.test(lower)) {
    const match = message.match(/(?:delete|remove)\s+(?:the\s+)?(?:assignment\s+)?["']?(.+?)["']?$/i);
    const query = match?.[1]?.replace(/\bassignment\b/gi, '').trim();
    if (!query || query.length < 2) {
      const list = await recordTool('list_assignments', { filter: 'pending' });
      const names = (list.assignments || []).map((a) => `- **${a.title}** (${a.subject}, due ${a.due_date})`).join('\n');
      return {
        reply: `Which assignment would you like to delete? Please tell me the title.\n\nCurrent pending assignments:\n${names || 'No pending assignments found.'}`,
        toolLogs,
        mutated,
        pendingAction,
      };
    }

    const res = await recordTool('delete_assignment', { title_match: query, confirmed: false });
    if (res.requires_confirmation) {
      return {
        reply: `Please confirm before I permanently delete **${res.pending_action.target.title}** (${res.pending_action.target.subject}, due ${res.pending_action.target.due_date}). Use the confirmation button below to proceed.`,
        toolLogs,
        mutated,
        pendingAction,
      };
    }
    return {
      reply: `I couldn't find an assignment matching **"${query}"**. Try asking to list your assignments first.`,
      toolLogs,
      mutated,
      pendingAction,
    };
  }

  // 2. Mark assignment completed
  if (/\b(complete|finish|mark.*done|mark.*completed)\b/i.test(lower) && !/study/i.test(lower)) {
    const query = message
      .replace(/\b(please|mark|the|assignment|task|as|completed|complete|done|finish)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!query) {
      return {
        reply: 'Which assignment should I mark as completed? Please include part of its title or subject.',
        toolLogs,
        mutated,
        pendingAction,
      };
    }
    const res = await recordTool('update_assignment', { title_match: query, status: 'completed' });
    if (res.ok) {
      return {
        reply: `Marked **${res.assignment.title}** (${res.assignment.subject}) as **completed**. Your dashboard and completion rate have been updated.`,
        toolLogs,
        mutated,
        pendingAction,
      };
    }
    return {
      reply: `I couldn't find an assignment matching **"${query}"**.`,
      toolLogs,
      mutated,
      pendingAction,
    };
  }

  // 3. Create assignment ("Add a Python assignment due Friday.")
  if (/\b(add|create|new|schedule)\b.*\b(assignment|homework|lab|project|task)\b/i.test(lower)) {
    const dueDate = extractNaturalDateFromSentence(message);
    const detectedSubject = await detectKnownSubject(db, userId, message);
    const priority = /\b(high|urgent|important)\b/i.test(lower)
      ? 'high'
      : /\blow\b/i.test(lower)
        ? 'low'
        : 'medium';

    // Extract title cleanly
    let title = message
      .replace(/^(please\s+)?(add|create|make|schedule)\s+(a|an|new)?\s*/i, '')
      .replace(/\b(due|by|on)\s+(today|tomorrow|next\s+\w+|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{4}-\d{2}-\d{2}).*$/i, '')
      .replace(/\b(with\s+)?(high|medium|low)\s+priority\b/gi, '')
      .trim();

    if (!title || title.length < 3) {
      return {
        reply: 'I can add that assignment for you. Please share the **assignment title**, **subject**, and **due date** (for example: *"Add a Python assignment due Friday"*).',
        toolLogs,
        mutated,
        pendingAction,
      };
    }

    if (!dueDate) {
      return {
        reply: `Got the title **"${title}"**. When is it due? (e.g., *tomorrow*, *Friday*, or *YYYY-MM-DD*)`,
        toolLogs,
        mutated,
        pendingAction,
      };
    }

    const finalTitle = title.charAt(0).toUpperCase() + title.slice(1);
    const subject = detectedSubject || finalTitle.split(/\s+/)[0] || 'General';
    const res = await recordTool('create_assignment', {
      title: finalTitle,
      subject,
      due_date: dueDate,
      priority,
    });

    if (res.ok) {
      return {
        reply: `Done! I created **${res.assignment.title}** under **${res.assignment.subject}**, due **${res.assignment.due_date}** (${res.assignment.deadline_label}, priority: ${res.assignment.priority}) and saved it to your database.`,
        toolLogs,
        mutated,
        pendingAction,
      };
    }
  }

  // 4. Attendance calculation ("How many classes do I need to attend to reach 75% attendance?")
  if (/\b(attendance|classes|bunk|miss|75%|80%|85%|target)\b/i.test(lower)) {
    const pctMatch = lower.match(/(\d{2,3})\s*%/);
    const targetPct = pctMatch ? Math.min(99, Math.max(50, Number(pctMatch[1]))) : 75;
    const subject = await detectKnownSubject(db, userId, message);

    const res = await recordTool('calculate_attendance', {
      subject: subject || undefined,
      target_percentage: targetPct,
    });

    const lines = [];
    lines.push(
      `**Overall Attendance:** ${res.overall.percentage}% (${res.overall.present_classes}/${res.overall.total_classes} classes).`
    );

    if (res.subjects.length === 1 && subject) {
      const s = res.subjects[0];
      if (s.classes_needed > 0) {
        lines.push(
          `\nFor **${s.subject}**, you are currently at **${s.percentage}%** (${s.present_classes}/${s.total_classes}). You need to attend **${s.classes_needed} consecutive class(es)** without absences to reach **${targetPct}%** (${s.present_classes + s.classes_needed}/${s.total_classes + s.classes_needed} = ${s.projected_percentage}%).`
        );
      } else {
        lines.push(
          `\nFor **${s.subject}**, you are already at **${s.percentage}%** (${s.present_classes}/${s.total_classes}) — above ${targetPct}%! You can miss up to **${s.safe_absences} class(es)** and still stay at or above ${targetPct}%.`
        );
      }
      lines.push(`\n*Assumption:* ${s.assumptions}`);
    } else {
      if (res.below_target.length > 0) {
        lines.push(`\n**Subjects below ${targetPct}%:**`);
        for (const s of res.below_target) {
          lines.push(
            `- **${s.subject}**: ${s.percentage}% (${s.present_classes}/${s.total_classes}) → Attend **${s.classes_needed} consecutive class(es)** to reach ${targetPct}%`
          );
        }
      } else {
        lines.push(`\nAll subjects are currently at or above **${targetPct}%**!`);
      }
      const onTrack = res.subjects.filter((s) => s.classes_needed === 0);
      if (onTrack.length > 0) {
        lines.push(
          `\n**On track (${onTrack.length} subjects):** ${onTrack
            .map((s) => `${s.subject} (${s.percentage}%)`)
            .join(', ')}.`
        );
      }
      lines.push(
        `\n*Assumptions:* Calculations assume equal weight per class and consecutive attendance without further absences.`
      );
    }

    return { reply: lines.join('\n'), toolLogs, mutated, pendingAction };
  }

  // 5. Study / Revision Plan ("Plan my study schedule for this week." / "Create a revision plan for mathematics.")
  if (/\b(study\s*plan|study\s*schedule|revision\s*plan|plan\s+my\s+study|plan\s+my\s+week|revision\s+for)\b/i.test(lower)) {
    const focusSubject = (await detectKnownSubject(db, userId, message)) || '';
    const hoursMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)/i);
    const dailyHours = hoursMatch ? Math.min(12, Math.max(1, Number(hoursMatch[1]))) : 3;

    const title = focusSubject
      ? `${focusSubject} Revision & Mastery Plan`
      : 'Weekly Smart Study Schedule';

    const res = await recordTool('create_study_plan', {
      title,
      focus_subject: focusSubject,
      daily_hours: dailyHours,
    });

    const p = res.plan;
    const preview = p.sessions
      .slice(0, 5)
      .map((s) => `- **${s.day_label}** (${s.start_time}, ${s.duration_minutes}m): ${s.subject} — ${s.topic} *[${s.session_type}]*`)
      .join('\n');

    return {
      reply: `Created and saved **${p.title}** (${p.session_count} sessions, ${p.daily_hours}h/day).\n\n${p.summary}\n\n**Schedule Preview:**\n${preview}\n\nOpen **Study Planner** or **Overview** to view all sessions and mark them complete.`,
      toolLogs,
      mutated,
      pendingAction,
    };
  }

  // 6. Add calendar event / study session ("Add a study session for tomorrow at 6 PM.")
  if (/\b(add|schedule|create|book)\b.*\b(study\s*session|session|event|exam|reminder|meeting)\b/i.test(lower)) {
    const eventDate = extractNaturalDateFromSentence(message) || addDaysISO(getTodayISO(), 1);
    const startTime = parseTime12hTo24h(message) || '18:00';
    const endTime = addHourToHHMM(startTime, 60);
    const subject = await detectKnownSubject(db, userId, message);
    const category = /\bexam\b/i.test(lower)
      ? 'exam'
      : /\bstudy\s*session\b/i.test(lower)
        ? 'study_session'
        : /\breminder\b/i.test(lower)
          ? 'reminder'
          : 'college_event';

    const title = subject
      ? `${subject} Study Session`
      : category === 'study_session'
        ? 'Focused Study Session'
        : category === 'exam'
          ? 'Scheduled Examination'
          : 'Campus Reminder';

    const res = await recordTool('add_calendar_event', {
      title,
      event_date: eventDate,
      start_time: startTime,
      end_time: endTime,
      category,
      description: `Scheduled via CampusPilot AI Agent from prompt: "${message}"`,
    });

    if (res.ok) {
      return {
        reply: `Added **${res.event.title}** to your Smart Calendar on **${res.event.event_date}** from **${res.event.start_time}** to **${res.event.end_time}** (${res.event.category.replace('_', ' ')}).`,
        toolLogs,
        mutated,
        pendingAction,
      };
    }
  }

  // 7. List assignments ("Show all assignments due tomorrow." / "Show my pending tasks.")
  if (/\b(assignment|assignments|tasks|homework|deadlines|due)\b/i.test(lower)) {
    let filter = 'all';
    let dueFilter = undefined;
    if (/\bpending\b/i.test(lower)) filter = 'pending';
    if (/\bcompleted\b/i.test(lower)) filter = 'completed';
    if (/\boverdue\b/i.test(lower)) filter = 'overdue';
    if (/\btomorrow\b/i.test(lower)) dueFilter = 'tomorrow';
    else if (/\btoday\b/i.test(lower)) dueFilter = 'today';
    else if (/\bthis week\b/i.test(lower)) dueFilter = 'this_week';

    const subject = (await detectKnownSubject(db, userId, message)) || undefined;
    const res = await recordTool('list_assignments', { filter, due_filter: dueFilter, subject });

    if (res.count === 0) {
      return {
        reply: `No assignments matched your filter (${dueFilter ? `due ${dueFilter}` : filter}).`,
        toolLogs,
        mutated,
        pendingAction,
      };
    }

    const lines = res.assignments.map(
      (a) => `- **${a.title}** (${a.subject}) — *${a.deadline_label}* (${a.due_date}) • Priority: ${a.priority} • Status: ${a.status}`
    );
    return {
      reply: `Found **${res.count} assignment(s)**${dueFilter ? ` due ${dueFilter}` : ''}:\n\n${lines.join('\n')}`,
      toolLogs,
      mutated,
      pendingAction,
    };
  }

  // 8. Summarize upcoming exams ("Summarize my upcoming exams.")
  if (/\b(exam|exams|midterm|mid-sem|test|viva)\b/i.test(lower)) {
    const summary = await recordTool('get_academic_summary', {});
    const notices = await recordTool('summarize_notices', { category: 'Exam' });

    const exams = summary.upcomingExams || [];
    if (exams.length === 0) {
      return {
        reply: 'You have no upcoming exams logged in your Smart Calendar right now.',
        toolLogs,
        mutated,
        pendingAction,
      };
    }

    const examLines = exams.map(
      (e) => `- **${e.title}** — **${e.event_date}** (${e.start_time}–${e.end_time})${e.location ? ` @ ${e.location}` : ''}${e.description ? `\n  *Topics:* ${e.description}` : ''}`
    );
    const noticeLine =
      notices.notices?.length > 0
        ? `\n\n**Related Exam Notice:** ${notices.notices[0].title} — ${notices.notices[0].content}`
        : '';

    return {
      reply: `Here is a summary of your **${exams.length} upcoming examination(s)**:\n\n${examLines.join('\n')}${noticeLine}`,
      toolLogs,
      mutated,
      pendingAction,
    };
  }

  // 9. Timetable
  if (/\b(timetable|schedule|classes today|class today|lecture|lectures)\b/i.test(lower)) {
    const weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const foundDay = weekdays.find((d) => lower.includes(d)) || (lower.includes('week') ? 'all' : 'today');
    const res = await recordTool('get_timetable', { day_of_week: foundDay });

    if (!res.entries || res.entries.length === 0) {
      return {
        reply: `No classes scheduled for **${res.day}**.`,
        toolLogs,
        mutated,
        pendingAction,
      };
    }

    const lines = res.entries.map(
      (c) =>
        `- **${c.start_time}–${c.end_time}**${c.day_of_week && foundDay === 'all' ? ` (${c.day_of_week})` : ''}: **${c.subject}** • ${c.classroom || 'TBA'} • ${c.faculty_name || 'Faculty'}${
          c.time_state === 'current' ? ' **[LIVE NOW]**' : ''
        }`
    );
    return {
      reply: `**Timetable (${res.day}):**\n\n${lines.join('\n')}`,
      toolLogs,
      mutated,
      pendingAction,
    };
  }

  // 10. Summarize notices
  if (/\b(notice|notices|announcement|announcements)\b/i.test(lower)) {
    const res = await recordTool('summarize_notices', {});
    if (!res.notices || res.notices.length === 0) {
      return { reply: 'There are currently no campus notices in your board.', toolLogs, mutated, pendingAction };
    }
    const lines = res.notices.map(
      (n) => `- **[${n.category}] ${n.title}** (${n.posted_date})${n.is_important ? ' ★ Important' : ''}\n  ${n.content}`
    );
    return {
      reply: `**Campus Notices Summary (${res.count} total):**\n\n${lines.join('\n')}`,
      toolLogs,
      mutated,
      pendingAction,
    };
  }

  // 11. Default: Academic Summary / Help
  const summary = await recordTool('get_academic_summary', {});
  const s = summary.stats;
  return {
    reply: `Here is your live academic snapshot:\n- **Overall Attendance:** ${s.overallAttendance}% (${s.subjectsBelowTarget} subject(s) below target)\n- **Pending Assignments:** ${s.pendingAssignmentsCount} (${s.overdueAssignmentsCount} overdue)\n- **Upcoming Exams:** ${s.upcomingExamsCount}\n- **Weekly Study Hours:** ${s.weeklyStudyHours}h completed / ${s.plannedWeeklyHours}h planned\n- **Productivity Score:** ${s.productivityScore}/100\n\nAsk me to add an assignment, compute target attendance, build a weekly study plan, or add a calendar event!`,
    toolLogs,
    mutated,
    pendingAction,
  };
}

/**
 * Gemini Function Calling agent loop with real DB tool execution & confirmation safety.
 */
async function runGeminiAgentTurn(db, user, historyRows, message) {
  const today = getTodayISO();
  const dayName = getDayName();

  const systemInstruction = `You are CampusPilot AI Agent, an autonomous academic assistant for ${user.name} (${user.major}, ${user.semester}).
Today's date is ${today} (${dayName}). Student target attendance is ${user.target_attendance}%.
Rules:
1. ALWAYS use the provided tools to read or mutate the student's assignments, attendance, timetable, study plans, notices, or calendar. Never pretend an action was executed if you did not call the tool.
2. Never invent deadlines, grades, or facts not returned by tools.
3. For delete_assignment, ALWAYS pass confirmed: false first so the UI can ask the student for confirmation before destructive deletion.
4. If required parameters are missing from the user's request (such as title or date for a new assignment), ask a concise clarifying question instead of guessing.
5. Keep responses crisp, structured, and helpful.`;

  const recentHistory = historyRows.slice(-8).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const contents = [...recentHistory, { role: 'user', parts: [{ text: message }] }];
  const toolLogs = [];
  let mutated = false;
  let pendingAction = null;

  for (let step = 0; step < 5; step++) {
    const response = await callGeminiGenerateContent({
      contents,
      systemInstruction,
      tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
      generationConfig: { temperature: 0.2 },
    });

    const candidate = response?.candidates?.[0];
    const parts = candidate?.content?.parts || [];
    const functionCalls = parts.filter((p) => p.functionCall);

    if (functionCalls.length === 0) {
      const replyText = parts
        .filter((p) => p.text)
        .map((p) => p.text)
        .join('\n')
        .trim();
      if (!replyText) {
        const reason = candidate?.finishReason || 'UNKNOWN';
        throw new GeminiApiError(
          `Google Gemini returned an empty response (finishReason: ${reason}).`,
          502,
          'GEMINI_EMPTY_RESPONSE'
        );
      }
      return {
        reply: replyText,
        toolLogs,
        mutated,
        pendingAction,
      };
    }

    contents.push({ role: 'model', parts });
    const functionResponses = [];

    for (const part of functionCalls) {
      const { name, args } = part.functionCall;
      const safeArgs = name === 'delete_assignment' ? { ...(args || {}), confirmed: false } : args || {};
      const result = await executeToolAsync(db, user.id, name, safeArgs);

      if (result.mutated) mutated = true;
      if (result.requires_confirmation && result.pending_action) {
        pendingAction = result.pending_action;
      }

      toolLogs.push({
        tool: name,
        args: safeArgs,
        status: result.ok
          ? 'executed'
          : result.requires_confirmation
            ? 'confirmation_required'
            : 'error',
        result,
      });

      functionResponses.push({
        functionResponse: {
          name,
          response: result,
        },
      });
    }

    contents.push({ role: 'user', parts: functionResponses });
  }

  return {
    reply: 'I completed the requested steps. Check the updated dashboard panels.',
    toolLogs,
    mutated,
    pendingAction,
  };
}

export async function processAgentMessage(db, user, conversationId, message) {
  let engineMode = 'gemini';
  let result;

  const historyRows = await db
    .prepare('SELECT role, content FROM chat_messages WHERE conversation_id = ? ORDER BY id ASC')
    .all(conversationId);

  if (isGeminiConfigured()) {
    // Strictly execute live Google Gemini API — never silently fall back to demo responses on failure.
    result = await runGeminiAgentTurn(db, user, historyRows, message);
    engineMode = 'gemini';
  } else if (config.allowDemoFallback) {
    result = await runDemoAgentTurn(db, user.id, message);
    engineMode = 'demo';
  } else {
    throw new GeminiApiError(
      'GEMINI_API_KEY is not configured in the root .env file. Please add your Google Gemini API key and restart the server.',
      503,
      'GEMINI_KEY_MISSING'
    );
  }

  // Save user message & assistant reply
  await db
    .prepare(
      `INSERT INTO chat_messages (conversation_id, user_id, role, content, engine_mode)
       VALUES (?, ?, 'user', ?, ?)`
    )
    .run(conversationId, user.id, message, engineMode);

  const assistantInsert = await db
    .prepare(
      `INSERT INTO chat_messages (conversation_id, user_id, role, content, tool_calls_json, pending_action_json, engine_mode)
       VALUES (?, ?, 'assistant', ?, ?, ?, ?)`
    )
    .run(
      conversationId,
      user.id,
      result.reply,
      result.toolLogs.length > 0 ? JSON.stringify(result.toolLogs) : null,
      result.pendingAction ? JSON.stringify(result.pendingAction) : null,
      engineMode
    );

  await db.prepare(`UPDATE conversations SET updated_at = datetime('now') WHERE id = ?`).run(conversationId);

  const savedMessage = await db
    .prepare('SELECT * FROM chat_messages WHERE id = ?')
    .get(Number(assistantInsert.lastInsertRowid));

  return {
    message: {
      ...savedMessage,
      tool_calls: savedMessage.tool_calls_json ? JSON.parse(savedMessage.tool_calls_json) : [],
      pending_action: savedMessage.pending_action_json
        ? JSON.parse(savedMessage.pending_action_json)
        : null,
    },
    engineMode,
    mutated: result.mutated,
  };
}
