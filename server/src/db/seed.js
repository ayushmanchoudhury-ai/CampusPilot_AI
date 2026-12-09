import { hashPassword, verifyPassword } from '../utils/crypto.js';
import { addDaysISO, getTodayISO, getWeekDatesMondayToSaturday } from '../utils/dateUtils.js';

/**
 * Fictional local/hackathon demo-only student account seeded on startup for
 * interactive evaluation in development. Not a real user or personal credential.
 */
export const DEMO_ACCOUNT = {
  name: 'Alex Rivera',
  email: 'alex.rivera@campuspilot.edu',
  password: 'CampusPilot@2026',
  university: 'Nova Institute of Technology',
  major: 'B.Tech Computer Science & AI',
  semester: 'Semester 5',
};

export async function seedDemoDataForUser(db, userId) {
  const today = getTodayISO();
  const weekDays = getWeekDatesMondayToSaturday();

  // Clear existing data for this user when explicitly resetting demo data
  await db.batch([
    { sql: 'DELETE FROM chat_messages WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM study_sessions WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM assignments WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM attendance WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM timetable WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM study_plans WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM notices WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM calendar_events WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM conversations WHERE user_id = ?', args: [userId] },
  ]);

  const independentStatements = [];

  // 1. Assignments
  const assignmentSql = `
    INSERT INTO assignments (user_id, title, subject, description, due_date, priority, status, completed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const assignments = [
    ['Graph Algorithms Lab Report', 'Data Structures', 'Implement Dijkstra and Bellman-Ford with complexity benchmarks.', addDaysISO(today, 1), 'high', 'pending', null],
    ['Linear Algebra Problem Set 4', 'Mathematics', 'Eigenvalues, diagonalization, and orthogonal projections.', addDaysISO(today, 1), 'high', 'pending', null],
    ['Process Scheduling Simulator', 'Operating Systems', 'Compare Round Robin, SJF, and Priority Scheduling in C/Python.', addDaysISO(today, 0), 'high', 'pending', null],
    ['TCP Congestion Control Analysis', 'Computer Networks', 'Analyze Wireshark packet traces for AIMD behavior.', addDaysISO(today, 3), 'medium', 'pending', null],
    ['REST API Design Specification', 'Software Engineering', 'Write OpenAPI 3.0 spec and sequence diagrams for Sprint 2.', addDaysISO(today, 5), 'medium', 'pending', null],
    ['ER Diagram Normalization Sheet', 'Database Systems', 'Convert campus schema to BCNF with functional dependencies.', addDaysISO(today, -2), 'medium', 'pending', null],
    ['Binary Search Tree Visualizer', 'Data Structures', 'Interactive traversal animations and unit test suite.', addDaysISO(today, -3), 'low', 'completed', `${addDaysISO(today, -3)} 18:30:00`],
    ['Shell Scripting Utility', 'Operating Systems', 'Automated backup and log rotation bash utility.', addDaysISO(today, -5), 'medium', 'completed', `${addDaysISO(today, -5)} 20:15:00`],
  ];
  for (const row of assignments) {
    independentStatements.push({ sql: assignmentSql, args: [userId, ...row] });
  }

  // 2. Attendance
  const attendanceSql = `
    INSERT INTO attendance (user_id, subject, subject_code, total_classes, present_classes, target_percentage)
    VALUES (?, ?, ?, ?, ?, ?)
  `;
  const attendanceRows = [
    ['Mathematics', 'MA301', 26, 18, 75],
    ['Operating Systems', 'CS302', 30, 22, 75],
    ['Data Structures', 'CS301', 34, 29, 75],
    ['Computer Networks', 'CS304', 28, 24, 75],
    ['Software Engineering', 'CS305', 25, 21, 75],
    ['Python & AI Lab', 'CS308', 18, 16, 75],
  ];
  for (const row of attendanceRows) {
    independentStatements.push({ sql: attendanceSql, args: [userId, ...row] });
  }

  // 3. Timetable (Monday - Saturday)
  const timetableSql = `
    INSERT INTO timetable (user_id, day_of_week, subject, start_time, end_time, classroom, faculty_name)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `;
  const timetableRows = [
    ['Monday', 'Data Structures', '09:00', '10:00', 'LH-204', 'Dr. Elena Vance'],
    ['Monday', 'Mathematics', '10:15', '11:15', 'AB-102', 'Prof. Marcus Chen'],
    ['Monday', 'Operating Systems', '11:30', '12:30', 'LH-301', 'Dr. Priya Nair'],
    ['Monday', 'Python & AI Lab', '14:00', '16:00', 'AI-Lab 2', 'Prof. Samira Patel'],

    ['Tuesday', 'Computer Networks', '09:00', '10:00', 'LH-208', 'Dr. Arjun Rao'],
    ['Tuesday', 'Software Engineering', '10:15', '11:15', 'LH-105', 'Prof. Clara Diaz'],
    ['Tuesday', 'Mathematics', '11:30', '12:30', 'AB-102', 'Prof. Marcus Chen'],
    ['Tuesday', 'Data Structures', '14:00', '15:00', 'LH-204', 'Dr. Elena Vance'],

    ['Wednesday', 'Operating Systems', '09:00', '10:00', 'LH-301', 'Dr. Priya Nair'],
    ['Wednesday', 'Data Structures', '10:15', '11:15', 'LH-204', 'Dr. Elena Vance'],
    ['Wednesday', 'Computer Networks', '13:00', '14:00', 'LH-208', 'Dr. Arjun Rao'],
    ['Wednesday', 'Mathematics', '14:15', '15:15', 'AB-102', 'Prof. Marcus Chen'],

    ['Thursday', 'Software Engineering', '09:00', '10:00', 'LH-105', 'Prof. Clara Diaz'],
    ['Thursday', 'Mathematics', '10:15', '11:15', 'AB-102', 'Prof. Marcus Chen'],
    ['Thursday', 'Operating Systems', '11:30', '12:30', 'LH-301', 'Dr. Priya Nair'],
    ['Thursday', 'Python & AI Lab', '14:00', '16:00', 'AI-Lab 2', 'Prof. Samira Patel'],

    ['Friday', 'Data Structures', '09:00', '10:00', 'LH-204', 'Dr. Elena Vance'],
    ['Friday', 'Computer Networks', '10:15', '11:15', 'LH-208', 'Dr. Arjun Rao'],
    ['Friday', 'Software Engineering', '11:30', '12:30', 'LH-105', 'Prof. Clara Diaz'],
    ['Friday', 'Mathematics', '14:00', '15:00', 'AB-102', 'Prof. Marcus Chen'],

    ['Saturday', 'Python & AI Lab', '09:30', '11:30', 'AI-Lab 1', 'Prof. Samira Patel'],
    ['Saturday', 'Mathematics', '12:00', '13:00', 'AB-105', 'Prof. Marcus Chen'],
  ];
  for (const row of timetableRows) {
    independentStatements.push({ sql: timetableSql, args: [userId, ...row] });
  }

  // 4. Study Plan & Sessions
  const planResult = await db.prepare(`
    INSERT INTO study_plans (user_id, title, focus_subject, daily_hours, exam_date, subjects_json, summary, ai_generated)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    userId,
    'Mid-Semester Core Mastery Plan',
    'Mathematics & Data Structures',
    3.5,
    addDaysISO(today, 6),
    JSON.stringify(['Mathematics', 'Data Structures', 'Operating Systems', 'Computer Networks']),
    'Balanced weekly plan prioritizing Mathematics recovery and upcoming Data Structures & OS deadlines with built-in revision and break blocks.',
    1
  );
  const planId = Number(planResult.lastInsertRowid);

  const sessionSql = `
    INSERT INTO study_sessions (plan_id, user_id, day_label, session_date, subject, topic, start_time, duration_minutes, session_type, priority, completed)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const sessionTemplates = [
    [0, 'Mathematics', 'Eigenvalues & Diagonalization Drills', '18:00', 75, 'study', 'high', 1],
    [0, 'Break', 'Pomodoro Recovery Break', '19:15', 15, 'break', 'low', 1],
    [1, 'Data Structures', 'Graph Shortest Paths Practice', '18:00', 90, 'study', 'high', 1],
    [2, 'Operating Systems', 'CPU Scheduling & Deadlock Review', '17:30', 75, 'revision', 'high', 1],
    [2, 'Mathematics', 'Matrix Rank & Subspace Revision', '19:00', 60, 'revision', 'high', 0],
    [3, 'Computer Networks', 'TCP Flow & Congestion Control', '18:00', 60, 'study', 'medium', 0],
    [4, 'Data Structures', 'Dynamic Programming Timed Set', '17:30', 90, 'revision', 'high', 0],
    [4, 'Software Engineering', 'System Architecture Diagrams', '19:15', 60, 'study', 'medium', 0],
    [5, 'Mathematics', 'Full Mock Paper + Error Log', '10:00', 120, 'revision', 'high', 0],
  ];

  const dependentStatements = [];
  for (const [dayOffset, subject, topic, startTime, duration, type, priority, completed] of sessionTemplates) {
    const dayObj = weekDays[Math.min(dayOffset, weekDays.length - 1)];
    dependentStatements.push({
      sql: sessionSql,
      args: [
        planId,
        userId,
        dayObj.dayName,
        dayObj.date,
        subject,
        topic,
        startTime,
        duration,
        type,
        priority,
        completed,
      ],
    });
  }

  // 5. Campus Notices
  const noticeSql = `
    INSERT INTO notices (user_id, title, content, category, is_important, is_read, posted_date, ai_summary_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const notices = [
    [
      'Mid-Semester Examination Schedule & Hall Ticket Guidelines',
      `All Semester 5 students are informed that Mid-Semester Examinations commence on ${addDaysISO(today, 6)}. Hall tickets must be downloaded from the student portal by ${addDaysISO(today, 3)}. Electronic calculators without programmable memory are permitted for MA301 Mathematics. Arrive at your assigned examination hall 20 minutes before reporting time.`,
      'Exam',
      1,
      0,
      addDaysISO(today, -1),
      null,
    ],
    [
      'Annual Campus AI & Cloud Hackathon — Team Registration Open',
      `The Department of Computer Science is hosting the 36-hour NovaHack AI Challenge starting ${addDaysISO(today, 10)}. Teams of 2 to 4 students can register before ${addDaysISO(today, 4)} at 11:59 PM. Winning teams receive cloud credits and internship fast-track interviews.`,
      'Event',
      1,
      0,
      today,
      null,
    ],
    [
      'Mathematics Remedial & Doubt-Clearing Clinic',
      `Students with attendance below 75% or needing extra practice for MA301 Linear Algebra can attend the faculty-led clinic every Wednesday and Friday at 4:00 PM in Room AB-102. Attendance bonus credit is evaluated per department policy.`,
      'Academic',
      0,
      1,
      addDaysISO(today, -2),
      null,
    ],
    [
      'Summer Internship Pre-Placement Talk — Apex Systems',
      `Apex Systems Engineering will conduct a pre-placement session on ${addDaysISO(today, 5)} at 3:00 PM in the Main Auditorium. Carry your updated resume and student ID. Registration closes ${addDaysISO(today, 3)}.`,
      'Placement',
      1,
      0,
      today,
      null,
    ],
    [
      'Central Library Extended Exam Hours',
      `The Central Library reading hall will remain open until 11:30 PM on weekdays and 9:00 PM on weekends for the next two weeks to support mid-semester exam preparation.`,
      'General',
      0,
      1,
      addDaysISO(today, -4),
      null,
    ],
  ];
  for (const row of notices) {
    independentStatements.push({ sql: noticeSql, args: [userId, ...row] });
  }

  // 6. Calendar Events
  const eventSql = `
    INSERT INTO calendar_events (user_id, title, category, event_date, start_time, end_time, description, location)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const events = [
    ['Mathematics Mid-Semester Exam (MA301)', 'exam', addDaysISO(today, 6), '09:30', '11:30', 'Covers Linear Algebra, Vector Spaces, and Eigenvalues.', 'Exam Hall A-101'],
    ['Data Structures Mid-Semester Exam (CS301)', 'exam', addDaysISO(today, 8), '09:30', '11:30', 'Trees, Graphs, Shortest Paths, and Dynamic Programming.', 'Exam Hall B-204'],
    ['Operating Systems Viva & Lab Check', 'exam', addDaysISO(today, 10), '14:00', '16:00', 'Process scheduling simulator evaluation.', 'Systems Lab 1'],
    ['AI & Cloud Hackathon Info Session', 'college_event', addDaysISO(today, 2), '16:30', '17:30', 'Team matching and problem statement overview.', 'Innovation Hub'],
    ['Apex Systems Pre-Placement Talk', 'college_event', addDaysISO(today, 5), '15:00', '16:30', 'Bring student ID and resume.', 'Main Auditorium'],
    ['Mathematics Focused Study Block', 'study_session', addDaysISO(today, 0), '19:00', '20:30', 'Solve past mid-sem eigenvalue questions.', 'Study Desk / Library'],
  ];
  for (const row of events) {
    independentStatements.push({ sql: eventSql, args: [userId, ...row] });
  }

  // 7. Initial Conversation
  const convResult = await db.prepare(`
    INSERT INTO conversations (user_id, title) VALUES (?, ?)
  `).run(userId, 'CampusPilot Command Center');
  const convId = Number(convResult.lastInsertRowid);

  dependentStatements.push({
    sql: `INSERT INTO chat_messages (conversation_id, user_id, role, content, engine_mode)
          VALUES (?, ?, 'assistant', ?, 'demo')`,
    args: [
      convId,
      userId,
      `Welcome back, Alex! I am **CampusPilot AI Agent** — connected directly to your live assignments, attendance, timetable, study planner, notices, and calendar.\n\nTry asking me to:\n- **"Add a Python assignment due Friday"**\n- **"How many classes do I need to attend to reach 75% attendance?"**\n- **"Plan my study schedule for this week"**\n- **"Show all assignments due tomorrow"**`,
    ],
  });

  await db.batch([...independentStatements, ...dependentStatements]);
}

export async function ensureDemoUser(db) {
  const existing = await db
    .prepare('SELECT id, password_hash FROM users WHERE LOWER(email) = LOWER(?)')
    .get(DEMO_ACCOUNT.email);

  if (existing) {
    if (!verifyPassword(DEMO_ACCOUNT.password, existing.password_hash)) {
      const refreshedHash = hashPassword(DEMO_ACCOUNT.password);
      await db
        .prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?")
        .run(refreshedHash, existing.id);
      console.info(`[CampusPilot Seed] Synchronized demo user password hash (id=${existing.id}).`);
    }

    const [aCount, attCount, ttCount] = await Promise.all([
      db.prepare('SELECT COUNT(*) as c FROM assignments WHERE user_id = ?').get(existing.id),
      db.prepare('SELECT COUNT(*) as c FROM attendance WHERE user_id = ?').get(existing.id),
      db.prepare('SELECT COUNT(*) as c FROM timetable WHERE user_id = ?').get(existing.id),
    ]);
    if (
      Number(aCount?.c || 0) === 0 &&
      Number(attCount?.c || 0) === 0 &&
      Number(ttCount?.c || 0) === 0
    ) {
      await seedDemoDataForUser(db, existing.id);
      console.info(`[CampusPilot Seed] Populated missing demo workspace data (id=${existing.id}).`);
    }
    return existing.id;
  }

  const passwordHash = hashPassword(DEMO_ACCOUNT.password);
  const result = await db.prepare(`
    INSERT OR IGNORE INTO users (name, email, password_hash, university, major, semester, target_attendance, daily_study_goal)
    VALUES (?, ?, ?, ?, ?, ?, 75, 4)
  `).run(
    DEMO_ACCOUNT.name,
    DEMO_ACCOUNT.email,
    passwordHash,
    DEMO_ACCOUNT.university,
    DEMO_ACCOUNT.major,
    DEMO_ACCOUNT.semester
  );

  if (result.changes > 0) {
    let userId = Number(result.lastInsertRowid);
    if (!userId) {
      const created = await db
        .prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)')
        .get(DEMO_ACCOUNT.email);
      userId = created?.id;
    }
    if (userId) {
      await seedDemoDataForUser(db, userId);
      console.info(`[CampusPilot Seed] Created and seeded demo student (id=${userId}).`);
      return userId;
    }
  }

  const fallback = await db
    .prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)')
    .get(DEMO_ACCOUNT.email);
  return fallback?.id ?? null;
}
