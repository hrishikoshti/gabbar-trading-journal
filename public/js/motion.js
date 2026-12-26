const activeRolls = new WeakMap();
let audioCtx = null;

export function isReducedMotion() {
  return (
    document.documentElement.dataset.reducedMotion === 'true' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Smoothly rolls a numeric DOM element from its previous value to targetVal.
 */
export function rollNumber(el, targetVal, formatter, duration = 420) {
  if (!el) return;
  const target = Number(targetVal || 0);
  const prev = Number(el.dataset.rollVal ?? 0);
  el.dataset.rollVal = String(target);

  if (isReducedMotion() || Math.abs(target - prev) < 0.001) {
    el.textContent = formatter(target);
    return;
  }

  if (activeRolls.has(el)) cancelAnimationFrame(activeRolls.get(el));
  const start = performance.now();

  function tick(now) {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    const current = prev + (target - prev) * eased;
    el.textContent = formatter(current);
    if (t < 1) {
      activeRolls.set(el, requestAnimationFrame(tick));
    } else {
      el.textContent = formatter(target);
      activeRolls.delete(el);
    }
  }
  activeRolls.set(el, requestAnimationFrame(tick));
}

/**
 * Switches skin with a native View Transitions circular reveal outward from click point.
 */
export function switchSkinWithTransition(skinName, originEvent, onApplied) {
  const apply = () => {
    document.documentElement.dataset.skin = skinName;
    localStorage.setItem('gabbar_skin', skinName);
    if (onApplied) onApplied(skinName);
  };

  if (!document.startViewTransition || isReducedMotion()) {
    apply();
    return;
  }

  const x = originEvent?.clientX ?? window.innerWidth / 2;
  const y = originEvent?.clientY ?? 30;
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  const transition = document.startViewTransition(apply);
  transition.ready.then(() => {
    document.documentElement.animate(
      {
        clipPath: [
          `circle(0px at ${x}px ${y}px)`,
          `circle(${endRadius}px at ${x}px ${y}px)`
        ]
      },
      {
        duration: 460,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        pseudoElement: '::view-transition-new(root)'
      }
    );
  }).catch(() => {});
}

/**
 * Lightweight mouse-tracking spotlight highlight across cards.
 */
export function bindSpotlights() {
  document.addEventListener('pointermove', (e) => {
    const card = e.target.closest('.spotlight-card');
    if (!card) return;
    const rect = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    card.style.setProperty('--my', `${e.clientY - rect.top}px`);
  });
}

/**
 * Zero-asset Web Audio API celebratory chime for XP / Level-Up / Rule Breach.
 */
export function playSound(type = 'xp', enabled = true) {
  if (!enabled) return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioCtx) audioCtx = new AudioContextClass();
    const now = audioCtx.currentTime;
    const notes =
      type === 'levelup' ? [523.25, 659.25, 783.99, 1046.5] :
      type === 'breach'  ? [240, 185] :
      [587.33, 880];

    notes.forEach((freq, idx) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type === 'breach' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.06, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.24);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.25);
    });
  } catch { /* ignore autoplay restrictions */ }
}

export function spawnXpFloater(text) {
  if (isReducedMotion()) return;
  const el = document.createElement('div');
  el.className = 'xp-floater';
  el.textContent = text;
  el.style.left = `${window.innerWidth / 2}px`;
  el.style.top = '90px';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1350);
}

export function showToast(message, variant = 'normal') {
  const stack = document.getElementById('toastStack');
  if (!stack) return;
  const div = document.createElement('div');
  div.className = `toast ${variant}`;
  div.textContent = message;
  stack.appendChild(div);
  setTimeout(() => div.remove(), 4600);
}
