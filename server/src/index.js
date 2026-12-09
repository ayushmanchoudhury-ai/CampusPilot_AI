import app from './app.js';
import { assertJwtSecret, config } from './config.js';
import { getDb, isTursoConfigured } from './db/database.js';
import { ensureDemoUser } from './db/seed.js';
import { getAiEngineMode } from './services/geminiClient.js';

assertJwtSecret();
const db = await getDb();
if (!config.isProduction) {
  await ensureDemoUser(db);
}

app.listen(config.port, () => {
  const mode = getAiEngineMode();
  const modeLabel =
    mode === 'gemini'
      ? `Live Google Gemini (${config.geminiModel})`
      : mode === 'demo'
        ? 'Deterministic Demo AI Engine (fallback enabled)'
        : `Gemini API Key Required (${config.geminiModel} configured, GEMINI_API_KEY missing)`;
  const dbLabel = isTursoConfigured() ? 'Turso (managed libSQL)' : `Local SQLite (${config.dbPath})`;
  console.log(
    `[CampusPilot AI] Server listening on http://localhost:${config.port} | DB: ${dbLabel} | AI Mode: ${modeLabel}`
  );
});
