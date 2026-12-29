// Run only against an EMPTY, disposable loopback test database named gabbar_test_*.
// GABBAR_TEST_DATABASE_URL is the migrator URL. GABBAR_TEST_RUNTIME_URL may be a DML-only role.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFile, readdir } from 'node:fs/promises';
import pg from 'pg';
import { checks } from '../public/js/setup.js';
import { reviewProgress } from '../public/js/levels.js';
import { hashPassword } from '../src/services/authService.js';

const admin = new URL(process.env.GABBAR_TEST_DATABASE_URL);
const runtime = new URL(process.env.GABBAR_TEST_RUNTIME_URL || admin);
assert.equal(admin.hostname, '127.0.0.1');
assert.match(admin.pathname, /^\/gabbar_test_[a-z0-9_]+$/);
assert.equal(runtime.host, admin.host);
assert.equal(runtime.pathname, admin.pathname);
const db = new pg.Client({ connectionString: admin.href });
await db.connect();
const port = Number(process.env.GABBAR_TEST_PORT || 4939);
const base = 'http://127.0.0.1:' + port;
let server, cookie;
async function api(route, body, method = body ? 'POST' : 'GET', expected = 200) {
  const headers = { 'Content-Type': 'application/json' };
  if (method !== 'GET' && cookie) headers.cookie = cookie;
  const result = await fetch(base + route, { method, headers,
    body: body && JSON.stringify(body) });
  const data = await result.json();
  assert.equal(result.status, expected, route + ' ' + JSON.stringify(data).slice(0, 300));
  if (route === '/api/auth/login') cookie = result.headers.get('set-cookie').split(';')[0];
  return data;
}
async function start() {
  cookie = null;
  const username = randomBytes(16).toString('hex');
  const password = randomBytes(24).toString('hex');
  server = spawn(process.execPath, ['src/server.js'], {
    windowsHide: true, env: { ...process.env, PORT: String(port), GABBAR_BIND_HOST: '127.0.0.1',
      OWNER_USERNAME: username, OWNER_PASSWORD_HASH: await hashPassword(password),
      SESSION_SECRET: randomBytes(32).toString('hex'),
      DATABASE_URL: runtime.href, DATABASE_ADMIN_URL: admin.href },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Test server timeout')), 15000);
    server.stdout.on('data', chunk => {
      if (String(chunk).includes('PostgreSQL ready')) { clearTimeout(timeout); resolve(); }
    });
    server.once('exit', () => { clearTimeout(timeout); reject(Error('Test server exited')); });
  });
  const health = await api('/health');
  assert.equal(health.db_name, admin.pathname.slice(1));
  assert.equal(health.db_user, runtime.username);
  assert.ok(health.migrations_applied >= 4);
  await api('/api/auth/login', { username, password });
}
async function stop() {
  if (!server || server.exitCode !== null || server.signalCode) return;
  const done = once(server, 'exit');
  server.kill();
  await done;
}
async function existing() {
  const results = {};
  for (const table of ['positions','executions','position_events','gamification_ledger','badge_unlocks','app_settings'])
    results[table] = (await db.query('SELECT * FROM ' + table + ' ORDER BY 1')).rows;
  return results;
}
try {
  const tables = await db.query("SELECT 1 FROM pg_tables WHERE schemaname='public'");
  assert.equal(tables.rowCount, 0, 'Use a new, empty test database.');
  await db.query('CREATE TABLE schema_migrations(filename text PRIMARY KEY, applied_at timestamptz DEFAULT now())');
  for (const file of (await readdir('db/migrations')).filter(f => /^00[123]_.*sql$/.test(f)).sort()) {
    await db.query(await readFile('db/migrations/' + file, 'utf8'));
    await db.query('INSERT INTO schema_migrations(filename) VALUES ($1)', [file]);
  }
  await db.query(`UPDATE app_settings SET value='1000000' WHERE key='account_capital';
    INSERT INTO positions(symbol,pivot_price,initial_stop,current_stop,initial_risk_amount,checklist,thesis)
      VALUES ('LEGACY',100,90,90,100,'{"rs":true,"vcp":false,"stage2":true,"volume":true}','Existing thesis');
    INSERT INTO executions(position_id,action,tranche_num,qty,price,avg_cost_snapshot,open_qty_after)
      VALUES(1,'INIT_BUY',1,10,100,100,10);
    INSERT INTO position_events(position_id,event_type,note) VALUES(1,'OPENED','Keep this');
    INSERT INTO gamification_ledger(position_id,event_code,title,base_xp,multiplier,xp_awarded)
      VALUES(1,'LEGACY','Existing award',5,1,5);
    INSERT INTO badge_unlocks VALUES('OLD','Existing badge','Keep','check',1,now());`);
  const publicTables = async () => (await db.query(
    "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename"
  )).rows.map(row => row.tablename);
  const originalTables = new Set(await publicTables());
  const before = await existing();
  await start();
  assert.deepEqual((await publicTables()).filter(name => !originalTables.has(name)),
    ['battle_plans', 'campaign_reviews', 'entry_sizing', 'journal_profile']);
  assert.deepEqual(await existing(), before);
  assert.equal((await api('/api/positions/1')).entry_sizing, null);
  console.log('PASS existing rows unchanged after upgrade');
  const path = '/api/journal';
  let j = await api(path);
  const post = (kind, value, extra = {}, expected) => api(path, {
    journalId: j.journalId, revision: j.revision, kind, value, ...extra,
  }, 'POST', expected);
  const legacy = { entries: [{ id: 1, symbol: 'LEGACY', day: '2025-01-01', axis: 0, note: 'First review before migration', level: 1, prompt: 'Trigger' }],
    custom: ['Patience','Risk','Review'], plans: { '1/NSE/LEGACY': { trigger: 'Break', response: 'Review', bias: 'FOMO', date: '2025-01-01' } },
    audio: { ambience_volume: 25, effects_volume: 41, hover_sounds: false } };
  j = await post('import', legacy);
  j = await post('import', { ...legacy, custom: ['Stale','',''] });
  assert.equal(j.entries.length, 1);
  assert.deepEqual(j.custom, legacy.custom);
  assert.equal(j.plans['1/NSE/LEGACY'].bias, 'FOMO');
  assert.equal((await api('/api/settings')).hover_sounds, false);
  // An invalid plan must roll back all reviews in the same import, even ones
  // that have already made it through validation and the INSERT.
  await post('import', { ...legacy, entries: [{ ...legacy.entries[0], day: '2025-01-02' }],
    plans: { '1/NSE/LEGACY': { trigger: '' } } }, {}, 400);
  assert.deepEqual((await api(path)).entries, j.entries);
  const stale = j.revision;
  j = await post('goals', ['Calm', 'Stop', 'Fills']);
  await post('goals', legacy.custom, { revision: stale }, 409);
  await post('plan', { trigger: '', response: '' }, { id: 1 }, 400);
  j = await post('plan', { trigger: 'Above pivot', response: 'Check stop', bias: 'Chasing' }, { id: 1 });
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const entry = { ...legacy.entries[0], day: today, axis: 1 };
  j = await post('review', entry);
  await post('review', entry, {}, 409);
  j = await post('review', { ...entry, axis: 2 });
  assert.equal(reviewProgress(j.entries).number, 2);
  await post('review', { ...entry, level: 2 }, {}, 409);
  assert.equal((await api(path)).revision, j.revision);
  console.log('PASS import, concurrent edit protection, daily uniqueness and level progression');
  const checklist = Object.fromEntries(Object.keys(checks).map((key, i) => [key, i < 16]));
  const trade = { symbol: 'SYNC', exchange: 'NSE', setup_tag: 'SEPA CANSLIM', market_stage: 'Stage 2',
    price: 200, initial_stop: 190, pivot_price: 199, qty: 900, fees: 20, checklist,
    calculator: { price: 199, stop: 190, fees: 10 }, tags: ['testing'], thesis: 'Recorded at entry' };
  const root = '/api/positions';
  await api(root, { ...trade, calculator: { price: 50, stop: 60, fees: 2 } }, 'POST', 400);
  assert.equal((await api(root)).length, 1);
  const { position } = await api(root, trade, 'POST', 201);
  const campaign = root + '/' + position.id;
  const s = position.entry_sizing;
  assert.deepEqual(position.checklist, checklist);
  assert.equal(s.risk_budget, 10000);
  assert.equal(s.recommended_qty, 998);
  assert.equal(s.actual_risk, 9020);
  assert.equal(s.calculator.qty, 1110);
  assert.equal(s.open_risk, 100);
  await api(campaign + '/add', { qty: 50, price: 205, fees: 5 }, 'POST', 201);
  await api(campaign + '/exit', { qty: 150, price: 210, fees: 10 }, 'POST', 201);
  await api(campaign + '/stop', { new_stop: 202, note: 'Protect gain' }, 'PATCH');
  await api(root + '/executions/' + position.executions[0].id, { price: 201 }, 'PATCH');
  await api(campaign + '/exit', { qty: 800, price: 230, fees: 10 }, 'POST', 201);
  const updated = await api(campaign);
  assert.equal(updated.status, 'CLOSED');
  assert.equal(updated.open_qty, 0);
  assert.deepEqual(updated.entry_sizing, s);
  assert.equal((await api('/api/analytics')).closed_count, 1);
  await api('/api/gamification');
  const prefs = { active_skin: 'mario', ambience_volume: 0, effects_volume: 73, hover_sounds: true, account_capital: 500000 };
  await api('/api/settings', prefs, 'PUT');
  await api('/api/settings', { effects_volume: 105, account_capital: 111 }, 'PUT', 400);
  await stop();
  await start();
  assert.deepEqual((await api(campaign)).entry_sizing, s);
  assert.deepEqual((await api(path)).entries, j.entries);
  assert.deepEqual((await api(path)).plans, j.plans);
  assert.deepEqual((await api(path)).custom, j.custom);
  const settings = await api('/api/settings');
  for (const [k,v] of Object.entries(prefs)) assert.equal(settings[k], v);
  assert.deepEqual((await api('/api/positions/1')).checklist, before.positions[0].checklist);
  console.log('PASS sizing, fills, stop, partial/full exits, replay, analytics, settings and restart');
} finally {
  await stop();
  await db.end();
}
