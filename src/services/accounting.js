/**
 * GABBAR v2.0 — Chronological Running Weighted-Average Cost Basis & Risk Engine
 *
 * Pure domain module (zero DB dependency) — fully unit-testable and deterministic.
 * Tracks openCostBasis exactly to avoid cumulative IEEE-754 rounding drift across
 * alternating INIT_BUY -> ADD -> EXIT -> ADD -> EXIT sequences.
 */

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
export const round4 = (n) => Math.round((Number(n) + Number.EPSILON) * 10000) / 10000;

/**
 * Replays a position's executions in strict chronological order.
 *
 * @param {Array} executions - [{ id?, action: 'INIT_BUY'|'ADD'|'EXIT', qty, price, fees?, executed_at }]
 * @param {number} pivotPrice - Locked entry pivot price
 * @param {number} initialStop - Locked initial stop-loss price
 * @param {number} currentStop - Active trailing stop-loss price
 * @param {number} accountCapital - Total trading equity (for weight & heat %)
 */
export function replayPosition({
  executions,
  pivotPrice,
  initialStop,
  currentStop,
  accountCapital = 500000
}) {
  if (!Array.isArray(executions) || executions.length === 0) {
    throw new Error('A position must have at least one INIT_BUY execution.');
  }

  // Chronological sort: executed_at ASC, then id ASC (or original index)
  const ordered = executions
    .map((e, idx) => ({ ...e, _idx: idx }))
    .sort((a, b) => {
      const ta = new Date(a.executed_at || 0).getTime();
      const tb = new Date(b.executed_at || 0).getTime();
      if (ta !== tb) return ta - tb;
      const ia = a.id ?? a._idx;
      const ib = b.id ?? b._idx;
      return ia - ib;
    });

  if (ordered[0].action !== 'INIT_BUY') {
    throw new Error('First chronological execution must be INIT_BUY.');
  }

  let openQty = 0;
  let openCostBasis = 0;
  let totalRealizedPnl = 0;
  let totalFees = 0;
  let totalBuyValue = 0;
  let totalSellValue = 0;
  let buyTranche = 0;
  let exitTranche = 0;
  let initialRiskAmount = 0;

  const computedExecutions = [];

  for (let i = 0; i < ordered.length; i++) {
    const ex = ordered[i];
    const qty = Number(ex.qty);
    const price = Number(ex.price);
    const fees = Number(ex.fees || 0);

    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error(`Invalid quantity (${ex.qty}) at execution #${i + 1}`);
    }
    if (!Number.isFinite(price) || price <= 0) {
      throw new Error(`Invalid price (${ex.price}) at execution #${i + 1}`);
    }
    if (!Number.isFinite(fees) || fees < 0) {
      throw new Error(`Invalid fees (${ex.fees}) at execution #${i + 1}`);
    }

    totalFees += fees;
    let realizedPnl = 0;
    let trancheNum = 1;
    let avgCostAfter = 0;
    let pivotExtPct = null;

    if (ex.action === 'INIT_BUY' || ex.action === 'ADD') {
      buyTranche += 1;
      trancheNum = buyTranche;

      // Capture locked Original 1R on INIT_BUY
      if (ex.action === 'INIT_BUY') {
        initialRiskAmount = Math.max(0, qty * (price - Number(initialStop)));
      }

      openCostBasis += qty * price;
      openQty += qty;
      totalBuyValue += qty * price;
      avgCostAfter = openQty > 0 ? openCostBasis / openQty : 0;
      pivotExtPct = pivotPrice > 0 ? round2(((price - pivotPrice) / pivotPrice) * 100) : null;

      // Entry/Add fees reduce net campaign realized P&L transparently
      if (fees > 0) {
        realizedPnl = -fees;
        totalRealizedPnl += realizedPnl;
      }
    } else if (ex.action === 'EXIT') {
      if (qty > openQty + 1e-6) {
        throw new Error(
          `Cannot exit ${qty} shares when only ${round4(openQty)} shares are open.`
        );
      }
      exitTranche += 1;
      trancheNum = exitTranche;

      const avgCostBeforeExit = openQty > 0 ? openCostBasis / openQty : 0;
      const proportionSold = openQty > 0 ? qty / openQty : 1;
      const costRemoved = openCostBasis * proportionSold;

      realizedPnl = qty * price - costRemoved - fees;
      totalRealizedPnl += realizedPnl;
      totalSellValue += qty * price;

      openCostBasis = Math.max(0, openCostBasis - costRemoved);
      openQty = Math.max(0, openQty - qty);
      if (openQty < 1e-6) {
        openQty = 0;
        openCostBasis = 0;
      }
      // Selling never alters the average cost of remaining open shares
      avgCostAfter = openQty > 0 ? avgCostBeforeExit : 0;
    } else {
      throw new Error(`Unknown execution action: ${ex.action}`);
    }

    computedExecutions.push({
      ...ex,
      tranche_num: trancheNum,
      qty: round4(qty),
      price: round4(price),
      fees: round4(fees),
      avg_cost_snapshot: round4(avgCostAfter),
      open_qty_after: round4(openQty),
      realized_pnl: round4(realizedPnl),
      pivot_ext_pct: pivotExtPct
    });
  }

  const avgCost = openQty > 0 ? openCostBasis / openQty : 0;
  const status = openQty === 0 ? 'CLOSED' : 'OPEN';
  const stop = Number(currentStop);

  // Live Open Risk (0 once trailing stop >= avgCost)
  const openRisk = status === 'OPEN' ? Math.max(0, openQty * (avgCost - stop)) : 0;

  // Locked profit cushion on remaining open shares if stop > avgCost
  const lockedOpenProfit = status === 'OPEN' ? Math.max(0, openQty * (stop - avgCost)) : 0;

  // Worst-case total campaign net P&L if stopped out right now
  const worstCasePnl =
    status === 'OPEN'
      ? totalRealizedPnl + openQty * (stop - avgCost)
      : totalRealizedPnl;

  // True Campaign Breakeven Stop (accounts for already-banked partial exit profits)
  const campaignBreakevenStop =
    status === 'OPEN' && openQty > 0
      ? Math.max(0, avgCost - totalRealizedPnl / openQty)
      : null;

  const openExposure = status === 'OPEN' ? openQty * avgCost : 0;
  const positionWeightPct = accountCapital > 0 ? round2((openExposure / accountCapital) * 100) : 0;
  const openRiskPct = accountCapital > 0 ? round2((openRisk / accountCapital) * 100) : 0;
  const realizedR = initialRiskAmount > 0 ? round2(totalRealizedPnl / initialRiskAmount) : 0;
  const stopDistancePct = avgCost > 0 ? round2(((avgCost - stop) / avgCost) * 100) : 0;
  const isFreeRoll = status === 'OPEN' && (stop >= avgCost || worstCasePnl >= 0);

  return {
    status,
    open_qty: round4(openQty),
    avg_cost: round4(avgCost),
    initial_risk_amount: round4(initialRiskAmount),
    open_risk: round2(openRisk),
    open_risk_pct: openRiskPct,
    locked_open_profit: round2(lockedOpenProfit),
    realized_pnl: round2(totalRealizedPnl),
    worst_case_pnl: round2(worstCasePnl),
    campaign_breakeven_stop: campaignBreakevenStop !== null ? round2(campaignBreakevenStop) : null,
    open_exposure: round2(openExposure),
    position_weight_pct: positionWeightPct,
    realized_r: realizedR,
    stop_distance_pct: stopDistancePct,
    is_free_roll: isFreeRoll,
    total_buy_value: round2(totalBuyValue),
    total_sell_value: round2(totalSellValue),
    total_fees: round2(totalFees),
    executions: computedExecutions
  };
}

/**
 * Lightweight simulation used by the Add-to-Position modal (and server validation)
 * to compare Live Open Risk with Trailing SL vs. Locked Initial 1R Risk.
 */
export function simulateAddPreview({
  currentOpenQty,
  currentAvgCost,
  currentRealizedPnl,
  currentStop,
  pivotPrice,
  initialRiskAmount,
  addQty,
  addPrice,
  addFees = 0,
  newStop,
  accountCapital = 500000
}) {
  const oq = Number(currentOpenQty || 0);
  const oavg = Number(currentAvgCost || 0);
  const aq = Number(addQty || 0);
  const ap = Number(addPrice || 0);
  const af = Number(addFees || 0);
  const stop = newStop !== undefined && newStop !== null && newStop !== '' ? Number(newStop) : Number(currentStop);

  const newOpenQty = oq + aq;
  const newAvgCost = newOpenQty > 0 ? (oq * oavg + aq * ap) / newOpenQty : 0;
  const newOpenRisk = Math.max(0, newOpenQty * (newAvgCost - stop));
  const newRealized = Number(currentRealizedPnl || 0) - af;
  const worstCasePnl = newRealized + newOpenQty * (stop - newAvgCost);
  const pivotExtPct = pivotPrice > 0 && ap > 0 ? round2(((ap - pivotPrice) / pivotPrice) * 100) : 0;
  const stopDistPct = newAvgCost > 0 ? round2(((newAvgCost - stop) / newAvgCost) * 100) : 0;
  const weightPct = accountCapital > 0 ? round2(((newOpenQty * newAvgCost) / accountCapital) * 100) : 0;
  const riskVsInitialDelta = round2(newOpenRisk - Number(initialRiskAmount || 0));
  const riskVsInitialRatio = initialRiskAmount > 0 ? round2(newOpenRisk / initialRiskAmount) : 0;
  const breakevenStop = newOpenQty > 0 ? Math.max(0, newAvgCost - newRealized / newOpenQty) : 0;

  return {
    new_open_qty: round4(newOpenQty),
    new_avg_cost: round2(newAvgCost),
    effective_stop: round2(stop),
    live_open_risk: round2(newOpenRisk),
    initial_risk_amount: round2(initialRiskAmount || 0),
    risk_vs_initial_delta: riskVsInitialDelta,
    risk_vs_initial_ratio: riskVsInitialRatio,
    worst_case_pnl: round2(worstCasePnl),
    campaign_breakeven_stop: round2(breakevenStop),
    pivot_ext_pct: pivotExtPct,
    stop_distance_pct: stopDistPct,
    position_weight_pct: weightPct,
    is_free_roll: stop >= newAvgCost || worstCasePnl >= 0
  };
}
