// Original, non-looping soundscapes. A slowly moving bed plus scattered, unmetered accents.
// Each bed voice specifies its oscillator, frequency in Hz, level and stereo position.
const scenes = {
  cyberpunk: {
    bed: [['triangle', 55, .074, 0], ['sine', 110.45, .046, -.38], ['sine', 164.8, .021, .45]],
    air: 1200, interval: 3.1, type: 'sawtooth', tones: [330, 495, 660], bend: .49, decay: .45,
  },
  mario: {
    bed: [['triangle', 196, .037, -.3], ['sine', 293.66, .029, .25], ['sine', 391.9, .016, .1]],
    air: 1800, interval: 2.6, type: 'square', tones: [392, 494, 587, 784], bend: 1.015, decay: .32,
  },
  gta: {
    bed: [['sine', 87.3, .08, 0], ['triangle', 130.8, .04, -.45], ['sine', 207.65, .03, .5]],
    air: 470, interval: 4.2, type: 'triangle', tones: [261.6, 349.2, 391.9], bend: .994, decay: 2.5,
  },
  fortnite: {
    bed: [['sine', 73.42, .078, 0], ['sine', 220, .04, -.45], ['triangle', 329.6, .022, .5]],
    air: 820, interval: 3.7, type: 'sine', tones: [440, 587.3, 659.25], bend: 1.006, decay: 2,
  },
  fallguys: {
    bed: [['triangle', 155.56, .046, .1], ['sine', 233.08, .032, -.4], ['sine', 392, .015, .38]],
    air: 2200, interval: 2.1, type: 'sine', tones: [311.13, 392, 466.16, 622.25], bend: 1.65, decay: .3,
  },
  minecraft: {
    bed: [['sine', 130.81, .035, -.3], ['sine', 196, .025, .4], ['sine', 293.66, .012, -.5]],
    air: 610, interval: 5.5, type: 'sine', tones: [392, 523.25, 587.33, 784], bend: 1, decay: 3.8,
  },
};

export function startAmbience(master, key, level) {
  const ctx = master.context;
  const scene = scenes[key];
  const bus = ctx.createGain();
  bus.gain.value = 0;
  bus.connect(master);
  const sources = new Set();
  function start(source) {
    sources.add(source);
    source.onended = () => {
      sources.delete(source);
      source.disconnect();
      if (!sources.size) bus.disconnect();
    };
    source.start();
  }
  function pan(position) {
    const panner = ctx.createStereoPanner();
    panner.pan.value = position;
    panner.connect(bus);
    return panner;
  }
  // Offset the swells so they drift in and out of phase.
  scene.bed.forEach(([type, hz, level, position], index) => {
    const voice = ctx.createOscillator();
    voice.type = type;
    voice.frequency.value = hz;
    const gain = ctx.createGain();
    gain.gain.value = .68 * level;
    const swell = ctx.createOscillator();
    swell.frequency.value = .066 + index * .037;
    const depth = ctx.createGain();
    depth.gain.value = .32 * level;
    swell.connect(depth).connect(gain.gain);
    voice.connect(gain).connect(pan(position));
    start(swell);
    start(voice);
  });

  const wind = ctx.createBufferSource();
  wind.buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const samples = wind.buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() - .5) * .14;
  wind.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = scene.air;
  filter.Q.value = .72;
  wind.connect(filter).connect(bus);
  start(wind);

  let timer;
  function accent() {
    const tone = ctx.createOscillator();
    const gain = ctx.createGain();
    const hz = scene.tones[Math.floor(Math.random() * scene.tones.length)];
    const t = ctx.currentTime;
    tone.type = scene.type;
    tone.frequency.setValueAtTime(hz, t);
    tone.frequency.exponentialRampToValueAtTime(hz * scene.bend, t + scene.decay * .6);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(scene.type === 'sine' ? .047 : .025, t + scene.decay * .07);
    gain.gain.exponentialRampToValueAtTime(.0001, t + scene.decay);
    tone.connect(gain).connect(pan(Math.random() * 1.4 - .7));
    start(tone);
    tone.stop(t + scene.decay);
    timer = setTimeout(accent, scene.interval * (800 + Math.random() * 700));
  }
  timer = setTimeout(accent, 900);
  bus.gain.setTargetAtTime(level, ctx.currentTime, .32);
  return {
    key,
    volume(value) {
      bus.gain.setTargetAtTime(value, ctx.currentTime, .045);
    },
    stop(fade) {
      clearTimeout(timer);
      bus.gain.setTargetAtTime(0, ctx.currentTime, fade / 6);
      for (const src of sources) src.stop(ctx.currentTime + fade);
    },
  };
}

