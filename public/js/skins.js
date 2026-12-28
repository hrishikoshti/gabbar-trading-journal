import { esc, button, icon } from './ui.js';
// Integrated loudness (EBU R128) of each full /assets/themes/{key}.webm stream.
export const skins = {
  cyberpunk: {
    name: 'Cyberpunk',
    theme: { title: '2077 · Main Menu', lufs: -17.8 },
    world: 'Night City Netrunner',
    color: '#fcee0a',
    banner: 'Signal confirmed',
    pitch: 220,
  },
  mario: {
    name: 'Mario',
    theme: { title: 'Super Mario Bros. Theme', lufs: -18.5 },
    world: 'Mushroom Kingdom',
    color: '#ffcf39',
    banner: 'Stage clear!',
    pitch: 261.63,
  },
  gta: {
    name: 'GTA',
    theme: { title: 'GTA 6 · Main Theme', lufs: -13.5 },
    world: 'Vice Syndicate',
    color: '#ffa76b',
    banner: 'Respect +',
    pitch: 146.83,
  },
  fortnite: {
    name: 'Fortnite',
    theme: { title: 'OG (Classic) · Lobby Music', lufs: -10.0 },
    world: 'Victory Royale',
    color: '#45e4ff',
    banner: 'Tier up!',
    pitch: 329.63,
  },
  fallguys: {
    name: 'Fall Guys',
    theme: { title: 'Everybody Falls', lufs: -13.7 },
    world: 'Blunderdome',
    color: '#ff69c3',
    banner: 'Qualified!',
    pitch: 349.23,
  },
  minecraft: {
    name: 'Minecraft',
    theme: { title: 'Minecraft Theme · Extended', lufs: -15.5 },
    world: 'Voxel Overworld',
    color: '#91ee4b',
    banner: 'Advancement Made!',
    pitch: 277.18,
  },
};
export const skin = () => document.documentElement.dataset.skin;
export const reduced = () =>
  document.documentElement.classList.contains('still') ||
  matchMedia('(prefers-reduced-motion: reduce)').matches;
export function applySkin(rules) {
  const root = document.documentElement;
  root.dataset.skin = Object.hasOwn(skins, rules.active_skin) ? rules.active_skin : 'cyberpunk';
  root.classList.toggle('still', !!rules.reduced_motion);
  // Canvas labels don't inherit page fonts. Redraw after the local faces load.
  if (window.Chart) {
    const css = getComputedStyle(root);
    const font = Chart.defaults.font;
    font.family = css.getPropertyValue('--body').trim();
    font.weight = Math.max(500, Number(css.getPropertyValue('--body-weight')));
    font.size = skin() === 'cyberpunk' ? 14 : 12;
    const face = `${font.weight} ${font.size}px ${font.family}`;
    if (!document.fonts.check(face, 'NSE ₹123')) {
      document.fonts.load(face, 'NSE ₹123').then(() => {
        for (const chart of Object.values(Chart.instances)) chart.update('none');
      }).catch(() => {});
    }
  }
}
export async function switchSkin(key, event, render) {
  const art = new Image();
  art.src = '/assets/' + key + '.webp';
  await art.decode().catch(() => {});
  if (!document.startViewTransition || reduced()) return render();
  const x = event.clientX || innerWidth / 2,
    y = event.clientY || 50;
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const transition = document.startViewTransition(async () => {
    render();
    await document.fonts.ready;
  });
  try {
    await transition.ready;
    document.documentElement.animate(
      { clipPath: [0, r].map((n) => `circle(${n}px at ${x}px ${y}px)`) },
      { duration: 510, easing: 'ease-out', pseudoElement: '::view-transition-new(root)' },
    );
  } catch {
    /* Navigation can skip the snapshot. The callback still runs. */
  }
  await transition.finished;
}
export const selector = () =>
  Object.entries(skins)
    .map(([id, s]) =>
      button(
        'skin',
        `<span class="swatch" style="background-image:url(/assets/${id}.webp)"></span><span class="skin-example" data-skin="${id}"><b>${esc(s.name)}</b><small>${esc(s.world)}</small></span>${skin() === id ? icon('check') : ''}`,
        '',
        `data-key="${id}" aria-pressed="${skin() === id}"`,
      ),
    )
    .join('');


export function lettering(text) {
  if (skin() !== 'mario') return esc(text);
  const tiles = [...text].map(c => c === ' ' ? ' ' : `<span>${esc(c)}</span>`).join('');
  return `<span class="arcade" aria-hidden="true">${tiles}</span><span class="sr-label">${esc(text)}</span>`;
}
