import { startAmbience } from './ambience.js';
import { skins } from './skins.js';

// At 35% the six bundled themes average about -38 LUFS. A constant gain
// preserves each track's dynamics. User replacements keep their own mix.
const themeTarget = -29;
const customGain = .18;

let database;
function openLibrary() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const open = indexedDB.open('gabbar-soundtracks', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('tracks');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        db.onversionchange = () => {
          db.close();
          database = null;
        };
        resolve(db);
      };
    });
  }
  return database;
}

const offsets = new Map();
export async function trackFile(key, file) {
  const db = await openLibrary();
  return new Promise((resolve, reject) => {
    const writing = file !== undefined;
    const tx = db.transaction('tracks', writing ? 'readwrite' : 'readonly');
    const store = tx.objectStore('tracks');
    const request = !writing ? store.get(key) : file ? store.put(file, key) : store.delete(key);
    tx.oncomplete = () => {
      if (writing) offsets.delete(key);
      resolve(request.result);
    };
    tx.onabort = () => reject(tx.error);
  });
}

export function checkAudio(file) {
  return new Promise((resolve, reject) => {
    const probe = new Audio();
    const url = URL.createObjectURL(file);
    const timer = setTimeout(() => finish(false), 12000);
    function finish(ok) {
      clearTimeout(timer);
      probe.oncanplay = probe.onerror = null;
      probe.removeAttribute('src');
      probe.load();
      URL.revokeObjectURL(url);
      if (ok) resolve();
      else reject(new Error('Choose a playable audio file such as an MP3 or WAV.'));
    }
    probe.oncanplay = () => finish(probe.duration > 0 && Number.isFinite(probe.duration));
    probe.onerror = () => finish(false);
    probe.preload = 'auto';
    probe.src = url;
  });
}

// Stream only the current theme. A browser-local file overrides the bundled track.
export function startSoundtrack(master, key, level) {
  const ctx = master.context;
  let trim;
  let stopped = false, fallback, audio, source, gain, url;
  function release() {
    if (!audio) return;
    audio.onerror = null;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    if (url) URL.revokeObjectURL(url);
    source?.disconnect();
    gain?.disconnect();
    audio = null;
  }
  function useAmbience() {
    if (stopped || fallback) return;
    release();
    fallback = startAmbience(master, key, level);
  }
  function play(file) {
    if (stopped) return;
    const player = audio = new Audio();
    player.loop = true;
    function failed() {
      // Both the media error event and the play promise can signal one failure.
      if (stopped || player !== audio) return;
      release();
      if (file) {
        offsets.delete(key);
        play(null);
      } else useAmbience();
    }
    player.onerror = failed;
    try {
      trim = file ? customGain : 10 ** ((themeTarget - skins[key].theme.lufs) / 20);
      url = file ? URL.createObjectURL(file) : null;
      player.src = url || `/assets/themes/${key}.webm`;
      source = ctx.createMediaElementSource(audio);
      gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(gain).connect(master);
      if (offsets.has(key)) player.currentTime = offsets.get(key);
      player.play().then(() => {
        if (!stopped && audio === player) gain.gain.setTargetAtTime(level * trim, ctx.currentTime, .32);
      }).catch(failed);
    } catch {
      failed();
    }
  }
  trackFile(key).catch(() => null).then(play).catch(useAmbience);
  return {
    key,
    volume(value) {
      level = value;
      if (fallback) fallback.volume(value);
      else if (gain) gain.gain.setTargetAtTime(value * trim, ctx.currentTime, .045);
    },
    stop(fade, replaced = false) {
      stopped = true;
      if (fallback) fallback.stop(fade);
      if (!audio) return;
      if (!replaced) offsets.set(key, audio.currentTime);
      gain.gain.setTargetAtTime(0, ctx.currentTime, fade / 6);
      setTimeout(release, fade * 1000);
    },
  };
}
