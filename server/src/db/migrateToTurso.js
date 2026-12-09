import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createClient } from '@libsql/client';
import { config } from '../config.js';
import { closeDb, getDb } from './database.js';

const TABLES_IN_ORDER = [
  'users',
  'assignments',
  'attendance',
  'timetable',
  'study_plans',
  'study_sessions',
  'notices',
  'calendar_events',
  'conversations',
  'chat_messages',
];

async function migrateLocalSqliteToTurso() {
  if (!config.tursoDatabaseUrl || !config.tursoAuthToken) {
    throw new Error('Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in .env before running migration.');
  }
  if (!fs.existsSync(config.dbPath)) {
    console.log(`No local SQLite file found at ${config.dbPath}. Initializing Turso schema only.`);
    await getDb();
    await closeDb();
    return;
  }

  const localClient = createClient({ url: pathToFileURL(config.dbPath).href });
  const remoteDb = await getDb();

  console.log(`Migrating existing records from ${config.dbPath} -> Turso (non-destructive INSERT OR IGNORE)...`);

  for (const table of TABLES_IN_ORDER) {
    const res = await localClient.execute(`SELECT * FROM ${table}`);
    if (res.rows.length === 0) {
      console.log(`- ${table}: 0 rows`);
      continue;
    }

    const columns = Object.keys(res.rows[0]);
    const placeholders = columns.map(() => '?').join(', ');
    const sql = `INSERT OR IGNORE INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`;
    const stmt = remoteDb.prepare(sql);

    let inserted = 0;
    for (const row of res.rows) {
      const values = columns.map((col) =>
        typeof row[col] === 'bigint' ? Number(row[col]) : row[col]
      );
      const r = await stmt.run(...values);
      inserted += r.changes;
    }
    console.log(`- ${table}: ${res.rows.length} source row(s), ${inserted} newly inserted`);
  }

  localClient.close();
  await closeDb();
  console.log('Turso migration complete without deleting or overwriting existing records.');
}

migrateLocalSqliteToTurso().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
