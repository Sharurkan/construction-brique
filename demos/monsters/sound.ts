/**
 * Sons de la démo : uniquement des fichiers DÉJÀ dans le jeu (Kenney, public/assets/sounds/),
 * via le manifeste. Web Audio minimal, débloqué au premier geste ; silence en cas d'échec.
 */
import { SOUNDS } from '../../src/assets/manifest';

let ctx: AudioContext | null = null;
const buffers = new Map<string, AudioBuffer[]>();
let enabled = true;

export function unlockAudio(): void {
  if (ctx) {
    if (ctx.state === 'suspended') void ctx.resume();
    return;
  }
  try {
    ctx = new AudioContext();
  } catch {
    ctx = null;
    return;
  }
  for (const [name, urls] of Object.entries(SOUNDS)) {
    Promise.all(urls.map(async (u) => ctx!.decodeAudioData(await (await fetch(u)).arrayBuffer())))
      .then((list) => buffers.set(name, list))
      .catch(() => undefined);
  }
}

export function setSoundEnabled(on: boolean): void {
  enabled = on;
}

/** Joue une variante au hasard du groupe `name`, avec une hauteur `rate`. */
export function play(name: string, rate = 1, volume = 0.6): void {
  if (!ctx || !enabled) return;
  const list = buffers.get(name);
  if (!list?.length) return;
  const src = ctx.createBufferSource();
  src.buffer = list[Math.floor(Math.random() * list.length)];
  src.playbackRate.value = rate * (0.95 + Math.random() * 0.1);
  const g = ctx.createGain();
  g.gain.value = volume;
  src.connect(g).connect(ctx.destination);
  src.start();
}
