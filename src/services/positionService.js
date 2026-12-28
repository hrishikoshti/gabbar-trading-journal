import { pool, withTransaction } from '../config/db.js';
import { replayPosition, round2, round4 } from './accounting.js';
import { recordGamificationEvents } from './gamification.js';
import { prepareSizing, saveSizing } from './sizing.js';

const detailSql = `SELECT v.*, to_jsonb(s) AS entry_sizing FROM v_position_summary v
  LEFT JOIN entry_sizing s ON s.position_id=v.id WHERE v.id=$1`;

async function getRules(client) {
  const { rows } = await client.query(`SELECT key, value FROM app_settings`);
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    account_capital: Number(map.account_capital ?? 500000),
    max_risk_per_trade_pct: Number(map.max_risk_per_trade_pct ?? 1.5),
    max_portfolio_heat_pct: Number(map.max_portfolio_heat_pct ?? 6),
    accountCapital: Number(map.account_capital ?? 500000),
    maxStopPct: Number(map.max_stop_pct ?? 8),
    maxPivotExtPct: Number(map.max_pivot_ext_pct ?? 5)
  };
}

/**
 * Recomputes all executions of a position in chronological order and syncs snapshots + status.
 * Called inside an active transaction after any add, exit, edit, or delete.
 */
async function syncPositionSnapshots(client, positionId, capital) {
  const { rows: posRows } = await client.query(
    `SELECT * FROM positions WHERE id = $1 FOR UPDATE`,
    [positionId]
  );
  if (!posRows.length) {
    const err = new Error('Position not found.');
    err.status = 404;
    throw err;
  }
  const pos = posRows[0];

  const { rows: execRows } = await client.query(
    `SELECT * FROM executions WHERE position_id = $1 ORDER BY executed_at ASC, id ASC`,
    [positionId]
  );

  const replayed = replayPosition({
    executions: execRows,
    pivotPrice: pos.pivot_price,
    initialStop: pos.initial_stop,
    currentStop: pos.current_stop,
    accountCapital: capital
  });

  for (const ex of replayed.executions) {
    await client.query(
      `UPDATE executions
       SET tranche_num = $1, avg_cost_snapshot = $2, open_qty_after = $3,
           realized_pnl = $4, pivot_ext_pct = $5
       WHERE id = $6`,
      [ex.tranche_num, ex.avg_cost_snapshot, ex.open_qty_after, ex.realized_pnl, ex.pivot_ext_pct, ex.id]
    );
  }

  const closedAt = replayed.status === 'CLOSED'
    ? (pos.closed_at || replayed.executions[replayed.executions.length - 1].executed_at || new Date())
    : null;

  await client.query(
    `UPDATE positions
     SET status = $1, initial_risk_amount = $2, closed_at = $3
     WHERE id = $4`,
    [replayed.status, replayed.initial_risk_amount, closedAt, positionId]
  );

  return { position: pos, replayed };
}

export async function listPositions({ status, search } = {}) {
  const conditions = [];
  const params = [];

  if (status && ['OPEN', 'CLOSED'].includes(status.toUpperCase())) {
    params.push(status.toUpperCase());
    conditions.push(`status = $${params.length}`);
  }
  if (search && search.trim()) {
    params.push(`%${search.trim().toUpperCase()}%`);
    conditions.push(`(UPPER(symbol) LIKE $${params.length} OR UPPER(setup_tag) LIKE $${params.length})`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const [{ rows: positions }, { rows: settings }] = await Promise.all([
    pool.query(`SELECT * FROM v_position_summary ${where} ORDER BY status DESC, opened_at DESC`, params),
    pool.query(`SELECT value FROM app_settings WHERE key = 'account_capital'`)
  ]);

  const capital = Number(settings[0]?.value ?? 500000);
  return positions.map((p) => ({
    ...p,
    position_weight_pct: capital > 0 ? round2((Number(p.open_exposure || 0) / capital) * 100) : 0,
    open_risk_pct: capital > 0 ? round2((Number(p.open_risk || 0) / capital) * 100) : 0,
    is_free_roll: p.status === 'OPEN' && (Number(p.current_stop) >= Number(p.avg_cost) || Number(p.worst_case_pnl) >= 0)
  }));
}

export async function getPositionDetail(positionId) {
  const [{ rows: posRows }, { rows: executions }, { rows: events }, { rows: settings }] =
    await Promise.all([
      pool.query(detailSql, [positionId]),
      pool.query(`SELECT * FROM executions WHERE position_id = $1 ORDER BY executed_at ASC, id ASC`, [positionId]),
      pool.query(`SELECT * FROM position_events WHERE position_id = $1 ORDER BY created_at DESC, id DESC`, [positionId]),
      pool.query(`SELECT value FROM app_settings WHERE key = 'account_capital'`)
    ]);

  if (!posRows.length) return null;
  const capital = Number(settings[0]?.value ?? 500000);
  const p = posRows[0];
  return {
    ...p,
    position_weight_pct: capital > 0 ? round2((Number(p.open_exposure || 0) / capital) * 100) : 0,
    open_risk_pct: capital > 0 ? round2((Number(p.open_risk || 0) / capital) * 100) : 0,
    is_free_roll: p.status === 'OPEN' && (Number(p.current_stop) >= Number(p.avg_cost) || Number(p.worst_case_pnl) >= 0),
    executions,
    events
  };
}

/**
 * Opens a brand-new swing campaign (INIT_BUY) + awards discipline XP atomically.
 */
export async function createPosition(payload) {
  return withTransaction(async (client) => {
    // Serialize concurrent entries so the second sees the first one's heat.
    await client.query('SELECT pg_advisory_xact_lock(74004)');
    const rules = await getRules(client);
    const symbol = String(payload.symbol || '').trim().toUpperCase();
    const qty = Number(payload.qty);
    const price = Number(payload.price);
    const pivotPrice = Number(payload.pivot_price || price);
    const initialStop = Number(payload.initial_stop);
    const fees = Number(payload.fees || 0);
    const executedAt = payload.executed_at ? new Date(payload.executed_at) : new Date();

    if (!symbol) throw Object.assign(new Error('Ticker symbol is required.'), { status: 400 });
    if (!(qty > 0 && price > 0 && pivotPrice > 0 && initialStop > 0)) {
      throw Object.assign(new Error('Quantity, price, pivot, and stop-loss must all be > 0.'), { status: 400 });
    }
    if (fees < 0) throw Object.assign(new Error('Fees cannot be negative.'), { status: 400 });

    const initialRisk = Math.max(0, qty * (price - initialStop));
    const sizing = await prepareSizing(client, payload, rules);

    const { rows: [pos] } = await client.query(
      `INSERT INTO positions
        (symbol, exchange, status, setup_tag, market_stage, pivot_price, initial_stop,
         current_stop, initial_risk_amount, catalyst_date, chart_url, thesis, checklist, tags, opened_at)
       VALUES ($1,$2,'OPEN',$3,$4,$5,$6,$6,$7,$8,$9,$10,$11::jsonb,$12,$13)
       RETURNING *`,
      [
        symbol,
        payload.exchange === 'BSE' ? 'BSE' : 'NSE',
        payload.setup_tag || 'VCP',
        payload.market_stage || 'Stage 2',
        pivotPrice,
        initialStop,
        round4(initialRisk),
        payload.catalyst_date || null,
        payload.chart_url || null,
        payload.thesis || '',
        JSON.stringify(payload.checklist || {}),
        Array.isArray(payload.tags) ? payload.tags : [],
        executedAt
      ]
    );

    await saveSizing(client, pos.id, sizing);
    const { rows: [exec] } = await client.query(
      `INSERT INTO executions
        (position_id, action, tranche_num, qty, price, fees, note, broker_order_id, executed_at)
       VALUES ($1,'INIT_BUY',1,$2,$3,$4,$5,$6,$7)
       RETURNING *`,
      [pos.id, qty, price, fees, payload.note || 'Initial entry', payload.broker_order_id || null, executedAt]
    );

    await syncPositionSnapshots(client, pos.id, rules.accountCapital);

    const extPct = round2(((price - pivotPrice) / pivotPrice) * 100);
    const stopPct = round2(((price - initialStop) / price) * 100);

    await client.query(
      `INSERT INTO position_events (position_id, event_type, new_value, note, metadata)
       VALUES ($1,'OPENED',$2,$3,$4::jsonb)`,
      [
        pos.id,
        `${qty} @ ₹${price} (SL ₹${initialStop})`,
        payload.thesis || 'Breakout campaign initiated',
        JSON.stringify({ extPct, stopPct, initialRisk: round2(initialRisk) })
      ]
    );

    // Gamification Evaluation
    const gEvents = [];
    const chased = extPct > rules.maxPivotExtPct;
    const stopTooWide = stopPct > rules.maxStopPct;

    if (chased || stopTooWide) {
      const reasons = [
        chased ? `Chased +${extPct}% (> ${rules.maxPivotExtPct}% pivot cap)` : null,
        stopTooWide ? `Wide stop ${stopPct}% (> ${rules.maxStopPct}% cap)` : null
      ].filter(Boolean).join(' · ');

      await client.query(
        `INSERT INTO position_events (position_id, event_type, note) VALUES ($1,'RULE_BREACH',$2)`,
        [pos.id, reasons]
      );
      gEvents.push({
        positionId: pos.id,
        executionId: exec.id,
        code: 'ENTRY_RULE_BREACH',
        title: `Streak Reset: ${reasons}`,
        isRuleBreach: true
      });
    } else {
      gEvents.push({
        positionId: pos.id,
        executionId: exec.id,
        code: 'CLEAN_BREAKOUT_ENTRY',
        title: `Clean ${symbol} Entry (+${extPct}% pivot, ${stopPct}% SL)`,
        baseXp: 25,
        unlockBadges: ['FIRST_BLOOD']
      });
    }

    if ((payload.thesis && payload.thesis.trim().length >= 12) || payload.catalyst_date) {
      gEvents.push({
        positionId: pos.id,
        executionId: exec.id,
        code: 'AUDIT_JOURNALIST',
        title: 'Thesis / Catalyst Documented',
        baseXp: 15
      });
    }

    const gamification = await recordGamificationEvents(client, gEvents);
    const detail = await getPositionDetailInTx(client, pos.id, rules.accountCapital);
    return { position: detail, gamification };
  });
}

/**
 * Atomically adds shares to an existing OPEN position AND optionally raises
 * the trailing stop-loss in one single transaction + logs position_events + XP.
 */
export async function addToPosition(positionId, payload) {
  return withTransaction(async (client) => {
    const rules = await getRules(client);
    const { rows: posRows } = await client.query(
      `SELECT * FROM positions WHERE id = $1 FOR UPDATE`,
      [positionId]
    );
    if (!posRows.length) throw Object.assign(new Error('Position not found.'), { status: 404 });
    const pos = posRows[0];
    if (pos.status !== 'OPEN') {
      throw Object.assign(new Error('Cannot add to a CLOSED position. Open a new campaign instead.'), { status: 400 });
    }

    const qty = Number(payload.qty);
    const price = Number(payload.price);
    const fees = Number(payload.fees || 0);
    const executedAt = payload.executed_at ? new Date(payload.executed_at) : new Date();
    const hasNewStop = payload.new_stop !== undefined && payload.new_stop !== null && String(payload.new_stop).trim() !== '';
    const newStop = hasNewStop ? Number(payload.new_stop) : Number(pos.current_stop);

    if (!(qty > 0 && price > 0)) {
      throw Object.assign(new Error('Add quantity and price must be > 0.'), { status: 400 });
    }
    if (fees < 0) throw Object.assign(new Error('Fees cannot be negative.'), { status: 400 });
    if (!(newStop > 0)) throw Object.assign(new Error('Trailing stop-loss must be > 0.'), { status: 400 });

    const prevStop = Number(pos.current_stop);

    // Check prior free-roll status before update
    const { rows: [prevSummary] } = await client.query(
      `SELECT open_qty, avg_cost, worst_case_pnl, current_stop FROM v_position_summary WHERE id = $1`,
      [positionId]
    );
    const wasFreeRoll = prevSummary && (Number(prevSummary.current_stop) >= Number(prevSummary.avg_cost) || Number(prevSummary.worst_case_pnl) >= 0);

    // 1. Insert ADD execution
    const { rows: [exec] } = await client.query(
      `INSERT INTO executions
        (position_id, action, qty, price, fees, note, broker_order_id, executed_at)
       VALUES ($1,'ADD',$2,$3,$4,$5,$6,$7)
       RETURNING *`,
      [positionId, qty, price, fees, payload.note || 'Pyramid scale-in', payload.broker_order_id || null, executedAt]
    );

    // 2. Atomically update trailing stop-loss if changed
    if (hasNewStop && Math.abs(newStop - prevStop) > 1e-4) {
      await client.query(`UPDATE positions SET current_stop = $1 WHERE id = $2`, [newStop, positionId]);
      const evType = newStop > prevStop ? 'STOP_RAISED' : 'STOP_LOWERED';
      await client.query(
        `INSERT INTO position_events (position_id, event_type, old_value, new_value, note)
         VALUES ($1,$2,$3,$4,$5)`,
        [positionId, evType, `₹${prevStop}`, `₹${newStop}`, `Atomic trailing SL update with +${qty} add`]
      );
    }

    // 3. Recompute chronological weighted average & risk snapshots
    const { replayed } = await syncPositionSnapshots(client, positionId, rules.accountCapital);

    await client.query(
      `INSERT INTO position_events (position_id, event_type, new_value, note, metadata)
       VALUES ($1,'ADDED',$2,$3,$4::jsonb)`,
      [
        positionId,
        `+${qty} @ ₹${price} → Avg ₹${round2(replayed.avg_cost)}`,
        payload.note || 'Scaled into open position',
        JSON.stringify({
          live_open_risk: replayed.open_risk,
          initial_risk: round2(replayed.initial_risk_amount),
          trailing_stop: newStop
        })
      ]
    );

    // 4. Gamification Logic
    const gEvents = [];
    const widenedStop = hasNewStop && newStop < prevStop;
    const riskContained = replayed.open_risk <= replayed.initial_risk_amount + 1;

    if (widenedStop) {
      await client.query(
        `INSERT INTO position_events (position_id, event_type, note) VALUES ($1,'RULE_BREACH',$2)`,
        [positionId, `Widened stop downward (${prevStop} -> ${newStop}) during add`]
      );
      gEvents.push({
        positionId,
        executionId: exec.id,
        code: 'STOP_WIDENED_BREACH',
        title: 'Streak Reset: Widened Stop-Loss Downward',
        isRuleBreach: true
      });
    } else if (riskContained) {
      gEvents.push({
        positionId,
        executionId: exec.id,
        code: 'DISCIPLINED_PYRAMID',
        title: `Disciplined Pyramid on ${pos.symbol} (Risk ₹${replayed.open_risk} <= 1R)`,
        baseXp: 35,
        unlockBadges: ['PYRAMID_ARCHITECT']
      });
    } else {
      gEvents.push({
        positionId,
        executionId: exec.id,
        code: 'POSITION_SCALED',
        title: `Scaled into ${pos.symbol}`,
        baseXp: 15
      });
    }

    if (!wasFreeRoll && replayed.is_free_roll) {
      await client.query(
        `INSERT INTO position_events (position_id, event_type, new_value, note)
         VALUES ($1,'FREE_ROLL',$2,$3)`,
        [positionId, `SL ₹${newStop} / Worst-case ₹${replayed.worst_case_pnl}`, 'Position converted to Free Roll!']
      );
      gEvents.push({
        positionId,
        executionId: exec.id,
        code: 'FREE_ROLL_UNLOCKED',
        title: `FREE-ROLL UNLOCKED on ${pos.symbol}!`,
        baseXp: 50,
        unlockBadges: ['FREE_ROLLER']
      });
    }

    const gamification = await recordGamificationEvents(client, gEvents);
    const detail = await getPositionDetailInTx(client, positionId, rules.accountCapital);
    return { position: detail, gamification };
  });
}

/**
 * Records a partial or full EXIT atomically, optionally updating trailing stop-loss.
 */
export async function exitPosition(positionId, payload) {
  return withTransaction(async (client) => {
    const rules = await getRules(client);
    const { rows: posRows } = await client.query(
      `SELECT * FROM positions WHERE id = $1 FOR UPDATE`,
      [positionId]
    );
    if (!posRows.length) throw Object.assign(new Error('Position not found.'), { status: 404 });
    const pos = posRows[0];
    if (pos.status !== 'OPEN') {
      throw Object.assign(new Error('Position is already CLOSED.'), { status: 400 });
    }

    const qty = Number(payload.qty);
    const price = Number(payload.price);
    const fees = Number(payload.fees || 0);
    const executedAt = payload.executed_at ? new Date(payload.executed_at) : new Date();
    const hasNewStop = payload.new_stop !== undefined && payload.new_stop !== null && String(payload.new_stop).trim() !== '';
    const newStop = hasNewStop ? Number(payload.new_stop) : Number(pos.current_stop);

    if (!(qty > 0 && price > 0)) {
      throw Object.assign(new Error('Exit quantity and price must be > 0.'), { status: 400 });
    }
    if (fees < 0) throw Object.assign(new Error('Fees cannot be negative.'), { status: 400 });

    const { rows: [prevSummary] } = await client.query(
      `SELECT open_qty, avg_cost, worst_case_pnl, current_stop FROM v_position_summary WHERE id = $1`,
      [positionId]
    );
    if (qty > Number(prevSummary.open_qty) + 1e-6) {
      throw Object.assign(
        new Error(`Over-exit blocked: tried to sell ${qty}, but only ${prevSummary.open_qty} open.`),
        { status: 400 }
      );
    }

    const wasFreeRoll = Number(prevSummary.current_stop) >= Number(prevSummary.avg_cost) || Number(prevSummary.worst_case_pnl) >= 0;

    const { rows: [exec] } = await client.query(
      `INSERT INTO executions
        (position_id, action, qty, price, fees, note, broker_order_id, executed_at)
       VALUES ($1,'EXIT',$2,$3,$4,$5,$6,$7)
       RETURNING *`,
      [positionId, qty, price, fees, payload.note || 'Exit fill', payload.broker_order_id || null, executedAt]
    );

    if (hasNewStop && Math.abs(newStop - Number(pos.current_stop)) > 1e-4) {
      await client.query(`UPDATE positions SET current_stop = $1 WHERE id = $2`, [newStop, positionId]);
      await client.query(
        `INSERT INTO position_events (position_id, event_type, old_value, new_value, note)
         VALUES ($1,$2,$3,$4,$5)`,
        [
          positionId,
          newStop > Number(pos.current_stop) ? 'STOP_RAISED' : 'STOP_LOWERED',
          `₹${pos.current_stop}`,
          `₹${newStop}`,
          'Updated stop alongside partial exit'
        ]
      );
    }

    const { replayed } = await syncPositionSnapshots(client, positionId, rules.accountCapital);
    const thisExec = replayed.executions.find((e) => e.id === exec.id);
    const thisPnl = round2(thisExec?.realized_pnl || 0);

    await client.query(
      `INSERT INTO position_events (position_id, event_type, new_value, note, metadata)
       VALUES ($1,$2,$3,$4,$5::jsonb)`,
      [
        positionId,
        replayed.status === 'CLOSED' ? 'CLOSED' : 'PARTIAL_EXIT',
        `-${qty} @ ₹${price} (${thisPnl >= 0 ? '+' : ''}₹${thisPnl})`,
        payload.note || (replayed.status === 'CLOSED' ? 'Campaign closed' : 'Partial profit booked'),
        JSON.stringify({ exit_pnl: thisPnl, total_realized: replayed.realized_pnl, realized_r: replayed.realized_r })
      ]
    );

    // Gamification evaluation
    const gEvents = [];
    if (replayed.status === 'OPEN' && thisPnl > 0) {
      gEvents.push({
        positionId,
        executionId: exec.id,
        code: 'PARTIAL_PROFIT_BANKED',
        title: `Banked +₹${thisPnl} Partial on ${pos.symbol}`,
        baseXp: 40,
        unlockBadges: ['FIFTY_PERCENT_PRO']
      });
      if (!wasFreeRoll && replayed.is_free_roll) {
        gEvents.push({
          positionId,
          executionId: exec.id,
          code: 'FREE_ROLL_UNLOCKED',
          title: `FREE-ROLL UNLOCKED on ${pos.symbol}!`,
          baseXp: 50,
          unlockBadges: ['FREE_ROLLER']
        });
      }
    } else if (replayed.status === 'CLOSED') {
      if (replayed.realized_r >= 3) {
        gEvents.push({
          positionId,
          executionId: exec.id,
          code: 'MONSTER_WIN_3R',
          title: `3R+ MONSTER on ${pos.symbol} (+${replayed.realized_r}R)!`,
          baseXp: 100,
          unlockBadges: ['MONSTER_3R']
        });
      } else if (replayed.realized_r >= 2) {
        gEvents.push({
          positionId,
          executionId: exec.id,
          code: 'STRONG_WIN_2R',
          title: `Multi-R Winner on ${pos.symbol} (+${replayed.realized_r}R)`,
          baseXp: 60
        });
      } else if (replayed.realized_pnl >= 0) {
        gEvents.push({
          positionId,
          executionId: exec.id,
          code: 'GREEN_CLOSE',
          title: `Closed ${pos.symbol} Green (+₹${replayed.realized_pnl})`,
          baseXp: 30
        });
      } else if (replayed.realized_r >= -1.15) {
        gEvents.push({
          positionId,
          executionId: exec.id,
          code: 'IRON_DISCIPLINE_STOP',
          title: `Honored Stop Cleanly (${replayed.realized_r}R) — Loss Cut Fast`,
          baseXp: 20,
          unlockBadges: ['IRON_STOP']
        });
      } else {
        gEvents.push({
          positionId,
          executionId: exec.id,
          code: 'OVERSIZED_LOSS_BREACH',
          title: `Streak Reset: Loss (${replayed.realized_r}R) exceeded planned 1R`,
          isRuleBreach: true
        });
      }
    }

    const gamification = await recordGamificationEvents(client, gEvents);
    const detail = await getPositionDetailInTx(client, positionId, rules.accountCapital);
    return { position: detail, gamification };
  });
}

/**
 * Standalone trailing stop update + optional catalyst/note update.
 */
export async function updateTrailingStop(positionId, { new_stop, note, catalyst_date }) {
  return withTransaction(async (client) => {
    const rules = await getRules(client);
    const { rows: [pos] } = await client.query(
      `SELECT * FROM positions WHERE id = $1 FOR UPDATE`,
      [positionId]
    );
    if (!pos) throw Object.assign(new Error('Position not found.'), { status: 404 });

    const { rows: [prevSummary] } = await client.query(
      `SELECT avg_cost, worst_case_pnl, current_stop FROM v_position_summary WHERE id = $1`,
      [positionId]
    );
    const wasFreeRoll = Number(prevSummary.current_stop) >= Number(prevSummary.avg_cost) || Number(prevSummary.worst_case_pnl) >= 0;

    const prevStop = Number(pos.current_stop);
    const nextStop = new_stop !== undefined && new_stop !== '' ? Number(new_stop) : prevStop;
    if (!(nextStop > 0)) throw Object.assign(new Error('Stop-loss must be > 0.'), { status: 400 });

    await client.query(
      `UPDATE positions
       SET current_stop = $1,
           catalyst_date = COALESCE($2, catalyst_date)
       WHERE id = $3`,
      [nextStop, catalyst_date || null, positionId]
    );

    const gEvents = [];
    if (Math.abs(nextStop - prevStop) > 1e-4) {
      const raised = nextStop > prevStop;
      await client.query(
        `INSERT INTO position_events (position_id, event_type, old_value, new_value, note)
         VALUES ($1,$2,$3,$4,$5)`,
        [positionId, raised ? 'STOP_RAISED' : 'STOP_LOWERED', `₹${prevStop}`, `₹${nextStop}`, note || 'Manual trailing stop adjustment']
      );
      if (!raised) {
        gEvents.push({
          positionId,
          code: 'STOP_WIDENED_BREACH',
          title: 'Streak Reset: Lowered Stop-Loss',
          isRuleBreach: true
        });
      } else {
        gEvents.push({
          positionId,
          code: 'TRAILING_STOP_RAISED',
          title: `Raised ${pos.symbol} Trailing SL → ₹${nextStop}`,
          baseXp: 15
        });
      }
    }

    const { replayed } = await syncPositionSnapshots(client, positionId, rules.accountCapital);
    if (!wasFreeRoll && replayed.is_free_roll) {
      await client.query(
        `INSERT INTO position_events (position_id, event_type, new_value, note)
         VALUES ($1,'FREE_ROLL',$2,'Stop raised into Free Roll zone')`,
        [positionId, `₹${nextStop}`]
      );
      gEvents.push({
        positionId,
        code: 'FREE_ROLL_UNLOCKED',
        title: `FREE-ROLL UNLOCKED on ${pos.symbol}!`,
        baseXp: 50,
        unlockBadges: ['FREE_ROLLER']
      });
    }

    const gamification = await recordGamificationEvents(client, gEvents);
    const detail = await getPositionDetailInTx(client, positionId, rules.accountCapital);
    return { position: detail, gamification };
  });
}

/**
 * Deletes an entire position campaign (cascades executions & events).
 */
export async function deletePosition(positionId) {
  const { rowCount } = await pool.query(`DELETE FROM positions WHERE id = $1`, [positionId]);
  return rowCount > 0;
}

/**
 * Edits an existing execution fill and chronologically replays the entire position atomically.
 */
export async function updateExecution(executionId, payload) {
  return withTransaction(async (client) => {
    const rules = await getRules(client);
    const { rows: [ex] } = await client.query(`SELECT * FROM executions WHERE id = $1 FOR UPDATE`, [executionId]);
    if (!ex) throw Object.assign(new Error('Execution not found.'), { status: 404 });

    const qty = payload.qty !== undefined ? Number(payload.qty) : ex.qty;
    const price = payload.price !== undefined ? Number(payload.price) : ex.price;
    const fees = payload.fees !== undefined ? Number(payload.fees) : ex.fees;
    const note = payload.note !== undefined ? payload.note : ex.note;
    const executedAt = payload.executed_at ? new Date(payload.executed_at) : ex.executed_at;

    await client.query(
      `UPDATE executions SET qty = $1, price = $2, fees = $3, note = $4, executed_at = $5 WHERE id = $6`,
      [qty, price, fees, note, executedAt, executionId]
    );

    await syncPositionSnapshots(client, ex.position_id, rules.accountCapital);
    return getPositionDetailInTx(client, ex.position_id, rules.accountCapital);
  });
}

async function getPositionDetailInTx(client, positionId, capital) {
  const { rows: [p] } = await client.query(detailSql, [positionId]);
  const { rows: executions } = await client.query(
    'SELECT * FROM executions WHERE position_id = $1 ORDER BY executed_at ASC, id ASC', [positionId]);
  const { rows: events } = await client.query(
    'SELECT * FROM position_events WHERE position_id = $1 ORDER BY created_at DESC, id DESC', [positionId]);
  return {
    ...p,
    position_weight_pct: capital > 0 ? round2((Number(p.open_exposure || 0) / capital) * 100) : 0,
    open_risk_pct: capital > 0 ? round2((Number(p.open_risk || 0) / capital) * 100) : 0,
    is_free_roll: p.status === 'OPEN' && (Number(p.current_stop) >= Number(p.avg_cost) || Number(p.worst_case_pnl) >= 0),
    executions,
    events
  };
}
