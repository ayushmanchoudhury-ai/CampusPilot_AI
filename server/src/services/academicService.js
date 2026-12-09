import { config } from '../config.js';
import { addDaysISO, getDayName, getTodayISO, getWeekDatesMondayToSaturday } from '../utils/dateUtils.js';
import {
  callGeminiGenerateContent,
  GeminiApiError,
  isGeminiConfigured,
} from './geminiClient.js';

export function calculateAttendanceMetrics(record, overrideTarget = null) {
  const total = Number(record.total_classes) || 0;
  const present = Math.min(Number(record.present_classes) || 0, total);
  const absent = Math.max(0, total - present);
  const target = Number(overrideTarget ?? record.target_percentage ?? 75);
  const targetRatio = target / 100;

  const percentage = total > 0 ? Number(((present / total) * 100).toFixed(2)) : 100;

  let classesNeeded = 0;
  let safeAbsences = 0;

  if (total === 0) {
    classesNeeded = 0;
    safeAbsences = 0;
  } else if (percentage < target) {
    if (targetRatio >= 1) {
      classesNeeded = present < total ? -1 : 0; // Impossible if already absent once and target=100%
    } else {
      const numerator = targetRatio * total - present;
      const denominator = 1 - targetRatio;
      classesNeeded = Math.max(0, Math.ceil(numerator / denominator - 1e-9));
    }
  } else if (targetRatio > 0) {
    safeAbsences = Math.max(0, Math.floor(present / targetRatio - total + 1e-9));
  }

  const status =
    total === 0
      ? 'no_data'
      : percentage >= target
        ? 'on_track'
        : percentage >= target - 7
          ? 'at_risk'
          : 'critical';

  const projectedAfterNeeded =
    classesNeeded > 0
      ? Number((((present + classesNeeded) / (total + classesNeeded)) * 100).toFixed(2))
      : percentage;

  return {
    ...record,
    total_classes: total,
    present_classes: present,
    absent_classes: absent,
    target_percentage: target,
    percentage,
    status,
    classes_needed: classesNeeded,
    safe_absences: safeAbsences,
    projected_percentage: projectedAfterNeeded,
    assumptions: `Assumes ${target}% minimum threshold, equal weight per class, and ${
      classesNeeded > 0
        ? `attending the next ${classesNeeded} consecutive class(es) without absences.`
        : 'current attendance maintains equal class weight.'
    }`,
  };
}

export function enrichAssignment(row) {
  const today = getTodayISO();
  const due = row.due_date;
  const todayMs = new Date(`${today}T00:00:00`).getTime();
  const dueMs = new Date(`${due}T00:00:00`).getTime();
  const diffDays = Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));

  const isOverdue = row.status === 'pending' && diffDays < 0;
  let deadlineLabel = '';
  if (row.status === 'completed') {
    deadlineLabel = 'Completed';
  } else if (diffDays < 0) {
    const abs = Math.abs(diffDays);
    deadlineLabel = `Overdue by ${abs} day${abs === 1 ? '' : 's'}`;
  } else if (diffDays === 0) {
    deadlineLabel = 'Due today';
  } else if (diffDays === 1) {
    deadlineLabel = 'Due tomorrow';
  } else {
    deadlineLabel = `Due in ${diffDays} days`;
  }

  return {
    ...row,
    days_remaining: diffDays,
    is_overdue: isOverdue,
    deadline_label: deadlineLabel,
  };
}

export function enrichTimetableToday(rows) {
  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  const toMinutes = (hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };

  return rows
    .slice()
    .sort((a, b) => a.start_time.localeCompare(b.start_time))
    .map((entry) => {
      const startMin = toMinutes(entry.start_time);
      const endMin = toMinutes(entry.end_time);
      let timeState = 'upcoming';
      if (currentMinutes >= startMin && currentMinutes <= endMin) {
        timeState = 'current';
      } else if (currentMinutes > endMin) {
        timeState = 'completed';
      }
      return {
        ...entry,
        time_state: timeState,
        minutes_until_start: startMin - currentMinutes,
      };
    });
}

export async function computeDashboardData(db, userId) {
  const today = getTodayISO();
  const todayDayName = getDayName();
  const weekDates = getWeekDatesMondayToSaturday();
  const weekStart = weekDates[0].date;
  const weekEnd = addDaysISO(weekDates[weekDates.length - 1].date, 1);

  const [
    user,
    rawAttendance,
    rawAssignments,
    upcomingExams,
    upcomingEvents,
    sessions,
    rawTodayClasses,
    recentNotices,
    unreadRow,
  ] = await Promise.all([
    db
      .prepare('SELECT id, name, target_attendance, daily_study_goal FROM users WHERE id = ?')
      .get(userId),
    db
      .prepare('SELECT * FROM attendance WHERE user_id = ? ORDER BY subject ASC')
      .all(userId),
    db
      .prepare('SELECT * FROM assignments WHERE user_id = ? ORDER BY status ASC, due_date ASC')
      .all(userId),
    db
      .prepare(
        `SELECT * FROM calendar_events WHERE user_id = ? AND category = 'exam' AND event_date >= ? ORDER BY event_date ASC, start_time ASC`
      )
      .all(userId, today),
    db
      .prepare(
        `SELECT * FROM calendar_events WHERE user_id = ? AND event_date >= ? ORDER BY event_date ASC, start_time ASC LIMIT 8`
      )
      .all(userId, today),
    db
      .prepare(
        `SELECT * FROM study_sessions WHERE user_id = ? AND session_date >= ? AND session_date <= ? ORDER BY session_date ASC, start_time ASC`
      )
      .all(userId, weekStart, weekEnd),
    todayDayName === 'Sunday'
      ? Promise.resolve([])
      : db
          .prepare('SELECT * FROM timetable WHERE user_id = ? AND day_of_week = ? ORDER BY start_time ASC')
          .all(userId, todayDayName),
    db
      .prepare('SELECT * FROM notices WHERE user_id = ? ORDER BY is_important DESC, posted_date DESC LIMIT 5')
      .all(userId),
    db
      .prepare('SELECT COUNT(*) as cnt FROM notices WHERE user_id = ? AND is_read = 0')
      .get(userId),
  ]);

  // Attendance
  const attendance = rawAttendance.map((r) => calculateAttendanceMetrics(r, user?.target_attendance || 75));
  const totalClassesSum = attendance.reduce((acc, r) => acc + r.total_classes, 0);
  const presentClassesSum = attendance.reduce((acc, r) => acc + r.present_classes, 0);
  const overallAttendance =
    totalClassesSum > 0 ? Number(((presentClassesSum / totalClassesSum) * 100).toFixed(1)) : 100;

  // Assignments
  const assignments = rawAssignments.map(enrichAssignment);
  const pendingAssignments = assignments.filter((a) => a.status === 'pending');
  const completedAssignments = assignments.filter((a) => a.status === 'completed');
  const overdueAssignments = assignments.filter((a) => a.is_overdue);
  const completionRate =
    assignments.length > 0 ? Math.round((completedAssignments.length / assignments.length) * 100) : 100;

  // Study sessions (this week)
  const studySessionsNonBreak = sessions.filter((s) => s.session_type !== 'break');
  const completedStudyMinutes = studySessionsNonBreak
    .filter((s) => s.completed === 1)
    .reduce((acc, s) => acc + Number(s.duration_minutes || 0), 0);
  const plannedStudyMinutes = studySessionsNonBreak.reduce(
    (acc, s) => acc + Number(s.duration_minutes || 0),
    0
  );
  const weeklyStudyHours = Number((completedStudyMinutes / 60).toFixed(1));
  const plannedWeeklyHours = Number((plannedStudyMinutes / 60).toFixed(1));

  // Today's timetable
  const todayTimetable = enrichTimetableToday(rawTodayClasses);

  // Notices
  const unreadNoticesCount = Number(unreadRow?.cnt || 0);

  // Deterministic Productivity Score (0-100) from real metrics
  const attendanceFactor = Math.min(100, overallAttendance) * 0.4;
  const assignmentFactor = completionRate * 0.35;
  const studyRatio =
    plannedStudyMinutes > 0 ? Math.min(1, completedStudyMinutes / plannedStudyMinutes) : 0.75;
  const studyFactor = studyRatio * 100 * 0.25;
  const productivityScore = Math.round(attendanceFactor + assignmentFactor + studyFactor);

  // Analytics datasets (all real DB data)
  const studyHoursByDay = weekDates.map((d) => {
    const daySessions = studySessionsNonBreak.filter((s) => s.session_date === d.date);
    const completedHrs = Number(
      (
        daySessions
          .filter((s) => s.completed === 1)
          .reduce((sum, s) => sum + Number(s.duration_minutes || 0), 0) / 60
      ).toFixed(2)
    );
    const plannedHrs = Number(
      (daySessions.reduce((sum, s) => sum + Number(s.duration_minutes || 0), 0) / 60).toFixed(2)
    );
    return {
      day: d.dayName.slice(0, 3),
      date: d.date,
      completedHours: completedHrs,
      plannedHours: plannedHrs,
    };
  });

  const subjectHoursMap = new Map();
  for (const s of studySessionsNonBreak) {
    const prev = subjectHoursMap.get(s.subject) || { subject: s.subject, planned: 0, completed: 0 };
    prev.planned += Number(s.duration_minutes || 0) / 60;
    if (s.completed === 1) {
      prev.completed += Number(s.duration_minutes || 0) / 60;
    }
    subjectHoursMap.set(s.subject, prev);
  }
  const subjectStudyDistribution = Array.from(subjectHoursMap.values()).map((item) => ({
    subject: item.subject,
    plannedHours: Number(item.planned.toFixed(1)),
    completedHours: Number(item.completed.toFixed(1)),
  }));

  const priorityBreakdown = ['high', 'medium', 'low'].map((prio) => ({
    priority: prio[0].toUpperCase() + prio.slice(1),
    pending: assignments.filter((a) => a.priority === prio && a.status === 'pending').length,
    completed: assignments.filter((a) => a.priority === prio && a.status === 'completed').length,
  }));

  return {
    today,
    todayDayName,
    stats: {
      overallAttendance,
      pendingAssignmentsCount: pendingAssignments.length,
      completedAssignmentsCount: completedAssignments.length,
      overdueAssignmentsCount: overdueAssignments.length,
      completionRate,
      upcomingExamsCount: upcomingExams.length,
      weeklyStudyHours,
      plannedWeeklyHours,
      productivityScore,
      unreadNoticesCount,
      subjectsBelowTarget: attendance.filter((a) => a.status !== 'on_track' && a.total_classes > 0).length,
    },
    attendance,
    upcomingDeadlines: pendingAssignments.slice(0, 5),
    upcomingExams,
    upcomingEvents,
    todayTimetable,
    recentNotices,
    analytics: {
      studyHoursByDay,
      subjectStudyDistribution,
      priorityBreakdown,
      attendanceChart: attendance.map((a) => ({
        subject: a.subject_code || a.subject.slice(0, 12),
        fullName: a.subject,
        percentage: a.percentage,
        target: a.target_percentage,
        present: a.present_classes,
        total: a.total_classes,
      })),
      consistencyMetrics: {
        sessionsCompleted: studySessionsNonBreak.filter((s) => s.completed === 1).length,
        sessionsTotal: studySessionsNonBreak.length,
        studyCompletionRate:
          studySessionsNonBreak.length > 0
            ? Math.round(
                (studySessionsNonBreak.filter((s) => s.completed === 1).length /
                  studySessionsNonBreak.length) *
                  100
              )
            : 0,
      },
    },
  };
}

/**
 * Generates and saves a structured study plan (Gemini-powered when configured, deterministic rule-based fallback).
 */
export async function generateAndSaveStudyPlan(db, userId, input) {
  const {
    title,
    focusSubject = '',
    subjects = [],
    dailyHours = 3,
    examDate = '',
    priorities = {},
  } = input;

  // Gather real student context (pending assignments, attendance gaps, upcoming exams)
  const pendingAssignments = await db
    .prepare(`SELECT title, subject, due_date, priority FROM assignments WHERE user_id = ? AND status = 'pending' ORDER BY due_date ASC`)
    .all(userId);
  const attendanceRows = await db
    .prepare(`SELECT subject, total_classes, present_classes, target_percentage FROM attendance WHERE user_id = ?`)
    .all(userId);
  const upcomingExams = await db
    .prepare(`SELECT title, event_date FROM calendar_events WHERE user_id = ? AND category = 'exam' AND event_date >= ? ORDER BY event_date ASC`)
    .all(userId, getTodayISO());

  let effectiveSubjects = Array.isArray(subjects) && subjects.length > 0 ? subjects.filter(Boolean) : [];
  if (focusSubject && !effectiveSubjects.some((s) => s.toLowerCase() === focusSubject.toLowerCase())) {
    effectiveSubjects.unshift(focusSubject);
  }
  if (effectiveSubjects.length === 0) {
    const fromAttendance = attendanceRows.map((a) => a.subject);
    const fromAssignments = pendingAssignments.map((a) => a.subject);
    effectiveSubjects = Array.from(new Set([...fromAssignments, ...fromAttendance])).slice(0, 4);
  }
  if (effectiveSubjects.length === 0) {
    effectiveSubjects = ['Core Subject 1', 'Core Subject 2'];
  }

  const weekDates = getWeekDatesMondayToSaturday();
  const today = getTodayISO();
  const planTitle =
    title?.trim() ||
    (focusSubject ? `${focusSubject} Mastery & Revision Plan` : 'Weekly Smart Study Schedule');

  let generatedPlan = null;
  let aiGeneratedFlag = 0;

  if (isGeminiConfigured()) {
    const prompt = `Create a realistic 6-day (Monday-Saturday) student study schedule as JSON ONLY (no markdown).
Input:
- Plan Title: ${planTitle}
- Focus Subject: ${focusSubject || 'Balanced across subjects'}
- Subjects: ${effectiveSubjects.join(', ')}
- Daily Available Hours: ${dailyHours}
- Target Exam Date: ${examDate || 'Upcoming mid-semesters'}
- Priority Overrides: ${JSON.stringify(priorities)}
- Pending Assignments: ${JSON.stringify(pendingAssignments.slice(0, 6))}
- Attendance Context: ${JSON.stringify(attendanceRows)}
- Upcoming Exams: ${JSON.stringify(upcomingExams)}
- Week Dates: ${JSON.stringify(weekDates)}

Return valid JSON matching exactly:
{
  "summary": "2-sentence overview referencing subjects and deadlines",
  "sessions": [
    {
      "day_label": "Monday",
      "session_date": "YYYY-MM-DD",
      "subject": "Subject Name",
      "topic": "Specific concrete study/revision topic",
      "start_time": "18:00",
      "duration_minutes": 60,
      "session_type": "study|revision|break",
      "priority": "high|medium|low"
    }
  ]
}
Include 10 to 14 sessions total including at least 2 revision sessions and 2 short 15-minute break blocks.`;

    const resp = await callGeminiGenerateContent({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.4 },
    });
    const text = resp?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new GeminiApiError(
        'Google Gemini returned malformed JSON while generating the study plan.',
        502,
        'GEMINI_PARSE_ERROR'
      );
    }
    if (!Array.isArray(parsed?.sessions) || parsed.sessions.length === 0) {
      throw new GeminiApiError(
        'Google Gemini did not return any study sessions for the generated plan.',
        502,
        'GEMINI_EMPTY_RESPONSE'
      );
    }
    generatedPlan = parsed;
    aiGeneratedFlag = 1;
  } else if (!config.allowDemoFallback) {
    throw new GeminiApiError(
      'GEMINI_API_KEY is not configured in the root .env file. Please add your Google Gemini API key to generate AI study plans.',
      503,
      'GEMINI_KEY_MISSING'
    );
  }

  if (!generatedPlan) {
    const minutesPerDay = Math.max(60, Math.round(Number(dailyHours) * 60));
    const blockMinutes = Math.min(90, Math.max(45, Math.round(minutesPerDay / 2)));

    // Sort subjects by priority: focusSubject > high priority > pending assignment > low attendance
    const scoredSubjects = effectiveSubjects.map((subj) => {
      let score = 1;
      if (focusSubject && subj.toLowerCase().includes(focusSubject.toLowerCase())) score += 5;
      const p = priorities[subj];
      if (p === 'high') score += 3;
      if (p === 'medium') score += 1;
      if (pendingAssignments.some((a) => a.subject.toLowerCase() === subj.toLowerCase())) score += 2;
      const att = attendanceRows.find((a) => a.subject.toLowerCase() === subj.toLowerCase());
      if (att && att.total_classes > 0 && (att.present_classes / att.total_classes) * 100 < 75) score += 2;
      return { subj, score, priority: p || (score >= 4 ? 'high' : 'medium') };
    });
    scoredSubjects.sort((a, b) => b.score - a.score);

    const topicTemplates = [
      'Core Concepts & Problem Solving',
      'Assignment & Practice Drills',
      'Past Paper & Active Recall Revision',
      'Weak Area Deep Dive & Summary Notes',
    ];

    const sessions = [];
    weekDates.forEach((dayObj, dayIdx) => {
      const primary = scoredSubjects[dayIdx % scoredSubjects.length];
      const secondary = scoredSubjects[(dayIdx + 1) % scoredSubjects.length];
      const isRevisionDay = dayIdx === 2 || dayIdx === 5;
      const useDate = dayObj.date >= today ? dayObj.date : addDaysISO(dayObj.date, 7);

      const relatedAssignment = pendingAssignments.find(
        (a) => a.subject.toLowerCase() === primary.subj.toLowerCase()
      );
      const primaryTopic = relatedAssignment
        ? `Work on: ${relatedAssignment.title}`
        : `${primary.subj} — ${topicTemplates[dayIdx % topicTemplates.length]}`;

      sessions.push({
        day_label: dayObj.dayName,
        session_date: useDate,
        subject: primary.subj,
        topic: primaryTopic,
        start_time: dayIdx === 5 ? '10:00' : '18:00',
        duration_minutes: blockMinutes,
        session_type: isRevisionDay ? 'revision' : 'study',
        priority: primary.priority,
      });

      if (dayIdx % 2 === 0) {
        sessions.push({
          day_label: dayObj.dayName,
          session_date: useDate,
          subject: 'Break',
          topic: '15-Minute Hydration & Reset Break',
          start_time: dayIdx === 5 ? '11:15' : '19:15',
          duration_minutes: 15,
          session_type: 'break',
          priority: 'low',
        });
      }

      if (minutesPerDay >= 120) {
        sessions.push({
          day_label: dayObj.dayName,
          session_date: useDate,
          subject: secondary.subj,
          topic: `${secondary.subj} — ${isRevisionDay ? 'Spaced Repetition Review' : 'Worked Examples'}`,
          start_time: dayIdx === 5 ? '11:30' : '19:30',
          duration_minutes: Math.max(45, minutesPerDay - blockMinutes - (dayIdx % 2 === 0 ? 15 : 0)),
          session_type: isRevisionDay ? 'revision' : 'study',
          priority: secondary.priority,
        });
      }
    });

    generatedPlan = {
      summary: `Structured ${dailyHours}h/day schedule across ${effectiveSubjects.join(', ')}${
        focusSubject ? ` with primary focus on ${focusSubject}` : ''
      }, integrating assignment milestones, revision blocks, and recovery breaks.`,
      sessions,
    };
  }

  const planRes = await db
    .prepare(
      `INSERT INTO study_plans (user_id, title, focus_subject, daily_hours, exam_date, subjects_json, summary, ai_generated)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      userId,
      planTitle,
      focusSubject || effectiveSubjects[0],
      Number(dailyHours),
      examDate || '',
      JSON.stringify(effectiveSubjects),
      generatedPlan.summary || '',
      aiGeneratedFlag
    );

  const planId = Number(planRes.lastInsertRowid);
  const insertSess = db.prepare(`
    INSERT INTO study_sessions (plan_id, user_id, day_label, session_date, subject, topic, start_time, duration_minutes, session_type, priority, completed)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `);

  const validTypes = new Set(['study', 'revision', 'break']);
  const validPrio = new Set(['low', 'medium', 'high']);

  for (const s of generatedPlan.sessions) {
    const sType = validTypes.has(s.session_type) ? s.session_type : 'study';
    const sPrio = validPrio.has(s.priority) ? s.priority : 'medium';
    await insertSess.run(
      planId,
      userId,
      String(s.day_label || 'Monday'),
      String(s.session_date || today),
      String(s.subject || effectiveSubjects[0]),
      String(s.topic || 'Focused Study Session'),
      String(s.start_time || '18:00'),
      Math.max(10, Math.min(240, Number(s.duration_minutes) || 60)),
      sType,
      sPrio
    );
  }

  const plan = await db.prepare('SELECT * FROM study_plans WHERE id = ?').get(planId);
  const savedSessions = await db
    .prepare('SELECT * FROM study_sessions WHERE plan_id = ? ORDER BY session_date ASC, start_time ASC')
    .all(planId);

  return {
    ...plan,
    subjects: JSON.parse(plan.subjects_json || '[]'),
    sessions: savedSessions,
    engine_mode: aiGeneratedFlag ? 'gemini' : 'rule-based',
  };
}

/**
 * Analyzes notice text strictly from provided content without inventing missing facts.
 */
export async function analyzeNoticeText(noticeText) {
  const cleanText = (noticeText || '').trim();
  if (!cleanText) {
    throw new Error('Notice text is required for analysis.');
  }

  if (isGeminiConfigured()) {
    const prompt = `Analyze the following campus notice strictly using ONLY facts present in the text.
CRITICAL RULE: Never invent dates, times, rooms, or deadlines that are not explicitly stated in the notice. If a field has no information in the text, return "Not specified in notice" or an empty array [].

Notice text:
"""
${cleanText}
"""

Return JSON ONLY:
{
  "summary": "Concise 2-3 sentence summary grounded strictly in the notice",
  "deadlines": ["Exact date/time deadlines found in text"],
  "important_instructions": ["Key requirements or rules explicitly stated"],
  "actionable_tasks": [
    { "title": "Short task title", "due_date": "YYYY-MM-DD or null if not explicitly determinable", "priority": "high|medium|low" }
  ],
  "grounded_note": "Strictly extracted from provided notice text."
}`;

    const resp = await callGeminiGenerateContent({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
    });
    const text = resp?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    try {
      const parsed = JSON.parse(text);
      return { ...parsed, engine_mode: 'gemini' };
    } catch {
      throw new GeminiApiError(
        'Google Gemini returned malformed JSON while analyzing the notice.',
        502,
        'GEMINI_PARSE_ERROR'
      );
    }
  }

  if (!config.allowDemoFallback) {
    throw new GeminiApiError(
      'GEMINI_API_KEY is not configured in the root .env file. Please add your Google Gemini API key to analyze notices.',
      503,
      'GEMINI_KEY_MISSING'
    );
  }

  const sentences = cleanText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const summary = sentences.slice(0, 2).join(' ') || cleanText.slice(0, 220);

  // Extract date/deadline expressions literally present in text
  const dateRegex =
    /\b(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}(?:,\s*\d{4})?)\b/gi;
  const timeRegex = /\b\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?\b/g;

  const deadlineLines = sentences.filter((s) =>
    /(deadline|due|before|by|last date|commence|starts?|on\s+\d|closes|register)/i.test(s)
  );
  const deadlines = [];
  for (const line of deadlineLines) {
    const dates = line.match(dateRegex) || [];
    const times = line.match(timeRegex) || [];
    if (dates.length > 0 || times.length > 0) {
      deadlines.push(line);
    }
  }

  const instructionLines = sentences.filter((s) =>
    /(must|required|mandatory|bring|carry|permitted|allowed|arrive|download|report|strictly|note)/i.test(s)
  );

  const isoMatches = cleanText.match(/\b\d{4}-\d{2}-\d{2}\b/g) || [];
  const tasks = [];
  for (const s of sentences) {
    if (/(register|download|submit|carry|bring|attend|apply|complete|prepare)/i.test(s)) {
      const isoInSentence = s.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0] || isoMatches[0] || null;
      tasks.push({
        title: s.length > 72 ? `${s.slice(0, 69)}...` : s,
        due_date: isoInSentence,
        priority: /(must|mandatory|deadline|exam|hall ticket|before)/i.test(s) ? 'high' : 'medium',
      });
    }
  }

  return {
    summary,
    deadlines: deadlines.length > 0 ? deadlines : ['No explicit deadline specified in notice text.'],
    important_instructions:
      instructionLines.length > 0
        ? instructionLines
        : ['No explicit mandatory instructions detected in notice text.'],
    actionable_tasks: tasks.slice(0, 4),
    grounded_note: 'Extracted strictly from the provided notice text without extrapolating missing details.',
    engine_mode: 'deterministic',
  };
}
