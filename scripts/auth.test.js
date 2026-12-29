// Run with node --test scripts/auth.test.js. No database or application boot required.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { after, before, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { mountAuth } from '../src/routes/auth.js';
import {
  createSessionToken, hashPassword, verifyPassword, verifySessionToken,
} from '../src/services/authService.js';

const random = () => randomBytes(24).toString('hex');
const username = random();
const password = random();
const config = {
  OWNER_USERNAME: username,
  OWNER_PASSWORD_HASH: await hashPassword(password),
  SESSION_SECRET: random(),
};
const readonly = { authenticated: false, mode: 'readonly', user: null };
const owner = { authenticated: true, mode: 'owner', user: { username, role: 'owner' } };
let server, base;

before(async () => {
  const app = express();
  app.set('trust proxy', 1);
  mountAuth(app);
  app.use('/api', (req, res) => res.json({ user: req.user }));
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});
beforeEach(() => { Object.assign(process.env, config); });
after(() => server.close());

function api(path, method = 'GET', headers = {}, data) {
  return fetch(base + '/api/' + path, {
    method, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data),
  });
}
const login = (credentials = { username, password }, headers) => api('auth/login', 'POST', headers, credentials);

test('password CLI enforces length and generates salted, verifiable hashes', async () => {
  const cli = value => spawnSync(process.execPath, [fileURLToPath(new URL('./hash-password.js', import.meta.url))], {
    env: { ...process.env, OWNER_PASSWORD: value }, encoding: 'utf8',
  });
  const short = cli(password.slice(0, 11));
  assert.notEqual(short.status, 0);
  assert.equal(short.stdout, '');
  const result = cli(password);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout.trim(), /^OWNER_PASSWORD_HASH=scrypt:16384:8:1:[a-f0-9]{32}:[a-f0-9]{128}$/);
  const hash = result.stdout.trim().split('=')[1];
  assert.notEqual(hash, config.OWNER_PASSWORD_HASH);
  assert.equal(await verifyPassword(password, hash), true);
  assert.equal(await verifyPassword(random(), hash), false);
  for (const bad of [null, '', hash.slice(1), hash.slice(0, -1), hash.replace('16384', '32768'),
    hash.replaceAll(':', '$'), hash + 'zz']) {
    assert.equal(await verifyPassword(password, bad), false);
  }
});

test('signed sessions reject tampering, expiry, username changes and secret rotation', t => {
  const now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const token = createSessionToken();
  const exp = now + 1209600000;
  assert.deepEqual(verifySessionToken(token), { u: username, r: 'owner', exp });
  const [body, sig] = token.split('.');
  const alter = s => (s.startsWith('a') ? 'b' : 'a') + s.slice(1);
  for (const bad of [null, '', body, token + '.', token.slice(0, -1), alter(body) + '.' + sig, body + '.' + alter(sig)])
    assert.equal(verifySessionToken(bad), null);
  process.env.OWNER_USERNAME = random();
  assert.equal(verifySessionToken(token), null);
  process.env.OWNER_USERNAME = username;
  process.env.SESSION_SECRET = random();
  assert.equal(verifySessionToken(token), null);
  process.env.SESSION_SECRET = config.SESSION_SECRET;
  Date.now.mock.mockImplementation(() => exp);
  assert.equal(verifySessionToken(token), null);
});

test('GET stays public while all write methods require a valid owner', async () => {
  const me = await api('auth/me');
  assert.equal(me.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await me.json(), readonly);
  assert.equal((await api('positions')).status, 200);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    for (const path of ['journal', 'positions/1', 'settings', 'auth/me', 'future']) {
      const res = await api(path, method, { cookie: 'gabbar_session=%invalid' });
      assert.equal(res.status, 401);
      assert.deepEqual(await res.json(), { error: 'Owner authentication required (Read-Only Mode).' });
    }
  }
});

test('missing or invalid configuration denies login and previously signed sessions', async () => {
  const cookie = 'gabbar_session=' + createSessionToken();
  for (const [key, invalid] of Object.entries({
    OWNER_USERNAME: '  ', OWNER_PASSWORD_HASH: config.OWNER_PASSWORD_HASH.slice(0, -2),
    SESSION_SECRET: 'z'.repeat(32),
  })) {
    for (const value of [undefined, invalid, '']) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
      const res = await login();
      assert.equal(res.status, 503);
      assert.deepEqual(await res.json(), { error: 'Owner auth not configured' });
      assert.deepEqual(await (await api('auth/me', 'GET', { cookie })).json(), readonly);
      assert.equal((await api('journal', 'POST', { cookie })).status, 401);
    }
    process.env[key] = config[key];
  }
  process.env.SESSION_SECRET = random().slice(0, 31);
  assert.equal((await login()).status, 503);
});

test('login, proxy cookie flags, owner writes, origin checks and logout', async () => {
  assert.equal((await login({ username: random(), password })).status, 401);
  assert.equal((await login({ username, password: random() })).status, 401);
  for (const origin of ['null', 'invalid', base + '1']) {
    assert.equal((await login(undefined, { origin })).status, 403);
  }
  const plain = await login();
  assert.doesNotMatch(plain.headers.get('set-cookie'), /; Secure/);
  const https = { 'x-forwarded-proto': 'https', origin: base.replace('http:', 'https:') };
  const res = await login(undefined, https);
  assert.deepEqual(await res.json(), owner);
  const header = res.headers.get('set-cookie');
  assert.match(header, /^gabbar_session=[\w-]+\.[\w-]+;/);
  for (const flag of ['Max-Age=1209600', 'Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax'])
    assert.ok(header.split('; ').includes(flag));
  const cookie = 'other=value; ' + header.split(';')[0] + '; last=1';
  assert.deepEqual(await (await api('auth/me', 'GET', { cookie })).json(), owner);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const write = await api('positions', method, { cookie, origin: base });
    assert.deepEqual(await write.json(), { user: owner.user });
    assert.equal((await api('positions', method, { cookie, origin: 'null' })).status, 403);
  }
  const logout = await api('auth/logout', 'POST', https);
  assert.match(logout.headers.get('set-cookie'), /^gabbar_session=; Max-Age=0;/);
  assert.deepEqual(await logout.json(), readonly);
});

test('per-IP login limit resets on success and expires after 15 minutes', async t => {
  const headers = { 'x-forwarded-for': '192.0.2.1' };
  const fail = () => login({}, headers);
  for (let i = 0; i < 9; i++) assert.equal((await fail()).status, 401);
  assert.equal((await login(undefined, headers)).status, 200);
  for (let i = 0; i < 10; i++) assert.equal((await fail()).status, 401);
  assert.equal((await login(undefined, headers)).status, 429);
  assert.equal((await login()).status, 200);
  const later = Date.now() + 15 * 60 * 1000;
  t.mock.method(Date, 'now', () => later);
  assert.equal((await login(undefined, headers)).status, 200);
});
