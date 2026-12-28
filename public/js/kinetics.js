import { reduced, skin } from './skins.js';
import { icon } from './ui.js';

// Accent times follow the relay, chip, synth, shield, pop and glass layers in effects.js.
const profiles = {
  cyberpunk: { hover: '1.035 1', press: '.96 .89', tilt: 0, offset: '8px 0', speed: 290, task: 88, level: 240, shape: 'signal' },
  mario: { hover: '1.06', press: '1.04 .78', tilt: -2, offset: '0 -6px', speed: 420, task: 83, level: 390, shape: 'star' },
  gta: { hover: '1.035', press: '.94', tilt: -1, offset: '-3px -2px', speed: 460, task: 60, level: 190, shape: 'streak' },
  fortnite: { hover: '1.05 1.025', press: '.9 1.035', tilt: -3, offset: '5px -3px', speed: 350, task: 95, level: 218, shape: 'shard' },
  fallguys: { hover: '1.08 .97', press: '1.11 .73', tilt: 4, offset: '0 -5px', speed: 510, task: 188, level: 420, shape: 'bubble' },
  minecraft: { hover: '1.04', press: '.94', tilt: 0, offset: '0 -4px', speed: 315, task: 123, level: 259, shape: 'pixel' },
};
const easing = 'cubic-bezier(.16,.86,.24,1)';
const running = new WeakMap();
function animate(el, frames, timing) {
  running.get(el)?.cancel();
  const animation = el.animate(frames, timing);
  running.set(el, animation);
  return animation;
}

export function react(el, kind) {
  if (!el || reduced() || !el.isConnected) return;
  const key = skin(), p = profiles[key], hover = kind === 'hover';
  const amount = hover ? p.hover : p.press;
  const rebound = key === 'fallguys' ? '.91 1.14' : key === 'mario' ? '.96 1.11' : '1.035';
  const frames = [
    { scale: '1', rotate: '0deg', translate: '0 0' },
    { scale: amount, rotate: p.tilt + 'deg', translate: hover ? p.offset : '0 2px',
      filter: 'brightness(1.28) drop-shadow(0 0 6px var(--glow))', offset: hover ? .32 : .17 },
    { scale: hover ? '1.012' : rebound, rotate: (-p.tilt / 2) + 'deg',
      translate: key === 'cyberpunk' ? '-2px 0' : '0 -1px', offset: .58 },
    { scale: '1', rotate: '0deg' },
  ];
  animate(el, frames, { duration: p.speed * (hover ? .85 : 1), easing: key === 'minecraft' ? 'steps(6)' : 'ease-out' });
}

export function arrive(el, direction = 1, mode = 'page') {
  if (!el || reduced()) return;
  const key = skin(), p = profiles[key];
  const d = direction || 1;
  const dist = d * (mode === 'page' ? 66 : 34);
  const start = {
    cyberpunk: { translate: dist + 'px 0', clipPath: 'inset(0 0 78% 0)', filter: 'brightness(1.7)' },
    mario: { translate: '0 32px', scale: '.9 .78', transformOrigin: '50% 90%' },
    gta: { translate: dist + 'px 0', scale: '1.055', filter: 'blur(5px) saturate(1.5)' },
    fortnite: { translate: dist * 1.5 + 'px 0', transform: 'skewX(' + -d * 6 + 'deg)', scale: '.94' },
    fallguys: { translate: '0 28px', scale: '.82 .72', rotate: d * 3 + 'deg' },
    minecraft: { translate: dist + 'px 0', clipPath: 'inset(0 0 40% 0)' },
  }[key];
  const end = { opacity: 1, scale: '1', translate: '0 0', rotate: '0deg',
    filter: 'none', clipPath: 'inset(0)', transform: 'none' };
  const frames = [{ ...start, opacity: .22 }];
  if (key === 'fallguys' || key === 'mario') {
    frames.push({ ...end, scale: key === 'fallguys' ? '1.035 1.06' : '1 1.035', translate: '0 -5px', offset: .54 });
  } else if (key === 'cyberpunk') {
    frames.push({ ...end, translate: -d * 5 + 'px 0', filter: 'brightness(1.19)', offset: .38 });
  }
  frames.push(end);
  animate(el, frames, {
    duration: p.speed + (mode === 'page' ? 85 : 0),
    easing: key === 'minecraft' ? 'steps(8)' : frames.length > 2 ? 'ease-out' : easing,
  });
  if (mode === 'page' || mode === 'deck') {
    const nodes = mode === 'deck' ? el.children : el.querySelectorAll('.gate, .pick, .trinity section, .widget, .campaign');
    [...nodes].slice(0, 8).forEach((node, i) => {
      const origin = node.matches('.campaign') ? '0 15px' : d * 22 + 'px 12px';
      node.animate([{ translate: origin, opacity: .15 }, { translate: '0 0', opacity: 1 }],
        { delay: Math.min(i, 5) * 32, duration: p.speed, fill: 'backwards', easing: key === 'minecraft' ? 'steps(5)' : easing });
    });
  }
}

// A short highlight on the completion beat, then the longer rank-up flourish.
export function triumph(el, kind) {
  if (!el) return;
  const key = skin(), p = profiles[key], big = kind === 'level';
  if (big && !el.matches('[data-cue]')) {
    el.classList.add('ascend');
    el.insertAdjacentHTML('afterbegin', `<span class="prize">${icon('trophy', 38)}</span>`);
  }
  if (reduced()) return;
  const moment = p[kind];
  const duration = moment + (big ? 690 : 370);
  const step = key === 'minecraft';
  const prize = el.querySelector('.prize');
  if (prize) {
    prize.animate([
      { scale: '.4', rotate: -45 + p.tilt * 8 + 'deg', opacity: 0 },
      { scale: '1.21', rotate: '0deg', opacity: 1, offset: moment / duration },
      { scale: '1', opacity: 1 },
    ], { duration, easing: step ? 'steps(12)' : 'linear' });
    const flash = document.createElement('div');
    flash.className = 'rank-light';
    flash.setAttribute('aria-hidden', 'true');
    document.body.append(flash);
    const fx = flash.animate([{ opacity: 0 }, { opacity: 1, offset: moment / 1600 }, { opacity: 0 }],
      { duration: 1600 });
    fx.onfinish = fx.oncancel = () => flash.remove();
  }
  animate(el, [
    { opacity: .2, scale: p.press },
    { opacity: 1, scale: big ? '1.08' : '1.045', filter: 'brightness(1.45)', rotate: p.tilt + 'deg', offset: moment / duration },
    { opacity: 1, scale: '1', rotate: '0deg', filter: 'brightness(1)' },
  ], { duration, easing: step ? 'steps(12)' : 'linear' });
  const burst = document.createElement('div');
  burst.className = 'burst ' + p.shape;
  burst.setAttribute('aria-hidden', 'true');
  const r = el.getBoundingClientRect();
  burst.style.left = r.left + r.width / 2 + 'px';
  burst.style.top = r.top + r.height / 2 + 'px';
  (el.closest('dialog') || document.body).append(burst);
  const count = big ? 26 : 12;
  for (let i = 0; i < count; i++) {
    const part = document.createElement('i');
    burst.append(part);
    const angle = i * 2 * Math.PI / count;
    const length = (big ? 175 : 88) * (1 + (i % 3) * .23);
    const x = Math.cos(angle) * length * 1.22;
    const y = Math.sin(angle) * length * (key === 'cyberpunk' ? .35 : .9);
    part.animate([
      { opacity: 0, scale: '.45', translate: '0 0' },
      { opacity: 1, scale: '1', translate: x * .74 + 'px ' + y * .72 + 'px', offset: .4 },
      { opacity: 0, scale: '.25', rotate: (step ? 0 : i * 22) + 'deg', translate: x + 'px ' + (y + 22) + 'px' },
    ], { delay: moment, duration: big ? 700 : 445, easing: step ? 'steps(9)' : 'ease-out', fill: 'both' });
  }
  setTimeout(() => burst.remove(), duration + 180);
}

