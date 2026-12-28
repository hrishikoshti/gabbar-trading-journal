// Run with node --test public/tools/setup.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checks, coverage, groups, sizePlan } from '../js/setup.js';
import { analyze, riskDistribution } from '../js/edge.js';

const list = n => Object.fromEntries(Object.keys(checks).map((k, i) => [k, i < n]));
const rules = { account_capital: 1000000, max_risk_per_trade_pct: 1, max_portfolio_heat_pct: 6 };
const account = { total_open_risk: 0, deployed_capital: 0 };
const plan = (n, limits = {}, analytics = {}) =>
  sizePlan(coverage(list(n)).tier, { ...rules, ...limits }, { ...account, ...analytics }, 200, 190, 20);

test('all groups have unique persisted IDs and missing answers are unscored', () => {
  assert.deepEqual(groups.map(g => Object.keys(g[2]).length), [12, 6, 5, 4, 2]);
  assert.equal(Object.keys(checks).length, 29);
  assert.equal(coverage(list(0)).percent, 0);
  assert.equal(coverage(list(29)).percent, 100);
  assert.equal(coverage({ stage2: true, vcp: false, volume: true, rs: false }), null);
  assert.equal(coverage({ ...list(29), midcap: 'false' }), null);
});
test('the 55% breakpoint changes size, including entry fees', () => {
  assert.equal(plan(15).qty, 498);
  assert.equal(plan(16).qty, 998);
  assert.equal(plan(16).risk, 10000);
  assert.equal(plan(16).cost, 199620);
  assert.equal(plan(29).qty, 998);
});
test('trade limits, heat, cash and invalid stops', () => {
  assert.equal(plan(29, { max_risk_per_trade_pct: 0.3 }).qty, 298);
  assert.equal(plan(29, {}, { total_open_risk: 59000 }).qty, 98);
  assert.equal(plan(29, {}, { total_open_risk: 60000 }).qty, 0);
  assert.equal(plan(29, {}, { deployed_capital: 999000 }).qty, 4);
  assert.equal(plan(15, {}, { deployed_capital: 1100000 }).qty, 0);
  assert.equal(sizePlan(1, rules, account, 199, 199).qty, null);
  assert.equal(sizePlan(1, rules, account, 100.12, 100.02).qty, 9988);
  assert.equal(sizePlan(1, rules, account, 50.12, 49.12).qty, 10000);
});
const closed = (i, n, r) => ({
  status: 'CLOSED', closed_at: new Date(i * 86400000).toISOString(), checklist: list(n),
  realized_pnl: String(r * 100), initial_risk_amount: '100',
});
const sample = (yes, no) => Array.from({ length: 12 }, (_, i) => closed(i, i % 2, i % 2 ? yes : no));
test('excludes partial exits, unscored entries and zero initial risk', () => {
  const result = analyze([{ ...closed(1, 29, 8), status: 'OPEN' }, { ...closed(1, 0, 1), checklist: {} },
    { ...closed(1, 10, 1), initial_risk_amount: 0 }, closed(2, 15, -1), closed(3, 16, 2)]);
  assert.equal(result.all.n, 2);
  assert.equal(result.excluded, 2);
  assert.equal(result.all.median, 0.5);
  assert.equal(result.lift, 3);
  assert.equal(result.high.win, 100);
  assert.deepEqual(result.bands.map(x => x.n), [1, 1, 0, 0, 0, 0]);
  assert.equal(result.signals[15].status, 'Building sample');
  assert.equal(result.signals[15].match.lift, 3);
  assert.equal(result.signals[0].lift, null);
  assert.equal(analyze([]).all.avg, null);
});
test('ranks only repeatable differences with both cohorts represented over time', () => {
  const first = rows => analyze(rows).signals[0];
  assert.equal(first(sample(1, -1).reverse()).status, 'Leader');
  assert.equal(first(sample(-1, 1)).status, 'Laggard');
  assert.equal(first(sample(0.99, 1)).status, 'Little difference');
  assert.equal(first(sample(-1, -2)).status, 'Mixed');
  assert.equal(first(sample(1, -1).slice(0, 9)).status, 'Building sample');
  const oneWinner = sample(0, -1);
  oneWinner[1] = closed(1, 1, 40);
  assert.equal(first(oneWinner).status, 'Mixed');
  const regime = sample(1, -1);
  regime[7] = closed(7, 1, -7);
  assert.equal(first(regime).status, 'Mixed');
  assert.equal(first(sample(1, -1).map((p, i) => ({ ...p, checklist: list(i < 6 ? 0 : 1) }))).status, 'Building sample');
});


test('win-rate chart covers all 30 possible scores and keeps empty bands separate from losses', () => {
  const { bands } = analyze(Array.from({ length: 30 }, (_, i) => closed(i, i, i <= 15 ? -1 : 1)));
  assert.deepEqual(bands.map(b => b.n), [16, 3, 3, 3, 3, 2]);
  assert.deepEqual(bands.map(b => b.win), [0, 100, 100, 100, 100, 100]);
  const sparse = analyze([closed(0, 16, 0), { ...closed(1, 16, 1), status: 'OPEN' }]);
  assert.equal(sparse.bands[0].win, null);
  assert.equal(sparse.bands[1].win, 0);
});
test('R distribution uses net results, counts each boundary once and includes older closes', () => {
  const returns = [-2.001, -2, -1, -0.001, 0, 0.999, 1, 2, 3, 3.001];
  const positions = returns.map((r, i) => ({ ...closed(i, 0, r), checklist: {}, realized_r: Math.round(r) }));
  positions.push({ ...closed(12, 0, 1), status: 'OPEN' }, { ...closed(13, 0, 1), initial_risk_amount: 0 });
  assert.deepEqual(riskDistribution(positions).map(b => b.count), [1, 1, 2, 2, 1, 2, 1]);
  assert.equal(riskDistribution([]).some(b => b.count), false);
});

