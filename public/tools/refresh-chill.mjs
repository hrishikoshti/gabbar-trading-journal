// Optional feed refresh for the static app. Run with Node 22+ and curl.
// node public/tools/refresh-chill.mjs [--watch]
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, writeFile, rename } from 'node:fs/promises';

const run = promisify(execFile);
const file = new URL('../data/chill.json', import.meta.url);
const temp = new URL('../data/chill.tmp', import.meta.url);
const feeds = {
  movies: 'https://www.justwatch.com/in/streaming-charts?ct=daily',
  shows: 'https://www.justwatch.com/in/streaming-charts?ct=daily&t=shows',
  social: 'https://trends24.in/india/',
  topics: 'https://trends.google.com/trending/rss?geo=IN',
  markets: 'https://www.livemint.com/rss/markets',
  economy: 'https://www.livemint.com/rss/economy',
  companies: 'https://www.livemint.com/rss/companies',
  capital: 'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms',
};
const playlists = {
  India: '37i9dQZF1DX4ghkRUdIogy',
  Dance: '37i9dQZF1DXa41CMuUARjl',
  Rock: '37i9dQZF1DWZryfp6NSvtz',
  'Hip-hop': '37i9dQZF1DX0XUsuxWHRQd',
};
async function download(url) {
  const { stdout } = await run('curl', ['-fsSL', '--proto', '=https', '--max-time', '20', url],
    { maxBuffer: 4_000_000, windowsHide: true });
  return stdout;
}
const clean = (s = '') => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/\s+/g, ' ').trim();
const field = (s, tag) => clean(s.split('<' + tag + '>')[1]?.split('</' + tag + '>')[0]);
function parse(key, body) {
  if (key === 'movies' || key === 'shows') {
    return [...body.matchAll(/<tr class="list__row"[^>]*>([\s\S]*?)<\/tr>/g)].slice(0, 6).map(([, row]) => {
      const path = row.match(/href="(\/in\/(?:movie|tv-show)\/[^"]+)"/)?.[1];
      return {
        title: clean(row.match(/class="picture-comp__img" alt="([^"]+)"/)?.[1]),
        image: row.match(/class="picture-comp__img"[^>]*src="(https:\/\/images\.justwatch\.com\/poster\/[^"]+)"/)?.[1],
        link: path && 'https://www.justwatch.com' + path,
        provider: clean(row.match(/class="square icon provider-icon"[^>]*alt="([^"]+)"/)?.[1]),
      };
    });
  }
  if (key === 'social') {
    const time = Number(body.match(/data-timestamp=([\d.]+)/)?.[1]) * 1000;
    return [...body.matchAll(/<a href="(https:\/\/(?:twitter|x)\.com\/search\?q=[^"]+)" class=trend-link>([^<]+)<\/a>/g)]
      .slice(0, 8).map(([, link, title]) => ({ title: clean(title), link, time }));
  }
  const trends = key === 'topics';
  return body.split(/<item\b[^>]*>/).slice(1).map((item) => ({
    title: field(item, trends ? 'ht:news_item_title' : 'title'),
    link: field(item, trends ? 'ht:news_item_url' : 'link'),
    time: Date.parse(field(item, 'pubDate')),
    source: trends ? field(item, 'ht:news_item_source') : key === 'capital' ? 'Economic Times' : 'Mint',
  })).filter(x => Number.isFinite(x.time)).slice(0, 36);
}

async function refresh() {
  const data = JSON.parse(await readFile(file, 'utf8').catch(() => '{}'));
  await Promise.all(Object.entries(feeds).map(async ([key, url]) => {
    try {
      const stdout = await download(url);
      const items = parse(key, stdout).filter(x => x.title && /^https:\/\//.test(x.link));
      if (!items.length) throw Error('No results');
      data[key] = { updated: Date.now(), items };
      console.log(key, items.length);
    } catch (e) {
      console.warn(key, e.message);
    }
  }));
  // Editorial metadata only. Playback stays on Spotify.
  const music = await Promise.all(Object.entries(playlists).map(async ([genre, id]) => {
    const link = 'https://open.spotify.com/playlist/' + id;
    try {
      const meta = JSON.parse(await download('https://open.spotify.com/oembed?url=' + link));
      return { genre, link, title: meta.title, image: meta.thumbnail_url };
    } catch {
      return data.music?.items.find(item => item.link === link);
    }
  }));
  if (music.some(Boolean)) data.music = { updated: Date.now(), items: music.filter(Boolean) };
  if (Object.keys(data).length) {
    await writeFile(temp, JSON.stringify(data, null, 2) + '\n');
    await rename(temp, file);
  }
}
await refresh();
if (process.argv.includes('--watch')) setInterval(refresh, 30 * 60 * 1000);

