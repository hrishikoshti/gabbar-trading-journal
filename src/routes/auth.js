import express from 'express';
import {
  attachAuth, requireSameOrigin, requireOwnerForWrites, limitLogin, resetLoginAttempts, sessionCookie,
} from '../middleware/auth.js';
import { authConfigured, createSessionToken, sessionLifetime, verifyPassword } from '../services/authService.js';

const router = express.Router();

function cookieOptions(req, maxAge) {
  return {
    httpOnly: true, sameSite: 'lax', path: '/', maxAge,
    secure: req.secure || req.get('x-forwarded-proto') === 'https',
  };
}

function status(user) {
  return { authenticated: !!user, mode: user ? 'owner' : 'readonly', user };
}

router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/me', (req, res) => res.json(status(req.user)));

function requireConfiguration(_req, res, next) {
  if (!authConfigured()) return res.status(503).json({ error: 'Owner auth not configured' });
  next();
}

router.post('/login', requireConfiguration, express.json({ limit: '16kb' }), limitLogin, async (req, res) => {
  const { username, password } = req.body ?? {};
  const valid = await verifyPassword(password, process.env.OWNER_PASSWORD_HASH);
  if (!valid || username !== process.env.OWNER_USERNAME)
    return res.status(401).json({ error: 'Invalid username or password' });

  resetLoginAttempts(req.ip);
  res.cookie(sessionCookie, createSessionToken(), cookieOptions(req, sessionLifetime));
  res.json(status({ username, role: 'owner' }));
});

router.post('/logout', (req, res) => {
  res.cookie(sessionCookie, '', cookieOptions(req, 0));
  res.json(status(null));
});

export function mountAuth(app) {
  app.use('/api', attachAuth, requireSameOrigin);
  app.use('/api/auth', router);
  // Only login and logout handle writes before this gate, including for future API routes.
  app.use('/api', requireOwnerForWrites);
}
