import { checks } from './setup.js';
import { entryFlow, savedSetup, wireEntry } from './entry.js';
import { $, esc, button, tool, icon, cash, num, pct, clamp, tone, localTime, when, bar } from './ui.js';
import { enter, roll, notify } from './motion.js';
import { project } from './accounting.js';
import { forecast } from './rewards.js';
import { quote } from './playbook.js';
import { skin, skins } from './skins.js';
import { ambienceVolume, effectsVolume, hoverSounds, play, trackChanged } from './sound.js';
import { arrive, react, triumph } from './kinetics.js';
import { checkAudio, trackFile } from './tracks.js';
export const dialog = $('#modal');
export function show(title, html, cls = '') {
  dialog.className = cls;
  dialog.innerHTML = `<div class="modal-head between"><h2 id="modalTitle">${esc(title)}</h2>${tool('close', 'close', 'Close')}</div><div class="body">${html}</div>`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  $('.body', dialog).scrollTop = 0;
  play('click');
  enter(dialog, cls === 'drawer');
}
const field = (key, label, value = '', type = 'number', extra = 'required') =>
  `<label>${label}<input name="${key}" type="${type}" ${type === 'number' ? 'min="0.0001" step="0.0001"' : type === 'datetime-local' ? 'step="0.001"' : ''} value="${esc(value)}" ${extra}></label>`;
const check = (key, label, on) =>
  `<label class="check"><input type="checkbox" name="${key}" ${on ? 'checked' : ''}>${label}</label>`;
const fillFields = (
  x = {},
  exitMax,
) => `${field('qty', 'Quantity', x.qty, 'number', exitMax ? `required max="${Number(exitMax)}"` : 'required')}
  ${field('price', 'Fill price ₹', x.price)}
  <label>Fees ₹<input name="fees" type="number" step="0.0001" min="0" value="${x.fees == null ? '' : Number(x.fees)}"></label>
  ${field('executed_at', 'Executed · local time', localTime(x.executed_at), 'datetime-local')}`;
const note = (x) => field('note', 'Note', x?.note, 'text', '');
const submit = (label) =>
  `<p class="form-error loss" role="alert"></p><button class="primary submit">${label} ${icon('right')}</button>`;
export function signIn(message = '') {
  show('Owner Sign In', `<form data-kind="login" method="post">
    <p>${esc(message || 'Sign in to make changes to the journal.')}</p>
    <div class="fields">
      ${field('username', 'Username', '', 'text', 'required autocomplete="username"')}
      ${field('password', 'Password', '', 'password', 'required autocomplete="current-password"')}
    </div>${submit('Sign In')}</form>`, 'login-modal');
  $('[name=username]', dialog).focus();
}
function entry() {
  return `<div class="fields">
    ${field('symbol', 'Symbol', '', 'text', 'required maxlength="32" pattern=".*\\S.*" autocapitalize="characters"')}
    <label>Exchange<select name="exchange"><option>NSE</option><option>BSE</option></select></label>
    ${field('setup_tag', 'Setup', 'SEPA CANSLIM', 'text', 'readonly')}
    <label>Market stage<select name="market_stage">${[1, 2, 3, 4].map((i) => `<option ${i === 2 ? 'selected' : ''}>Stage ${i}</option>`).join('')}</select></label>
    ${field('pivot_price', 'Pivot ₹')}${field('initial_stop', 'Initial SL ₹')}${fillFields()}
  </div>
  <details><summary>Thesis, chart, tags & results</summary><div class="fields">
    ${field('catalyst_date', 'Results date', '', 'date', '')}${field('chart_url', 'Chart URL', '', 'url', 'pattern="https?://.+"')}
    ${field('tags', 'Tags · comma separated', '', 'text', '')}<label>Thesis<textarea name="thesis"></textarea></label>
  </div></details>`;
}
function metrics(labels) {
  return `<div class="preview">${labels.map((l) => `<span>${l}<b>—</b></span>`).join('')}<div class="gauge"></div></div>`;
}
export function trade(action, p, state, intent) {
  const add = action === 'add',
    exit = action === 'exit';
  const title = { add: 'Add shares', partial: 'Partial exit', closeout: 'Full exit' }[intent]
    || (add ? 'Add shares' : exit ? 'Partial / Exit' : 'Take entry');
  const labels = add
    ? ['Live open risk', 'Locked 1R', 'New average', 'Worst case', 'Weight']
    : exit
      ? ['Banked P&L', 'Realized R', 'Breakeven SL']
      : ['1R risk', 'Capital risk', 'Pivot extension', 'Stop distance'];
  show(
    title + (p ? ' · ' + p.symbol : ''),
    `<form data-kind="${action}">
    ${p ? metrics(labels) : ''}
    ${
      p
        ? `<p>${num(p.open_qty, 4)} shares · Avg ${cash(p.avg_cost)} · SL ${cash(p.current_stop)} · Pivot ${cash(p.pivot_price)}</p>
      ${exit ? `<div class="quick">${['25%', '50% Rule', '100% Close'].map((label, i) => button('slice', label, '', `data-pct="${[25, 50, 100][i]}"`)).join('')}</div>` : ''}
      <div class="fields">${fillFields({}, exit ? p.open_qty : null)}
        ${field('new_stop', 'Trailing SL ₹ · optional', '', 'number', '')}${note()}
      </div><div class="quick">${add ? button('cap', 'Snap SL → 1R Cap') : ''}${button('lock', add ? 'Snap SL → Free-Roll' : 'Lock Free-Roll SL')}</div>`
        : entryFlow(metrics(labels) + entry() + '<div class="coach" aria-live="polite"></div><div class="anchor"></div>' + submit('Open Campaign'))
    }
    ${p ? '<div class="coach" aria-live="polite"></div><div class="anchor"></div>' + submit(add ? 'Log Add' : 'Log Exit') : ''}
  </form>`,
    'trade',
  );
  const form = $('form', dialog);
  if (intent === 'partial' || intent === 'closeout') {
    const full = intent === 'closeout';
    const qty = form.elements.qty;
    if (full) qty.min = qty.max;
    else qty.max = (+p.open_qty - 0.0001).toFixed(4);
    for (const b of form.querySelectorAll('[data-pct]')) {
      if ((b.dataset.pct === '100') !== full) b.remove();
    }
  }
  wire(form, p, state);
}
export function payload(form) {
  const data = Object.fromEntries(new FormData(form));
  for (const k of [
    'qty',
    'price',
    'fees',
    'initial_stop',
    'pivot_price',
    'new_stop',
    'account_capital',
    'max_stop_pct',
    'max_pivot_ext_pct',
    'max_portfolio_heat_pct',
    'max_risk_per_trade_pct',
  ])
    if (k in data) data[k] = data[k] === '' && k === 'new_stop' ? null : Number(data[k]);
  if (data.executed_at) data.executed_at = new Date(data.executed_at).toISOString();
  if (data.symbol != null) {
    data.symbol = data.symbol.trim().toUpperCase();
    data.tags = data.tags
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (form.dataset.kind === 'new') {
    if (form.calculator) data.calculator = form.calculator;
    data.checklist = {};
    for (const key of Object.keys(checks)) {
      data.checklist[key] = !!data[key];
      delete data[key];
    }
  }
  if (form.dataset.kind === 'settings') {
    data.ambience_volume = $('#ambience', form).valueAsNumber;
    data.effects_volume = $('#effects', form).valueAsNumber;
    data.hover_sounds = $('#hover-sounds', form).checked;
    data.sound_enabled = !!data.sound_enabled;
    data.reduced_motion = !!data.reduced_motion;
  }
  return data;
}
function wire(form, p, state) {
  const action = form.dataset.kind,
    rules = state.rules,
    newTrade = action === 'new',
    exit = action === 'exit';
  const fields = form.elements,
    coach = $('.coach', form);
  const id = Number.MAX_SAFE_INTEGER;
  const metric = (idx, value, format = cash) => {
    const node = form.querySelectorAll('.preview b')[idx];
    if (value == null) {
      node.animation?.kill();
      delete node.dataset.value;
      node.textContent = '—';
    } else roll(node, value, (v) => format(v));
  };
  const setup = newTrade && wireEntry(form, state, () => update());
  const update = () => {
    const d = payload(form);
    const issues = [];
    if (newTrade && !setup(d, issues)) return;
    const down = action === 'add' && d.price > 0 && d.price < p.avg_cost;
    const widened = d.new_stop && d.new_stop < p?.current_stop && !(exit && d.qty >= +p.open_qty);
    const pivot = p?.pivot_price || d.pivot_price;
    const ext = pivot && d.price ? +((d.price / pivot - 1) * 100).toFixed(2) : null;
    const chase = !exit && ext > rules.max_pivot_ext_pct;
    let key = newTrade
      ? d.market_stage === 'Stage 2'
        ? 'facts'
        : 'entry'
      : exit
        ? 'win'
        : action === 'add'
          ? 'add'
          : 'profit';
    fields.new_stop?.setCustomValidity('');
    if (down) issues.push('Averaging down. Only lowering the stop resets this streak.');
    if (widened) issues.push('Stop widened. ' + (exit ? 'Review remaining risk.' : 'Streak reset.'));
    if (chase)
      issues.push('Chasing at ' + pct(ext) + ' above pivot. Cap ' + pct(rules.max_pivot_ext_pct) + '.');
    if (ext != null && ext < 0 && !exit) issues.push('Below the pivot buy zone.');
    if (newTrade) {
      const dist = d.price && d.initial_stop ? +((1 - d.initial_stop / d.price) * 100).toFixed(2) : null;
      fields.initial_stop.setCustomValidity(
        dist != null && d.initial_stop >= d.price ? 'The initial stop must be below entry.' : '',
      );
      const risk = dist != null && d.qty ? Math.max(0, (d.price - d.initial_stop) * d.qty) : null;
      metric(0, risk);
      metric(1, risk == null ? null : (risk / rules.account_capital) * 100, pct);
      metric(2, ext, pct);
      metric(3, dist, pct);
      if (dist > rules.max_stop_pct) issues.push('Stop too wide. Cap ' + pct(rules.max_stop_pct) + '.');
    }
    if (exit) {
      const full = d.qty >= +p.open_qty;
      fields.new_stop.disabled = full;
      if (full) delete d.new_stop;
    }
    const lock = $('[data-action=lock]', form),
      cap = $('[data-action=cap]', form);
    if (lock) lock.disabled = true;
    if (cap) cap.disabled = true;
    let message = '';
    try {
      const ready =
        action === 'stop'
          ? d.new_stop > 0
          : d.price > 0 &&
            d.qty > 0 &&
            d.executed_at &&
            d.fees >= 0 &&
            (!newTrade || (d.initial_stop > 0 && d.initial_stop < d.price && pivot));
      if (!ready) throw Error('');
      const after = project(p, action, d, rules.account_capital, id);
      const fill = after.executions.find((e) => e.id === id);
      const g = forecast(state, p, after, action, fill);
      if (action === 'add') {
        metric(0, after.open_risk);
        metric(1, after.initial_risk_amount);
        metric(2, after.avg_cost);
        metric(3, after.worst_case_pnl);
        metric(4, after.position_weight_pct, pct);
        gauge(form, after.open_risk, after.initial_risk_amount);
        if (after.open_risk > after.initial_risk_amount) issues.push('Live risk exceeds locked 1R.');
      } else if (exit) {
        metric(0, fill.realized_pnl);
        metric(1, after.realized_r, (v) => num(v) + 'R');
        metric(2, after.campaign_breakeven_stop);
        key = fill.realized_pnl < 0 ? (after.open_qty ? 'learn' : 'loss') : 'win';
      }
      if (after.open_risk_pct > rules.max_risk_per_trade_pct)
        issues.push('Risk above ' + pct(rules.max_risk_per_trade_pct) + ' of capital.');
      const heat =
        ((state.analytics.total_open_risk - Number(p?.open_risk || 0) + after.open_risk) /
          rules.account_capital) *
        100;
      if (heat > rules.max_portfolio_heat_pct) issues.push('Portfolio heat would reach ' + pct(heat) + '.');
      if (lock && after.open_qty) {
        const safe = (n) => Math.max(+p.current_stop, Math.ceil(n * 100 - 1e-8) / 100);
        lock.disabled = false;
        lock.onclick = () => {
          fields.new_stop.value = safe(after.exact_average - after.exact_realized / after.open_qty);
          update();
        };
        if (cap) {
          cap.disabled = false;
          cap.onclick = () => {
            fields.new_stop.value = safe(after.exact_average - after.initial_risk_amount / after.open_qty);
            update();
          };
        }
      }
      message = [
        !widened && g.rewards.some((r) => r.is_rule_breach) ? 'Streak reset' : '',
        g.xp_delta ? (down || widened ? 'Server +' : '+') + g.xp_delta + ' XP' : '',
        ...g.new_badges.map((b) => b.title),
      ]
        .filter(Boolean)
        .join(' · ');
    } catch (e) {
      if (e.message) issues.push(e.message);
      if (!newTrade) {
        form.querySelectorAll('.preview b').forEach((_, i) => metric(i, null));
        const gaugeBox = $('.gauge', form);
        if (gaugeBox) gaugeBox.innerHTML = '';
      }
    }
    if (issues.length && !coach.classList.contains('danger')) {
      coach.classList.remove('glitch');
      void coach.offsetWidth;
      coach.classList.add('glitch');
    }
    coach.classList.toggle('danger', !!issues.length);
    coach.innerHTML = esc([...issues, message].filter(Boolean).join(' · '));
    $('.preview', form)?.classList.toggle('flagged', !!issues.length);
    $('.anchor', form).innerHTML = quote(widened ? 'brakes' : chase || down ? 'chase' : key);
  };
  form.querySelectorAll('[data-action=slice]').forEach(
    (b) =>
      (b.onclick = () => {
        fields.qty.value = +b.dataset.pct === 100 ? p.open_qty : Math.min(
          +p.open_qty,
          Math.max(1, Math.floor((+p.open_qty * b.dataset.pct) / 100)),
        );
        update();
      }),
  );
  form.oninput = update;
  update();
}
function gauge(form, risk, initial) {
  const box = $('.gauge', form),
    n = initial ? (risk / initial) * 100 : risk ? Infinity : 0;
  if (!$('.track', box)) box.innerHTML = `<span></span>${bar(0)}`;
  $('span', box).textContent = (Number.isFinite(n) ? pct(n) : 'Over cap') + ' of 1R';
  $('i', box).style.width = clamp(n) + '%';
  box.classList.toggle('loss', n > 100);
  box.classList.toggle('radar', skin() === 'gta');
}
function execution(x) {
  return `<details class="execution"><summary>${esc(x.action)} #${num(x.tranche_num)} · ${num(x.qty, 4)} @ ${cash(x.price)} · Edit</summary>
    <p>Avg ${cash(x.avg_cost_snapshot)} · Open ${num(x.open_qty_after, 4)} · Net ${cash(x.realized_pnl, true)} · Pivot ${x.pivot_ext_pct == null ? '—' : pct(x.pivot_ext_pct)}</p>
    <form data-kind="edit" data-exec="${esc(x.id)}"><div class="fields">${fillFields(x)}${note(x)}</div>${submit('Save & replay')}</form></details>`;
}
function sizingHistory(s) {
  if (!s) return '';
  const c = s.calculator;
  return `<details class="sizing-history"><summary>Entry sizing · ${num(s.recommended_qty)} suggested · ${num(s.actual_qty, 4)} entered</summary>
    <p>Capital ${cash(s.account_capital)} · ${pct(s.tier_pct)} tier · ${pct(s.trade_cap_pct)} trade cap · ${pct(s.heat_cap_pct)} heat cap</p>
    <p>Before entry · ${cash(s.deployed_capital)} deployed · ${cash(s.open_risk)} open risk</p>
    ${c ? `<p>Calculator · ${num(c.qty)} shares at ${cash(c.price)} · Stop ${cash(c.stop)} · Fees ${cash(c.fees)} · Risk ${cash(c.risk)}</p>` : ''}
    <p>At original fill · ${cash(s.fill_price)} · Stop ${cash(s.initial_stop)} · Fees ${cash(s.fees)} · Limited by ${esc(s.limiting_factor)}</p>
    <p>Budget ${cash(s.risk_budget)} · Entered risk including fees <b class="${s.actual_risk > s.risk_budget ? 'loss' : ''}">${cash(s.actual_risk)} (${pct(100 * s.actual_risk / s.account_capital)})</b></p>
    <small>Recorded at entry. Later edits leave this snapshot intact.</small></details>`;
}
export function audit(p, state) {
  const timeline = [...p.executions, ...p.events]
    .map((x) => ({ ...x, t: x.executed_at || x.created_at }))
    .sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
  show(
    p.symbol + ' · Campaign Audit',
    `<p>${esc([p.status, p.exchange, p.setup_tag, p.market_stage, ...(p.tags || [])].join(' · '))}</p>
    <div class="facts between"><div>Pivot<b>${cash(p.pivot_price)}</b></div><div>Initial 1R<b>${cash(p.initial_risk_amount)}</b></div><div>Realized<b class="${tone(p.realized_pnl)}">${cash(p.realized_pnl, true)} / ${num(p.realized_r)}R</b></div></div>
    <p>${esc(p.thesis)} ${/^https?:\/\//i.test(p.chart_url) ? `<a class="accent" target="_blank" rel="noopener noreferrer" href="${esc(p.chart_url)}">Open chart ↗</a>` : ''}</p>
    ${savedSetup(p.checklist)}
    ${sizingHistory(p.entry_sizing)}
    <p>Weight ${pct(p.position_weight_pct)} · Worst case ${cash(p.worst_case_pnl)} · Fees ${cash(p.total_fees)} · Initial stop ${cash(p.initial_stop)}</p>
    ${
      p.status === 'OPEN'
        ? `<form data-kind="stop"><div class="fields">${field('new_stop', 'New stop ₹ · current ' + cash(p.current_stop))}
      ${field('catalyst_date', 'Results date', p.catalyst_date && (p.catalyst_date.includes('T') ? localTime(p.catalyst_date) : p.catalyst_date).slice(0, 10), 'date', p.catalyst_date ? 'required' : '')}${note()}</div>
      <div class="coach"></div><div class="anchor"></div>${submit('Update stop & results')}</form>`
        : ''
    }
    <h3>Timeline</h3><div class="timeline">${timeline
      .map(
        (x) => `<section><small>${when(x.t)}</small>
      ${x.action ? execution(x) : `<b>${esc(x.event_type)}</b> ${esc([x.old_value, x.new_value].filter(Boolean).join(' → '))}`}
      ${x.note ? `<p>${esc(x.note)}</p>` : ''}
      ${
        x.metadata && Object.keys(x.metadata).length
          ? `<small>${esc(
              Object.entries(x.metadata)
                .map(([k, v]) => k.replaceAll('_', ' ') + ' ' + v)
                .join(' · '),
            )}</small>`
          : ''
      }</section>`,
      )
      .join('')}</div>
      <details><summary class="loss" data-delete>Delete campaign</summary><p>This permanently removes the campaign, executions and history.</p>
      <form data-kind="delete">${submit('Confirm deletion')}</form></details>`,
  );
  if (p.status === 'OPEN') wire($('form', dialog), p, state);
}
export function preferences(s, localAudio) {
  show(
    'Journal Settings',
    `<form data-kind="settings">
    ${localAudio ? '<p>Audio changes apply in this tab. Sign in to save journal settings.</p>' : ''}
    <div class="fields">
    ${Object.entries({
      account_capital: 'Capital ₹',
      max_stop_pct: 'Stop cap %',
      max_pivot_ext_pct: 'Pivot extension cap %',
      max_risk_per_trade_pct: 'Max risk per trade %',
      max_portfolio_heat_pct: 'Portfolio heat cap %',
    })
      .map(([k, label]) => field(k, label, s[k]))
      .join('')}
    ${check('reduced_motion', 'Reduce motion', s.reduced_motion)}
    ${check('sound_enabled', 'Game audio', s.sound_enabled)}
    <label class="ambience"><span>Theme volume <output for="ambience">${ambienceVolume}%</output></span>
      <input id="ambience" type="range" min="0" max="100" step="1" value="${ambienceVolume}">
    </label>
    <div class="effects-panel">
      <label class="ambience"><span>Effects volume <output for="effects">${effectsVolume}%</output></span>
        <input id="effects" type="range" min="0" max="100" step="1" value="${effectsVolume}">
      </label>
      <label class="check"><input type="checkbox" id="hover-sounds" ${hoverSounds ? 'checked' : ''}>Hover sounds</label>
      ${s.sound_enabled || localAudio ? `<div class="cue-preview" role="group" aria-label="Preview ${skins[skin()].name} effects">
        <small>${skins[skin()].name} · Preview effects</small>
        ${Object.entries({ hover: 'Hover', click: 'Click', tab: 'Tab', task: 'Task', level: 'Level up' })
          .map(([key, name]) => `<button type="button" data-cue="${key}">${name}</button>`).join('')}
      </div>` : '<small>Turn on Game audio and save to hear effects.</small>'}
    </div>
    </div>
    <details class="soundtracks"><summary>Skin soundtracks</summary>
      <p>Replacements stay in this browser. Restore a theme to use its default audio.</p>
      ${Object.entries(skins).map(([key, s]) => `
        <div class="soundtrack" data-track="${key}">
          <i class="swatch" style="background-image:url(/assets/${key}.webp)"></i>
          <div><b>${esc(s.name)}</b><small>Loading…</small></div>
          <input type="file" accept="audio/*,.webm" hidden aria-label="Audio file for ${esc(s.name)}">
          <button type="button" disabled aria-label="Replace track for ${esc(s.name)}">Replace</button>
          <button type="button" class="reset-track" hidden title="Restore original theme" aria-label="Restore ${esc(s.name)} theme">${icon('close', 15)}</button>
        </div>`).join('')}
      <p role="status"></p>
    </details>
    ${submit('Save settings')}</form><div class="quick">${button('catalog', 'Database & health')}</div>`,
  );
  for (const slider of dialog.querySelectorAll('.ambience input')) {
    slider.oninput = () => {
      $(`output[for="${slider.id}"]`, dialog).value = slider.value + '%';
    };
  }
  const previews = dialog.querySelectorAll('[data-cue]');
  const updatePreviews = () => {
    const muted = !$('[name=sound_enabled]', dialog).checked || !$('#effects', dialog).valueAsNumber;
    for (const b of previews) b.disabled = muted;
  };
  for (const b of previews) b.onclick = () => {
    const kind = b.dataset.cue;
    play(kind, 1, $('#effects', dialog).valueAsNumber);
    if (kind === 'task' || kind === 'level') triumph(b, kind);
    else if (kind === 'tab') arrive(b.parentElement, 1, 'panel');
    else react(b, kind);
  };
  $('#effects', dialog).addEventListener('input', updatePreviews);
  $('[name=sound_enabled]', dialog).onchange = updatePreviews;
  if (localAudio) {
    $('form', dialog).addEventListener('input', (event) => {
      if (!event.target.matches('[name=sound_enabled], #ambience, #effects, #hover-sounds')) return;
      localAudio({
        sound_enabled: $('[name=sound_enabled]', dialog).checked,
        ambience_volume: $('#ambience', dialog).valueAsNumber,
        effects_volume: $('#effects', dialog).valueAsNumber,
        hover_sounds: $('#hover-sounds', dialog).checked,
      });
    });
  }
  updatePreviews();
  const library = $('.soundtracks', dialog);
  library.addEventListener('toggle', () => {
    for (const row of library.querySelectorAll('.soundtrack')) wireTrack(row, $('[role=status]', library));
  }, { once: true });
}

async function wireTrack(row, status) {
  const key = row.dataset.track;
  const picker = $('input', row), choose = $('button', row), reset = $('.reset-track', row);
  const description = $('small', row);
  function display(file) {
    description.textContent = file ? 'Local · ' + file.name : skins[key].theme.title;
    description.title = description.textContent;
    reset.hidden = !file;
  }
  async function change(file) {
    choose.disabled = reset.disabled = true;
    status.textContent = '';
    try {
      if (file) await checkAudio(file);
      await trackFile(key, file);
      display(await trackFile(key));
      trackChanged(key);
      status.textContent = skins[key].name + (file ? ' track saved.' : ' theme restored.');
    } catch (err) {
      status.textContent = err.name === 'QuotaExceededError' ? 'Browser storage is full.' : err.message;
    } finally {
      choose.disabled = reset.disabled = false;
      picker.value = '';
    }
  }
  try {
    display(await trackFile(key));
    choose.disabled = false;
    choose.onclick = () => picker.click();
    picker.onchange = () => { if (picker.files.length) change(picker.files[0]); };
    reset.onclick = () => change(null);
  } catch {
    display(null);
    status.textContent = 'Allow browser storage to replace themes.';
  }
}
export function catalog(health, catalog) {
  show(
    'Database & Health',
    `<h3>${esc(catalog.database)}</h3>${Object.entries(health)
      .map(([k, v]) => `<p>${esc(k)} · ${esc(v)}</p>`)
      .join('')}
    ${Object.entries(catalog.tables)
      .map(
        ([k, t]) => `<details><summary>${esc(k)}</summary><p>${esc(t.description)}</p>
    ${t.columns.map((c) => `<p><strong>${esc(c.name)}</strong> · ${esc(c.type)} ${c.nullable ? 'nullable' : 'required'} · default ${esc(c.default ?? '—')}<small>${esc(c.description)}</small></p>`).join('')}</details>`,
      )
      .join('')}`,
  );
}
