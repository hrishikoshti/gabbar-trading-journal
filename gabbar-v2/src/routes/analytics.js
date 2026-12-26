import { Router } from 'express';
import { pool } from '../config/db.js';
import { round2 } from '../services/accounting.js';

const router = Router();

router.get('/', async (_req, res) => {
  const [{ rows: positions }, { rows: settings }, { rows: exitCurve }] = await Promise.all([
    pool.query(`SELECT * FROM v_position_summary ORDER BY opened_at ASC`),
    pool.query(`SELECT key, value FROM app_settings`),
    pool.query(`
      SELECT e.executed_at, p.symbol, e.realized_pnl
      FROM executions e
      JOIN positions p ON p.id = e.position_id
      WHERE e.realized_pnl <> 0
      ORDER BY e.executed_at ASC, e.id ASC
    `)
  ]);

  const s = Object.fromEntries(settings.map((r) => [r.key, r.value]));
  const capital = Number(s.account_capital ?? 500000);
  const openPos = positions.filter((p) => p.status === 'OPEN');
  const closedPos = positions.filter((p) => p.status === 'CLOSED');

  const totalRealizedPnl = round2(positions.reduce((acc, p) => acc + Number(p.realized_pnl || 0), 0));
  const totalOpenRisk = round2(openPos.reduce((acc, p) => acc + Number(p.open_risk || 0), 0));
  const totalExposure = round2(openPos.reduce((acc, p) => acc + Number(p.open_exposure || 0), 0));
  const portfolioHeatPct = capital > 0 ? round2((totalOpenRisk / capital) * 100) : 0;
  const deployedPct = capital > 0 ? round2((totalExposure / capital) * 100) : 0;
  const freeRollCount = openPos.filter((p) => Number(p.current_stop) >= Number(p.avg_cost) || Number(p.worst_case_pnl) >= 0).length;

  const winners = closedPos.filter((p) => Number(p.realized_pnl) > 0);
  const losers = closedPos.filter((p) => Number(p.realized_pnl) < 0);
  const winRate = closedPos.length > 0 ? round2((winners.length / closedPos.length) * 100) : 0;
  const grossWin = winners.reduce((a, p) => a + Number(p.realized_pnl), 0);
  const grossLoss = Math.abs(losers.reduce((a, p) => a + Number(p.realized_pnl), 0));
  const profitFactor = grossLoss > 0 ? round2(grossWin / grossLoss) : grossWin > 0 ? 9.99 : 0;
  const avgR = closedPos.length > 0
    ? round2(closedPos.reduce((a, p) => a + Number(p.realized_r || 0), 0) / closedPos.length)
    : 0;

  let runningEquity = capital;
  const equitySeries = [{ label: 'Start', value: round2(capital), symbol: 'INIT' }];
  for (const row of exitCurve) {
    runningEquity += Number(row.realized_pnl || 0);
    equitySeries.push({
      label: new Date(row.executed_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
      value: round2(runningEquity),
      symbol: row.symbol,
      delta: round2(row.realized_pnl)
    });
  }

  const rDistribution = closedPos.map((p) => ({
    symbol: p.symbol,
    r: Number(p.realized_r || 0),
    pnl: round2(p.realized_pnl)
  }));

  res.json({
    account_capital: capital,
    current_equity: round2(capital + totalRealizedPnl),
    total_realized_pnl: totalRealizedPnl,
    open_count: openPos.length,
    closed_count: closedPos.length,
    free_roll_count: freeRollCount,
    total_open_risk: totalOpenRisk,
    portfolio_heat_pct: portfolioHeatPct,
    max_portfolio_heat_pct: Number(s.max_portfolio_heat_pct ?? 6),
    deployed_capital: totalExposure,
    deployed_pct: deployedPct,
    win_rate: winRate,
    profit_factor: profitFactor,
    avg_r: avgR,
    equity_series: equitySeries,
    r_distribution: rDistribution
  });
});

export default router;
