import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@libsql/client/web';
import { config } from '../config.js';

let dbInstance = null;
let initPromise = null;
let closeHandler = null;

export class DatabaseConfigError extends Error {
  constructor(message, code = 'DATABASE_CONFIG_ERROR') {
    super(message);
    this.name = 'DatabaseConfigError';
    this.status = 503;
    this.code = code;
  }
}

export function isTursoConfigured() {
  return Boolean(config.tursoDatabaseUrl);
}

function normalizeValue(value) {
  if (typeof value === 'bigint') {
    return Number(value);
  }
  return value;
}

function normalizeRow(row) {
  if (!row) return undefined;
  const plain = {};
  for (const key of Object.keys(row)) {
    plain[key] = normalizeValue(row[key]);
  }
  return plain;
}

function normalizeArgs(args) {
  return args.map((v) => (v === undefined ? null : v));
}

function createTursoAdapter(client) {
  return {
    prepare(sql) {
      return {
        async get(...args) {
          const result = await client.execute({ sql, args: normalizeArgs(args) });
          return normalizeRow(result.rows[0]);
        },
        async all(...args) {
          const result = await client.execute({ sql, args: normalizeArgs(args) });
          return result.rows.map((r) => normalizeRow(r));
        },
        async run(...args) {
          const result = await client.execute({ sql, args: normalizeArgs(args) });
          return {
            changes: Number(result.rowsAffected || 0),
            lastInsertRowid:
              result.lastInsertRowid !== undefined && result.lastInsertRowid !== null
                ? Number(result.lastInsertRowid)
                : 0,
          };
        },
      };
    },
    async exec(sql) {
      return client.executeMultiple(sql);
    },
    async batch(statements) {
      const normalized = statements.map((item) =>
        typeof item === 'string'
          ? item
          : { sql: item.sql, args: normalizeArgs(item.args || []) }
      );
      return client.batch(normalized, 'write');
    },
    client,
  };
}

function createLocalSqliteAdapter(sqliteDb) {
  return {
    prepare(sql) {
      const stmt = sqliteDb.prepare(sql);
      return {
        async get(...args) {
          return normalizeRow(stmt.get(...normalizeArgs(args)));
        },
        async all(...args) {
          return stmt.all(...normalizeArgs(args)).map((r) => normalizeRow(r));
        },
        async run(...args) {
          const result = stmt.run(...normalizeArgs(args));
          return {
            changes: Number(result.changes || 0),
            lastInsertRowid:
              result.lastInsertRowid !== undefined && result.lastInsertRowid !== null
                ? Number(result.lastInsertRowid)
                : 0,
          };
        },
      };
    },
    async exec(sql) {
      sqliteDb.exec(sql);
    },
    async batch(statements) {
      sqliteDb.exec('BEGIN');
      try {
        for (const item of statements) {
          if (typeof item === 'string') {
            sqliteDb.exec(item);
          } else {
            sqliteDb.prepare(item.sql).run(...normalizeArgs(item.args || []));
          }
        }
        sqliteDb.exec('COMMIT');
      } catch (err) {
        sqliteDb.exec('ROLLBACK');
        throw err;
      }
    },
    client: sqliteDb,
  };
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    university TEXT DEFAULT 'Nova Institute of Technology',
    major TEXT DEFAULT 'Computer Science',
    semester TEXT DEFAULT 'Semester 5',
    target_attendance REAL NOT NULL DEFAULT 75,
    daily_study_goal REAL NOT NULL DEFAULT 4,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS assignments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    subject TEXT NOT NULL,
    description TEXT DEFAULT '',
    due_date TEXT NOT NULL,
    priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
    completed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS attendance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    subject TEXT NOT NULL,
    subject_code TEXT DEFAULT '',
    total_classes INTEGER NOT NULL DEFAULT 0 CHECK (total_classes >= 0),
    present_classes INTEGER NOT NULL DEFAULT 0 CHECK (present_classes >= 0),
    target_percentage REAL NOT NULL DEFAULT 75 CHECK (target_percentage > 0 AND target_percentage <= 100),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS timetable (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    day_of_week TEXT NOT NULL CHECK (day_of_week IN ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday')),
    subject TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    classroom TEXT DEFAULT '',
    faculty_name TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS study_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    focus_subject TEXT DEFAULT '',
    daily_hours REAL NOT NULL DEFAULT 3,
    exam_date TEXT DEFAULT '',
    subjects_json TEXT NOT NULL DEFAULT '[]',
    summary TEXT DEFAULT '',
    ai_generated INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS study_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    day_label TEXT NOT NULL,
    session_date TEXT NOT NULL,
    subject TEXT NOT NULL,
    topic TEXT NOT NULL,
    start_time TEXT NOT NULL,
    duration_minutes INTEGER NOT NULL DEFAULT 60,
    session_type TEXT NOT NULL DEFAULT 'study' CHECK (session_type IN ('study', 'revision', 'break')),
    priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
    completed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (plan_id) REFERENCES study_plans(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS notices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Academic' CHECK (category IN ('Academic', 'Exam', 'Event', 'Placement', 'General')),
    is_important INTEGER NOT NULL DEFAULT 0,
    is_read INTEGER NOT NULL DEFAULT 0,
    posted_date TEXT NOT NULL,
    ai_summary_json TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS calendar_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'reminder' CHECK (category IN ('exam', 'study_session', 'college_event', 'reminder')),
    event_date TEXT NOT NULL,
    start_time TEXT DEFAULT '09:00',
    end_time TEXT DEFAULT '10:00',
    description TEXT DEFAULT '',
    location TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL DEFAULT 'New Conversation',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    tool_calls_json TEXT,
    pending_action_json TEXT,
    engine_mode TEXT DEFAULT 'demo',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_assignments_user ON assignments(user_id, due_date)`,
  `CREATE INDEX IF NOT EXISTS idx_attendance_user ON attendance(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_timetable_user ON timetable(user_id, day_of_week)`,
  `CREATE INDEX IF NOT EXISTS idx_study_sessions_user ON study_sessions(user_id, plan_id)`,
  `CREATE INDEX IF NOT EXISTS idx_notices_user ON notices(user_id, posted_date)`,
  `CREATE INDEX IF NOT EXISTS idx_calendar_user ON calendar_events(user_id, event_date)`,
  `CREATE INDEX IF NOT EXISTS idx_chat_messages_conv ON chat_messages(conversation_id, id)`,
];

export async function getDb() {
  if (dbInstance) return dbInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const useTurso = isTursoConfigured();

    if (config.isProduction && (!config.tursoDatabaseUrl || !config.tursoAuthToken)) {
      throw new DatabaseConfigError(
        'FATAL: TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are required in production/Vercel. Temporary /tmp SQLite storage is disabled.',
        'TURSO_ENV_MISSING'
      );
    }

    let adapter;
    if (useTurso) {
      if (!config.tursoAuthToken) {
        throw new DatabaseConfigError(
          'TURSO_AUTH_TOKEN is required when connecting to a remote Turso database.',
          'TURSO_TOKEN_MISSING'
        );
      }

      // Convert libsql:// to https:// cleanly for stateless Vercel HTTP execution if needed,
      // while @libsql/client/web supports libsql://, https://, and wss:// natively.
      const client = createClient({
        url: config.tursoDatabaseUrl,
        authToken: config.tursoAuthToken,
      });

      try {
        await client.batch(SCHEMA_STATEMENTS, 'write');
      } catch (batchErr) {
        console.warn(
          `[CampusPilot DB] Turso batch DDL fallback to sequential execution: ${batchErr?.message || 'unknown'}`
        );
        // Fallback to sequential DDL execution if batch DDL encounters a driver/proxy quirk
        for (const stmt of SCHEMA_STATEMENTS) {
          await client.execute(stmt);
        }
      }

      console.info('[CampusPilot DB] Connected to Turso libSQL and verified schema.');
      closeHandler = () => client.close();
      adapter = createTursoAdapter(client);
    } else {
      // Local development only: Node built-in SQLite (no native npm addons)
      const dbDir = path.dirname(config.dbPath);
      if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
      }
      const { DatabaseSync } = await import('node:sqlite');
      const sqliteDb = new DatabaseSync(config.dbPath);
      sqliteDb.exec('PRAGMA foreign_keys = ON;');
      sqliteDb.exec('PRAGMA journal_mode = WAL;');
      for (const stmt of SCHEMA_STATEMENTS) {
        sqliteDb.exec(stmt);
      }
      console.info(`[CampusPilot DB] Connected to local SQLite (${config.dbPath}) and verified schema.`);
      closeHandler = () => sqliteDb.close();
      adapter = createLocalSqliteAdapter(sqliteDb);
    }

    dbInstance = adapter;
    return dbInstance;
  })();

  try {
    return await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}

export async function closeDb() {
  if (closeHandler) {
    closeHandler();
  }
  closeHandler = null;
  dbInstance = null;
  initPromise = null;
}
