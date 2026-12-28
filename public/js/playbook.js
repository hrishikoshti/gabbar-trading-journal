import { position } from './api.js';
import { esc, num, pct, button, icon } from './ui.js';
export const quotes = {
  entry: [
    'With each buy order I enter, I know the exact price where I am going to sell at a loss if things don’t work out as expected.',
    'Mark Minervini',
  ],
  facts: [
    'Personal opinions, feelings, hopes, and beliefs about the stock market are usually wrong and often dangerous. Facts and markets, on the other hand, are seldom wrong.',
    'William O’Neil',
  ],
  brakes: ['Trading without a stop-loss is like driving a car without brakes.', 'Mark Minervini'],
  chase: ['Four very dangerous words: ‘Just this one time.’', 'Mark Minervini'],
  add: ['When you appear to be right, always follow up.', 'William O’Neil'],
  profit: [
    'Once I make a profit, that money belongs to me. Yesterday’s profit is part of today’s principal.',
    'Mark Minervini',
  ],
  loss: [
    'The whole secret to winning big in the stock market is not to be right all the time, but to lose the least amount possible when you’re wrong.',
    'William O’Neil',
  ],
  learn: ['Winning teaches you nothing. Losing can be the greatest teacher of all.', 'Stan Weinstein'],
  win: ['If you take care of the downside, the upside takes care of itself.', 'Mark Minervini'],
};
export const quote = (key) => `<blockquote>“${quotes[key][0]}” <cite>— ${quotes[key][1]}</cite></blockquote>`;
export async function playbook({ positions, rules, analytics: a }) {
  const rows = positions.filter((p) => p.status === 'OPEN');
  const ps = [];
  for (let i = 0; i < rows.length; i += 5)
    ps.push(...(await Promise.all(rows.slice(i, i + 5).map((p) => position(p.id)))));
  const cap = Math.min(8, rules.max_stop_pct),
    ext = Math.min(5, rules.max_pivot_ext_pct);
  const ruleset = [
    [
      'Hard stop · 7–8%',
      'O’Neil / Minervini · Keep losses small. Checking entry and current distance against ' + pct(cap) + '.',
      (p) => {
        const first = p.executions[0].price;
        const n =
          Math.max((first - p.initial_stop) / first, (p.avg_cost - p.current_stop) / p.avg_cost) * 100;
        return n > cap + 0.00001 && pct(n) + ' stop distance';
      },
    ],
    [
      'Pivot buy zone · 0–5%',
      'Buy near the pivot. Checking initial entries against ' + pct(ext) + '.',
      (p) => {
        const n = p.executions[0].pivot_ext_pct;
        return (n < 0 || n > ext) && pct(n) + ' from pivot';
      },
    ],
    [
      'Scale into strength',
      'Never average down or widen a stop. Check all historical adds and stop changes.',
      (p) => {
        const down = p.executions.some(
          (e, i) => e.action === 'ADD' && +e.price < +p.executions[i - 1]?.avg_cost_snapshot,
        );
        const lower = p.events.some((e) => e.event_type === 'STOP_LOWERED');
        return [down && 'averaged down', lower && 'stop lowered'].filter(Boolean).join(', ');
      },
    ],
    [
      '50% rule & Free-Roll',
      'Minervini · Review unprotected partials. Lock in gains on remaining shares.',
      (p) =>
        !p.is_free_roll &&
        p.exit_count > 0 &&
        pct((p.total_sold_qty / p.total_bought_qty) * 100) + ' sold, still at risk',
    ],
    [
      'Stage 2 & time stops',
      'Weinstein / Minervini · Review campaigns outside Stage 2 or without a profit cushion after 18 days.',
      (p) =>
        p.market_stage !== 'Stage 2'
          ? p.market_stage
          : p.days_held >= 18 && p.worst_case_pnl <= 0 && num(p.days_held) + ' days without a cushion',
    ],
    [
      'Portfolio heat & results',
      `Heat ${pct(a.portfolio_heat_pct)} / ${pct(rules.max_portfolio_heat_pct)}. Review risk above ${pct(rules.max_risk_per_trade_pct)} per trade and results within 7 days.`,
      (p) =>
        [
          p.open_risk_pct > rules.max_risk_per_trade_pct && pct(p.open_risk_pct) + ' risk',
          p.catalyst_days_left != null &&
            p.catalyst_days_left >= 0 &&
            p.catalyst_days_left <= 7 &&
            'results in ' + num(p.catalyst_days_left) + 'd',
        ]
          .filter(Boolean)
          .join(', '),
    ],
  ];
  return ruleset
    .map(([title, desc, check], i) => {
      const flags = ps.map((p) => [p, check(p)]).filter(([, v]) => v);
      const over = i === 5 && a.portfolio_heat_pct > rules.max_portfolio_heat_pct;
      return `<section class="rule"><h3 class="${flags.length || over ? 'warn' : 'gain'}">${icon(flags.length || over ? 'info' : 'check')} ${title}</h3><p>${desc}</p>
      ${over ? '<b class="loss">Portfolio heat cap exceeded</b>' : ''}
      ${flags.map(([p, v]) => button('audit', esc(p.symbol) + ' · ' + esc(v), 'link', `data-id="${esc(p.id)}"`)).join('')}</section>`;
    })
    .join('');
}
