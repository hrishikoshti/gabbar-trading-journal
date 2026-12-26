import { api, fmtINR } from './api.js';
import {
  rollNumber,
  switchSkinWithTransition,
  bindSpotlights,
  playSound,
  spawnXpFloater,
  showToast
} from './motion.js';
import { renderCharts } from './charts.js';
import {
  openModal,
  closeModal,
  openAddModal,
  updateAddRiskBanner,
  openExitModal,
  openDetailModal,
  getActiveAddPosition,
  getActiveExitPosition
} from './modals.js';

const state = {
  tab: 'open',
  search: '',
  positions: [],
  analytics: null,
  gamification: null,
  settings: {
    account_capital: 500000,
    max_stop_pct: 8,
    max_pivot_ext_pct: 5,
    max_portfolio_heat_pct: 6,
    active_skin: 'terminal',
    sound_enabled: true,
    reduced_motion: false
  }
};

function handleGamificationFeedback(g) {
  if (!g) return;
  const soundOn = state.settings.sound_enabled !== false;

  if (g.xp_delta > 0) {
    spawnXpFloater(`+${g.xp_delta} XP`);
    playSound(g.leveled_up ? 'levelup' : 'xp', soundOn);
  }
  for (const r of g.rewards || []) {
    if (r.is_rule_breach) {
      playSound('breach', soundOn);
      showToast(`⚠️ ${r.title}`, 'breach');
    } else {
      showToast(`+${r.xp} XP (${r.multiplier}x) — ${r.title}`);
    }
  }
  for (const b of g.new_badges || []) {
    showToast(`${b.icon} Badge Unlocked: ${b.title} (+${b.xpBonus} XP)!`, 'levelup');
  }
  if (g.leveled_up && g.rank) {
    showToast(`🏆 LEVEL UP! Rank ${g.rank.level}: ${g.rank.title}`, 'levelup');
  }
}

function renderHud() {
  const g = state.gamification;
  if (!g) return;
  const r = g.rank;
  document.getElementById('hudLevel').textContent = `LV ${r.level}`;
  document.getElementById('hudRankTitle').textContent = r.title;
  document.getElementById('hudXpText').textContent = `${r.total_xp} / ${r.next_level_xp} XP`;
  document.getElementById('hudXpBar').style.width = `${r.progress_pct}%`;
  document.getElementById('hudStreak').textContent = `${g.streak} Streak · ${g.multiplier.toFixed(2)}x`;
  document.getElementById('hudBestStreak').textContent = `Best: ${g.best_streak} · +${g.weekly_xp} XP (7d)`;

  const qWrap = document.getElementById('hudQuests');
  qWrap.innerHTML = (g.quests || []).map((q) => {
    const pct = Math.round((q.current / q.target) * 100);
    return `
      <div class="quest-chip">
        <div class="quest-chip-top">
          <span>${q.title}</span>
          <span class="mono">${q.current}/${q.target}</span>
        </div>
        <div class="quest-mini-bar"><div class="quest-mini-fill" style="width:${pct}%"></div></div>
      </div>
    `;
  }).join('');
}

function renderKpis() {
  const a = state.analytics;
  if (!a) return;
  const pnlEl = document.getElementById('kpiPnl');
  pnlEl.className = `kpi-value mono ${a.total_realized_pnl >= 0 ? 'text-green' : 'text-red'}`;
  rollNumber(pnlEl, a.total_realized_pnl, (v) => `${v >= 0 ? '+' : ''}${fmtINR(v)}`);
  document.getElementById('kpiEquity').textContent = `Equity: ${fmtINR(a.current_equity)}`;

  const heatEl = document.getElementById('kpiHeat');
  heatEl.className = `kpi-value mono ${a.portfolio_heat_pct > a.max_portfolio_heat_pct ? 'text-red' : a.portfolio_heat_pct > a.max_portfolio_heat_pct * 0.7 ? 'text-amber' : 'text-green'}`;
  rollNumber(heatEl, a.portfolio_heat_pct, (v) => `${v.toFixed(2)}%`);
  document.getElementById('kpiOpenRisk').textContent = `Open Risk: ${fmtINR(a.total_open_risk)} (Cap ${a.max_portfolio_heat_pct}%)`;

  rollNumber(document.getElementById('kpiOpenCount'), a.open_count, (v) => `${Math.round(v)}`);
  document.getElementById('kpiFreeRolls').textContent = `${a.free_roll_count} Free-Rolls · ${a.deployed_pct}% Deployed`;

  rollNumber(document.getElementById('kpiWinRate'), a.win_rate, (v) => `${v.toFixed(1)}%`);
  document.getElementById('kpiPf').textContent = `Profit Factor: ${a.profit_factor.toFixed(2)}`;

  rollNumber(document.getElementById('kpiAvgR'), a.avg_r, (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}R`);
  document.getElementById('kpiClosedCount').textContent = `${a.closed_count} Closed Campaigns`;
}

function renderPositions() {
  const grid = document.getElementById('viewPositions');
  const wantedStatus = state.tab === 'closed' ? 'CLOSED' : 'OPEN';
  const q = state.search.trim().toUpperCase();

  const filtered = state.positions.filter((p) => {
    if (p.status !== wantedStatus) return false;
    if (q && !p.symbol.toUpperCase().includes(q) && !String(p.setup_tag).toUpperCase().includes(q)) return false;
    return true;
  });

  if (!filtered.length) {
    grid.innerHTML = `
      <div class="panel" style="grid-column:1/-1;text-align:center;padding:36px;">
        <h3 style="margin-bottom:6px;">No ${wantedStatus.toLowerCase()} positions yet</h3>
        <p class="text-muted" style="margin:0;">Click <strong>+ New Trade</strong> to start tracking breakouts, pyramiding tranches &amp; SEPA Quest XP.</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = filtered.map((p, idx) => {
    const catalystPill = p.catalyst_days_left !== null && p.catalyst_days_left >= 0 && p.catalyst_days_left <= 10
      ? `<span class="badge badge-warn">📅 Results in ${p.catalyst_days_left}d</span>` : '';
    const freeRollPill = p.is_free_roll
      ? `<span class="badge badge-freeroll">🛡️ FREE ROLL</span>` : '';

    return `
      <article class="pos-card spotlight-card reveal-stagger" style="--i:${idx}">
        <div class="pos-header">
          <div>
            <div class="pos-symbol">
              ${p.symbol}
              <span class="badge ${p.status === 'OPEN' ? 'badge-open' : 'badge-closed'}">${p.setup_tag}</span>
              ${freeRollPill}
              ${catalystPill}
            </div>
            <div class="text-muted" style="font-size:0.75rem;margin-top:3px;">
              ${p.exchange} · ${p.buy_count} buys (${p.add_count} adds) · ${p.exit_count} exits · ${p.days_held}d held
            </div>
          </div>
          <div style="text-align:right">
            <div class="mono ${p.realized_pnl >= 0 ? 'text-green' : 'text-red'}" style="font-weight:700;">
              ${p.realized_pnl >= 0 ? '+' : ''}${fmtINR(p.realized_pnl)}
            </div>
            <small class="mono text-muted">${p.realized_r >= 0 ? '+' : ''}${p.realized_r}R</small>
          </div>
        </div>

        <div class="metrics-mini">
          <div><span>${p.status === 'OPEN' ? 'Open Qty' : 'Bought Qty'}</span><strong class="mono">${p.status === 'OPEN' ? p.open_qty : p.total_bought_qty}</strong></div>
          <div><span>Weighted Avg</span><strong class="mono">${fmtINR(p.avg_cost)}</strong></div>
          <div><span>Trailing SL</span><strong class="mono">${fmtINR(p.current_stop)}</strong></div>
          <div><span>Live Open Risk</span><strong class="mono ${p.open_risk === 0 ? 'text-green' : ''}">${fmtINR(p.open_risk)}</strong></div>
          <div><span>Worst-Case Net</span><strong class="mono ${p.worst_case_pnl >= 0 ? 'text-green' : 'text-red'}">${fmtINR(p.worst_case_pnl)}</strong></div>
          <div><span>${p.status === 'OPEN' ? 'Weight / BE SL' : 'Fees Paid'}</span>
            <strong class="mono">${p.status === 'OPEN' ? `${p.position_weight_pct}% · ${fmtINR(p.campaign_breakeven_stop)}` : fmtINR(p.total_fees)}</strong>
          </div>
        </div>

        <div class="pos-actions">
          ${p.status === 'OPEN' ? `
            <button class="btn btn-sm btn-primary" data-action="add" data-id="${p.id}">+ Add to Position</button>
            <button class="btn btn-sm btn-warning" data-action="exit" data-id="${p.id}">Partial / Exit</button>
          ` : ''}
          <button class="btn btn-sm" data-action="detail" data-id="${p.id}">Audit &amp; SL</button>
          <button class="btn btn-sm btn-danger" data-action="delete" data-id="${p.id}" style="margin-left:auto;">Delete</button>
        </div>
      </article>
    `;
  }).join('');
}

function renderQuestsTab() {
  const g = state.gamification;
  if (!g) return;
  document.getElementById('badgesGrid').innerHTML = g.badges.map((b) => `
    <div class="badge-card ${b.unlocked ? 'unlocked' : ''}">
      <div style="font-size:1.5rem">${b.icon}</div>
      <div style="font-weight:700;margin-top:6px;">${b.title}</div>
      <div class="text-muted" style="font-size:0.78rem;margin-top:4px;">${b.description}</div>
      <div class="mono" style="font-size:0.74rem;margin-top:8px;color:var(--accent)">
        ${b.unlocked ? `UNLOCKED · +${b.xpBonus} XP` : `LOCKED · Reward +${b.xpBonus} XP`}
      </div>
    </div>
  `).join('');

  document.getElementById('xpLedgerList').innerHTML = (g.recent_ledger || []).map((row) => `
    <div class="timeline-item">
      <div style="display:flex;justify-content:space-between;font-weight:700;">
        <span>${row.title}</span>
        <span class="mono ${row.is_rule_breach ? 'text-red' : 'text-green'}">
          ${row.is_rule_breach ? 'STREAK RESET' : `+${row.xp_awarded} XP (${row.multiplier}x)`}
        </span>
      </div>
      <div class="text-muted" style="font-size:0.74rem">${new Date(row.created_at).toLocaleString('en-IN')} · Streak: ${row.streak_after}</div>
    </div>
  `).join('') || '<p class="text-muted">No XP activity yet — log your first clean breakout!</p>';
}

async function renderCatalogTab() {
  const data = await api('/api/catalog');
  const wrap = document.getElementById('catalogContent');
  wrap.innerHTML = Object.entries(data.tables).map(([tbl, info]) => `
    <div style="margin-bottom:18px;">
      <h4 class="mono" style="margin:0 0 4px;color:var(--accent)">${tbl}</h4>
      <p class="text-muted" style="margin:0 0 8px;font-size:0.8rem">${info.description || ''}</p>
      <div style="overflow-x:auto">
        <table style="width:100%;border-collapse:collapse;font-size:0.78rem;">
          <thead>
            <tr style="text-align:left;border-bottom:1px solid var(--border-strong)">
              <th style="padding:5px">Column</th><th style="padding:5px">Type</th><th style="padding:5px">Null</th><th style="padding:5px">Metadata Definition</th>
            </tr>
          </thead>
          <tbody>
            ${info.columns.map((c) => `
              <tr style="border-bottom:1px solid var(--border)">
                <td class="mono" style="padding:5px;font-weight:600">${c.name}</td>
                <td class="mono text-muted" style="padding:5px">${c.type}</td>
                <td style="padding:5px">${c.nullable ? 'YES' : 'NO'}</td>
                <td class="text-muted" style="padding:5px">${c.description || '—'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `).join('');
}

function switchTab(tab) {
  state.tab = tab;
  document.querySelectorAll('#viewTabs .tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  document.getElementById('viewPositions').classList.toggle('hidden', !['open', 'closed'].includes(tab));
  document.getElementById('viewAnalytics').classList.toggle('hidden', tab !== 'analytics');
  document.getElementById('viewQuests').classList.toggle('hidden', tab !== 'quests');
  document.getElementById('viewCatalog').classList.toggle('hidden', tab !== 'catalog');

  if (tab === 'open' || tab === 'closed') renderPositions();
  if (tab === 'analytics') renderCharts(state.analytics);
  if (tab === 'quests') renderQuestsTab();
  if (tab === 'catalog') renderCatalogTab();
}

async function refreshAll() {
  const [positions, analytics, gamification, settings] = await Promise.all([
    api('/api/positions'),
    api('/api/analytics'),
    api('/api/gamification'),
    api('/api/settings')
  ]);
  state.positions = positions;
  state.analytics = analytics;
  state.gamification = gamification;
  state.settings = { ...state.settings, ...settings };

  // Sync skin & reduced motion preference
  const activeSkin = state.settings.active_skin || localStorage.getItem('gabbar_skin') || 'terminal';
  document.documentElement.dataset.skin = activeSkin;
  document.documentElement.dataset.reducedMotion = String(Boolean(state.settings.reduced_motion));
  document.querySelectorAll('[data-skin-pick]').forEach((b) => {
    b.classList.toggle('active', b.dataset.skinPick === activeSkin);
  });

  renderHud();
  renderKpis();
  switchTab(state.tab);
}

// Event Bindings
function bindEvents() {
  bindSpotlights();

  // Close modal buttons & backdrop click
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll('.modal-backdrop').forEach((bg) => {
    bg.addEventListener('click', (e) => {
      if (e.target === bg) bg.classList.remove('open');
    });
  });

  // Skin switcher with View Transitions wipe + PostgreSQL sync
  document.getElementById('skinSwitcher').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-skin-pick]');
    if (!btn) return;
    const skin = btn.dataset.skinPick;
    document.querySelectorAll('[data-skin-pick]').forEach((b) => b.classList.toggle('active', b === btn));
    switchSkinWithTransition(skin, e, () => {
      if (state.tab === 'analytics') renderCharts(state.analytics);
    });
    api('/api/settings', { method: 'PUT', body: { active_skin: skin } }).catch(() => {});
  });

  // Tabs & search
  document.getElementById('viewTabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (btn) switchTab(btn.dataset.tab);
  });
  document.getElementById('searchInput').addEventListener('input', (e) => {
    state.search = e.target.value;
    renderPositions();
  });

  // Topbar actions
  document.getElementById('btnNewPosition').addEventListener('click', () => {
    document.getElementById('formNewPos').reset();
    openModal('modalNewPos');
  });

  document.getElementById('btnSettings').addEventListener('click', () => {
    const f = document.getElementById('formSettings');
    f.elements.account_capital.value = state.settings.account_capital;
    f.elements.max_stop_pct.value = state.settings.max_stop_pct;
    f.elements.max_pivot_ext_pct.value = state.settings.max_pivot_ext_pct;
    f.elements.max_portfolio_heat_pct.value = state.settings.max_portfolio_heat_pct;
    f.elements.sound_enabled.checked = state.settings.sound_enabled !== false;
    f.elements.reduced_motion.checked = Boolean(state.settings.reduced_motion);
    openModal('modalSettings');
  });

  // Position Card Actions
  document.getElementById('viewPositions').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const id = Number(btn.dataset.id);
    const pos = state.positions.find((p) => p.id === id);
    if (!pos) return;

    if (btn.dataset.action === 'add') openAddModal(pos, state.settings);
    if (btn.dataset.action === 'exit') openExitModal(pos);
    if (btn.dataset.action === 'detail') {
      await openDetailModal(id, async (g) => {
        handleGamificationFeedback(g);
        await refreshAll();
      });
    }
    if (btn.dataset.action === 'delete') {
      if (!confirm(`Delete ${pos.symbol} and all its executions permanently?`)) return;
      await api(`/api/positions/${id}`, { method: 'DELETE' });
      showToast(`Deleted ${pos.symbol}`);
      await refreshAll();
    }
  });

  // Live Rolling Risk Preview inside Add Modal
  document.getElementById('formAddPos').addEventListener('input', () => {
    updateAddRiskBanner(getActiveAddPosition(), state.settings);
  });

  // Quick exit % buttons
  const setExitPct = (pct) => {
    const pos = getActiveExitPosition();
    if (!pos) return;
    const qty = pct === 1 ? pos.open_qty : Math.max(1, Math.floor(pos.open_qty * pct));
    document.getElementById('formExitPos').elements.qty.value = qty;
  };
  document.getElementById('btnExit25').addEventListener('click', () => setExitPct(0.25));
  document.getElementById('btnExit50').addEventListener('click', () => setExitPct(0.5));
  document.getElementById('btnExit100').addEventListener('click', () => setExitPct(1));

  // Form Submissions
  document.getElementById('formNewPos').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await api('/api/positions', {
        method: 'POST',
        body: {
          symbol: fd.get('symbol'),
          exchange: fd.get('exchange'),
          setup_tag: fd.get('setup_tag'),
          pivot_price: Number(fd.get('pivot_price')),
          qty: Number(fd.get('qty')),
          price: Number(fd.get('price')),
          initial_stop: Number(fd.get('initial_stop')),
          fees: Number(fd.get('fees') || 0),
          executed_at: fd.get('executed_at') || undefined,
          catalyst_date: fd.get('catalyst_date') || null,
          thesis: fd.get('thesis'),
          checklist: {
            stage2: fd.get('chk_stage2') === 'on',
            vcp: fd.get('chk_vcp') === 'on',
            volume: fd.get('chk_vol') === 'on',
            rs: fd.get('chk_rs') === 'on'
          }
        }
      });
      closeModal('modalNewPos');
      handleGamificationFeedback(res.gamification);
      await refreshAll();
    } catch (err) {
      showToast(err.message, 'breach');
    }
  });

  document.getElementById('formAddPos').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await api(`/api/positions/${fd.get('position_id')}/add`, {
        method: 'POST',
        body: {
          qty: Number(fd.get('qty')),
          price: Number(fd.get('price')),
          new_stop: fd.get('new_stop'),
          fees: Number(fd.get('fees') || 0),
          executed_at: fd.get('executed_at') || undefined,
          note: fd.get('note')
        }
      });
      closeModal('modalAddPos');
      handleGamificationFeedback(res.gamification);
      await refreshAll();
    } catch (err) {
      showToast(err.message, 'breach');
    }
  });

  document.getElementById('formExitPos').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await api(`/api/positions/${fd.get('position_id')}/exit`, {
        method: 'POST',
        body: {
          qty: Number(fd.get('qty')),
          price: Number(fd.get('price')),
          new_stop: fd.get('new_stop'),
          fees: Number(fd.get('fees') || 0),
          note: fd.get('note')
        }
      });
      closeModal('modalExitPos');
      handleGamificationFeedback(res.gamification);
      await refreshAll();
    } catch (err) {
      showToast(err.message, 'breach');
    }
  });

  document.getElementById('formSettings').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/settings', {
      method: 'PUT',
      body: {
        account_capital: Number(fd.get('account_capital')),
        max_stop_pct: Number(fd.get('max_stop_pct')),
        max_pivot_ext_pct: Number(fd.get('max_pivot_ext_pct')),
        max_portfolio_heat_pct: Number(fd.get('max_portfolio_heat_pct')),
        sound_enabled: fd.get('sound_enabled') === 'on',
        reduced_motion: fd.get('reduced_motion') === 'on'
      }
    });
    closeModal('modalSettings');
    showToast('Settings saved to PostgreSQL');
    await refreshAll();
  });
}

bindEvents();
refreshAll().catch((err) => showToast(`Startup error: ${err.message}`, 'breach'));
