import { getDb } from './database.js';
import { DEMO_ACCOUNT, seedDemoDataForUser } from './seed.js';
import { hashPassword } from '../utils/crypto.js';

const db = getDb();
const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(DEMO_ACCOUNT.email);
if (existing) {
  seedDemoDataForUser(db, existing.id);
  console.log(`Re-seeded demo user ${DEMO_ACCOUNT.email} (id=${existing.id}).`);
} else {
  const result = db.prepare(`
    INSERT INTO users (name, email, password_hash, university, major, semester)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    DEMO_ACCOUNT.name,
    DEMO_ACCOUNT.email,
    hashPassword(DEMO_ACCOUNT.password),
    DEMO_ACCOUNT.university,
    DEMO_ACCOUNT.major,
    DEMO_ACCOUNT.semester
  );
  seedDemoDataForUser(db, Number(result.lastInsertRowid));
  console.log(`Created and seeded demo user ${DEMO_ACCOUNT.email}.`);
}
