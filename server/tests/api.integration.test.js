import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const tempDbPath = path.join(os.tmpdir(), `campuspilot-api-test-${Date.now()}-${process.pid}.db`);
process.env.NODE_ENV = 'test';
process.env.DB_PATH = tempDbPath;
process.env.JWT_SECRET = 'integration_test_secret_at_least_32_characters_long';
process.env.ALLOW_DEMO_FALLBACK = 'true';
process.env.GEMINI_API_KEY = '';
process.env.TURSO_DATABASE_URL = '';
process.env.TURSO_AUTH_TOKEN = '';

const { default: app } = await import('../src/app.js');
const { getDb, closeDb } = await import('../src/db/database.js');
const { DEMO_ACCOUNT, ensureDemoUser } = await import('../src/db/seed.js');
const { getTodayISO, addDaysISO } = await import('../src/utils/dateUtils.js');

let server;
let baseUrl;

async function api(route, options = {}, token = null) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${baseUrl}/api${route}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, headers: res.headers, data };
}

test.before(async () => {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await closeDb();
  for (const suffix of ['', '-wal', '-shm']) {
    const f = `${tempDbPath}${suffix}`;
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
});

test('health endpoint and unknown API 404 handling work', async () => {
  const health = await api('/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'ok');
  assert.equal(health.data.database, 'local-sqlite');

  const missing = await api('/non-existent-route');
  assert.equal(missing.status, 404);
  assert.equal(missing.data.code, 'API_NOT_FOUND');
});

test('authentication, demo login, legacy hash repair, and cookie/bearer auth work securely', async () => {
  // Unauthenticated access blocked
  const unauthMe = await api('/auth/me');
  assert.equal(unauthMe.status, 401);
  const unauthDash = await api('/dashboard');
  assert.equal(unauthDash.status, 401);

  // Wrong password rejected even for demo email
  const badLogin = await api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: DEMO_ACCOUNT.email, password: 'WrongPassword123' }),
  });
  assert.equal(badLogin.status, 401);
  assert.equal(badLogin.data.error, 'Invalid email or password.');

  // Valid demo login succeeds with JWT & sanitized user
  const demoLogin = await api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: DEMO_ACCOUNT.email, password: DEMO_ACCOUNT.password }),
  });
  assert.equal(demoLogin.status, 200);
  assert.ok(demoLogin.data.token);
  assert.equal(demoLogin.data.user.email, DEMO_ACCOUNT.email);
  assert.equal(demoLogin.data.user.password_hash, undefined);

  const setCookie = demoLogin.headers.get('set-cookie');
  assert.ok(setCookie && setCookie.includes('campuspilot_token='));
  assert.ok(setCookie.includes('HttpOnly'));

  // Stale cookie must not shadow a valid Bearer token
  const meStaleCookie = await api('/auth/me', {
    headers: { Cookie: 'campuspilot_token=stale.bad.jwt' },
  }, demoLogin.data.token);
  assert.equal(meStaleCookie.status, 200);
  assert.equal(meStaleCookie.data.user.email, DEMO_ACCOUNT.email);

  // Valid cookie works without Bearer header
  const meCookie = await api('/auth/me', {
    headers: { Cookie: setCookie.split(';')[0] },
  });
  assert.equal(meCookie.status, 200);

  // Simulated legacy/corrupted hash on demo user still blocks wrong password & syncs on valid login
  const db = await getDb();
  await db
    .prepare("UPDATE users SET password_hash = '$2b$10$legacyInvalidHash', name = ? WHERE LOWER(email) = LOWER(?)")
    .run('Demo Preserved Name', DEMO_ACCOUNT.email);

  const wrongAfterCorrupt = await api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: DEMO_ACCOUNT.email, password: 'NotTheDemoPassword' }),
  });
  assert.equal(wrongAfterCorrupt.status, 401);

  const syncedLogin = await api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'Alex.Rivera@campuspilot.edu', password: DEMO_ACCOUNT.password }),
  });
  assert.equal(syncedLogin.status, 200);
  assert.equal(syncedLogin.data.user.name, 'Demo Preserved Name');
  await ensureDemoUser(db);
});

test('user isolation and role/resource ownership protect private student records', async () => {
  const emailA = `student_a_${Date.now()}@campuspilot.edu`;
  const emailB = `student_b_${Date.now()}@campuspilot.edu`;

  const regA = await api('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name: 'Student Alpha', email: emailA, password: 'Password@123' }),
  });
  assert.equal(regA.status, 201);
  const tokenA = regA.data.token;

  // Duplicate email rejected
  const dup = await api('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name: 'Dup User', email: emailA.toUpperCase(), password: 'Password@123' }),
  });
  assert.equal(dup.status, 409);

  const regB = await api('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name: 'Student Beta', email: emailB, password: 'Password@123' }),
  });
  assert.equal(regB.status, 201);
  const tokenB = regB.data.token;

  // Student A creates an assignment
  const today = getTodayISO();
  const createdAssign = await api(
    '/assignments',
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'Private Thesis Draft',
        subject: 'Research',
        due_date: addDaysISO(today, 2),
        priority: 'high',
      }),
    },
    tokenA
  );
  assert.equal(createdAssign.status, 201);
  const assignId = createdAssign.data.assignment.id;

  // Student B cannot list, edit, toggle, or delete Student A's assignment
  const listB = await api('/assignments', {}, tokenB);
  assert.equal(listB.status, 200);
  assert.equal(listB.data.assignments.length, 0);

  const putB = await api(
    `/assignments/${assignId}`,
    { method: 'PUT', body: JSON.stringify({ title: 'Hacked Title' }) },
    tokenB
  );
  assert.equal(putB.status, 404);

  const toggleB = await api(`/assignments/${assignId}/toggle`, { method: 'PATCH' }, tokenB);
  assert.equal(toggleB.status, 404);

  const deleteB = await api(`/assignments/${assignId}`, { method: 'DELETE' }, tokenB);
  assert.equal(deleteB.status, 404);

  // Invalid ID validation returns 400
  const invalidIdRes = await api('/assignments/not-a-number', { method: 'DELETE' }, tokenA);
  assert.equal(invalidIdRes.status, 400);
  assert.equal(invalidIdRes.data.code, 'INVALID_ID_PARAM');
});

test('full campus workflows (assignments, attendance, study plans, timetable, notices, calendar, AI agent) succeed', async () => {
  const loginRes = await api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: DEMO_ACCOUNT.email, password: DEMO_ACCOUNT.password }),
  });
  const token = loginRes.data.token;
  const today = getTodayISO();

  // 1. Dashboard & search
  const dash = await api('/dashboard', {}, token);
  assert.equal(dash.status, 200);
  assert.ok(dash.data.stats.overallAttendance > 0);
  assert.ok(dash.data.analytics.studyHoursByDay.length === 6);

  const search = await api('/dashboard/search?q=Mathematics', {}, token);
  assert.equal(search.status, 200);
  assert.ok(search.data.timetable.length >= 1);

  // 2. Attendance CRUD + validation + quick mark
  const badAtt = await api(
    '/attendance',
    {
      method: 'POST',
      body: JSON.stringify({ subject: 'Broken', total_classes: 5, present_classes: 10 }),
    },
    token
  );
  assert.equal(badAtt.status, 400);

  const newAtt = await api(
    '/attendance',
    {
      method: 'POST',
      body: JSON.stringify({
        subject: 'Cloud Computing',
        subject_code: 'CS410',
        total_classes: 10,
        present_classes: 6,
        target_percentage: 75,
      }),
    },
    token
  );
  assert.equal(newAtt.status, 201);
  assert.equal(newAtt.data.record.classes_needed, 6);

  const marked = await api(
    `/attendance/${newAtt.data.record.id}/mark`,
    { method: 'POST', body: JSON.stringify({ status: 'present' }) },
    token
  );
  assert.equal(marked.status, 200);
  assert.equal(marked.data.record.present_classes, 7);
  assert.equal(marked.data.record.total_classes, 11);

  await api(`/attendance/${newAtt.data.record.id}`, { method: 'DELETE' }, token);

  // 3. Timetable validation & CRUD
  const badTt = await api(
    '/timetable',
    {
      method: 'POST',
      body: JSON.stringify({
        day_of_week: 'Monday',
        subject: 'Bad Time',
        start_time: '14:00',
        end_time: '13:00',
      }),
    },
    token
  );
  assert.equal(badTt.status, 400);

  const newTt = await api(
    '/timetable',
    {
      method: 'POST',
      body: JSON.stringify({
        day_of_week: 'Saturday',
        subject: 'Robotics Seminar',
        start_time: '15:00',
        end_time: '16:00',
        classroom: 'Lab-9',
        faculty_name: 'Dr. Nova',
      }),
    },
    token
  );
  assert.equal(newTt.status, 201);
  await api(`/timetable/${newTt.data.entry.id}`, { method: 'DELETE' }, token);

  // 4. Study plan generation, session toggle, cleanup
  const planRes = await api(
    '/study-plans/generate',
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'API Verified Study Plan',
        focusSubject: 'Mathematics',
        subjects: ['Mathematics', 'Operating Systems'],
        dailyHours: 3,
      }),
    },
    token
  );
  assert.equal(planRes.status, 201);
  assert.ok(planRes.data.plan.sessions.length > 0);
  const firstSession = planRes.data.plan.sessions[0];
  const toggledSession = await api(
    `/study-plans/sessions/${firstSession.id}/toggle`,
    { method: 'PATCH' },
    token
  );
  assert.equal(toggledSession.status, 200);
  assert.equal(toggledSession.data.session.completed, firstSession.completed === 1 ? 0 : 1);
  await api(`/study-plans/${planRes.data.plan.id}`, { method: 'DELETE' }, token);

  // 5. Notice intelligence (strict grounding: no hallucinated deadlines when none in text)
  const analyzeRes = await api(
    '/notices/analyze',
    {
      method: 'POST',
      body: JSON.stringify({
        text: 'Library quiet study wing will undergo HVAC maintenance this weekend. Carry student ID cards for entry.',
      }),
    },
    token
  );
  assert.equal(analyzeRes.status, 200);
  assert.ok(analyzeRes.data.analysis.summary);
  assert.equal(
    analyzeRes.data.analysis.deadlines[0],
    'No explicit deadline specified in notice text.'
  );

  // 6. Calendar CRUD
  const calRes = await api(
    '/calendar',
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'AI Project Demo',
        category: 'college_event',
        event_date: addDaysISO(today, 2),
        start_time: '11:00',
        end_time: '12:00',
      }),
    },
    token
  );
  assert.equal(calRes.status, 201);
  await api(`/calendar/${calRes.data.event.id}`, { method: 'DELETE' }, token);

  // 7. AI Agent tool execution + destructive action confirmation gating
  const aiCreate = await api(
    '/ai/chat',
    {
      method: 'POST',
      body: JSON.stringify({ message: 'Add a Python assignment due tomorrow' }),
    },
    token
  );
  assert.equal(aiCreate.status, 200);
  assert.equal(aiCreate.data.mutated, true);
  assert.equal(aiCreate.data.assistantMessage.tool_calls[0].tool, 'create_assignment');

  const aiDeleteAsk = await api(
    '/ai/chat',
    {
      method: 'POST',
      body: JSON.stringify({ message: 'Delete the Python assignment' }),
    },
    token
  );
  assert.equal(aiDeleteAsk.status, 200);
  assert.equal(aiDeleteAsk.data.mutated, false);
  assert.ok(aiDeleteAsk.data.assistantMessage.pending_action);

  const aiDeleteConfirm = await api(
    '/ai/confirm-action',
    {
      method: 'POST',
      body: JSON.stringify({
        messageId: aiDeleteAsk.data.assistantMessage.id,
        approved: true,
      }),
    },
    token
  );
  assert.equal(aiDeleteConfirm.status, 200);
  assert.equal(aiDeleteConfirm.data.mutated, true);
});
