import { coverage, groups, cutoff, threshold, total } from './setup.js';

const mean = xs => xs.length ? xs.reduce((sum, x) => sum + x.r, 0) / xs.length : null;
const diff = (a, b) => a == null || b == null ? null : a - b;
function stats(xs) {
  const n = xs.length;
  const sorted = [...xs].sort((a, b) => a.r - b.r);
  const wins = xs.filter(x => x.pnl > 0).length;
  return {
    n, avg: mean(xs), wins, win: n ? 100 * wins / n : null,
    median: n ? mean(sorted.slice(Math.floor((n - 1) / 2), Math.floor(n / 2) + 1)) : null,
    net: xs.reduce((sum, x) => sum + x.pnl, 0),
    withoutBest: mean(sorted.slice(0, -1)),
    withoutWorst: mean(sorted.slice(1)),
  };
}

// Compare trades with the same number of OTHER checks. Each stratum's
// weight is the size of its smaller side, so one-sided strata add nothing.
function matched(yes, no) {
  const bins = new Map();
  for (const [side, rows] of [no, yes].entries()) {
    for (const row of rows) {
      const other = row.count - side;
      if (!bins.has(other)) bins.set(other, [[], []]);
      bins.get(other)[side].push(row);
    }
  }
  let weight = 0, sum = 0;
  for (const [a, b] of bins.values()) {
    const w = Math.min(a.length, b.length);
    if (w) {
      sum += w * (mean(b) - mean(a));
      weight += w;
    }
  }
  return { weight, lift: weight ? sum / weight : null };
}
function compare(rows, key) {
  const withCheck = rows.filter(x => x.list[key]);
  const without = rows.filter(x => !x.list[key]);
  const yes = stats(withCheck), no = stats(without);
  const lift = diff(yes.avg, no.avg);
  const halves = [false, true].map(recent => {
    const a = withCheck.filter(x => x.recent === recent);
    const b = without.filter(x => x.recent === recent);
    return { a: mean(a), lift: diff(mean(a), mean(b)), min: Math.min(a.length, b.length) };
  });
  // Worst remaining difference after dropping any single trade from either cohort.
  const floor = Math.min(yes.withoutBest - no.avg, yes.avg - no.withoutWorst);
  const ceiling = Math.max(yes.withoutWorst - no.avg, yes.avg - no.withoutBest);
  const enough = Math.min(yes.n, no.n) >= 5 && halves.every(h => h.min >= 2);
  let status = 'Building sample';
  if (enough) {
    status = 'Mixed';
    if (Math.abs(lift) < 0.1) status = 'Little difference';
    else if (lift > 0 && floor > 0 && yes.withoutBest > 0 && halves.every(h => h.a > 0 && h.lift > 0))
      status = 'Leader';
    else if (lift < 0 && ceiling < 0 && halves.every(h => h.lift < 0)) status = 'Laggard';
  }
  return { yes, no, lift, halves, enough, status, match: matched(withCheck, without),
    floor: enough ? floor : null, ceiling: enough ? ceiling : null };
}

// Compare net P&L directly with multiples of the original risk. A rounded
// realized_r can move a campaign to the other side of a histogram boundary.
export function riskDistribution(positions) {
  const buckets = ['< −2R', '−2 to −1R', '−1 to 0R', '0 to 1R', '1 to 2R', '2 to 3R', '> 3R']
    .map(label => ({ label, count: 0 }));
  for (const p of positions) {
    if (p.status !== 'CLOSED' || p.realized_pnl == null) continue;
    const risk = Math.round(Number(p.initial_risk_amount) * 10000);
    const net = Math.round(Number(p.realized_pnl) * 10000);
    if (!Number.isFinite(risk) || risk <= 0 || !Number.isFinite(net)) continue;
    const index = net < -2 * risk ? 0 : net > 3 * risk ? 6 : Math.min(5, 3 + Math.floor(net / risk));
    buckets[index].count++;
  }
  return buckets;
}

export function analyze(positions) {
  const closed = positions.filter(p => p.status === 'CLOSED');
  const rows = [];
  for (const p of closed) {
    const setup = coverage(p.checklist);
    const time = Date.parse(p.closed_at);
    const pnl = Number(p.realized_pnl);
    const risk = Number(p.initial_risk_amount);
    if (!setup || !Number.isFinite(time) || p.realized_pnl == null || !Number.isFinite(pnl) ||
        !Number.isFinite(risk) || risk <= 0) continue;
    rows.push({ count: setup.count, list: p.checklist, time, pnl, r: pnl / risk });
  }
  rows.sort((a, b) => a.time - b.time);
  rows.forEach((x, i) => x.recent = i >= Math.floor(rows.length / 2));
  const signals = groups.flatMap(([group, , entries]) =>
    Object.entries(entries).map(([key, name]) => ({ group, key, name, ...compare(rows, key) })));
  const high = stats(rows.filter(x => x.count >= cutoff));
  const low = stats(rows.filter(x => x.count < cutoff));
  // Use exact coverage for classification. Both the chart and the table
  // use these same groups, with 100% included in the final range.
  const starts = [0, threshold, 65, 75, 85, 95];
  const bands = starts.map((start, i) => {
    const next = starts[i + 1];
    const min = Math.ceil(start * total / 100);
    const max = next ? Math.ceil(next * total / 100) - 1 : total;
    const label = i ? `${start}–${next ?? 100}%` : `<${threshold}%`;
    return { label, min, max, ...stats(rows.filter(x => x.count >= min && x.count <= max)) };
  });
  return { signals, high, low, bands, lift: diff(high.avg, low.avg), all: stats(rows), excluded: closed.length - rows.length };
}

