import { reduced } from './skins.js';
import { play } from './sound.js';
import { arrive } from './kinetics.js';

let observer;
export function leaveDeck() {
  observer?.disconnect();
  observer = null;
}
export function mountDeck(root, direction) {
  leaveDeck();
  const viewport = root.querySelector('.trade-window');
  if (!viewport) return;
  const tiles = [...viewport.children];
  const grid = viewport.classList.contains('grid');
  if (direction) arrive(viewport, direction, 'deck');

  // The card surface opens the audit. Keep nested actions and text selection intact.
  viewport.addEventListener('click', (e) => {
    if (e.target.closest('button, a') || !getSelection().isCollapsed) return;
    const tile = e.target.closest('.campaign');
    if (!tile) return;
    tile.querySelector('.ticker').click();
  });
  if (!grid) return;
  const [back, next] = root.querySelectorAll('.deck-steps button');
  let target = 0, max = 0, stride = 0, moving = false, settle;
  function update() {
    const left = viewport.scrollLeft;
    back.disabled = left < 2;
    next.disabled = left >= max - 2;
    const current = left >= max - 2 && max > 2 ? tiles.length - 1 : Math.round(left / stride);
    tiles.forEach((tile, i) => tile.classList.toggle('spotlight', i === current));
    if (!moving) target = left;
  }
  function measure() {
    if (!viewport.isConnected) return;
    stride = tiles[1] ? tiles[1].offsetLeft - tiles[0].offsetLeft : tiles[0].offsetWidth;
    max = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    moving = false;
    update();
  }
  function stop() {
    moving = false;
    target = viewport.scrollLeft;
    update();
  }
  function shift(step, withSound = false) {
    if (!max) return;
    const start = moving ? target : viewport.scrollLeft;
    const dest = step > 0 ? Math.floor((start + 2) / stride) + 1 : Math.ceil((start - 2) / stride) - 1;
    target = Math.max(0, Math.min(max, dest * stride));
    if (Math.abs(target - start) < 2) return;
    moving = true;
    if (withSound) play('click');
    viewport.scrollTo({ left: target, behavior: reduced() ? 'instant' : 'smooth' });
    clearTimeout(settle);
    settle = setTimeout(stop, 650);
  }
  measure();
  observer = new ResizeObserver(measure);
  observer.observe(viewport);
  viewport.addEventListener('scroll', update, { passive: true });
  viewport.addEventListener('scrollend', stop);
  viewport.addEventListener('pointerdown', stop);
  back.onclick = () => shift(-1);
  next.onclick = () => shift(1);
  viewport.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    shift(e.key === 'ArrowRight' ? 1 : -1, true);
  });
  let lastStep = -Infinity, delta = 0;
  viewport.addEventListener('wheel', (e) => {
    if (!max || e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const step = Math.sign(e.deltaY);
    if (!step || (step > 0 ? next.disabled : back.disabled)) return;
    e.preventDefault();
    if (performance.now() - lastStep < 270) return;
    if (Math.sign(delta) !== step) delta = 0;
    delta += e.deltaMode ? e.deltaY * 32 : e.deltaY;
    if (Math.abs(delta) < 18) return;
    shift(step, true);
    lastStep = performance.now();
    delta = 0;
  }, { passive: false });
}

