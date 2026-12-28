import { $, esc, icon, num, cash, tone, pct } from './ui.js';
import { groups, cutoff, total, threshold } from './setup.js';
import { analyze } from './edge.js';

const r = x => x == null ? '—' : (x >= .005 ? '+' : '') + num(Math.abs(x) < .005 ? 0 : x) + 'R';
const win = x => x.n ? num(x.win, 1) + '% wins' : 'No trades';
const net = x => x.n ? cash(x.net, true) : '—';
const colored = x => `<b class="${tone(x)}">${r(x)}</b>`;
const statuses = ['Leader', 'Laggard', 'Little difference', 'Mixed', 'Building sample'];
const tile = (glyph, title, value, detail) =>
  `<section class="panel kpi"><div class="eyebrow">${icon(glyph)} ${title}</div><strong>${value}</strong><small>${detail}</small></section>`;
function band(title, span, x) {
  return `<section class="coverage-band"><div><b>${title}</b><small>${span} checks · ${x.n} closed</small></div>
    <div>${colored(x.avg)}<small>Avg R</small></div>
    <div><b>${x.n ? pct(x.win) : '—'}</b><small>Win rate</small></div>
    <div><b>${net(x)}</b><small>Net P&amp;L</small></div></section>`;
}
const cohort = (title, x) => `<div class="cohort"><small>${title}</small><b>${r(x.avg)}</b><span>${win(x)} · ${x.n}</span></div>`;
function signalRow(s, max) {
  const { yes, no, lift, match, status, halves } = s;
  const badge = status === 'Leader' ? 'gain' : status === 'Laggard' ? 'loss' : 'muted';
  const stat = (title, value, note) => `<div><small>${title}</small><b>${value}</b><small>${note}</small></div>`;
  return `<details class="signal">
    <summary>
      <div class="signal-name"><b>${esc(s.name)}</b><small>${esc(s.group)}</small></div>
      ${cohort('Checked', yes)}${cohort('Unchecked', no)}
      <div class="lift">${colored(lift)}<span><i class="${tone(lift)}" style="width:${50 * Math.abs(lift) / max}%"></i></span></div>
      <span class="verdict ${badge}">${status}</span>${icon('down',16)}
    </summary>
    <div class="signal-detail">
      ${stat('Checked', r(yes.median) + ' median', net(yes) + ' net · ' + yes.wins + ' wins')}
      ${stat('Unchecked', r(no.median) + ' median', net(no) + ' net · ' + no.wins + ' wins')}
      ${stat('Lift over time', r(halves[0].lift) + ' → ' + r(halves[1].lift), 'Older half → recent half')}
      ${stat('Drop any one trade', s.enough ? r(s.floor) + ' to ' + r(s.ceiling) : '—', 'Range of remaining lift')}
      ${stat('Matched coverage', r(match.lift), match.weight ? 'Overlap weight ' + match.weight : 'No comparable trades')}
    </div>
  </details>`;
}
export function edgeView(positions) {
  const { signals, high, low, bands, all, lift, excluded } = analyze(positions);
  const leaders = signals.filter(s => s.status === 'Leader').sort((a, b) => b.lift - a.lift);
  const laggards = signals.filter(s => s.status === 'Laggard').sort((a, b) => a.lift - b.lift);
  const count = signals.filter(s => s.enough).length;
  const options = (xs) => xs.map(x => `<option>${esc(x)}</option>`).join('');
  const max = Math.max(.01, ...signals.map(s => Math.abs(s.lift)));
  const html = `<h2 class="subheading">Setup performance</h2>
    <div class="edge-intro">${all.n} scored closes · ${excluded} excluded · Open positions stay out of these comparisons.</div>
    <div class="kpis edge-kpis">
      ${tile('target', 'Avg per trade', colored(all.avg), r(all.median) + ' median · ' + win(all))}
      ${tile('layers', 'Coverage lift', colored(lift), Math.min(high.n, low.n) < 5 ? 'Early read · fewer than 5 in a tier' : 'Higher tier minus lower tier')}
      ${tile('up', 'Leaders', leaders.length, leaders.length ? esc(leaders[0].name) + ' · ' + r(leaders[0].lift) : 'No consistent positive lift yet')}
      ${tile('down', 'Laggards', laggards.length, laggards.length ? esc(laggards[0].name) + ' · ' + r(laggards[0].lift) : 'No consistent negative lift yet')}
    </div>
    <section class="panel attribution">
      <div class="coverage-bands">${band('At least ' + threshold + '%', cutoff + '–' + total, high)}${band('Below ' + threshold + '%', '0–' + (cutoff - 1), low)}</div>
      <details class="coverage-depth edge-help">
        <summary>Performance by number of checks</summary>
        <p>Compare average R with the result after removing the best trade in each band. A large drop means gains were concentrated in one campaign. Bands with fewer than five closes are preliminary.</p>
        <div class="table-scroll"><table><thead><tr><th>Checks</th><th>Closed</th><th>Win rate</th><th>Avg R</th><th>Median R</th><th>Avg without best</th><th>Net P&amp;L</th></tr></thead>
          <tbody>${bands.map(x => `<tr><td>${x.min}–${x.max}${x.n > 0 && x.n < 5 ? '<small>Preliminary</small>' : ''}</td><td>${x.n}</td>
            <td>${x.n ? pct(x.win) : '—'}</td><td>${colored(x.avg)}</td><td>${r(x.median)}</td><td>${colored(x.withoutBest)}</td><td>${net(x)}</td></tr>`).join('')}</tbody></table></div>
      </details>
      <div class="between"><h3>Parameter impact</h3><span>${count} of ${total} ready to compare</span></div>
      <p>Lift is the difference in average R between trades with and without a check. Expand a row to see whether the difference held up over time.</p>
      <details class="edge-help"><summary>How to read these results</summary>
        <p>Each closed campaign counts once. R is net profit or loss after recorded fees divided by original entry risk. A win has positive net profit. Incomplete playbooks and missing close dates, outcomes or risk are excluded.</p>
        <p>We require 5 checked and 5 unchecked trades, with at least 2 of each in both chronological halves. Smaller samples show raw results without a ranking. An absolute difference below 0.10R counts as little difference.</p>
        <p>Leaders beat unchecked trades and have positive average R in both halves. Their advantage survives removing any one trade and their average stays positive without the best trade. Laggards trail in both halves and after any single removal. Other results are mixed.</p>
        <p>Matched coverage compares trades with the same number of other checks. Each group is weighted by its smaller side. Low overlap means the comparison rests on few examples. Checks often overlap and these comparisons cannot establish cause.</p>
      </details>
      <div class="edge-tools">
        <input type="search" id="edge-search" aria-label="Search parameters" placeholder="Find a parameter">
        <select id="edge-group" aria-label="Parameter group"><option value="">All groups</option>${options(groups.map(g => g[0]))}</select>
        <select id="edge-status" aria-label="Result"><option value="">All results</option>${options(statuses)}</select>
        <select id="edge-sort" aria-label="Sort parameters">${options(['Consistency','Highest lift','Lowest lift','Most checked','Playbook order'])}</select>
      </div>
      <div class="signal-head"><span>Parameter</span><span>Checked · trades</span><span>Unchecked · trades</span><span>Lift</span><span>Result</span></div>
      <div class="signal-list"></div>
    </section>`;
  function mount() {
    const list = $('.signal-list');
    const refresh = () => {
      const query = $('#edge-search').value.trim().toLowerCase();
      const group = $('#edge-group').value, status = $('#edge-status').value;
      const rows = signals.filter(s => (!group || group === s.group) && (!status || status === s.status) &&
        s.name.toLowerCase().includes(query));
      const order = $('#edge-sort').selectedIndex;
      if (order === 0) rows.sort((a,b) => statuses.indexOf(a.status) - statuses.indexOf(b.status) ||
        (a.enough ? Math.abs(b.lift) - Math.abs(a.lift) : 0));
      if (order === 1 || order === 2) rows.sort((a,b) => Number(b.enough) - Number(a.enough) ||
        (a.enough ? (order === 1 ? b.lift - a.lift : a.lift - b.lift) : 0));
      if (order === 3) rows.sort((a,b) => b.yes.n - a.yes.n);
      list.innerHTML = rows.map(s => signalRow(s, max)).join('') || '<p>No matching parameters.</p>';
      list.scrollTop = 0;
    };
    $('.edge-tools').oninput = refresh;
    refresh();
  }
  return { html, mount, bands };
}

