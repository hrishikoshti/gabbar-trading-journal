import { coverage, sizePlan, total } from '../../public/js/setup.js';
import { round2, round4 } from './accounting.js';

// Called before inserting a campaign, while the portfolio still excludes its fill.
export async function prepareSizing(client, payload, rules) {
  const score = coverage(payload.checklist);
  if (!score) return null; // Preserve support for earlier API clients.
  const { rows: [portfolio] } = await client.query(`SELECT
    COALESCE(sum(open_risk),0) AS total_open_risk, COALESCE(sum(open_exposure),0) AS deployed_capital
    FROM v_position_summary WHERE status='OPEN'`);
  const analytics = {
    total_open_risk: round2(portfolio.total_open_risk), deployed_capital: round2(portfolio.deployed_capital)
  };
  const calculate = (price, stop, fees) => {
    const plan = sizePlan(score.tier, rules, analytics, price, stop, fees);
    if (plan.qty == null || !Number.isSafeInteger(plan.qty)) {
      throw Object.assign(new Error('Invalid sizing inputs. Check the fill, fees and stop.'), { status: 400 });
    }
    return plan;
  };
  const price = Number(payload.price), stop = Number(payload.initial_stop), fees = Number(payload.fees ?? 0);
  const actual = calculate(price, stop, fees);
  let calculator = null;
  if (payload.calculator) {
    const p = payload.calculator;
    const estimate = calculate(p.price, p.stop, p.fees);
    calculator = { price: p.price, stop: p.stop, fees: p.fees, qty: estimate.qty,
      risk: round4(estimate.risk), limit: estimate.limit };
  }
  return [score.count, total, score.tier, rules.account_capital, rules.max_risk_per_trade_pct,
    rules.max_portfolio_heat_pct, analytics.total_open_risk, analytics.deployed_capital,
    actual.budget, actual.qty, payload.qty, round4(actual.gap * Number(payload.qty) + fees),
    price, stop, fees, actual.limit, calculator];
}
export async function saveSizing(client, id, values) {
  if (!values) return;
  await client.query(`INSERT INTO entry_sizing
    (position_id,checked_count,check_count,tier_pct,account_capital,trade_cap_pct,heat_cap_pct,
     open_risk,deployed_capital,risk_budget,recommended_qty,actual_qty,actual_risk,fill_price,
     initial_stop,fees,limiting_factor,calculator)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`, [id, ...values]);
}
