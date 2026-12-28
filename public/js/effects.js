import { skins } from './skins.js';

// Original Web Audio cues. All event times are relative to the same audio clock.
// The pitch reference in each skin follows prominent tones in its bundled track.
const noiseBuffers = new WeakMap();
function noise(ctx) {
  if (!noiseBuffers.has(ctx)) {
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    noiseBuffers.set(ctx, buffer);
  }
  return noiseBuffers.get(ctx);
}

// Match the short-term energy of different materials before the effects fader.
// A filtered relay has much less energy than a sustained sine at the same peak.
const levels = {
  cyberpunk: { hover: .064, click: .109, tab: .221, task: .155, level: .153 },
  mario:     { hover: .062, click: .119, tab: .164, task: .157, level: .165 },
  gta:       { hover: .041, click: .068, tab: .115, task: .116, level: .115 },
  fortnite:  { hover: .032, click: .071, tab: .105, task: .127, level: .131 },
  fallguys:  { hover: .033, click: .066, tab: .112, task: .134, level: .157 },
  minecraft: { hover: .043, click: .091, tab: .152, task: .128, level: .132 },
};

export function cue(output, skin, kind, direction = 1, volume = 1) {
  const ctx = output.context;
  const start = ctx.currentTime + .003;
  const f = skins[skin].pitch;
  const level = (kind === 'loss' ? .078 : levels[skin][kind]) * volume;
  const sweep = kind === 'tab' ? direction * .42 : 0;

  // A short attack and a zero-valued tail prevent clicks at the buffer boundaries.
  function voice(source, node, delay, duration, strength, attack = 3, pan = 0) {
    const t = start + delay / 1000;
    const end = t + duration / 1000;
    const env = ctx.createGain();
    const peak = level * strength;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(peak, t + attack / 1000);
    env.gain.exponentialRampToValueAtTime(peak * .01, end - .003);
    env.gain.linearRampToValueAtTime(0, end);
    node.connect(env);
    if (pan || sweep) {
      const stereo = ctx.createStereoPanner();
      stereo.pan.setValueAtTime(pan - sweep, t);
      stereo.pan.linearRampToValueAtTime(pan + sweep, end);
      env.connect(stereo).connect(output);
    } else env.connect(output);
    source.start(t);
    source.stop(end);
  }

  // Pitch bends give short transients a physical shape. Frequencies in Hz, times in ms.
  function tone(wave, hz, ms, strength, delay = 0, to = hz, attack = 3, pan = 0) {
    const osc = ctx.createOscillator();
    osc.type = wave;
    const t = start + delay / 1000;
    osc.frequency.setValueAtTime(hz, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + ms * .00064);
    voice(osc, osc, delay, ms, strength, attack, pan);
  }
  function air(from, to, ms, strength, delay = 0, attack = 3) {
    const src = ctx.createBufferSource();
    src.buffer = noise(ctx);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 1.25;
    const t = start + delay / 1000;
    band.frequency.setValueAtTime(from, t);
    band.frequency.exponentialRampToValueAtTime(to, t + ms / 1000);
    src.connect(band);
    voice(src, band, delay, ms, strength, attack);
  }
  function glass(hz, ms, strength, delay = 0, pan = 0) {
    tone('sine', hz, ms, strength, delay, hz, 5, pan);
    tone('sine', hz * 2.012, ms * .48, strength * .26, delay, hz * 2, 3, -pan);
  }

  if (kind === 'loss') {
    tone('triangle', f * 1.4, 270, .82, 0, f * .58, 8);
    air(1400, 240, 180, .55);
    return;
  }

  const unlocked = kind === 'level';
  switch (skin) {
    case 'cyberpunk': {
      // Gated relay contacts, a short data sweep and a low lock-in pulse.
      const relay = (hz, delay, power) => {
        air(4200, 1300, 35, power, delay);
        tone('sawtooth', hz * 1.07, 52, power * .56, delay, hz);
      };
      if (kind === 'hover') return relay(f * 5, 0, .83);
      if (kind === 'click') {
        relay(f * 3, 0, .94);
        return tone('triangle', 310, 97, .95, 12, f * .5);
      }
      if (kind === 'tab') {
        air(750, 5450, 240, 1.32, 0, 62);
        tone('sawtooth', f * 2, 158, .38, 0, f * .5, 16);
        return relay(f * 4, 119, .6);
      }
      relay(f * 3, 0, .78);
      relay(f * 4, 53, .76);
      tone('triangle', f * 1.03, 430, .9, 80, f, 14);
      tone('sine', f * 3, 330, .56, 88);
      if (unlocked) {
        air(320, 4000, 445, 1.4, 0, 202);
        tone('sine', f, 760, .96, 224, f / 2, 10);
        tone('sawtooth', f * 2, 455, .32, 232, f * 2.01, 8, -.28);
        glass(f * 4, 665, .49, 240, .26);
      }
      break;
    }
    case 'mario': {
      // Short pulse-width-like chip blips with a softer triangle underneath.
      const chip = (hz, ms, delay, strength) => {
        tone('square', hz, ms, .47 * strength, delay);
        tone('triangle', hz / 2, ms * 1.3, .56 * strength, delay);
      };
      if (kind === 'hover') return chip(f * 3, 46, 0, .73);
      if (kind === 'click') {
        chip(f * 2, 75, 0, 1);
        return tone('triangle', f, 62, .68, 22, f * 2);
      }
      if (kind === 'tab') {
        [1, 1.5, 2, 2.5].forEach((ratio, i) => chip(f * ratio, 85, i * 31, .8));
        return;
      }
      chip(f * 1.5, 143, 0, .92);
      chip(f * 4, 230, 83, .86);
      tone('triangle', f, 335, .84, 86);
      if (unlocked) {
        air(2000, 5000, 170, .82, 165);
        chip(f * 2.5, 128, 230, .85);
        chip(f * 3, 140, 305, .85);
        chip(f * 4, 426, 390, .95);
        tone('triangle', f * .5, 520, .9, 390);
      }
      break;
    }
    case 'gta': {
      // Muted mechanical keys, a tape-like sweep and a wide, low synth chord.
      const key = (delay, power) => {
        air(2750, 760, 65, 1.38 * power, delay);
        tone('triangle', f * 2, 90, .85 * power, delay, f);
      };
      if (kind === 'hover') return key(0, .82);
      if (kind === 'click') {
        key(0, 1);
        return tone('sine', 265, 150, .84, 16, 95);
      }
      if (kind === 'tab') {
        air(3100, 360, 310, 1.6, 0, 58);
        return tone('triangle', f * 2, 250, .94, 29, f * .7, 9);
      }
      key(0, .72);
      tone('sine', f, 465, .98, 28, f / 2, 12);
      tone('triangle', f * 3, 448, .64, 60, f * 2.99, 16);
      if (unlocked) {
        air(520, 4600, 500, .93, 0, 175);
        tone('sine', f * .5, 950, .94, 190);
        tone('triangle', f * 2, 840, .74, 190, f * 2.014, 35, -.38);
        tone('triangle', f * 3, 760, .6, 200, f * 2.981, 35, .38);
        glass(f * 4, 730, .43, 330);
      }
      break;
    }
    case 'fortnite': {
      // A glassy shield edge with a band of air travelling across the stereo field.
      if (kind === 'hover') return glass(f * 4, 83, .73);
      if (kind === 'click') {
        tone('sine', f * 1.8, 120, .91, 0, f * .48);
        return glass(f * 3, 150, .65, 12);
      }
      if (kind === 'tab') {
        air(450, 6100, 305, 1.95, 0, 90);
        tone('sine', f * .55, 208, .88, 0, f * 1.5, 26);
        return glass(f * 3, 217, .47, 132);
      }
      air(1200, 5600, 226, .94, 0, 65);
      glass(f * 2, 375, .82);
      glass(f * 3, 450, .69, 95);
      if (unlocked) {
        tone('sine', 220, 675, .91, 218, f * .34, 10);
        air(5000, 620, 590, 1.02, 217, 30);
        glass(f * 1.5, 860, .72, 218, -.33);
        glass(f * 4, 715, .58, 245, .33);
      }
      break;
    }
    case 'fallguys': {
      // Elastic upward pops with staggered rebounds.
      const pop = (hz, ms, strength, delay = 0, pan = 0) => {
        tone('sine', hz * .67, ms, strength, delay, hz * 1.94, 6, pan);
        tone('sine', hz * 1.34, ms * .61, strength * .25, delay, hz * 3.88, 4, pan);
      };
      if (kind === 'hover') return pop(f * 2, 76, .86);
      if (kind === 'click') return pop(f, 136, 1.18);
      if (kind === 'tab') {
        pop(f, 116, 1);
        pop(f * 1.46, 129, .84, 63);
        return pop(f * 2, 154, .7, 126);
      }
      pop(f, 165, 1);
      pop(f * 1.5, 188, .93, 99);
      glass(f * 3, 325, .6, 188);
      if (unlocked) {
        pop(f * .67, 235, 1.1, 270, -.3);
        pop(f * 2, 213, .72, 352, .3);
        air(1700, 5100, 430, 1.25, 358, 44);
        glass(f * 2, 515, .78, 420);
      }
      break;
    }
    case 'minecraft': {
      // Grainy wooden block transients and long, clean mineral resonances.
      const block = (hz, delay, strength) => {
        air(1900, 550, 74, 1.52 * strength, delay);
        tone('triangle', hz * 1.16, 103, strength, delay, hz * .81);
      };
      if (kind === 'hover') return block(f * 2, 0, .65);
      if (kind === 'click') {
        block(f, 0, 1);
        return block(f * 1.5, 39, .55);
      }
      if (kind === 'tab') {
        block(f * .75, 0, .91);
        air(1200, 340, 205, 1.18, 0, 45);
        return block(f, 91, .82);
      }
      block(f, 0, .49);
      glass(f * 2, 450, .8, 24);
      glass(f * 3, 485, .65, 123);
      if (unlocked) {
        glass(f, 960, .91, 259);
        glass(f * 1.5, 745, .56, 270, -.35);
        glass(f * 4, 810, .59, 339, .35);
      }
      break;
    }
  }
}

