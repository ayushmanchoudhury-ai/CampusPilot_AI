import { GoogleGenAI } from '@google/genai';
import { config } from '../config.js';

export class GeminiApiError extends Error {
  constructor(message, statusCode = 502, code = 'GEMINI_API_ERROR') {
    super(message);
    this.name = 'GeminiApiError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function isGeminiConfigured() {
  return Boolean(config.geminiApiKey && config.geminiApiKey.trim().length > 0);
}

export function getAiEngineMode() {
  if (isGeminiConfigured()) return 'gemini';
  if (config.allowDemoFallback) return 'demo';
  return 'unconfigured';
}

function sanitizeErrorMessage(rawMessage) {
  let msg = String(rawMessage || 'Google Gemini API request failed.');
  if (config.geminiApiKey) {
    msg = msg.split(config.geminiApiKey).join('[REDACTED]');
  }
  return msg;
}

function mapGeminiError(err) {
  if (err instanceof GeminiApiError) return err;

  const status = Number(err?.status || err?.statusCode || 0);
  const rawMsg = sanitizeErrorMessage(err?.message || '');

  // Try parsing JSON error payload embedded in SDK message if present
  let detail = rawMsg;
  try {
    const jsonStart = rawMsg.indexOf('{');
    if (jsonStart !== -1) {
      const parsed = JSON.parse(rawMsg.slice(jsonStart));
      if (parsed?.error?.message) {
        detail = sanitizeErrorMessage(parsed.error.message);
      }
    }
  } catch {
    // keep rawMsg
  }

  if (status === 401 || status === 403 || /API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(detail)) {
    return new GeminiApiError(
      `Google Gemini authentication failed: ${detail}. Please verify GEMINI_API_KEY in your root .env file.`,
      401,
      'GEMINI_AUTH_ERROR'
    );
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(detail)) {
    return new GeminiApiError(
      `Google Gemini rate limit or quota exceeded: ${detail}`,
      429,
      'GEMINI_QUOTA_EXCEEDED'
    );
  }
  if (status === 404 || /not found|not supported for generateContent/i.test(detail)) {
    return new GeminiApiError(
      `Gemini model "${config.geminiModel}" error: ${detail}`,
      502,
      'GEMINI_MODEL_ERROR'
    );
  }
  if (err?.name === 'AbortError' || /timeout|ETIMEDOUT|ECONNREFUSED|fetch failed/i.test(detail)) {
    return new GeminiApiError(
      `Network timeout or connection failure calling Google Gemini API: ${detail}`,
      504,
      'GEMINI_NETWORK_ERROR'
    );
  }

  return new GeminiApiError(
    `Google Gemini API error${status ? ` (${status})` : ''}: ${detail}`,
    status >= 400 && status < 600 ? status : 502,
    'GEMINI_API_ERROR'
  );
}

let cachedClientKey = '';
let cachedClient = null;

function getClient() {
  if (!isGeminiConfigured()) {
    throw new GeminiApiError(
      'GEMINI_API_KEY is not configured in the root .env file. Please add a valid Google Gemini API key and restart the server.',
      503,
      'GEMINI_KEY_MISSING'
    );
  }
  if (!cachedClient || cachedClientKey !== config.geminiApiKey) {
    cachedClientKey = config.geminiApiKey;
    cachedClient = new GoogleGenAI({ apiKey: config.geminiApiKey });
  }
  return cachedClient;
}

/**
 * Calls Google Gemini generateContent via the official @google/genai SDK
 * using config.geminiModel and optional function declarations.
 */
export async function callGeminiGenerateContent({
  contents,
  systemInstruction,
  tools,
  generationConfig = {},
}) {
  const ai = getClient();

  const requestConfig = {
    ...generationConfig,
    abortSignal: AbortSignal.timeout(30000),
  };

  if (systemInstruction) {
    requestConfig.systemInstruction = systemInstruction;
  }
  if (tools && tools.length > 0) {
    requestConfig.tools = tools;
  }

  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await ai.models.generateContent({
        model: config.geminiModel,
        contents,
        config: {
          ...requestConfig,
          abortSignal: AbortSignal.timeout(30000),
        },
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      const isTransient503 = mapped.statusCode === 503 && mapped.code !== 'GEMINI_KEY_MISSING';
      if (isTransient503 && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      throw mapped;
    }
  }
}
