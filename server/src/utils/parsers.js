/**
 * Shared validation and parsing utilities for Express route handlers.
 */
export function parsePositiveIntId(raw) {
  if (typeof raw === 'number') {
    return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  }
  const str = String(raw ?? '').trim();
  if (!/^\d+$/.test(str)) return null;
  const num = Number(str);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

export function validateIdParam(paramName = 'id', label = 'record') {
  return (req, res, next) => {
    const parsed = parsePositiveIntId(req.params[paramName]);
    if (!parsed) {
      return res.status(400).json({
        error: `Invalid ${label} ID.`,
        code: 'INVALID_ID_PARAM',
      });
    }
    req.parsedIds = req.parsedIds || {};
    req.parsedIds[paramName] = parsed;
    return next();
  };
}

export function safeJsonParse(raw, fallback = null) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}
