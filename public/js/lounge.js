import { lettering } from './skins.js';
import { $, esc, icon, button, num, cash } from './ui.js';
import { triumph } from './kinetics.js';
import { mountWidgets } from './widgets.js';
import { play } from './sound.js';

let timer, dispose;
export function mountLounge(positions) {
  dispose = mountWidgets(positions);
}
export function leaveLounge() {
  dispose?.();
  dispose = null;
  clearInterval(timer);
}
export function lounge(s) {
  const last = s.positions
    .filter((p) => p.closed_at)
    .sort((a, b) => Date.parse(b.closed_at) - Date.parse(a.closed_at))[0];
  return `<section class="scene retreat" data-entrance><div class="landscape"></div><div class="scene-content">
 <div class="eyebrow">${icon('sun')} Chill Space</div><h1>${lettering('Off duty')}</h1>
 <p>${last ? `Last close · ${esc(last.symbol)} ${cash(last.realized_pnl, true)}<br>${last.realized_pnl > 0 ? 'Keep the habit that worked. Take a minute to enjoy it.' : 'One outcome is a data point. Give yourself a reset.'}` : 'Let the day settle. Give yourself one quiet minute.'}</p>
 ${button('breathe', 'Start 60-second reset', 'primary')}</div><div class="orb"><strong>60</strong><span>Seconds</span></div></section>
 <div class="feed-heading between"><h2>Off the clock</h2><small class="feed-stamp" role="status">Loading edition…</small></div>
 <div class="widgets"></div>`;
}
export function breathe(b) {
  const orb = $('.orb'),
    start = performance.now();
  if (orb.classList.contains('active')) {
    clearInterval(timer);
    orb.classList.remove('active');
    $('strong', orb).textContent = '60';
    $('span', orb).textContent = 'Seconds';
    b.textContent = 'Start 60-second reset';
    return;
  }
  orb.classList.add('active');
  b.textContent = 'End reset';
  const tick = () => {
    const sec = Math.floor((performance.now() - start) / 1000);
    $('strong', orb).textContent = Math.max(0, 60 - sec);
    $('span', orb).textContent = sec % 10 < 4 ? 'Breathe in' : 'Breathe out';
    if (sec >= 60) {
      clearInterval(timer);
      orb.classList.remove('active');
      $('span', orb).textContent = 'Complete';
      b.textContent = 'Restart reset';
      play('task');
      triumph(orb, 'task');
    }
  };
  tick();
  timer = setInterval(tick, 250);
}
