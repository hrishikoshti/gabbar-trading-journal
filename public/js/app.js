import { request, snapshot, position, settings } from './api.js';
import { $, button, esc } from './ui.js';
import { applySkin, selector, switchSkin, reduced } from './skins.js';
import { celebrate, notify } from './motion.js';
import { mountDeck, leaveDeck } from './deck.js';
import { play, prime, configureAudio, unlock, setAmbience, setEffects } from './sound.js';
import {
  header,
  footer,
  tabs,
  war,
  projectStop,
  clearPath,
  mountWar,
  gateway,
  chooser,
  breakdown,
} from './arena.js';
import {
  progress,
  syncJournal,
  review,
  customize,
  history,
  roadmap,
  saveReview,
  nodeInfo,
  battle,
} from './progress.js';
import { lounge, leaveLounge, mountLounge, breathe } from './lounge.js';
import { stage, focusMotion } from './motion.js';
import { hud, cards, filters, vault } from './cockpit.js';
import { edgeView } from './edge-view.js';
import { clearCharts, drawCharts, analyticsView, heatWidget, heatDetail, drawHeat } from './charts.js';
import { dialog, show, signIn, trade, audit, preferences, catalog, payload } from './modals.js';
import { playbook, quote, quotes } from './playbook.js';

const state = { mode: 'readonly', view: 'War Room', section: 0, layout: 'grid', filter: 'Open', query: '' };
const owner = () => state.mode === 'owner';
const writeActions = new Set(['new', 'add', 'exit', 'pickTrade', 'picked', 'prepare', 'custom', 'review', 'battle']);
let localRules = {};
let current,
  busy = false,
  task = 0;
const main = $('#main');
const time = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});
function clock() {
  const el = $('time');
  if (el) el.textContent = time.format(new Date());
}
setInterval(clock, 1000);
function top() {
  $('header').innerHTML = header(state);
  $('footer').innerHTML = footer(state, progress());
  clock();
  configureAudio(state.rules.sound_enabled);
}
function campaigns(direction = 1) {
  const container = $('#campaigns');
  container.innerHTML = cards(state);
  mountDeck(container, direction);
}
function render(direction = 0) {
  const offset = $('.tape-scroll')?.scrollLeft || 0;
  clearCharts();
  clearPath();
  leaveDeck();
  leaveLounge();
  applySkin(state.rules);
  top();
  $('.tape-scroll').scrollLeft = offset;
  const { view } = state;
  if (view === 'War Room') {
    main.innerHTML = war(state);
    mountWar(state);
  } else if (view === 'Trade Desk') {
    main.innerHTML = gateway(state, heatWidget(state)) + filters(state);
    campaigns(0);
    drawHeat(state);
  } else if (view === 'Goals') {
    const edge = edgeView(state.positions);
    main.innerHTML =
      roadmap(state) +
      edge.html +
      '<h2 class="subheading">All campaigns</h2>' +
      analyticsView(state) +
      '<h2 class="subheading">Trader rank & rewards</h2>' +
      hud(state, true) +
      vault(state);
    edge.mount();
    drawCharts(state, edge.bands);
  } else {
    main.innerHTML = lounge(state);
    mountLounge(state.positions.filter(p => p.status === 'OPEN'));
  }
  stage(direction);
}
function go(view) {
  const direction = Math.sign(tabs.indexOf(view) - tabs.indexOf(state.view));
  state.view = view;
  window.scrollTo(0, 0);
  render(direction);
  play(direction ? 'tab' : 'click', direction);
}
function curtain() {
  const key = 'gabbar-session-journal';
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch {
    return;
  }
  const keys = Object.keys(quotes),
    g = state.game;
  const el = document.createElement('button');
  el.className = 'curtain';
  el.innerHTML = `<span>GABBAR <em>//</em> ${esc(g.rank.title)} · ${g.streak} streak</span>${quote(keys[Math.floor(Math.random() * keys.length)])}<small>Click to skip</small>`;
  document.body.append(el);
  const dismiss = () => {
    el.remove();
    document.removeEventListener('keydown', dismiss, true);
  };
  document.addEventListener('keydown', dismiss, true);
  el.onclick = dismiss;
  if (!reduced())
    $('blockquote', el).animate(
      [
        { opacity: 0, translate: '0 15px' },
        { opacity: 1, translate: '0' },
      ],
      { duration: 310 },
    );
  setTimeout(() => {
    if (!reduced()) el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 230, fill: 'forwards' });
  }, 1370);
  setTimeout(dismiss, 1600);
}
function applyVolume() {
  setAmbience(state.rules.ambience_volume ?? 35);
  setEffects(state.rules.effects_volume ?? 55, state.rules.hover_sounds ?? true);
}
function localSettings(patch) {
  Object.assign(localRules, patch);
  return { ...state.rules, ...localRules };
}
function localAudio(patch) {
  if (patch.sound_enabled && !state.rules.sound_enabled) unlock();
  state.rules = localSettings(patch);
  applyVolume();
  top();
}
async function refresh() {
  const session = await request('/api/auth/me').catch(() => null);
  state.mode = session?.mode === 'owner' ? 'owner' : 'readonly';
  const [next, imported] = await Promise.all([snapshot(), syncJournal(owner())]);
  if (imported) next.rules = await request('/api/settings');
  if (owner()) localRules = {};
  else Object.assign(next.rules, localRules);
  Object.assign(state, next);
  applyVolume();
  render();
}
function failed(error, saved = false) {
  configureAudio(false);
  leaveDeck();
  clearCharts();
  $('header').innerHTML = '<a class="brand" href="/">GABBAR</a>';
  $('footer').innerHTML = '';
  clearPath();
  leaveLounge();
  main.innerHTML = `<section class="panel empty"><h2>${saved ? 'Saved · refresh failed' : 'Journal offline'}</h2>
    <p>${esc(error.message)}</p>${button('refresh', 'Retry', 'primary')}</section>`;
}
async function route(action, b, event) {
  if (busy) return;
  const seq = ++task;
  const id = b?.closest('[data-id]')?.dataset.id;
  if (action === 'close') return dialog.close();
  if (action === 'login' || (!owner() && writeActions.has(action))) return signIn();
  if (action === 'logout') {
    busy = true;
    try {
      await request('/api/auth/logout', 'POST');
      state.mode = 'readonly';
      top();
    } finally {
      busy = false;
    }
    return;
  }
  if (action === 'refresh') {
    busy = true;
    try {
      await refresh();
      notify('Journal refreshed');
    } catch (e) {
      failed(e);
    } finally {
      busy = false;
    }
    return;
  }
  if (action === 'nav') return go(b.dataset.view);
  if (action === 'breakdown') return show('Realized P&L', breakdown(state));
  if (action === 'expandHeat') {
    show('Weight & heat', heatDetail(state), 'heat-detail');
    return drawHeat(state, true);
  }
  if (action === 'focus' || action === 'section') {
    const direction = action === 'section' ? Math.sign(+b.dataset.section - state.section) : 0;
    if (action === 'focus') {
      state.focus = id;
      state.section = 0;
    } else state.section = +b.dataset.section;
    if (state.view !== 'War Room') return go('War Room');
    const scroll = $('.roster-scroll');
    const x = scroll?.scrollLeft || 0,
      y = scroll?.scrollTop || 0;
    clearPath();
    const template = document.createElement('template');
    template.innerHTML = war(state);
    $('.arena').replaceWith($('.arena', template.content));
    $('.roster-scroll').scrollTo(x, y);
    mountWar(state);
    focusMotion(direction);
    if (action === 'focus') {
      $('.pick.selected').scrollIntoView({
        behavior: reduced() ? 'instant' : 'smooth',
        inline: 'nearest',
        block: 'nearest',
      });
    }
    play(direction ? 'tab' : 'click', direction);
    return;
  }
  if (action === 'snap') {
    $('#sim').value = b.dataset.stop;
    return projectStop(state);
  }
  if (action === 'prepare') {
    const price = $('#sim').value;
    const p = await position(id);
    if (seq !== task) return;
    if (+price <= p.current_stop)
      return notify('Stop already at or above the preview. Refresh the journal.', true);
    current = p;
    audit(p, state);
    const field = $('[name=new_stop]', dialog);
    field.placeholder = 'Preview ₹' + price;
    field.focus();
    return;
  }
  if (action === 'review')
    return review(state, id, b.dataset.axis === undefined ? undefined : +b.dataset.axis);
  if (action === 'battle') return battle(state, id);
  if (action === 'custom') return customize();
  if (action === 'history') return history();
  if (action === 'node') return nodeInfo(+b.dataset.level);
  if (['prev', 'next', 'today'].includes(action)) {
    const page = Math.floor((progress().number - 1) / 10);
    state.chapter =
      action === 'today'
        ? page
        : Math.min(9, Math.max(0, (state.chapter ?? page) + (action === 'prev' ? -1 : 1)));
    const template = document.createElement('template');
    template.innerHTML = roadmap(state);
    $('.map').replaceWith($('.map', template.content));
    return;
  }
  if (action === 'breathe') return breathe(b);
  if (action === 'pickTrade') return show('Choose a campaign', chooser(state, b.dataset.kind));
  if (action === 'picked') {
    const kind = b.dataset.kind;
    const p = await position(id);
    if (seq !== task) return;
    if (kind === 'partial' && p.open_qty <= 1) return notify('No whole-share partial available.', true);
    current = p;
    trade(kind === 'add' ? 'add' : 'exit', p, state, kind);
    return;
  }
  if (action === 'batch') {
    const step = +b.dataset.step;
    state.page += step;
    play('tab', step);
    campaigns(step);
    $('.trade-window')?.focus({ preventScroll: true });
    return;
  }
  if (['filter', 'list', 'grid'].includes(action)) {
    const buttons = [...b.parentElement.querySelectorAll('button')];
    const direction = Math.sign(buttons.indexOf(b) - buttons.findIndex(x => x.classList.contains('active')));
    if (action === 'filter') {
      state.filter = b.dataset.filter;
      state.page = 0;
    } else state.layout = action;
    buttons.forEach(x => x.classList.toggle('active', x === b));
    play(direction ? 'tab' : 'click', direction);
    return campaigns(direction);
  }
  if (action === 'skins')
    return show('Select Skin', `<div class="selector">${selector()}</div>`, 'skin-modal');
  if (action === 'skin' || action === 'sound') {
    busy = true;
    try {
      const update = owner() ? settings : localSettings;
      if (action === 'skin') {
        const key = b.dataset.key;
        const rules = await update({ active_skin: key });
        dialog.close();
        await switchSkin(key, event, () => {
          state.rules = rules;
          render();
          play('tab');
        });
      } else {
        if (!state.rules.sound_enabled) unlock();
        state.rules = await update({ sound_enabled: !state.rules.sound_enabled });
        top();
        play('click');
      }
    } finally {
      busy = false;
    }
    return;
  }
  if (action === 'settings') return preferences(state.rules, owner() ? null : localAudio);
  if (action === 'catalog') {
    const [health, tables] = await Promise.all([request('/health'), request('/api/catalog')]);
    if (seq === task) catalog(health, tables);
  }
  if (action === 'playbook') {
    show('Champion’s Playbook', 'Auditing open campaigns…', 'drawer');
    const html = await snapshot()
      .then(playbook)
      .catch((error) => '<p class="loss">' + esc(error.message) + '</p>');
    if (seq === task && dialog.open) $('.body', dialog).innerHTML = html;
  }
  if (action === 'new') {
    current = null;
    trade(action, null, state);
  }
  if (['add', 'exit', 'audit'].includes(action)) {
    const p = await position(id);
    if (seq !== task) return;
    current = p;
    if (action === 'audit') audit(p, state);
    else trade(action, p, state);
  }
}
document.addEventListener('pointerdown', prime);
document.addEventListener('session-expired', () => {
  state.mode = 'readonly';
  if (state.rules) top();
  signIn('Your session expired. Sign in again to save changes.');
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-action]');
  if (b) route(b.dataset.action, b, e).catch((error) => notify(error.message, true));
  if (e.target === dialog && !busy) {
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      dialog.close();
  }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'sim') projectStop(state);
  if (e.target.id === 'search') {
    state.query = e.target.value;
    state.page = 0;
    campaigns(0);
  }
});
document.addEventListener('keydown', (e) => {
  if (!e.repeat) prime();
  if (e.key === '?' && !dialog.open && state.rules && !e.target.matches('input,select,textarea'))
    route('playbook').catch((error) => notify(error.message, true));
});
dialog.addEventListener('cancel', (e) => {
  if (busy) e.preventDefault();
});
dialog.addEventListener('close', () => {
  $('form[data-kind=login]', dialog)?.reset();
});
// Intercept locked saves before native validation (e.g. an empty stop field).
dialog.addEventListener('click', (e) => {
  if (owner() || busy || e.target.closest('form[data-kind=login]')) return;
  if (e.target.closest('button')?.type === 'submit' || e.target.closest('[data-delete]')) {
    e.preventDefault();
    signIn();
  }
});
dialog.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (busy) return;
  const form = e.target,
    kind = form.dataset.kind;
  if (kind === 'login') {
    busy = true;
    const submit = $('button.submit', form);
    submit.disabled = true;
    try {
      await request('/api/auth/login', 'POST', Object.fromEntries(new FormData(form)));
      dialog.close();
      try {
        await refresh();
        if (!owner() && !dialog.open) signIn('Session unavailable. Check that cookies are enabled.');
      } catch (error) {
        failed(error);
      }
    } catch (error) {
      $('.form-error', form).textContent = error.message;
      form.elements.password.value = '';
      form.elements.password.focus();
    } finally {
      submit.disabled = false;
      busy = false;
    }
    return;
  }
  if (!owner()) return signIn();
  if (['reflection', 'customize', 'battle'].includes(form.id)) {
    busy = true;
    const submit = $('button.primary', form);
    if (submit) submit.disabled = true;
    try {
      await saveReview(form, state);
      render();
    } catch (err) {
      $('.form-error', form).textContent = err.message;
    } finally {
      busy = false;
      if (submit) submit.disabled = false;
    }
    return;
  }
  if (kind === 'new' && $('.entry-step:last-child', form).hidden) return;
  const data = payload(form);
  if (kind === 'settings' && data.sound_enabled) unlock();
  const base = '/api/positions',
    path = base + '/' + current?.id;
  const [url, method] = {
    settings: ['/api/settings', 'PUT'],
    new: [base, 'POST'],
    add: [path + '/add', 'POST'],
    exit: [path + '/exit', 'POST'],
    stop: [path + '/stop', 'PATCH'],
    edit: [base + '/executions/' + form.dataset.exec, 'PATCH'],
    delete: [path, 'DELETE'],
  }[kind];
  busy = true;
  $('button.submit:not([type=button])', form).disabled = true;
  try {
    const result = await request(url, method, kind === 'delete' ? undefined : data);
    if (kind === 'settings') {
      setAmbience(form.querySelector('#ambience').valueAsNumber);
      setEffects(form.querySelector('#effects').valueAsNumber, form.querySelector('#hover-sounds').checked);
    }
    dialog.close();
    if (kind === 'new')
      Object.assign(state, {
        view: 'War Room',
        focus: result.position.id,
        section: 0,
        query: '',
        filter: 'Open',
        page: 0,
      });
    try {
      await refresh();
    } catch (error) {
      failed(error, true);
      return;
    }
    if (kind === 'edit') {
      current = result;
      audit(result, state);
      notify('Execution replayed');
    } else if (kind === 'settings') notify('Settings saved');
    else if (kind === 'delete') notify('Campaign deleted');
    else {
      const caution =
        kind === 'add' && data.price < current.avg_cost
          ? 'Averaged down'
          : kind === 'exit' && data.new_stop && data.new_stop < current.current_stop
            ? 'Stop widened'
            : '';
      celebrate(result, caution);
    }
  } catch (error) {
    $('.form-error', form).textContent = error.message;
    $('button.submit:not([type=button])', form).disabled = false;
  } finally {
    busy = false;
  }
});
$('header').addEventListener('click', (e) => {
  if (e.target.closest('.brand') && state.rules) {
    e.preventDefault();
    go('War Room');
  }
});
try {
  await refresh();
  curtain();
} catch (error) {
  failed(error);
}
