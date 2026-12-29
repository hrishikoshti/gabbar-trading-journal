import { verifySessionToken } from '../services/authService.js';

export const sessionCookie = 'gabbar_session';
const writes = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function attachAuth(req, _res, next) {
  const cookie = req.headers.cookie?.split(';').map(part => part.trim())
    .find(part => part.startsWith(sessionCookie + '='));
  const session = verifySessionToken(cookie?.slice(sessionCookie.length + 1));
  req.user = session ? { username: session.u, role: session.r } : null;
  next();
}

export function requireOwner(req, res, next) {
  if (req.user) return next();
  res.status(401).json({ error: 'Owner authentication required (Read-Only Mode).' });
}

export function requireOwnerForWrites(req, res, next) {
  if (writes.has(req.method)) return requireOwner(req, res, next);
  next();
}

export function requireSameOrigin(req, res, next) {
  const origin = req.get('origin');
  if (!writes.has(req.method) || origin === undefined) return next();
  if (URL.canParse(origin)) {
    const url = new URL(origin);
    if (['http:', 'https:'].includes(url.protocol) && url.origin === origin
        && url.host === req.get('host')?.toLowerCase()) return next();
  }
  res.status(403).json({ error: 'Cross-origin request denied' });
}

const attempts = new Map();
const windowMs = 15 * 60 * 1000;
setInterval(() => {
  const cutoff = Date.now() - windowMs;
  for (const [ip, times] of attempts) {
    if (times.at(-1) <= cutoff) attempts.delete(ip);
  }
}, windowMs).unref();

export function limitLogin(req, res, next) {
  const now = Date.now();
  const times = (attempts.get(req.ip) ?? []).filter(time => time > now - windowMs);
  if (times.length >= 10) {
    res.set('Retry-After', String(Math.ceil((times[0] + windowMs - now) / 1000)));
    return res.status(429).json({ error: 'Too Many Requests' });
  }
  // Reserve a slot before async password checks so parallel attempts count too.
  times.push(now);
  attempts.set(req.ip, times);
  next();
}

export function resetLoginAttempts(ip) {
  attempts.delete(ip);
}
