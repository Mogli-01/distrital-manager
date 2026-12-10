// Sons (gerados no aparelho, sem ficheiros) e vibração. Tudo desligado se o
// telemóvel pedir "reduzir movimento".

import { useSettingsStore } from '../store/useSettingsStore';

export const reducedMotion = (): boolean =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const soundOn = () => useSettingsStore.getState().sounds && !reducedMotion();

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (!soundOn()) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

let noise: AudioBuffer | null = null;
function noiseBuffer(a: AudioContext): AudioBuffer {
  if (noise) return noise;
  noise = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return noise;
}

function crowd(a: AudioContext, gain: GainNode): AudioBufferSourceNode {
  const src = a.createBufferSource();
  src.buffer = noiseBuffer(a);
  src.loop = true;
  const filter = a.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 700;
  filter.Q.value = 0.6;
  src.connect(filter).connect(gain).connect(a.destination);
  src.start();
  return src;
}

/** Apito do árbitro (curto ou longo). */
export function playWhistle(long = false): void {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  const end = t + (long ? 0.9 : 0.35);
  const gain = a.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.12, t + 0.03);
  gain.gain.setValueAtTime(0.12, end - 0.06);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  const osc = a.createOscillator();
  osc.frequency.value = 2350;
  const trill = a.createOscillator();
  trill.frequency.value = 32;
  const depth = a.createGain();
  depth.gain.value = 130;
  trill.connect(depth).connect(osc.frequency);
  osc.connect(gain).connect(a.destination);
  for (const o of [osc, trill]) {
    o.start(t);
    o.stop(end);
  }
}

/** Multidão a festejar (mais alto se o golo for nosso). */
export function playGoal(mine: boolean, derby = false): void {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  const gain = a.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime((mine ? 0.35 : 0.12) * (derby ? 1.4 : 1), t + 0.15);
  const end = t + (derby ? 3.6 : 2.4);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  crowd(a, gain).stop(end + 0.1);
}

let ambient: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
/** Murmúrio de fundo durante o jogo (level 1 = normal). */
export function setAmbient(on: boolean, level = 1): void {
  if (!on) {
    ambient?.src.stop();
    ambient = null;
    return;
  }
  const a = audio();
  if (!a || ambient) return;
  const gain = a.createGain();
  gain.gain.value = 0.025 * level;
  ambient = { src: crowd(a, gain), gain };
}

export function vibrate(pattern: number | number[]): void {
  if (!useSettingsStore.getState().vibration || reducedMotion()) return;
  navigator.vibrate?.(pattern);
}
