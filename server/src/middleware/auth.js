import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { getDb } from '../db/database.js';

const COOKIE_NAME = 'campuspilot_token';

export function signAuthToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email },
    config.jwtSecret,
    { expiresIn: '7d' }
  );
}

export function setAuthCookie(res, token) {
  const isProd = config.nodeEnv === 'production';
  const crossSite = Boolean(process.env.VERCEL ? false : config.clientOrigin.includes('https://'));
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: isProd && crossSite ? 'none' : 'lax',
    secure: isProd,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res) {
  const isProd = config.nodeEnv === 'production';
  const crossSite = Boolean(process.env.VERCEL ? false : config.clientOrigin.includes('https://'));
  res.clearCookie(COOKIE_NAME, {
    path: '/',
    sameSite: isProd && crossSite ? 'none' : 'lax',
    secure: isProd,
  });
}

export function sanitizeUser(row) {
  if (!row) return null;
  const { password_hash: _ignored, ...safe } = row;
  return safe;
}

export async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const token = req.cookies?.[COOKIE_NAME] || bearerToken;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
  }

  try {
    const db = await getDb();
    const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(Number(payload.sub));
    if (!user) {
      return res.status(401).json({ error: 'User account not found.' });
    }

    req.user = sanitizeUser(user);
    return next();
  } catch (err) {
    return next(err);
  }
}
