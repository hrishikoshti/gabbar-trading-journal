import { $, esc, cash, num, pct, sum, button, icon } from './ui.js';
import { reduced } from './skins.js';
import { riskDistribution } from './edge.js';
import { threshold } from './setup.js';

const instances = new Set();
export function clearCharts() {
  instances.forEach((c) => c.destroy());
  instances.clear();
}
export function analyticsView({ analytics: a, positions }) {
  const closed = positions.filter((p) => p.status === 'CLOSED');
  const wins = closed.filter((p) => p.realized_pnl > 0),
    losses = closed.filter((p) => p.realized_pnl < 0);
  const avg = (ps) => (ps.length ? sum(ps, 'realized_pnl') / ps.length : 0);
  const payoff = losses.length ? num(avg(wins) / -avg(losses)) + '×' : '—';
  const section = (key, name, detail, extra = '') =>
    `<section class="panel chart"><h3>${name}</h3><p>${detail}</p>${extra}<div class="plot"><canvas data-chart="${key}" aria-label="${esc(name)}" role="img"></canvas></div></section>`;
  return `<div class="charts">
    ${section('equity', 'Equity & drawdown', 'Realized equity · drawdown from peak', button('drawdown', 'Hide drawdown', 'link', 'aria-pressed="true"'))}
    ${section('closed', 'Closed campaigns', 'Realized R · dashed average ' + num(a.avg_r) + 'R')}
    ${section('expectancy', 'Edge & expectancy', `${pct(a.win_rate)} wins · ${num(a.profit_factor)} profit factor · ${payoff} payoff<br>Avg win ${cash(avg(wins))} · Avg loss ${cash(avg(losses))}<br>Expectancy ${cash(avg(closed))} / ${num(a.avg_r)}R per closed trade`)}
    ${section('velocity', 'Momentum velocity', 'Days held vs. realized R · all campaigns')}
    ${section('quality', 'Win rate vs setup quality', `Does the ${threshold}% rule hold up? · Wins / scored closes`)}
    ${section('multiples', 'R-multiple distribution', 'Closed campaigns by net P&L in units of initial risk (R)')}
  </div>`;
}
function chartKit() {
  const style = getComputedStyle(document.documentElement);
  const [gold, green, red, cool, muted, line] = ['accent', 'gain', 'loss', 'cool', 'muted', 'line'].map((k) =>
    style.getPropertyValue('--' + k).trim(),
  );
  const axis = (suffix = '', position = 'left') => ({
    position,
    grid: { color: line, drawOnChartArea: position !== 'right' },
    ticks: { color: muted, callback: (n) => (suffix === '₹' ? cash(n) : num(n) + suffix) },
  });
  const labels = { ticks: { color: muted, maxTicksLimit: 10 }, grid: { display: false } };
  const ds = (label, data, color, extra = {}) => ({
    label,
    data,
    backgroundColor: color,
    borderColor: color,
    borderWidth: 1.6,
    tension: 0.22,
    ...extra,
  });
  function draw(key, type, names, datasets, scales, options = {}, tooltip = {}) {
    const canvas = $(`canvas[data-chart="${key}"]`);
    if (!window.Chart || !names.length) {
      canvas.parentElement.textContent = !window.Chart ? 'Chart.js unavailable' : 'No matching data yet';
      return;
    }
    const c = new Chart(canvas, {
      type,
      data: { labels: names, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: reduced() ? false : { duration: 400 },
        interaction: {
          mode: type === 'scatter' || type === 'doughnut' ? 'nearest' : 'index',
          intersect: false,
        },
        plugins: {
          legend: {
            display: datasets.length > 1 || type === 'doughnut',
            labels: { color: muted, boxWidth: 12, boxHeight: 8 },
          },
          tooltip: { callbacks: tooltip },
        },
        scales,
        ...options,
      },
    });
    instances.add(c);
    return c;
  }
  return { draw, ds, axis, labels, gold, green, red, cool, muted };
}

export function drawCharts({ analytics: a, positions }, bands) {
  const { draw, ds, axis, labels, gold, green, red, muted } = chartKit();
  let peak = -Infinity;
  const eq = a.equity_series;
  const dd = eq.map(({ value }) => {
    peak = Math.max(peak, value);
    return peak ? +((value / peak - 1) * 100).toFixed(2) : 0;
  });
  const curve = draw(
    'equity',
    'line',
    eq.map((x) => x.label),
    [
      ds(
        'Equity ₹',
        eq.map((x) => x.value),
        green,
        { pointRadius: 2 },
      ),
      ds('Drawdown %', dd, red, {
        yAxisID: 'right',
        fill: 'origin',
        backgroundColor: red + '28',
        pointRadius: 1,
      }),
    ],
    { x: labels, y: axis('₹'), right: { ...axis('%', 'right'), max: 0, suggestedMin: -1 } },
    {},
    {
      afterTitle: (items) => eq[items[0].dataIndex].symbol,
      label: (c) => (c.datasetIndex ? pct(c.raw) : cash(c.raw)),
    },
  );
  const toggle = $('[data-action=drawdown]');
  toggle.disabled = !curve;
  toggle.onclick = () => {
    const show = !curve.isDatasetVisible(1);
    curve.setDatasetVisibility(1, show);
    curve.options.scales.right.display = show;
    curve.update();
    toggle.textContent = show ? 'Hide drawdown' : 'Show drawdown';
    toggle.setAttribute('aria-pressed', show);
  };
  const dist = a.r_distribution;
  draw(
    'closed',
    'bar',
    dist.map((x) => x.symbol),
    [
      ds(
        'Realized R',
        dist.map((x) => x.r),
        dist.map((x) => (x.r < 0 ? red : green)),
        { order: 1 },
      ),
      ds(
        'Average R',
        dist.map(() => a.avg_r),
        gold,
        { type: 'line', pointRadius: dist.length === 1 ? 4 : 0, borderDash: [6, 4] },
      ),
    ],
    { x: labels, y: axis('R') },
  );
  const closed = positions.filter((p) => p.status === 'CLOSED');
  draw(
    'expectancy',
    'doughnut',
    closed.length ? ['Wins', 'Losses', 'Flat'] : [],
    [
      ds(
        'Campaigns',
        [1, -1, 0].map((sign) => closed.filter((p) => Math.sign(p.realized_pnl) === sign).length),
        [green, red, muted],
        { borderWidth: 0 },
      ),
    ],
    {},
    { cutout: '71%' },
  );
  draw(
    'velocity',
    'scatter',
    positions.map((p) => p.symbol),
    [
      ds(
        'Campaigns',
        positions.map((p) => ({ x: +p.days_held, y: +p.realized_r, symbol: p.symbol })),
        positions.map((p) => (p.realized_r < 0 ? red : p.is_free_roll ? green : gold)),
        { pointRadius: 6, pointHoverRadius: 9 },
      ),
    ],
    { x: axis('d', 'bottom'), y: axis('R') },
    {},
    { label: ({ raw: p }) => p.symbol + ' · ' + p.x + 'd / ' + num(p.y) + 'R' },
  );
  const ticks = { ...labels.ticks, autoSkip: false, font: { size: 11 } };
  const hasScores = bands.some(b => b.n);
  const quality = draw(
    'quality', 'bar',
    hasScores ? bands.map(b => [b.label, b.n ? `${b.wins}/${b.n}` : '—']) : [],
    [ds('Win rate', bands.map(b => b.win), bands.map(b => b.win === 0 ? red : green),
      { minBarLength: 3, maxBarThickness: 58 })],
    { x: { ...labels, ticks }, y: { ...axis('%'), min: 0, max: 100 } },
    {},
    {
      title: ([item]) => bands[item.dataIndex].label + ' coverage',
      label: ({ raw, dataIndex: i }) => `${pct(raw)} wins · ${bands[i].wins} of ${bands[i].n} closed`,
    },
  );
  quality?.canvas.setAttribute('aria-label', 'Win rate vs setup quality. ' +
    bands.map(b => b.label + ' · ' + (b.n ? pct(b.win) + ' from ' + b.n : 'no trades')).join(', '));

  const bins = riskDistribution(closed);
  const countAxis = axis();
  const multiples = draw(
    'multiples', 'bar',
    bins.some(b => b.count) ? bins.map(b => b.label) : [],
    [ds('Closed campaigns', bins.map(b => b.count), bins.map((_, i) => i < 3 ? red : green),
      { maxBarThickness: 58 })],
    { x: { ...labels, ticks }, y: { ...countAxis, min: 0, suggestedMax: 1,
      ticks: { ...countAxis.ticks, precision: 0 } } },
    {},
    { label: ({ raw }) => raw + (raw === 1 ? ' campaign' : ' campaigns') },
  );
  multiples?.canvas.setAttribute('aria-label', 'R-multiple distribution. ' +
    bins.map(b => b.label + ' · ' + b.count).join(', '));
}

const heatLeft = a => Math.max(0, a.max_portfolio_heat_pct - a.portfolio_heat_pct);
const heatPlot = key => `<div class="plot"><canvas data-chart="${key}" aria-label="Position weight, open risk and remaining portfolio heat" role="img"></canvas></div>`;
export function heatWidget({ analytics: a }) {
  return `<section class="panel desk-heat">
    <button type="button" data-action="expandHeat" aria-haspopup="dialog">
      <span>${icon('heat')} Weight &amp; heat</span>
      <small>${pct(a.deployed_pct)} deployed · ${pct(heatLeft(a))} heat left</small>${icon('right', 16)}
    </button>
    ${heatPlot('deskHeat')}
  </section>`;
}

export function heatDetail({ analytics: a, positions }) {
  return `<p>${cash(a.deployed_capital)} deployed (${pct(a.deployed_pct)}) · ${pct(a.portfolio_heat_pct)} of ${pct(a.max_portfolio_heat_pct)} heat used · ${pct(heatLeft(a))} remaining</p>
    ${heatPlot('fullHeat')}
    <div class="table-scroll"><table><thead><tr><th>Symbol</th><th>Weight</th><th>Open risk</th><th>Risk %</th></tr></thead>
    <tbody>${positions.filter(p => p.status === 'OPEN').map(p => `<tr><td>${esc(p.symbol)}</td><td>${pct(p.position_weight_pct)}</td><td>${cash(p.open_risk)}</td><td>${pct(p.open_risk_pct)}</td></tr>`).join('')}</tbody></table></div>`;
}

export function drawHeat({ positions, analytics: a }, expanded = false) {
  const { draw, ds, axis, labels, cool, gold, green } = chartKit();
  const open = positions.filter(p => p.status === 'OPEN');
  const scale = axis('%');
  const chart = draw(
    expanded ? 'fullHeat' : 'deskHeat', 'bar',
    [...open.map(p => p.symbol), 'Available'],
    [
      ds('Weight %', [...open.map(p => +p.position_weight_pct), null], cool),
      ds('Risk %', [...open.map(p => +p.open_risk_pct), null], gold),
      ds('Heat left %', [...open.map(() => null), heatLeft(a)], green),
    ],
    { x: { ...labels, ticks: { ...labels.ticks, maxRotation: expanded ? 55 : 0 } },
      y: { ...scale, beginAtZero: true, ticks: { ...scale.ticks, maxTicksLimit: expanded ? 8 : 4 } } },
    { skipNull: true, maxBarThickness: 42 },
    { label: item => item.dataset.label.replace(' %', '') + ' · ' + pct(item.raw) },
  );
  if (expanded && chart) {
    $('#modal').addEventListener('close', () => {
      if (instances.delete(chart)) chart.destroy();
    }, { once: true });
  }
}
