import { $, esc } from './ui.js';
import { skin, skins, reduced } from './skins.js';
import { play } from './sound.js';
import './pointer.js';
import { arrive, triumph } from './kinetics.js';

function script(path) {
  return new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = '/vendor/' + path;
    tag.onload = resolve;
    tag.onerror = () => reject(Error('Optional animation unavailable'));
    document.head.append(tag);
  });
}
script('gsap.min.js')
  .then(() => Promise.all(['Flip', 'TextPlugin'].map((x) => script(x + '.min.js'))))
  .then(() => window.gsap.registerPlugin(window.Flip, window.TextPlugin))
  .catch(() => {});
script('confetti.browser.min.js').catch(() => {});

export function enter(el, drawer = false) {
  arrive(el, drawer ? 1 : -1, 'panel');
}
export function roll(node, value, format) {
  const start = Number(node.dataset.value);
  node.dataset.value = value;
  if (start === value) return;
  node.animation?.kill();
  if (!Number.isFinite(start) || reduced() || !window.gsap) {
    node.textContent = format(value);
    return;
  }
  const state = { n: start };
  node.animation = gsap.to(state, {
    n: value,
    duration: 0.23,
    onUpdate: () => (node.textContent = format(state.n)),
  });
}
export function notify(text, error = false) {
  const el = document.createElement('div');
  el.className = 'notice' + (error ? ' danger' : '');
  el.textContent = text;
  const dialog = $('dialog[open]');
  (dialog || $('#notices')).append(el);
  enter(el);
  setTimeout(() => el.remove(), error ? 6000 : 3200);
  return el;
}
export function celebrate(result, caution = '') {
  const g = result.gamification;
  if (!g) return notify('Journal updated');
  const codes = g.rewards.map((x) => x.code);
  const reset = g.rewards.some((x) => x.is_rule_breach);
  const breach = reset || !!caution;
  const free = codes.includes('FREE_ROLL_UNLOCKED'),
    monster = codes.includes('MONSTER_WIN_3R');
  const major = free || monster || g.leveled_up || g.new_badges.length;
  const gta = skin() === 'gta';
  let headline = reset
    ? gta && codes.includes('STOP_WIDENED_BREACH')
      ? 'Stop breached'
      : 'Streak reset'
    : caution
      ? caution
      : g.leveled_up
        ? 'Rank up · ' + g.rank.title
        : monster
          ? gta
            ? '3R heist complete'
            : '3R+ Monster'
          : free
            ? gta
              ? 'Free Roll passed — Respect +'
              : 'Free-Roll unlocked'
            : g.new_badges.length
              ? 'Badge unlocked'
              : g.xp_delta
                ? skins[skin()].banner
                : 'Journal updated';
  if (!breach && skin() === 'minecraft' && g.new_badges.length) headline = skins.minecraft.banner;
  const el = document.createElement('div');
  el.className = 'banner' + (breach ? ' danger glitch' : '');
  const detail = [
    ...g.new_badges.map((b) => b.title),
    ...g.rewards.filter((r) => !caution || r.is_rule_breach).map((r) => r.title),
  ].join(' · ');
  el.innerHTML = `<strong>${esc(headline)}</strong>${g.xp_delta ? `<b>${breach ? 'Server · ' : ''}+${Number(g.xp_delta)} XP</b>` : ''}<small>${esc(detail)}</small>`;
  $('#notices .banner')?.remove();
  $('#notices').append(el);
  const kind = breach ? 'loss' : g.leveled_up ? 'level' : 'task';
  play(kind);
  if (!breach) triumph(el, kind);
  if (!reduced()) {
    if (breach) enter(el);
    if (!breach && (major || skin() === 'fallguys' || skin() === 'mario'))
      window.confetti?.({
        particleCount: major ? 115 : 32,
        spread: 82,
        origin: { y: 0.55 },
        shapes: skin() === 'mario' ? ['star', 'circle'] : ['square', 'circle'],
        colors: [skins[skin()].color, '#fff', '#32e1b7', '#ff9135'],
      });
    if (!breach && g.xp_delta)
      for (let i = 0; i < 5; i++) {
        const dot = document.createElement('i');
        dot.textContent = skin() === 'mario' ? '★' : '✦';
        el.append(dot);
        dot.animate(
          [
            { translate: '0', opacity: 1 },
            { translate: `${(i - 2) * 60}px -${80 + Math.random() * 75}px`, opacity: 0 },
          ],
          { duration: 870, fill: 'forwards' },
        );
      }
  }
  setTimeout(() => el.remove(), major ? 3500 : 2400);
}
export function reward(text, up = false) {
  $('#notices .earned')?.remove();
  const kind = up ? 'level' : 'task';
  const el = notify(text);
  el.classList.add('earned', kind);
  play(kind);
  triumph(el, kind);
}

// Only animate a panel as it first enters the viewport. Keep native scrolling.
const reveal = new IntersectionObserver((entries) => {
  for (const e of entries)
    if (e.isIntersecting) {
      reveal.unobserve(e.target);
      if (!reduced())
        e.target.animate(
          [
            { opacity: 0.25, translate: '0 18px', scale: 0.984 },
            { opacity: 1, translate: '0', scale: 1 },
          ],
          { duration: 410, easing: 'cubic-bezier(.18,.8,.2,1)' },
        );
    }
});
export function stage(direction = 0) {
  reveal.disconnect();
  if (reduced()) return;
  const main = $('main');
  if (direction) arrive(main, direction);
  main
    .querySelectorAll('.chart,.vault section,.kpi,.ledger,.attribution,.hud')
    .forEach((e) => reveal.observe(e));
}
export function focusMotion(direction = 1) {
  arrive($('.detail'), direction, 'panel');
}
