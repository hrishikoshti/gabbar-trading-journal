import { scoreTag } from './setup.js';
import { $, esc, num, pct, cash, tone, button, icon, tool, bar, pad, clamp } from './ui.js';
import { position } from './api.js';
import { skin, skins, reduced, lettering } from './skins.js';
import { objectiveCard, planNotes } from './progress.js';
import { medal } from './cockpit.js';

export const tabs = ['Trade Desk', 'War Room', 'Goals', 'Chill Space'];
const symbols = ['layers', 'cross', 'trophy', 'sun'];
export const openRows = (s) => s.positions.filter((p) => p.status === 'OPEN');
const signed = (v) => (v > 0 ? '+' : '') + pct(v);
const money = (v) => `<b class="${tone(v)}">${cash(v, true)}</b>`;
const idAttr = (p) => `data-id="${esc(p.id)}"`;
const nav = (v, label, cls = '') => button('nav', label, cls, `data-view="${v}"`);
export function header(s) {
  const a = s.analytics,
    positions = openRows(s);
  const item = (label, v, base, p) =>
    button(
      p ? 'focus' : 'breakdown',
      `<span>${esc(label)}</span>${money(v)}<small class="${tone(v)}">${base ? signed((100 * v) / base) : '—'}</small>`,
      'tape-item',
      p ? idAttr(p) : 'title="Realized return on account capital"',
    );
  return `<div class="ticker-band"><div class="wrap tape">
    <strong>${icon('up', 16)} Realized P&L</strong>
    ${item('Portfolio', a.total_realized_pnl, a.account_capital)}
    <div class="tape-scroll">${positions.map((p) => item(p.symbol, p.realized_pnl, p.total_buy_value, p)).join('')}</div>
    ${tool('breakdown', 'info', 'P&L breakdown')}
    <div class="session-controls">
      <span class="session-badge">${s.mode === 'owner' ? 'OWNER' : 'READ-ONLY MODE'}</span>
      ${s.mode === 'owner' ? button('logout', 'Sign Out') : button('login', 'Owner Sign In')}
    </div></div></div>
    <div class="wrap top">
    <a class="brand" href="#war"><i></i>${lettering('GABBAR')}<small>V2.0</small></a>
    <nav aria-label="Journal">${tabs.map((t, i) => button('nav', icon(symbols[i]) + t, t === s.view ? 'active' : '', `data-view="${t}" aria-current="${t === s.view ? 'page' : 'false'}"`)).join('')}</nav>
    <div class="actions">
    ${button('skins', `<i class="chip"></i><span>${skins[skin()].name}</span>${icon('down', 14)}`, 'skin-select', 'aria-label="Switch skin"')}
    ${tool('sound', s.rules.sound_enabled ? 'sound' : 'mute', s.rules.sound_enabled ? 'Mute sound' : 'Enable sound')}
    ${tool('settings', 'settings', 'Journal settings')}</div></div>`;
}
export function breakdown(s) {
  return `<p>Portfolio return uses account capital. Each campaign uses the total value of its buys. Figures include booked fees and exclude unrealized changes.</p>
  ${s.positions.map((p) => `<div class="between summary-row">${button('audit', esc(p.symbol), 'link', idAttr(p))}<small>${esc(p.status)}</small>${money(p.realized_pnl)}<span>${p.total_buy_value ? signed((100 * p.realized_pnl) / p.total_buy_value) : '—'}</span></div>`).join('')}
  <p>Capital ${cash(s.analytics.account_capital)} · Realized ${money(s.analytics.total_realized_pnl)}</p>`;
}
export function footer(s, level) {
  return `<div class="wrap dock">
    ${nav('Goals', icon('trophy') + ' Level ' + pad(level.number) + ' <span>/ 100</span>' + bar(level.percent) + ' ' + level.percent + '%', 'level-link')}
    <span class="spacer"></span>${button('playbook', icon('book') + ' Playbook <kbd>?</kbd>', 'manual')}
    <span class="stamp">NSE <em>//</em> <time></time> IST</span>${tool('refresh', 'refresh', 'Refresh journal')}</div>`;
}
const fact = (name, value) => `<div><small>${name}</small><strong>${value}</strong></div>`;
function signal(p) {
  if (p.catalyst_days_left != null && p.catalyst_days_left >= 0 && p.catalyst_days_left <= 7)
    return [
      'calendar',
      'warn',
      p.catalyst_days_left ? 'Results in ' + p.catalyst_days_left + 'd' : 'Results today',
    ];
  if (p.worst_case_pnl >= 0) return ['shield', 'gain', 'Free-roll'];
  if (p.days_held >= 18) return ['clock', 'loss', 'Time review'];
  return ['layers', 'cool', p.add_count ? 'Pyramided' : 'Open'];
}
function flag(p) {
  const [name, c, label] = signal(p);
  return `<span class="pill ${c}">${icon(name, 14)} ${label}</span>`;
}
function banner(s) {
  const a = s.analytics,
    g = s.game,
    r = g.rank;
  return `<section class="scene" data-entrance><div class="landscape"></div>
    <div class="embers" aria-hidden="true">${Array.from({ length: 21 }, (_, i) => `<i style="left:${18 + ((i * 31) % 61)}%;animation-delay:-${(i * 1.27) % 8}s;animation-duration:${6 + (i % 5)}s"></i>`).join('')}</div><div class="scene-content">
      <div class="eyebrow">${icon('cross', 16)} Trade management</div>
      <h1>${lettering('War Room')}</h1>
      <div class="intel">${fact('Portfolio heat', `<span class="${a.portfolio_heat_pct > a.max_portfolio_heat_pct ? 'loss' : ''}">${pct(a.portfolio_heat_pct)}</span> <i>/ ${pct(a.max_portfolio_heat_pct)}</i>`)}
      ${fact('Capital deployed', pct(a.deployed_pct))}${fact('Free-rolls', pad(a.free_roll_count) + ' <i>/ ' + pad(a.open_count) + '</i>')}</div>
    </div>
    ${nav(
      'Goals',
      `${medal(r.level)}<div><small>Trader rank · ${pad(r.level)}</small><strong>${esc(r.title)}</strong>${bar(r.progress_pct)}
      <span>${num(r.total_xp)} / ${num(r.next_level_xp)} XP</span>
      <div class="row">${icon('flame', 18)} ${g.streak} streak <em>${g.multiplier}×</em></div></div>`,
      'profile',
    )}
  </section>`;
}
function roster(rows, selected) {
  return `<aside class="roster" data-entrance><div class="between"><h3>${icon('layers')} Open positions <em>${pad(rows.length)}</em></h3>${button('new', icon('plus', 15) + ' Trade', 'link')}</div>
  <div class="roster-scroll">${rows
    .map((p) =>
      button(
        'focus',
        `<span class="glyph">${esc(p.symbol.slice(0, 2))}</span>
    <span class="asset"><strong>${esc(p.symbol)}</strong><small>${esc(p.setup_tag)} · ${num(p.open_qty, 4)} sh</small></span>
    ${flag(p)}${icon('right', 16)}`,
        'pick ' + (selected.id === p.id ? 'selected' : ''),
        idAttr(p) + ` aria-pressed="${selected.id === p.id}"`,
      ),
    )
    .join('')}</div>${objectiveCard(selected)}</aside>`;
}
function blurb(p, s) {
  const room = s.rules.max_portfolio_heat_pct - s.analytics.portfolio_heat_pct;
  const r = p.initial_risk_amount;
  const gain = p.worst_case_pnl;
  const atStop = `${cash(gain, true)} net at the stop${r ? ' (' + num(gain / r) + 'R)' : ''}`;
  const upcoming = p.catalyst_days_left != null && p.catalyst_days_left >= 0 && p.catalyst_days_left <= 7;
  if (upcoming)
    return `Results ${p.catalyst_days_left ? 'in ' + p.catalyst_days_left + ' days' : 'today'}. A gap through ${cash(p.current_stop)} can exceed the modeled loss. Record your exposure limit before the event.`;
  if (room < 0)
    return `Heat is ${pct(-room)} above your cap. This position accounts for ${pct(p.open_risk_pct)} of capital at risk. Review the stop scenario before adding.`;
  if (gain >= 0)
    return `${atStop}. A fill below ${cash(p.campaign_breakeven_stop)} would give back the entire cushion. Write down what would invalidate the trade.`;
  if (p.days_held >= 18)
    return `${p.days_held} days held without a protected gain. ${cash(p.open_exposure)} is still committed. Record a time limit and the evidence needed to stay.`;
  return `${atStop}. ${pct(room)} of portfolio heat remains. Define what would invalidate the setup before changing size.`;
}
function detail(p, s) {
  const section = s.section;
  return `<div class="between detail-title"><div><small>${esc(p.exchange)} <em>//</em> ${esc(p.setup_tag)} · Day ${num(p.days_held)}${scoreTag(p)}</small><h2>${esc(p.symbol)}</h2></div>
 <div class="row">${button('add', icon('plus', 16) + ' Add', 'add') + button('exit', icon('exit', 16) + ' Exit') + button('audit', icon('list', 16) + ' Audit')}</div></div>
 <div class="switches">${['Execution path', 'Stop simulator', 'Battle plan'].map((name, i) => button('section', icon(['analytics', 'shield', 'target'][i], 16) + name, i === section ? 'chosen' : '', `data-section="${i}"`)).join('')}</div>
 <div class="detail-body">${
   section === 1
     ? simulator(p)
     : section === 2
       ? plan(p, s)
       : `
 <div class="stats">${fact('Average cost', cash(p.avg_cost)) + fact('Current stop', cash(p.current_stop)) + fact('Open risk', cash(p.open_risk)) + fact('Realized P&L', money(p.realized_pnl))}</div>
 <div class="path-plot"><canvas aria-label="Executed fills and current stop"></canvas></div>
 <small class="caption">${icon('info', 14)} Fill prices only · dashed line shows today’s stop</small>`
 }</div>
 <div class="coach-line">${icon('bolt', 20)}<div><strong>${section === 2 ? 'Decision check' : 'Field notes'}</strong><p>${blurb(p, s)}</p></div>${button('review', 'Review ' + icon('right', 15), 'link')}</div>`;
}
function plan(p, s) {
  const r = p.initial_risk_amount;
  const share = s.analytics.total_open_risk ? (p.open_risk / s.analytics.total_open_risk) * 100 : 0;
  const gap = p.current_stop * 0.95;
  return `<div class="stats">${fact('Initial 1R', cash(r)) + fact('Net breakeven', cash(p.campaign_breakeven_stop)) + fact('Portfolio weight', pct(p.position_weight_pct)) + fact('Share of risk', pct(share))}</div>
 <p>${esc(p.thesis || 'No entry thesis recorded.')}</p><p>At your stop, the campaign would net ${money(p.worst_case_pnl)}. A hypothetical fill 5% below the stop at ${cash(gap)} would leave ${money(+p.realized_pnl + (gap - p.avg_cost) * p.open_qty)} before further costs.</p>
 ${planNotes(p)}`;
}
function simulator(p) {
  const lo = Math.max(0, Math.min(p.initial_stop, p.current_stop, p.avg_cost) * 0.9);
  const hi = Math.max(p.current_stop, p.avg_cost, p.campaign_breakeven_stop) * 1.12;
  return `<div class="between"><label for="sim">Hypothetical stop</label><strong class="sim-price"></strong></div>
 <input id="sim" type="range" min="${lo.toFixed(4)}" max="${hi.toFixed(4)}" step="0.0001" value="${+p.current_stop}">
 <div class="stats" id="projection"></div>
 <div class="quick">${button('snap', 'Current', '', 'data-stop="' + Number(p.current_stop) + '"') + button('snap', 'Breakeven', '', 'data-stop="' + Math.ceil((p.avg_cost - p.realized_pnl / p.open_qty) * 100) / 100 + '"') + button('prepare', 'Review stop change', 'primary')}</div>
 <small>Assumes a fill at the stop before additional fees. Saving a change requires confirmation in Audit.</small>`;
}
export function projectStop(s) {
  const p = selected(s),
    price = +$('#sim').value;
  const net = +p.realized_pnl + (price - p.avg_cost) * p.open_qty;
  const risk = Math.max(0, (p.avg_cost - price) * p.open_qty);
  const heat = ((s.analytics.total_open_risk - p.open_risk + risk) / s.rules.account_capital) * 100;
  $('.sim-price').textContent = cash(price);
  $('#projection').innerHTML =
    fact('Net if filled', money(net)) +
    fact('Open risk', cash(risk)) +
    fact('New heat', pct(heat)) +
    fact('Net R', p.initial_risk_amount ? num(net / p.initial_risk_amount) + 'R' : '—');
  const prepare = $('[data-action=prepare]');
  prepare.disabled = price <= p.current_stop;
  prepare.textContent = price < p.current_stop ? 'Below current stop' : 'Review stop change';
}
export const selected = (s) => openRows(s).find((p) => String(p.id) === String(s.focus)) || openRows(s)[0];
export function war(s) {
  const p = selected(s);
  return (
    banner(s) +
    (p
      ? `<div class="arena">${roster(openRows(s), p)}<section class="panel detail" data-entrance ${idAttr(p)}>${detail(p, s)}</section></div>`
      : `<section class="panel empty"><h2>No open positions</h2><p>Record an entry to monitor risk, stops and decisions here.</p>${button('new', 'New trade', 'primary')}${s.positions.length ? nav('Goals', 'Review past trades', 'link') : ''}</section>`)
  );
}
let pathChart;
export function clearPath() {
  pathChart?.destroy();
  pathChart = null;
}
export async function mountWar(s) {
  const p = selected(s),
    canvas = $('.path-plot canvas');
  if ($('#sim')) projectStop(s);
  if (!canvas) return;
  try {
    const { executions: xs } = await position(p.id);
    if (!canvas.isConnected) return;
    if (!window.Chart || !xs.length)
      throw Error('No execution plot available. Open Audit for the full journal.');
    const css = getComputedStyle(document.documentElement);
    const color = (k) => css.getPropertyValue('--' + k).trim();
    const accent = color('gain'),
      fill = canvas.getContext('2d').createLinearGradient(0, 0, 0, 170);
    fill.addColorStop(0, accent + '58');
    fill.addColorStop(1, accent + '00');
    const labels = xs.map(
      (x) =>
        ({ ADD: 'Add', EXIT: 'Exit', INIT_BUY: 'Entry' })[x.action] +
        ' · ' +
        new Date(x.executed_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
    );
    pathChart = new Chart(canvas, {
      type: 'line',
      plugins: [
        {
          id: 'stopLine',
          beforeDatasetsDraw(chart) {
            const { ctx, chartArea, scales } = chart;
            const y = scales.y.getPixelForValue(Number(p.current_stop));
            ctx.save();
            ctx.strokeStyle = color('loss');
            ctx.setLineDash([6, 5]);
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(chartArea.left, y);
            ctx.lineTo(chartArea.right, y);
            ctx.stroke();
            ctx.restore();
          },
        },
      ],
      data: {
        labels,
        datasets: [
          {
            label: 'Fill',
            data: xs.map((x) => +x.price),
            borderColor: accent,
            pointBorderColor: color('panel'),
            pointBackgroundColor: xs.map((x) => (x.action === 'EXIT' ? color('accent') : accent)),
            pointRadius: 5,
            pointHoverRadius: 8,
            fill: true,
            backgroundColor: fill,
            borderWidth: 2.5,
          },
          {
            label: 'Current stop',
            data: xs.map(() => +p.current_stop),
            borderColor: color('loss'),
            showLine: false,
            pointRadius: xs.length === 1 ? 4 : 0,
          },
        ],
      },
      options: {
        maintainAspectRatio: false,
        animation: reduced() ? false : { duration: 600 },
        interaction: { intersect: false, mode: 'index' },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (c) => c.dataset.label + ' ' + cash(c.raw),
              afterTitle: (cs) => num(xs[cs[0].dataIndex].qty, 4) + ' shares',
            },
          },
        },
        scales: {
          x: {
            offset: true,
            ticks: { color: color('muted'), maxRotation: 0, maxTicksLimit: 5 },
            grid: { color: color('line') },
          },
          y: {
            position: 'right',
            ticks: { color: color('muted'), maxTicksLimit: 5, callback: (n) => cash(n) },
            grid: { color: color('line') },
          },
        },
      },
    });
  } catch (e) {
    if (canvas.isConnected) canvas.parentElement.textContent = e.message;
  }
}
export function gateway(s, heat) {
  const open = openRows(s);
  return `<div class="desk-overview"><section class="desk scene" data-entrance><div class="landscape"></div><div class="scene-content"><div class="eyebrow">${icon('layers')} Execution journal</div><h1>${lettering('Trade Desk')}</h1><p>Record fills and update your campaign.</p></div></section>${heat}</div>
 <section class="gateways">${[
   ['new', 'Take entry', 'plus'],
   ['add', 'Add shares', 'layers'],
   ['partial', 'Partial exit', 'analytics'],
   ['closeout', 'Full exit', 'exit'],
 ]
   .map(([key, title, image], i) =>
     button(
       i ? 'pickTrade' : 'new',
       `${icon(image, 26)}<strong>${title}</strong>${icon('right', 18)}`,
       'gate',
       `data-kind="${key}" ${i && !open.length ? 'disabled' : ''}`,
     ),
   )
   .join('')}</section>`;
}
export const chooser = (s, kind) =>
  openRows(s)
    .map((p) =>
      button(
        'picked',
        `<b>${esc(p.symbol)}</b> ${num(p.open_qty, 4)} shares · ${cash(p.avg_cost)} avg ${icon('right')}`,
        'choice',
        idAttr(p) +
          ` data-kind="${kind}" ${kind === 'partial' && p.open_qty <= 1 ? 'disabled title="No whole-share partial available"' : ''}`,
      ),
    )
    .join('');
