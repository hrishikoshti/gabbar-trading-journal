import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const params = { N: 16384, r: 8, p: 1 };
const prefix = `scrypt:${params.N}:${params.r}:${params.p}:`;
export const sessionLifetime = 14 * 24 * 60 * 60 * 1000;

export async function hashPassword(password) {
  if (typeof password !== 'string' || Array.from(password).length < 12)
    throw new Error('Password must be at least 12 characters.');
  const salt = randomBytes(16);
  const key = await derive(password, salt, 64, params);
  return prefix + salt.toString('hex') + ':' + key.toString('hex');
}

// Only accept the supported work factors and exact salt/key sizes before invoking scrypt.
function parseHash(value) {
  if (typeof value !== 'string' || !value.startsWith(prefix)) return null;
  return /^([a-f0-9]{32}):([a-f0-9]{128})$/i.exec(value.slice(prefix.length));
}

export async function verifyPassword(password, storedHash) {
  const fields = parseHash(storedHash);
  if (!fields || typeof password !== 'string') return false;
  const expected = Buffer.from(fields[2], 'hex');
  const actual = await derive(password, Buffer.from(fields[1], 'hex'), 64, params);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function authConfigured() {
  const { OWNER_USERNAME: username, OWNER_PASSWORD_HASH, SESSION_SECRET } = process.env;
  return !!username && username.trim() === username && !/[\x00-\x1f\x7f]/.test(username)
    && !!parseHash(OWNER_PASSWORD_HASH) && /^[a-f0-9]{32,}$/i.test(SESSION_SECRET ?? '');
}

function sign(payload) {
  return createHmac('sha256', process.env.SESSION_SECRET).update(payload).digest('base64url');
}

export function createSessionToken() {
  if (!authConfigured()) throw new Error('Owner auth not configured');
  const payload = Buffer.from(JSON.stringify({
    u: process.env.OWNER_USERNAME, r: 'owner', exp: Date.now() + sessionLifetime,
  })).toString('base64url');
  return payload + '.' + sign(payload);
}

export function verifySessionToken(token) {
  if (!authConfigured() || typeof token !== 'string') return null;
  const parts = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!parts) return null;
  const [, payload, signature] = parts;
  // Compare canonical encodings so alternate encodings of the same bytes also fail.
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(sign(payload)))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (data?.u !== process.env.OWNER_USERNAME || data.r !== 'owner'
        || !Number.isSafeInteger(data.exp) || data.exp <= Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}
