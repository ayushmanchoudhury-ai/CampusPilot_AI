import assert from 'node:assert/strict';
import test from 'node:test';

import {
  calculateAttendanceMetrics,
  enrichAssignment,
  enrichTimetableToday,
} from '../src/services/academicService.js';
import { createRateLimiter } from '../src/middleware/rateLimit.js';
import { hashPassword, verifyPassword } from '../src/utils/crypto.js';
import {
  addDaysISO,
  formatDateISO,
  getTodayISO,
  getWeekDatesMondayToSaturday,
  resolveNaturalDate,
} from '../src/utils/dateUtils.js';
import { parsePositiveIntId, safeJsonParse } from '../src/utils/parsers.js';

test('crypto: hashPassword produces unique salted scrypt hashes and verifies cleanly', () => {
  const pw = 'CampusPilot@2026';
  const hash1 = hashPassword(pw);
  const hash2 = hashPassword(pw);

  assert.notEqual(hash1, hash2, 'Hashes for same password must use distinct salts');
  assert.ok(hash1.includes(':'), 'Hash format must be salt:derived');
  assert.equal(verifyPassword(pw, hash1), true);
  assert.equal(verifyPassword(pw, hash2), true);
  assert.equal(verifyPassword('WrongPassword', hash1), false);
  assert.equal(verifyPassword(pw, ''), false);
  assert.equal(verifyPassword(pw, '$2b$10$invalidformat'), false);
});

test('parsers: parsePositiveIntId and safeJsonParse validate edge inputs', () => {
  assert.equal(parsePositiveIntId('42'), 42);
  assert.equal(parsePositiveIntId(7), 7);
  assert.equal(parsePositiveIntId('0'), null);
  assert.equal(parsePositiveIntId('-5'), null);
  assert.equal(parsePositiveIntId('1.5'), null);
  assert.equal(parsePositiveIntId('42; DROP TABLE users;'), null);
  assert.equal(parsePositiveIntId('abc'), null);

  assert.deepEqual(safeJsonParse('{"a":1}', {}), { a: 1 });
  assert.deepEqual(safeJsonParse('not-json', []), []);
  assert.equal(safeJsonParse(null, null), null);
});

test('dateUtils: resolves relative natural dates and Monday-Saturday week', () => {
  const today = getTodayISO();
  assert.equal(resolveNaturalDate('today'), today);
  assert.equal(resolveNaturalDate('tomorrow'), addDaysISO(today, 1));
  assert.equal(resolveNaturalDate('yesterday'), addDaysISO(today, -1));
  assert.equal(resolveNaturalDate('2026-12-25'), '2026-12-25');
  assert.equal(resolveNaturalDate('invalid-date-gibberish'), null);

  const week = getWeekDatesMondayToSaturday(new Date('2026-12-09T12:00:00'));
  assert.equal(week.length, 6);
  assert.equal(week[0].dayName, 'Monday');
  assert.equal(week[5].dayName, 'Saturday');
  assert.equal(formatDateISO(new Date(2026, 0, 5)), '2026-01-05');
});

test('academicService: calculateAttendanceMetrics computes exact 75% recovery & buffer', () => {
  // 18 / 26 = 69.23% -> to reach 75%, solve (18 + n) / (26 + n) >= 0.75 => n >= 6
  const below = calculateAttendanceMetrics({
    subject: 'Mathematics',
    total_classes: 26,
    present_classes: 18,
    target_percentage: 75,
  });
  assert.equal(below.percentage, 69.23);
  assert.equal(below.absent_classes, 8);
  assert.equal(below.classes_needed, 6);
  assert.equal(below.safe_absences, 0);
  assert.equal(below.status, 'at_risk');
  assert.ok(below.projected_percentage >= 75);

  // 29 / 34 = 85.29% -> safe absences at 75%: floor(29 / 0.75 - 34) = 4
  const above = calculateAttendanceMetrics({
    subject: 'Data Structures',
    total_classes: 34,
    present_classes: 29,
    target_percentage: 75,
  });
  assert.equal(above.status, 'on_track');
  assert.equal(above.classes_needed, 0);
  assert.equal(above.safe_absences, 4);

  // Zero classes handled gracefully
  const empty = calculateAttendanceMetrics({
    subject: 'New Course',
    total_classes: 0,
    present_classes: 0,
    target_percentage: 75,
  });
  assert.equal(empty.status, 'no_data');
  assert.equal(empty.percentage, 100);

  // 100% target when already missed a class is mathematically unreachable
  const impossible = calculateAttendanceMetrics({
    subject: 'Strict Lab',
    total_classes: 10,
    present_classes: 9,
    target_percentage: 100,
  });
  assert.equal(impossible.classes_needed, -1);
});

test('academicService: enrichAssignment sets accurate overdue/deadline labels', () => {
  const today = getTodayISO();
  const overdue = enrichAssignment({
    id: 1,
    title: 'Late Lab',
    due_date: addDaysISO(today, -2),
    status: 'pending',
  });
  assert.equal(overdue.is_overdue, true);
  assert.equal(overdue.deadline_label, 'Overdue by 2 days');

  const dueTomorrow = enrichAssignment({
    id: 2,
    title: 'Tomorrow Quiz',
    due_date: addDaysISO(today, 1),
    status: 'pending',
  });
  assert.equal(dueTomorrow.is_overdue, false);
  assert.equal(dueTomorrow.deadline_label, 'Due tomorrow');

  const completed = enrichAssignment({
    id: 3,
    title: 'Done Task',
    due_date: addDaysISO(today, -3),
    status: 'completed',
  });
  assert.equal(completed.is_overdue, false);
  assert.equal(completed.deadline_label, 'Completed');
});

test('academicService: enrichTimetableToday sorts by start_time and classifies state', () => {
  const now = new Date();
  const curStart = `${String(now.getHours()).padStart(2, '0')}:00`;
  const curEnd = '23:59';
  const rows = [
    { id: 1, subject: 'Late Night', start_time: '23:58', end_time: '23:59' },
    { id: 2, subject: 'Current Slot', start_time: curStart, end_time: curEnd },
  ];
  const enriched = enrichTimetableToday(rows);
  assert.equal(enriched.length, 2);
  assert.ok(enriched[0].start_time <= enriched[1].start_time);
  assert.ok(enriched.some((e) => e.time_state === 'current'));
});

test('rateLimit: blocks requests exceeding max threshold with 429 and Retry-After', () => {
  const limiter = createRateLimiter({ windowMs: 60_000, max: 2, skipInTest: false });
  const headers = {};
  const createRes = () => {
    let statusCode = 200;
    let body = null;
    return {
      setHeader(k, v) {
        headers[k] = v;
      },
      status(code) {
        statusCode = code;
        return this;
      },
      json(payload) {
        body = payload;
        return this;
      },
      get statusCode() {
        return statusCode;
      },
      get body() {
        return body;
      },
    };
  };

  let nextCalls = 0;
  const req = { ip: '127.0.0.10' };

  limiter(req, createRes(), () => {
    nextCalls += 1;
  });
  limiter(req, createRes(), () => {
    nextCalls += 1;
  });
  const thirdRes = createRes();
  limiter(req, thirdRes, () => {
    nextCalls += 1;
  });

  assert.equal(nextCalls, 2);
  assert.equal(thirdRes.statusCode, 429);
  assert.equal(thirdRes.body.code, 'RATE_LIMIT_EXCEEDED');
  assert.ok(headers['Retry-After']);
});
