import { reduced } from './skins.js';

// Keep the OS pointer and its precise hotspot. Only the light and the frame lag behind.
const layer = document.createElement('div');
layer.className = 'pointer-fx';
layer.setAttribute('aria-hidden', 'true');
layer.hidden = true;
const halo = document.createElement('div');
halo.className = 'pointer-halo';
layer.append(halo);
document.body.append(layer);

let x, y, aimX, aimY, frame, previous, lastSpark, pressed;
const root = document.documentElement;
const interactive = 'a, button:not(:disabled), summary, [role="button"], label.check';

function hide() {
  cancelAnimationFrame(frame);
  frame = previous = 0;
  layer.hidden = true;
  pressed = false;
  halo.classList.remove('pressed');
  while (layer.lastChild !== halo) layer.lastChild.remove();
}

function spark(x, y, dx, dy, duration) {
  const dot = document.createElement('i');
  dot.style.left = x + 'px';
  dot.style.top = y + 'px';
  layer.append(dot);
  const flight = dot.animate(
    [{ opacity: 0.9, scale: 1, translate: '0 0' },
     { opacity: 0, scale: 0.25, translate: `${dx}px ${dy}px` }],
    { duration, easing: 'ease-out' },
  );
  flight.onfinish = () => dot.remove();
}

function follow(now) {
  const dt = previous ? Math.min(50, now - previous) : 16;
  previous = now;
  const ease = 1 - Math.exp(-dt / 39);
  const distance = Math.hypot(aimX - x, aimY - y);
  if (distance > 16 && now - lastSpark > 34) {
    spark(x, y, Math.random() * 10 - 5, -9, 250);
    lastSpark = now;
  }
  x += (aimX - x) * ease;
  y += (aimY - y) * ease;
  if (distance < 0.45) {
    x = aimX;
    y = aimY;
    previous = frame = 0;
  } else frame = requestAnimationFrame(follow);
  halo.style.transform = `translate3d(${x}px,${y}px,0)`;
}

function track(e) {
  if (e.pointerType !== 'mouse' || reduced() || document.hidden ||
      e.target.closest('input, select, textarea, [contenteditable], dialog, canvas')) {
    if (!layer.hidden) hide();
    return;
  }
  aimX = e.clientX;
  aimY = e.clientY;
  if (layer.hidden) {
    x = aimX;
    y = aimY;
    lastSpark = 0;
    layer.hidden = false;
  }
  const hot = !!e.target.closest(interactive);
  halo.classList.toggle('hot', hot);
  if (!frame) frame = requestAnimationFrame(follow);
  if (e.type === 'pointerdown' && e.button === 0 && !pressed) {
    pressed = true;
    halo.classList.add('pressed');
    if (hot) {
      for (let i = 0; i < 6; i++) {
        const a = (i + 0.25) * Math.PI / 3;
        spark(aimX, aimY, Math.cos(a) * 34, Math.sin(a) * 34, 340);
      }
    }
  }
}

document.addEventListener('pointermove', track, { passive: true });
document.addEventListener('pointerdown', track, { passive: true });
document.addEventListener('pointerup', () => {
  pressed = false;
  halo.classList.remove('pressed');
});
document.documentElement.addEventListener('pointerleave', hide);
document.addEventListener('pointercancel', hide);
document.addEventListener('visibilitychange', hide);
document.addEventListener('keydown', hide);
window.addEventListener('blur', hide);
window.addEventListener('scroll', hide, { passive: true, capture: true });
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', hide);
new MutationObserver(() => {
  if (reduced()) hide();
}).observe(root, { attributeFilter: ['class'] });
new MutationObserver(hide).observe(document.querySelector('dialog'), { attributeFilter: ['open'] });

