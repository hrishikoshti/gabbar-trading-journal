export const $ = (s, root = document) => root.querySelector(s);
export const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export const num = (v, digits = 2) => Number(v).toLocaleString('en-IN', { maximumFractionDigits: digits });
export const cash = (v, signed = false) =>
  (v < 0 ? '−' : signed && v > 0 ? '+' : '') + '₹' + num(Math.abs(v));
export const tone = (v) => (v < 0 ? 'loss' : v > 0 ? 'gain' : '');
export const pct = (n) => num(n) + '%';
export const clamp = (n) => Math.max(0, Math.min(n, 100)) || 0;
export const pad = (n) => String(n).padStart(2, '0');
export const localTime = (t) => {
  const d = new Date(t ?? Date.now());
  return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 23);
};
export const when = (t) => new Date(t).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
export const group = (items, key) =>
  items.reduce((m, x) => m.set(x[key], [...(m.get(x[key]) || []), x]), new Map());
export const sum = (rows, key) => rows.reduce((s, x) => s + Number(x[key]), 0);
const icons = {
  sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
  cockpit: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  analytics: 'M3 3v18h18 M8 16v-5m5 5V6m5 10V9',
  trophy: 'M7 3h10v5c0 9-10 9-10 0z M7 5H3q0 6 5 6m9-6h4q0 6-5 6M12 15v5m-5 1h10',
  book: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  sound: 'M3 9h4l5-4v14l-5-4H3z M16 9q3 3 0 6m3-9q6 6 0 12',
  mute: 'M3 9h4l5-4v14l-5-4H3z M16 10l5 5m-5 0 5-5',
  settings:
    'M9.5 2h5l.7 2.5 2 .9 2.3-.8 2.2 4-1.9 1.8v3l1.9 1.9-2.2 4-2.5-.8-1.8 1-.7 2.5h-5l-.7-2.5-2-1-2.4.8-2.2-4L4 13.5v-3L2.2 8.6l2.2-4 2.4.8 2-.9z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  down: 'M6 9l6 6 6-6',
  right: 'M9 6l6 6-6 6',
  plus: 'M5 12h14M12 5v14',
  close: 'M5 5l14 14M5 19 19 5',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
  list: 'M3 5h18M3 12h18M3 19h18',
  shield: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6z M8 12l3 3 5-6',
  bolt: 'M14 2 4 14h7l-1 8 10-12h-7z',
  flame: 'M12 2c1 6-5 8-4 12q-3-2-3-5c-9 18 25 17 13-3l-1 5q0-6-5-9Z',
  target: 'M21 12a9 9 0 1 1-9-9M17 12a5 5 0 1 1-5-5M12 12 21 3m-4 0v4h4',
  up: 'M2 18l7-7 4 4 9-10m-7 0h7v7',
  wallet: 'M21 8H5a2 2 0 0 1 0-4h13v4M3 6v12q0 2 2 2h16V8m0 4h-6v4h6',
  heat: 'M3 18a10 10 0 1 1 18 0M12 15l5-6M3 13l2 1m7-9v2m-7 1 2 2',
  layers: 'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  check: 'M4 12l5 5L20 6',
  exit: 'M10 4H3v16h7m-1-8h13m-5-5 5 5-5 5',
  cross: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v6m0 10v6M1 12h6m10 0h6',
  calendar: 'M3 5h18v16H3zM3 10h18M8 3v4m8-4v4',
  palette: 'M12 2a10 10 0 1 0 0 20q3 0 2-3t3-4q6 0 5-5T12 2z M7 10v1m4-5v1m5 0v1',
  info: 'M12 11v6m0-10v.5M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  refresh: 'M20 10a8 8 0 1 0-1 7M20 4v6h-6',
};
export const icon = (name, size = 18) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${['flame', 'bolt'].includes(name) ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
export const button = (action, label, cls = '', attrs = '') =>
  `<button type="button" class="${cls}" data-action="${esc(action)}" ${attrs}>${label}</button>`;
export const tool = (action, name, label, cls = '') =>
  button(action, icon(name), 'tool ' + cls, `title="${esc(label)}" aria-label="${esc(label)}"`);
export const bar = (n) => `<div class="track"><i style="width:${clamp(n)}%"></i></div>`;
