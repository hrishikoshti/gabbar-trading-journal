// Stable IDs are persisted as explicit booleans in the campaign's checklist.
export const groups = [
  ['Fundamental power-ups', 'bolt', {
    epsRecent: 'EPS growth > 40% (recent qtr)',
    eps3Q: '3-qtr EPS accelerating',
    epsAnnual: 'Annual EPS growth > 25%',
    epsStable: 'EPS stability < 25',
    epsHigh: 'Annual EPS at all-time high',
    epsQuarterVsYear: 'Qtr EPS growth > annual EPS growth',
    salesGrowth: 'Sales growth > 25%',
    sales3Q: '3-qtr sales accelerating',
    roe17: 'ROE > 17%',
    margins17: 'Margins > 17%',
    epsAnnualAccelerating: 'Annual EPS accelerating',
    marginsHighOrRising: 'Margins at ATH or accelerating',
  }],
  ['Technical power-ups', 'analytics', {
    validPivot: 'Valid pivot point',
    maStack: 'MA stack 50 > 150 > 200',
    baseDepth: 'Base depth < 30%',
    volumeDryUp: 'Volume dry-up in base',
    near10Week: 'Price near 10-week SMA',
    near52High: 'Price near 52-week high',
  }],
  ['Liquidity & float', 'wallet', {
    averageVolume: 'Avg volume > 200,000',
    turnover20: '20-day turnover > ₹5 Cr',
    promoter50: 'Promoter holding > 50%',
    floatCap: 'Float market cap ₹300–1,500 Cr',
    surveillanceClear: 'No ASM / GSM flags',
  }],
  ['Comparative strength', 'trophy', {
    rs80: 'RS rating > 80',
    buyerDemand: 'Buyer demand rating A/B',
    groupRank: 'Group rank < 40',
    leader: 'Industry leader',
  }],
  ['Market state', 'layers', {
    uptrend: 'Confirmed uptrend (index)',
    midcap: 'Midcap index supportive',
  }],
];
export const checks = Object.assign({}, ...groups.map(([, , entries]) => entries));
const keys = Object.keys(checks);
export const total = keys.length;
export const threshold = 55;
export const cutoff = Math.ceil(total * threshold / 100);

export function coverage(list) {
  if (!keys.every(k => typeof list?.[k] === 'boolean')) return null;
  const count = keys.filter(k => list[k]).length;
  return { count, percent: 100 * count / total, tier: count >= cutoff ? 1 : 0.5 };
}
export function scoreTag(p) {
  const setup = coverage(p.checklist);
  return setup ? ` · ${setup.count}/${total} checks` : '';
}

// Inputs use the same rupee precision as execution prices. Floor to a whole share.
export function sizePlan(tier, rules, analytics, price, stop, fees = 0) {
  const capital = Number(rules.account_capital);
  const rate = Math.min(tier, +rules.max_risk_per_trade_pct);
  const heat = Math.max(0, capital * rules.max_portfolio_heat_pct / 100 - analytics.total_open_risk);
  const available = Math.max(0, capital - analytics.deployed_capital);
  const budget = Math.max(0, Math.min(heat, capital * rate / 100));
  const limit = heat < capital * rate / 100 ? 'Portfolio heat' : rate < tier ? 'Account risk cap' : 'Setup risk';
  const result = { rate, heat, available, budget, limit, qty: null };
  if (![price, stop, fees, capital, available, budget].every(Number.isFinite) ||
      !(price > stop && stop > 0 && fees >= 0 && capital > 0)) return result;
  const units = n => Math.round(n * 10000);
  const gap = units(price) - units(stop);
  if (gap <= 0) return result;
  const capacity = n => Math.floor(n * 10000 + 1e-6) - units(fees);
  const byRisk = Math.floor(capacity(budget) / gap);
  const byCash = Math.floor(capacity(available) / units(price));
  const qty = Math.max(0, Math.min(byRisk, byCash));
  return { ...result, qty, gap: gap / 10000, cost: qty * price + (qty ? fees : 0),
    risk: qty * gap / 10000 + (qty ? fees : 0), limit: byCash < byRisk ? 'Available capital' : limit };
}

