import { esc, icon } from './ui.js';
import { arrive } from './kinetics.js';
import { play } from './sound.js';

const zone = 'Asia/Kolkata';
const date = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: zone });
const clock = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: zone });
const day = new Intl.DateTimeFormat('sv-SE', { timeZone: zone });
const week = 7 * 86400000;
const just = 'https://www.justwatch.com/in/streaming-charts?ct=daily';
const aliases = {
  TATAMOTORS: 'Tata Motors', HAL: 'Hindustan Aeronautics', HDFCBANK: 'HDFC Bank',
  INFY: 'Infosys', SBIN: 'State Bank of India', ICICIBANK: 'ICICI Bank',
  BHARTIARTL: 'Bharti Airtel', LT: 'Larsen & Toubro', BAJFINANCE: 'Bajaj Finance',
  TCS: 'Tata Consultancy Services', HINDUNILVR: 'Hindustan Unilever', M_M: 'Mahindra & Mahindra',
};
const valid = url => /^https:\/\/[a-z0-9.-]+\//i.test(url);
const link = (url, html, cls = '') => valid(url)
  ? `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${html}</a>` : '';
const titleLink = (url, name) => link(url, esc(name) + ' ↗', 'source-link');
const stamp = ms => date.format(ms) + ' · ' + clock.format(ms) + ' IST';
const note = text => `<p class="feed-note">${esc(text)}</p>`;
const cover = (item, index) => `<span class="cover"><b>${String(index + 1).padStart(2, '0')}</b>${valid(item.image)
  ? `<img alt="" loading="lazy" referrerpolicy="no-referrer" src="${esc(item.image)}">` : ''}</span>`;
const rows = (items, empty) => items.map(item => link(item.link, `<span>${esc(item.title)}</span>
  <small>${esc(item.source)} · ${date.format(item.time)} ↗</small>`, 'headline')).join('') || note(empty);

function stockCards(holdings, news) {
  if (!holdings.length) return note('Open a campaign to follow its company news.');
  return holdings.map(({ symbol, exchange }) => {
    const ticker = symbol.toUpperCase();
    const code = ticker.replaceAll('&', '_');
    const names = [aliases[code], ticker.length > 2 && ticker].filter(Boolean)
      .map(s => ' ' + s.toUpperCase() + ' ');
    const stories = news.filter(item => {
      const text = ' ' + item.title.toUpperCase().replace(/[^A-Z0-9&]+/g, ' ') + ' ';
      return names.some(n => text.includes(n));
    }).slice(0, 2);
    const url = 'https://in.tradingview.com/symbols/' + encodeURIComponent(exchange + '-' + code) + '/news/';
    return `<div class="stock-news"><div class="between"><b>${esc(symbol)}</b>${titleLink(url, exchange + ' news')}</div>
      ${rows(stories, 'No matching headline this week.')}</div>`;
  }).join('');
}

function paint(root, data, holdings, selected) {
  const now = Date.now();
  const items = key => data[key]?.items || [];
  const current = key => items(key).filter(x => x.time <= now && now - x.time < week);
  const latest = articles => [...new Map(articles.map(x => [x.link, x])).values()].sort((a, b) => b.time - a.time);
  const markets = latest([...current('markets'), ...current('capital')]);
  const macro = current('economy');
  const news = latest([...markets, ...current('companies')]);
  const topics = items('topics').filter(x => day.format(x.time) === day.format(now));
  const social = items('social').filter(x => day.format(x.time) === day.format(now));
  const parts = [
    ['music', 'sound', 'Spotify', () => `<div class="albums">${items('music').map((item, i) =>
      link(item.link, `${cover(item, i)}<span><small>${esc(item.genre)}</small><b>${esc(item.title)}</b></span>`, 'album')).join('')}</div>`,
      titleLink('https://open.spotify.com/genre/new-releases-page', 'New releases')],
    ['screen', 'trophy', 'Streaming in India', (key) => {
      const source = data[key];
      if (!source) return note('Open JustWatch for today’s chart.');
      const films = key === 'movies';
      return `<div class="${films ? 'movie-chart' : 'posters'}">${source.items.map((item, i) =>
        link(item.link, `${cover(films ? {} : item, i)}<strong>${films ? '' : (i + 1) + '. '}${esc(item.title)}</strong><small>${esc(item.provider || 'Where to watch')}</small>`, 'poster')).join('')}</div>
        <small>JustWatch · ${esc(stamp(source.updated))}</small>`;
    }, titleLink(just, 'JustWatch') + titleLink('https://www.ottplay.com/ott-releases-streaming-now-this-week-watch-online', 'OTTplay weekly'), { shows: 'Series', movies: 'Movies' }],
    ['india', 'flame', 'Trending in India', key => key === 'social'
      ? social.map(item => link(item.link, esc(item.title) + ' ↗', 'topic')).join('') || note('Open Trends24 for today’s topics.')
      : rows(topics.slice(0, 6), 'No headlines for today yet.'),
      titleLink('https://trends24.in/india/', 'Trends24') + titleLink('https://indianexpress.com/section/trending/', 'Indian Express'), {topics: 'Articles', social: 'On X'}],
    ['markets', 'analytics', 'Economic week', key => {
      const set = key === 'economy' ? macro : markets;
      return rows(set.slice(0, 12), 'Open the publisher for this week’s coverage.');
    }, titleLink('https://www.livemint.com/market', 'Mint') + titleLink('https://economictimes.indiatimes.com/markets', 'ET Markets'), {markets: 'Markets', economy: 'Economy'}],
    ['holdings', 'layers', 'Portfolio news', () => stockCards(holdings, news), '<small>Open positions · Past 7 days</small>'],
  ];
  root.innerHTML = parts.map(([id, symbol, title, content, footer, tabs]) => {
    const currentTab = selected[id] || Object.keys(tabs || {})[0];
    return `<section class="widget panel ${id}" data-widget="${id}">
      <div class="widget-head"><h3>${icon(symbol, 21)} ${title}</h3>
      ${tabs ? `<div class="toggle">${Object.entries(tabs).map(([key, text]) =>
        `<button type="button" data-feed="${key}" aria-pressed="${currentTab === key}" class="${currentTab === key ? 'active' : ''}">${text}</button>`).join('')}</div>` : ''}</div>
      <div class="widget-content" tabindex="0" aria-label="${title}">${content(currentTab)}</div>
      <div class="widget-foot">${footer}</div></section>`;
  }).join('');
  root.onclick = e => {
    const b = e.target.closest('[data-feed]');
    if (!b || b.classList.contains('active')) return;
    const box = b.closest('.widget'), id = box.dataset.widget;
    selected[id] = b.dataset.feed;
    for (const item of b.parentElement.children) {
      item.setAttribute('aria-pressed', String(item === b));
      item.classList.toggle('active', item === b);
    }
    const viewport = box.querySelector('.widget-content');
    viewport.innerHTML = parts.find(part => part[0] === id)[3](selected[id]);
    viewport.scrollTop = 0;
    const direction = b.previousElementSibling ? 1 : -1;
    play('tab', direction);
    arrive(viewport, direction, 'panel');
  };
}

let cache;
export function mountWidgets(positions) {
  const root = document.querySelector('.widgets');
  const info = document.querySelector('.feed-stamp');
  const holdings = [...new Map(positions.map(p => [p.exchange + ':' + p.symbol, p])).values()];
  const selected = {};
  root.controller = new AbortController();
  root.addEventListener('error', e => {
    if (e.target.tagName === 'IMG') e.target.remove();
  }, { capture: true, signal: root.controller.signal });
  function display(data) {
    if (!root.isConnected) return;
    paint(root, data, holdings, selected);
    const updated = Math.min(...Object.values(data).map(group => group.updated));
    info.textContent = (Date.now() - updated > 3600000 ? 'Saved edition · ' : 'Updated · ') + stamp(updated);
  }
  async function refresh() {
    if (document.hidden) return;
    try {
      const res = await fetch('/data/chill.json', { cache: 'no-cache', signal: root.controller.signal });
      if (!res.ok) throw Error();
      const data = await res.json();
      if (data && Object.keys(data).length) display(cache = data);
    } catch {
      if (!root.isConnected) return;
      if (cache) display(cache);
      else info.textContent = 'Feed unavailable. Reopen Chill Space to retry.';
    }
  }
  if (cache) display(cache);
  refresh();
  const timer = setInterval(refresh, 10 * 60000);
  document.addEventListener('visibilitychange', refresh, { signal: root.controller.signal });
  return () => { clearInterval(timer); root.controller.abort(); };
}

