import { api, fmtINR } from './api.js';
import { rollNumber } from './motion.js';

let activeAddPosition = null;
let activeExitPosition = null;

export function openModal(id) {
  document.getElementById(id)?.classList.add('open');
}

export function closeModal(id) {
  document.getElementById(id)?.classList.remove('open');
}

export function openAddModal(pos, settings) {
  activeAddPosition = pos;
  const form = document.getElementById('formAddPos');
  form.reset();
  form.elements.position_id.value = pos.id;
  form.elements.new_stop.placeholder = `Current SL: ₹${pos.current_stop} (optional raise)`;
  document.getElementById('addModalTitle').textContent = `+ Add to ${pos.symbol} (Open: ${pos.open_qty} @ ₹${pos.avg_cost})`;
  updateAddRiskBanner(pos, settings);
  openModal('modalAddPos');
}

export function updateAddRiskBanner(pos, settings) {
  if (!pos) return;
  const form = document.getElementById('formAddPos');
  const aq = Number(form.elements.qty.value || 0);
  const ap = Number(form.elements.price.value || 0);
  const af = Number(form.elements.fees.value || 0);
  const rawStop = form.elements.new_stop.value;
  const effectiveStop = rawStop !== '' ? Number(rawStop) : Number(pos.current_stop);

  const oq = Number(pos.open_qty || 0);
  const oavg = Number(pos.avg_cost || 0);
  const realized = Number(pos.realized_pnl || 0);
  const init1R = Number(pos.initial_risk_amount || 0);
  const pivot = Number(pos.pivot_price || oavg);
  const capital = Number(settings.account_capital || 500000);
  const maxExt = Number(settings.max_pivot_ext_pct || 5);

  const newQty = oq + Math.max(0, aq);
  const newAvg = newQty > 0 ? (oq * oavg + Math.max(0, aq) * Math.max(0, ap)) / newQty : oavg;
  const liveRisk = Math.max(0, newQty * (newAvg - effectiveStop));
  const worstCase = (realized - af) + newQty * (effectiveStop - newAvg);
  const extPct = pivot > 0 && ap > 0 ? ((ap - pivot) / pivot) * 100 : 0;
  const weightPct = capital > 0 ? ((newQty * newAvg) / capital) * 100 : 0;
  const ratioPct = init1R > 0 ? (liveRisk / init1R) * 100 : 0;

  // Rolling live numbers at the top of the modal
  rollNumber(document.getElementById('rollLiveRisk'), liveRisk, fmtINR, 260);
  rollNumber(document.getElementById('rollInitRisk'), init1R, fmtINR, 260);
  rollNumber(document.getElementById('rollNewAvg'), newAvg, fmtINR, 260);
  rollNumber(document.getElementById('rollWorstCase'), worstCase, (v) => `${v >= 0 ? '+' : ''}${fmtINR(v)}`, 260);

  const worstEl = document.getElementById('rollWorstCase');
  worstEl.className = `mono ${worstCase >= 0 ? 'text-green' : 'text-red'}`;

  const gaugeFill = document.getElementById('rollGaugeFill');
  const gaugeLabel = document.getElementById('rollGaugeLabel');
  const extWeight = document.getElementById('rollExtWeight');
  const coach = document.getElementById('rollXpCoach');

  const fillWidth = Math.min(100, Math.max(liveRisk === 0 ? 6 : 0, ratioPct * 0.75));
  gaugeFill.style.width = `${fillWidth}%`;

  const isFreeRoll = effectiveStop >= newAvg || worstCase >= 0;
  if (isFreeRoll) {
    gaugeFill.style.backgroundColor = 'var(--success)';
    gaugeLabel.textContent = 'FREE ROLL · ₹0 Live Risk (0% of 1R)';
  } else if (ratioPct <= 100) {
    gaugeFill.style.backgroundColor = 'var(--success)';
    gaugeLabel.textContent = `Risk Contained: ${ratioPct.toFixed(0)}% of Initial 1R`;
  } else if (ratioPct <= 135) {
    gaugeFill.style.backgroundColor = 'var(--warning)';
    gaugeLabel.textContent = `Above 1R: ${ratioPct.toFixed(0)}% of Initial 1R (Raise Trailing SL!)`;
  } else {
    gaugeFill.style.backgroundColor = 'var(--danger)';
    gaugeLabel.textContent = `DANGER: ${ratioPct.toFixed(0)}% of Initial 1R!`;
  }

  extWeight.textContent = `Pivot Ext: ${extPct >= 0 ? '+' : ''}${extPct.toFixed(1)}% · Weight: ${weightPct.toFixed(1)}%`;

  // Real-time interactive Gamification Coaching Banner
  if (rawStop !== '' && effectiveStop < Number(pos.current_stop)) {
    coach.style.background = 'var(--danger-soft)';
    coach.style.color = 'var(--danger)';
    coach.textContent = '⚠️ Lowering your stop-loss will RESET your Discipline Streak!';
  } else if (aq > 0 && ap > 0 && isFreeRoll) {
    coach.style.background = 'var(--success-soft)';
    coach.style.color = 'var(--success)';
    coach.textContent = '🛡️ FREE-ROLL PYRAMID! Commit for +35 XP Pyramid + +50 XP Free-Roll Bonus!';
  } else if (aq > 0 && ap > 0 && liveRisk <= init1R + 1) {
    coach.style.background = 'var(--accent-soft)';
    coach.style.color = 'var(--accent)';
    const freeRollSl = Math.ceil(newAvg);
    coach.textContent = `🔺 Disciplined Pyramid (+35 XP)! Tip: SL >= ₹${freeRollSl} unlocks +50 XP Free-Roll.`;
  } else if (aq > 0 && ap > 0) {
    const neededSl = Math.ceil(newAvg - (init1R / newQty));
    coach.style.background = 'var(--warning-soft)';
    coach.style.color = 'var(--warning)';
    coach.textContent = `💡 Raise Trailing SL to >= ₹${neededSl} to cap risk <= 1R and unlock +35 XP!${extPct > maxExt ? ` (Note: +${extPct.toFixed(1)}% past pivot)` : ''}`;
  } else {
    coach.style.background = 'var(--accent-soft)';
    coach.style.color = 'var(--accent)';
    coach.textContent = 'Type Add Qty, Price & optional Trailing SL to see live risk vs Initial 1R.';
  }
}

export function openExitModal(pos) {
  activeExitPosition = pos;
  const form = document.getElementById('formExitPos');
  form.reset();
  form.elements.position_id.value = pos.id;
  form.elements.qty.max = pos.open_qty;
  document.getElementById('exitModalTitle').textContent = `Exit ${pos.symbol} (Open: ${pos.open_qty} @ Avg ₹${pos.avg_cost})`;
  openModal('modalExitPos');
}

export function getActiveAddPosition() { return activeAddPosition; }
export function getActiveExitPosition() { return activeExitPosition; }

export async function openDetailModal(posId, onStopUpdated) {
  const detail = await api(`/api/positions/${posId}`);
  document.getElementById('detailTitle').textContent = `${detail.symbol} — Audit Trail & Stop Manager`;
  const body = document.getElementById('detailBody');

  const execRows = detail.executions.map((ex) => `
    <div class="timeline-item">
      <div style="display:flex;justify-content:space-between;font-weight:700;">
        <span>${ex.action} #${ex.tranche_num} · ${ex.qty} @ ${fmtINR(ex.price)}</span>
        <span class="mono ${ex.realized_pnl > 0 ? 'text-green' : ex.realized_pnl < 0 ? 'text-red' : 'text-muted'}">
          ${ex.realized_pnl !== 0 ? `${ex.realized_pnl > 0 ? '+' : ''}${fmtINR(ex.realized_pnl)}` : `Avg ${fmtINR(ex.avg_cost_snapshot)}`}
        </span>
      </div>
      <div class="text-muted" style="font-size:0.75rem;margin-top:3px;">
        ${new Date(ex.executed_at).toLocaleString('en-IN')} · Fees: ${fmtINR(ex.fees)} · Open After: ${ex.open_qty_after}
        ${ex.note ? ` · ${ex.note}` : ''}
      </div>
    </div>
  `).join('');

  const eventRows = detail.events.map((ev) => `
    <div class="timeline-item">
      <div style="display:flex;justify-content:space-between;">
        <strong>${ev.event_type}</strong>
        <span class="mono text-muted" style="font-size:0.74rem">${new Date(ev.created_at).toLocaleString('en-IN')}</span>
      </div>
      <div style="margin-top:2px;">${ev.old_value ? `${ev.old_value} → ` : ''}${ev.new_value || ''}</div>
      ${ev.note ? `<div class="text-muted" style="font-size:0.75rem">${ev.note}</div>` : ''}
    </div>
  `).join('');

  body.innerHTML = `
    <div class="metrics-mini" style="margin-bottom:14px;">
      <div><span>Weighted Avg</span><strong class="mono">${fmtINR(detail.avg_cost)}</strong></div>
      <div><span>Current Stop</span><strong class="mono">${fmtINR(detail.current_stop)}</strong></div>
      <div><span>Campaign Breakeven</span><strong class="mono">${detail.campaign_breakeven_stop !== null ? fmtINR(detail.campaign_breakeven_stop) : 'Closed'}</strong></div>
      <div><span>Worst-Case Net</span><strong class="mono ${detail.worst_case_pnl >= 0 ? 'text-green' : 'text-red'}">${fmtINR(detail.worst_case_pnl)}</strong></div>
      <div><span>Total Fees Paid</span><strong class="mono">${fmtINR(detail.total_fees)}</strong></div>
      <div><span>Realized R</span><strong class="mono">${detail.realized_r}R</strong></div>
    </div>
    ${detail.status === 'OPEN' ? `
      <form id="formQuickStop" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;">
        <input name="new_stop" type="number" step="0.01" value="${detail.current_stop}" class="search-input" style="min-width:130px;flex:1" placeholder="New Trailing SL" required />
        <input name="note" class="search-input" style="flex:2" placeholder="Stop raise reason (e.g. Above 10 EMA)" />
        <button type="submit" class="btn btn-success">Update SL</button>
      </form>
    ` : ''}
    <h3 style="margin:0 0 8px;font-size:0.9rem;">Execution Ledger (${detail.executions.length} fills)</h3>
    <div class="timeline" style="margin-bottom:16px;">${execRows}</div>
    <h3 style="margin:0 0 8px;font-size:0.9rem;">Management Audit Events</h3>
    <div class="timeline">${eventRows}</div>
  `;

  body.querySelector('#formQuickStop')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const res = await api(`/api/positions/${posId}/stop`, {
      method: 'PATCH',
      body: { new_stop: Number(fd.get('new_stop')), note: fd.get('note') }
    });
    await onStopUpdated(res.gamification);
    await openDetailModal(posId, onStopUpdated);
  });

  openModal('modalDetail');
}
