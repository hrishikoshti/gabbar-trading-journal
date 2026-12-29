import { $, esc, button, icon, tool, bar, pad, num, cash } from './ui.js';
import { request } from './api.js';
import { quota, reviewProgress } from './levels.js';
import { show, dialog } from './modals.js';
import { notify, reward } from './motion.js';
import { reduced, lettering } from './skins.js';


const storageKey = 'gabbar-review-v1-journal';
const day = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date());
const axes = ['Psychology', 'Discipline', 'Operations'];
const defaults = [
  [
    'Name the emotion driving your next decision',
    'Write an if–then rule for your strongest impulse',
    'Identify a bias and evidence against it',
  ],
  [
    'Check the downside against your original risk',
    'Explain the gap between planned and actual risk',
    'Define a rule for protecting this campaign’s gains',
  ],
  [
    'Check quantity and fees against your fills',
    'Review your execution timestamps and adjustments',
    'Document a repeatable improvement to your process',
  ],
];
let journal = { entries: [], custom: [] };
async function save(kind, value, id) {
  journal = await request('/api/journal', 'POST', {
    journalId: journal.journalId, revision: journal.revision, kind, value, id,
  });
}
export async function syncJournal(owner) {
  journal = await request('/api/journal');
  if (!owner) return;
  // Keep the legacy copy intact. A receipt belongs only to the database
  // that imported it, and is written after the transaction commits.
  const receipt = storageKey + '-imported-' + journal.journalId;
  let legacy, audio = {};
  try {
    if (localStorage.getItem(receipt)) return;
    legacy = JSON.parse(localStorage.getItem(storageKey));
    const volume = localStorage.getItem('gabbar-ambience');
    const fx = JSON.parse(localStorage.getItem('gabbar-effects'));
    if (volume != null) audio.ambience_volume = Number(volume);
    if (fx) Object.assign(audio, { effects_volume: fx.volume, hover_sounds: fx.hover });
  } catch {
    notify('Browser history could not be read. Your journal is available.', true);
    return;
  }
  if (!legacy && !Object.keys(audio).length) return;
  try {
    await save('import', { entries: [], custom: [], ...legacy, audio });
    localStorage.setItem(receipt, '1');
    if (journal.skipped) notify('Existing or unmatched records were skipped. Browser copies retained.');
    return true;
  } catch (error) {
    notify('Import incomplete. Browser copies retained. ' + error.message, true);
  }
}
export const progress = () => reviewProgress(journal.entries);
const storageLabel = 'Saved to the journal database.';
const objective = (i, n) => journal.custom[i] || defaults[i][Math.min(2, Math.floor((n - 1) / 3))];
const doneToday = (id, i) => journal.entries.some((e) => e.id === id && e.axis === i && e.day === day());
const options = (ps) =>
  ps.map((p) => `<option value="${p.id}">${esc(p.symbol)} · ${esc(p.status)} · #${p.id}</option>`).join('');
function taskBody(s, id, i) {
  const p = s.positions.find((x) => String(x.id) === String(id));
  const level = progress(),
    closed = p.status === 'CLOSED';
  const done = doneToday(p.id, i) || level.counts[i] >= level.target;
  const amount = closed ? p.realized_pnl : p.worst_case_pnl;
  const prompt = objective(i, level.number);
  const context = [
    closed
      ? `The campaign closed at ${num(p.realized_r)}R. How did that result affect your next decision?`
      : `${num(p.days_held)} days held. What evidence would change your view?`,
    `Initial 1R ${cash(p.initial_risk_amount)} · ${closed ? 'Final result' : 'Net at stop'} ${cash(amount, true)}. What would you repeat or change?`,
    `${num(p.total_bought_qty, 4)} bought · ${num(p.total_sold_qty, 4)} sold · ${cash(p.total_fees)} in fees. Check against your records.`,
  ][i];
  return `<p>${context}</p><h3>${esc(prompt)}</h3>${
    done
      ? '<p class="gain">Review recorded. Choose another available task or campaign.</p>'
      : `<label>Decision note<textarea name="note" minlength="12" maxlength="1000" required rows="4" placeholder="What did you observe and what will you do?"></textarea></label>
 <label class="check verify"><input type="checkbox" required>${['I identified the trigger', 'I checked the risk calculation', 'I reconciled the fills'][i]}</label>
 <button class="primary">Save review</button>`
  }`;
}
export function review(s, id, axis) {
  if (!s.positions.length) return notify('Record a campaign first.');
  const level = progress();
  const rows = [...s.positions].sort((a, b) => +!!a.open_qty - +!!b.open_qty);
  const p = rows.find((p) => String(p.id) === String(id)) || rows[0];
  const next = axes.findIndex((_, i) => level.counts[i] < level.target && !doneToday(p.id, i));
  const a = axis ?? Math.max(0, next);
  show(
    'Decision review · Level ' + level.number,
    `<form id="reflection">
 <div class="fields"><label>Campaign<select name="position">${options(rows)}</select></label>
 <label>Task<select name="axis">${axes.map((x, i) => `<option value="${i}">${x} · ${level.counts[i]}/${level.target}</option>`).join('')}</select></label></div>
 <div id="task-body"></div><p class="form-error loss"></p>
 <small>One entry per campaign and task each day (IST). ${storageLabel}</small></form>`,
  );
  const f = $('#reflection');
  f.elements.position.value = p.id;
  f.elements.axis.value = a;
  function update() {
    $('#task-body').innerHTML = taskBody(s, f.elements.position.value, +f.elements.axis.value);
  }
  f.elements.position.onchange = f.elements.axis.onchange = update;
  update();
}
export function customize() {
  show(
    'Personal goals',
    `<form id="customize"><p>Set a prompt for each task. Leave a field blank to use the system goal.</p>${axes.map((a, i) => `<label>${a}<input name="goal" maxlength="128" value="${esc(journal.custom[i])}" placeholder="${esc(defaults[i][0])}"></label>`).join('')}<p class="form-error loss"></p><button class="primary">Save goals</button></form>`,
  );
}
export async function saveReview(form, s) {
  const data = new FormData(form);
  if (form.id === 'battle') {
    const p = s.positions.find((x) => String(x.id) === form.dataset.id);
    if (!p) throw Error('Campaign unavailable.');
    const fields = Object.fromEntries([...data].map(([k, v]) => [k, v.trim()]));
    if (!fields.trigger || !fields.response) throw Error('Enter a trigger and your planned response.');
    await save('plan', fields, p.id);
    dialog.close();
    notify('Battle plan saved');
    return;
  }
  if (form.id === 'customize') {
    const custom = data.getAll('goal').map((x) => x.trim());
    await save('goals', custom);
    dialog.close();
    notify('Personal goals updated');
    return;
  }
  const id = +data.get('position'),
    axis = +data.get('axis'),
    note = data.get('note')?.trim();
  const p = s.positions.find((p) => +p.id === id),
    level = progress();
  if (!p || !note || note.length < 12) throw Error('Enter a decision note of at least 12 characters.');
  if (doneToday(id, axis) || level.counts[axis] >= level.target)
    throw Error('This review is already complete.');
  const entry = {
    id,
    symbol: p.symbol,
    day: day(),
    level: level.number,
    axis,
    note,
    prompt: objective(axis, level.number),
  };
  await save('review', entry);
  dialog.close();
  const after = progress(),
    up = after.number !== level.number || after.complete;
  s.chapter = undefined;
  if (up) {
    if (!reduced()) {
      const css = getComputedStyle(document.documentElement);
      const colors = ['--glow', '--rim', '--accent'].map(key => css.getPropertyValue(key).trim());
      window.confetti?.({ colors, particleCount: 75, spread: 105, shapes: ['square'] });
    }
    reward(after.complete ? 'Level 100 complete!' : 'Level ' + after.number + ' unlocked!', true);
  } else {
    reward(axes[axis] + ' saved · Level ' + level.number + ' · ' + after.percent + '%');
  }
}
export function history() {
  show(
    'Review log',
    journal.entries
      .map(
        (
          e,
        ) => `<section class="rule"><small>${esc(e.day)} · ${esc(e.symbol)} · ${axes[e.axis]} · LV ${e.level}</small>
 <b>${esc(e.prompt)}</b><p>${esc(e.note)}</p></section>`,
      )
      .join('') || 'Your saved decisions will appear here.',
    'drawer',
  );
}
export function roadmap(s) {
  const l = progress(),
    chapter = s.chapter ?? Math.floor((l.number - 1) / 10),
    start = chapter * 10 + 1;
  const points = Array.from({ length: 10 }, (_, i) => [5 + 10 * i, 50 + 20 * Math.sin(i * 1.5)]);
  const path = points
    .map(([x, y], i) => (i ? `C${x - 5} ${points[i - 1][1]} ${x - 5} ${y} ${x} ${y}` : `M${x} ${y}`))
    .join(' ');
  return `<div class="section-head between"><h1>${lettering('Goal tracking')}</h1><div class="row">${button('history', 'Review log') + button('custom', 'Set goals', 'primary')}</div></div>
 <section class="map panel" data-entrance>
 <div class="between"><div><div class="eyebrow">Road to 100 · Chapter ${pad(chapter + 1)}</div><h2>Level ${pad(l.number)} <em>${l.percent}%</em></h2></div>
 <div class="row">${tool('prev', 'right', 'Previous chapter', 'previous') + button('today', 'Current') + tool('next', 'right', 'Next chapter')}</div></div>
 <div class="road"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${path}"/><path d="${path}" pathLength="100" style="stroke-dasharray:${Math.min(100, Math.max(0, ((l.number - start) / 9) * 100))} 100"/></svg>
 ${points
   .map(([x, y], i) =>
     button(
       'node',
       pad(start + i),
       start + i < l.number || l.complete ? 'passed' : start + i === l.number ? 'here' : '',
       `style="left:${x}%;top:${y}%" data-level="${start + i}" aria-label="Level ${start + i}"`,
     ),
   )
   .join('')}</div>
 <small>Chapter ${chapter + 1} requires ${chapter + 1} review${chapter ? 's' : ''} per category per level. Each category contributes one third.</small>
 </section>
 ${s.positions.length ? '' : '<p class="panel">Record a trade to unlock campaign reviews. You can set personal goals now.</p>'}
 <div class="trinity">${axes.map((a, i) => `<section class="panel"><h3>${icon(['bolt', 'shield', 'layers'][i])} ${a} <em>${l.counts[i]}/${l.target}</em></h3>${bar((100 * l.counts[i]) / l.target)}<p>${esc(objective(i, l.number))}</p>${button('review', l.counts[i] >= l.target ? 'Complete' : 'Review campaign →', 'link', `data-axis="${i}" ${!s.positions.length || l.counts[i] >= l.target ? 'disabled' : ''}`)}</section>`).join('')}</div>
 <small>${storageLabel} Your journal’s trader rank and XP are separate.</small>`;
}
export function nodeInfo(n) {
  const l = progress();
  show(
    'Level ' + n,
    `<h3>${n < l.number || l.complete ? 'Completed' : n === l.number ? 'In progress' : 'Locked'}</h3><p>Complete ${quota(n)} review(s) per category. Each chapter adds one review per category. Finish each level in order.</p>
 ${axes.map((a, i) => `<p>${a} · ${esc(objective(i, n))}</p>`).join('')}`,
  );
}
export function objectiveCard(p) {
  const l = progress();
  const next = axes.findIndex((_, i) => l.counts[i] < l.target && !doneToday(p.id, i));
  const title = l.complete ? 'Road complete' : next < 0 ? 'Reviews complete for today' : axes[next];
  const prompt = next < 0 ? 'Open Goals to see all reviews.' : objective(next, l.number);
  return button(
    next < 0 ? 'nav' : 'review',
    `<span class="objective-title">${icon('target', 17)} ${next < 0 ? 'Progress' : 'Active mission'} <em>LV ${pad(l.number)}</em></span>
 <strong>${title}</strong><span>${esc(prompt)}</span>
 <span class="mission-steps">${axes.map((axis, i) => `<i title="${axis} · ${l.counts[i]}/${l.target}" style="--done:${(100 * l.counts[i]) / l.target}%"></i>`).join('')}</span>
 ${icon('right')}`,
    'objective',
    next < 0 ? 'data-view="Goals"' : `data-id="${p.id}" data-axis="${next}"`,
  );
}

const planKey = (p) => [p.id, p.exchange, p.symbol].join('/');
export function battle(s, id) {
  const p = s.positions.find((x) => String(x.id) === String(id));
  const saved = journal.plans?.[planKey(p)];
  show(
    p.symbol + ' · Decision plan',
    `<form id="battle" data-id="${p.id}">
   <label>What would invalidate this trade?<textarea name="trigger" required maxlength="500" rows="3" placeholder="Price, time limit, or change in the thesis">${esc(saved?.trigger)}</textarea></label>
   <label>How will you respond?<textarea name="response" required maxlength="500" rows="3" placeholder="If that happens, I will…">${esc(saved?.response)}</textarea></label>
   <label>What emotional impulse should you watch for?<input name="bias" maxlength="180" value="${esc(saved?.bias)}" placeholder="For example, moving a stop out of fear"></label>
   <p>${storageLabel} A plan does not place an order.</p>
   <p class="form-error loss"></p><button class="primary">Save plan</button></form>`,
  );
}
export function planNotes(p) {
  const saved = journal.plans?.[planKey(p)];
  const last = journal.entries.find((e) => e.id === p.id && e.symbol === p.symbol);
  return `${
    saved
      ? `<div class="saved-plan"><small>Plan · ${esc(saved.date)}</small><p><b>Trigger</b> ${esc(saved.trigger)}</p><p><b>Response</b> ${esc(saved.response)}</p>
 ${saved.bias ? `<p><b>Watch for</b> ${esc(saved.bias)}</p>` : ''}</div>`
      : ''
  }
 ${last ? `<p class="saved-plan">Last review · ${esc(last.note)}</p>` : ''}
 ${button('battle', saved ? 'Edit decision plan' : 'Write decision plan', 'primary')}`;
}
