import { skin } from './skins.js';
import { cue } from './effects.js';
import { react } from './kinetics.js';
import { startSoundtrack } from './tracks.js';

let context, scene, master, music;
let nextHover = 0;
let enabled = false;
export let ambienceVolume = 35;
export let effectsVolume = 55;
export let hoverSounds = true;
export function setEffects(volume, hover) {
  effectsVolume = volume;
  hoverSounds = hover;
}

function sync() {
  if (!context) return;
  const audible = enabled && !document.hidden;
  master.gain.setTargetAtTime(audible ? 1 : 0, context.currentTime, .008);
  const key = audible && ambienceVolume ? skin() : null;
  if (scene && scene.key !== key) {
    scene.stop(key ? .85 : .06);
    scene = null;
  }
  if (key && !scene) scene = startSoundtrack(music, key, ambienceVolume / 100);
}
export function trackChanged(key) {
  if (scene?.key !== key) return;
  scene.stop(.25, true);
  scene = null;
  sync();
}
export function setAmbience(value) {
  ambienceVolume = value;
  scene?.volume(value / 100);
  sync();
}
export function configureAudio(on) {
  enabled = on;
  sync();
}
// Unlock inside the enabling gesture, before the settings request finishes.
export function unlock() {
  if (!window.AudioContext || document.hidden) return;
  if (!context) {
    context = new AudioContext();
    master = context.createGain();
    master.connect(context.destination);
    music = context.createGain();
    music.connect(master);
    sync();
  }
  if (context.state === 'suspended') context.resume().catch(() => {});
}
export function prime() {
  if (enabled) unlock();
}
document.addEventListener('visibilitychange', sync);

// Keep the master mute above both buses. Only the music dips under a reward.
export function play(kind, direction = 1, previewVolume) {
  const volume = previewVolume ?? effectsVolume;
  if (!enabled || document.hidden || !volume) return;
  const hover = kind === 'hover' && previewVolume === undefined;
  if (hover && (!context || context.state !== 'running' || !hoverSounds)) return;
  prime();
  if (!context) return;
  const t = context.currentTime;
  if (hover && t < nextHover) return;
  const hold = kind === 'level' ? .82 : kind === 'task' ? .36 : 0;
  nextHover = Math.max(nextHover, t + (hold || .115));
  if (hold) {
    music.gain.cancelScheduledValues(t);
    music.gain.setTargetAtTime(kind === 'level' ? .64 : .78, t, .03);
    music.gain.setTargetAtTime(1, t + hold, .16);
  }
  cue(master, skin(), kind, direction, volume / 100);
}

// Dwell briefly on one control. Ignore SVG child crossings, dragging and touch.
const controls = 'button:enabled, a[href], summary, input[type=checkbox]:enabled';
let hovered, pending;
function clearHover() {
  clearTimeout(pending);
  hovered = null;
}
document.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || e.buttons) return;
  const control = e.target.closest(controls + ', label.check, .campaign');
  if (control === hovered) return;
  clearHover();
  if (!control || control.matches('[data-cue], .curtain, label:has(:disabled)')) return;
  hovered = control;
  pending = setTimeout(() => {
    if (control.isConnected && control.matches(':hover')) {
      react(control, 'hover');
      play('hover');
    }
  }, 55);
}, { passive: true });
document.documentElement.addEventListener('pointerleave', clearHover);
window.addEventListener('blur', clearHover);
document.addEventListener('pointerdown', () => clearTimeout(pending), true);

// Actions with dedicated cues announce themselves once, at their actual state change.
document.addEventListener('click', (event) => {
  const control = event.target.closest(controls);
  if (!event.isTrusted || !control) return;
  react(control, 'click');
  if (control.matches('[data-cue], [data-feed], .brand, #reflection button')) return;
  if (['nav', 'section', 'focus', 'skin', 'sound', 'new', 'add', 'audit', 'exit', 'pickTrade', 'picked',
    'skins', 'settings', 'breakdown', 'review', 'history', 'custom', 'battle', 'playbook', 'node',
    'catalog', 'prepare', 'filter', 'grid', 'list', 'batch'].includes(control.dataset.action)) return;
  play('click');
}, true);
