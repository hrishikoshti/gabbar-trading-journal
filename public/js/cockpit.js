import { scoreTag } from './setup.js';
import { esc, icon, button, tool, pct, num, cash, tone, bar, clamp, pad, when } from './ui.js';
import { skin } from './skins.js';
export function medal(level) {
  return `<svg class="medal" viewBox="0 0 120 108" aria-hidden="true">
    <defs><linearGradient id="gold" x1="0" x2=".7" y1="0" y2="1"><stop stop-color="#fff"/><stop offset=".27" stop-color="var(--accent)"/><stop offset=".62" stop-color="var(--medal)"/><stop offset="1" stop-color="var(--accent)"/></linearGradient></defs>
    <g fill="url(#gold)"><path d="M60 1 102 23v54l-42 30-42-30V23z"/>
    <path d="M60 5 98 26v49l-38 27-38-27V26z" fill="#080b10"/><path d="M60 10 93 29v42L60 95 27 71V29z"/>
    <path d="M60 15 89 32v37L60 89 31 69V32z" fill="#191b21"/>
    <path d="M1 31l35 12v11L9 44zm118 0L84 43v11l27-10zM10 50l26 10v9l-20-9zm100 0L84 60v9l20-9z" stroke="#111" stroke-width="2"/>
    <path d="m60 19 3 6 7 1-5 4 1 6-6-3-6 3 1-6-5-4 7-1z M42 71l18 7 18-7-18 14z"/>
    <text x="60" y="69" text-anchor="middle" textLength="40" lengthAdjust="spacingAndGlyphs" font-size="42">${pad(level)}</text></g></svg>`;
}
function ring(q, i) {
  return `<span class="ring r${i} ${q.current >= q.target ? 'done' : ''}"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="18"/><circle cx="20" cy="20" r="18" pathLength="100" stroke-dasharray="${clamp((100 * q.current) / q.target)} 100"/></svg>${icon(q.current >= q.target ? 'check' : ['cross', 'shield', 'layers'][i], 17)}</span>`;
}
export function hud({ game: g }, expanded = false) {
  const r = g.rank,
    world = skin() === 'mario',
    pass = skin() === 'fortnite';
  return `<div class="hud">
  <section class="hero panel">
    <div class="identity">${medal(r.level)}<div><div class="eyebrow">${world ? 'World ' + r.level + '-' + (1 + Math.floor(r.progress_pct * 0.039)) : pass ? 'Battle Pass · Level ' + r.level : 'Level ' + pad(r.level)} ${pass ? '' : '<em>//</em> ' + (world ? 'Rank' : 'Trader Rank')}</div>
    <h2 class="${r.title.length > 15 ? 'long' : ''}">${esc(r.title)}</h2></div></div>
    <div class="xp"><div class="between"><span><b>${num(r.total_xp)}</b> / ${num(r.next_level_xp)} XP</span><span>${num(r.progress_pct)}%</span></div>
      ${bar(r.progress_pct)}
      ${pass ? `<div class="levels">${Array.from({ length: 10 }, (_, i) => `<span class="${i < r.level ? 'accent' : ''}">${i + 1}</span>`).join('')}</div>` : ''}
      <small>${r.xp_to_next ? `${num(r.xp_to_next)} XP to <strong>${esc(r.next_level_title)}</strong>` : 'Max rank achieved'}</small>
    </div>
    <div class="combo row"><span>${icon('flame', 21)} <b>${g.streak}</b> Streak</span><span>${icon('bolt', 19)} <b>${g.multiplier.toFixed(2).replace(/0$/, '')}x</b> Multiplier</span></div>
  </section>
  <section class="panel bounties"><div class="between"><h3>${icon('target', 21)}Weekly Bounties</h3>
    ${expanded ? '7 days' : button('nav', 'View all ' + icon('right', 14), 'link', 'data-view="Goals"')}</div>
    ${g.quests.map((q, i) => `<div class="bounty row" title="${esc(q.subtitle)}">${ring(q, i)}<div><strong>${esc(q.title)}</strong><small>${esc(q.subtitle)}</small></div><span class="reward">${num(q.current)}/${num(q.target)}<small>${esc(q.reward_label)}</small></span></div>`).join('')}
  </section></div>`;
}
export const filters = ({ filter, query, layout }) => `<div class="campaign-head row">
  <h2>Campaigns</h2>
  <div class="toggle">${['Open', 'Closed', 'All'].map((x) => button('filter', x, filter === x ? 'active' : '', `data-filter="${x}"`)).join('')}</div>
  <span class="spacer"></span><label class="search">${icon('search', 17)}<input type="search" id="search" aria-label="Search campaigns" placeholder="Search symbol or setup" value="${esc(query)}"></label>
  <div class="toggle">${tool('grid', 'cockpit', 'Card view', layout === 'grid' ? 'active' : '')}${tool('list', 'list', 'List view', layout === 'list' ? 'active' : '')}</div>
  </div><div id="campaigns"></div>`;
function range(p) {
  const stops = [
    ['Initial SL', +p.initial_stop],
    ['Current SL', +p.current_stop],
    ['Average', +p.avg_cost],
    ['Breakeven', +p.campaign_breakeven_stop],
  ];
  const values = stops.map((x) => x[1]),
    lo = Math.min(...values),
    span = Math.max(...values) - lo;
  const pos = (v) => (span ? 4 + (92 * (v - lo)) / span : 50);
  return `<div class="range" aria-label="Price and stop levels" style="--avg:${pos(values[2])}%;--stop:${pos(values[1])}%">${stops.map(([label, v]) => `<i title="${label} · ${cash(v)}" style="left:${pos(v)}%"></i>`).join('')}</div>
    <div class="range-key between">${stops.map(([label, v]) => `<span>${label}<b>${cash(v)}</b></span>`).join('')}</div>`;
}
function card(p) {
  const open = p.status === 'OPEN',
    d = p.catalyst_days_left;
  const dead = open && p.days_held >= 18 && p.worst_case_pnl <= 0 && !p.is_free_roll;
  const approaching = d != null && d >= 0;
  const rarity =
    p.realized_r >= 3
      ? 'Legendary'
      : p.is_free_roll || p.realized_r >= 2
        ? 'Epic'
        : p.add_count > 0 || p.realized_r > 0
          ? 'Rare'
          : 'Uncommon';
  const tag = p.is_free_roll
    ? `<span class="pill gain">${icon('shield', 14)} Free-Roll</span>`
    : !open
      ? `<span class="pill ${tone(p.realized_pnl)}">${num(p.realized_r)}R</span>`
      : approaching
        ? `<span class="pill warn">${icon('calendar', 14)} Results ${+d ? 'in ' + num(d) + 'd' : 'today'}</span>`
        : dead
          ? `<span class="pill loss pulse">${icon('clock', 14)} Dead money</span>`
          : '<span class="pill">Open</span>';
  return `<article class="panel campaign ${rarity}" data-id="${esc(p.id)}" data-flip-id="p${esc(p.id)}" aria-label="${esc(p.symbol)}">
    <div class="between"><div><button class="ticker" data-action="audit">${esc(p.symbol)} ${icon('right', 17)}</button>
    <small>${esc(p.exchange)} <em>//</em> ${esc(p.setup_tag)} · ${num(p.days_held)}d${scoreTag(p)}</small></div>
    <div class="tags">${tag}${approaching && dead ? '<span class="pill loss pulse">Dead money</span>' : ''}${p.is_free_roll && approaching ? `<span class="pill warn">Results in ${num(d)}d</span>` : ''}${skin() === 'fortnite' ? `<small>${rarity}</small>` : ''}</div></div>
    <div class="facts between"><div>${open ? 'Open qty' : 'Bought'}<b>${num(open ? p.open_qty : p.total_bought_qty, 4)} ${+p.add_count ? `<sup>+${num(p.add_count)} add${p.add_count > 1 ? 's' : ''}</sup>` : ''}</b></div>
    <div>${open ? 'Open risk' : 'Initial 1R'}<b>${cash(open ? p.open_risk : p.initial_risk_amount)}</b></div>
    <div>Realized P&L<b class="${tone(p.realized_pnl)}">${cash(p.realized_pnl, true)}</b></div></div>
    ${open ? `<div>${range(p)}</div>` : `<small>Closed ${when(p.closed_at)} · Fees ${cash(p.total_fees)}</small>`}
    <div class="row trade-actions">${open ? button('add', icon('plus', 16) + ' Add', 'add') + button('exit', icon('exit', 16) + ' Exit') : ''}${button('audit', icon('list', 16) + ' Audit')}</div>
    </article>`;
}
export function cards(state) {
  const { positions, filter, query, layout } = state;
  const rows = positions.filter(
    (p) =>
      (filter === 'All' || p.status === filter.toUpperCase()) &&
      (p.symbol + ' ' + p.setup_tag).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const pages = Math.ceil(rows.length / 10);
  state.page = Math.max(0, Math.min(state.page || 0, pages - 1));
  const start = state.page * 10;
  const batch = rows.slice(start, start + 10);
  const arrows = (kind, label, first, last) => [-1, 1].map((step, i) =>
    button(kind, icon('right', 17), 'deck-arrow', `data-step="${step}" title="${i ? 'Next' : 'Previous'} ${label}" aria-label="${i ? 'Next' : 'Previous'} ${label}" ${(i ? last : first) ? 'disabled' : ''}`)).join('');
  if (rows.length) return `
    <div class="deck-tools">
      <span role="status">${start + 1}–${start + batch.length} of ${rows.length} · ${filter}</span>
      ${pages > 1 ? `<div class="batch">${arrows('batch', 'page', !start, state.page === pages - 1)}<span>Page ${state.page + 1} / ${pages}</span></div>` : ''}
      ${layout === 'grid' ? `<div class="deck-steps">${arrows('slide', 'card', true, batch.length === 1)}</div>` : ''}
    </div>
    <div class="trade-window ${layout}" tabindex="0" role="region" aria-label="${filter} trade ${layout === 'grid' ? 'cards' : 'rows'}">${batch.map(card).join('')}</div>`;
  const empty = `<section class="empty panel">${positions.length ? 'No matching campaigns.' : 'No trades yet. Record your first fill to start a campaign.'} ${button('new', '+ New Trade', 'link')}</section>`;
  return layout === 'list' ? `<div class="trade-window list" role="status">${empty}</div>` : empty;
}
export function vault({ game: g }) {
  return `<h2>Badge Vault · ${g.badges.filter((b) => b.unlocked).length} / ${g.badges.length}</h2>
    <div class="vault">${g.badges
      .map(
        (b, i) => `<section class="panel ${b.unlocked ? '' : 'locked'}">
      ${icon(['target', 'shield', 'layers', 'up', 'cross', 'flame', 'bolt', 'book'][i % 8], 28)}
      <h3>${esc(b.title)}</h3><p>${esc(b.description)}</p>
      <small>+${num(b.xpBonus)} XP · ${b.unlocked ? when(b.unlocked_at) : 'Locked'}</small></section>`,
      )
      .join('')}</div>
    <h2>XP Ledger</h2><p>Weekly XP ${num(g.weekly_xp)} · ${g.weekly_breaches} breaches · Best streak ${g.best_streak}</p>
    <section class="panel ledger">${g.recent_ledger.map((x) => `<div class="between"><span>${esc(x.title)}<small>${when(x.created_at)} · ${num(x.multiplier)}x · Streak ${x.streak_after}</small></span><b class="${x.is_rule_breach ? 'loss' : 'gain'}">${x.is_rule_breach ? 'Reset' : '+' + num(x.xp_awarded) + ' XP'}</b></div>`).join('') || 'No XP events yet.'}</section>`;
}
