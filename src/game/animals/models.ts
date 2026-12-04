/**
 * Modèles des animaux en PAVÉS (même lot que les monstres, voir monsters/box-batch.ts) : laine
 * blanche teintée par pavé, avant = +Z, pieds à y = 0. Pattes qui balancent en marchant, tête
 * qui se baisse pour brouter, clignement des yeux.
 */
import type { BoxBatch } from '../monsters/box-batch';
import type { AnimalKind } from './kinds';

export interface AnimalPose {
  /** Phase de marche (rad). */
  walk: number;
  /** Vitesse relative 0..1 (amplitude des pattes). */
  speed: number;
  /** Tête baissée 0..1 (brouter / picorer). */
  graze: number;
  blink: boolean;
}

const W = 'wool_white';
const INK = 0x2a2238;

function eyes(b: BoxBatch, p: AnimalPose, x: number, y: number, z: number, s: number): void {
  const h = p.blink ? s * 0.25 : s;
  b.box(-x - s / 2, y - h / 2, z, -x + s / 2, y + h / 2, z + 0.02, W, INK);
  b.box(x - s / 2, y - h / 2, z, x + s / 2, y + h / 2, z + 0.02, W, INK);
}

/** Quatre pattes (avant / arrière) qui balancent en opposition. */
function legs(b: BoxBatch, p: AnimalPose, hx: number, fz: number, bz: number, top: number, w: number, color: number, hoof?: number): void {
  const a = Math.sin(p.walk) * 0.55 * p.speed;
  for (const [x, z, s] of [[-hx, fz, 1], [hx, fz, -1], [-hx, bz, -1], [hx, bz, 1]] as const) {
    b.push().translate(x, top, z).rotX(a * s);
    b.box(-w / 2, -top, -w / 2, w / 2, 0, w / 2, W, color);
    if (hoof !== undefined) b.box(-w / 2 - 0.005, -top, -w / 2 - 0.005, w / 2 + 0.005, -top + 0.1, w / 2 + 0.005, W, hoof);
    b.pop();
  }
}

function cow(b: BoxBatch, p: AnimalPose): void {
  const white = 0xf6f6f6;
  const black = 0x2c2c34;
  legs(b, p, 0.28, 0.45, -0.45, 0.55, 0.2, white, black);
  b.box(-0.42, 0.55, -0.7, 0.42, 1.15, 0.65, W, white);
  // Taches noires.
  b.box(-0.43, 0.75, -0.3, -0.42, 1.05, 0.1, W, black).box(0.42, 0.7, 0.1, 0.43, 0.98, 0.45, W, black);
  b.box(-0.2, 1.15, -0.55, 0.15, 1.16, -0.2, W, black);
  b.box(-0.1, 0.5, -0.35, 0.1, 0.55, -0.15, W, 0xf5a3b5); // pis
  b.box(-0.04, 0.6, -0.78, 0.04, 1.05, -0.7, W, white); // queue
  b.push().translate(0, 1.0, 0.62).rotX(p.graze * 0.9);
  b.box(-0.28, -0.2, 0, 0.28, 0.3, 0.42, W, white);
  b.box(-0.24, -0.22, 0.42, 0.24, 0.0, 0.52, W, 0xf5a3b5); // museau
  b.box(-0.14, -0.14, 0.52, -0.08, -0.08, 0.53, W, INK).box(0.08, -0.14, 0.52, 0.14, -0.08, 0.53, W, INK);
  b.box(-0.4, 0.22, 0.12, -0.28, 0.3, 0.22, W, 0xe8dcc0).box(0.28, 0.22, 0.12, 0.4, 0.3, 0.22, W, 0xe8dcc0); // cornes
  eyes(b, p, 0.15, 0.12, 0.42, 0.08);
  b.pop();
}

function pig(b: BoxBatch, p: AnimalPose): void {
  const pink = 0xf5a3b5;
  const dark = 0xe07f98;
  legs(b, p, 0.22, 0.32, -0.32, 0.35, 0.18, pink, dark);
  b.box(-0.36, 0.35, -0.5, 0.36, 0.85, 0.45, W, pink);
  b.box(-0.03, 0.62, -0.56, 0.03, 0.72, -0.5, W, dark); // queue
  b.push().translate(0, 0.62, 0.42).rotX(p.graze * 0.7);
  b.box(-0.26, -0.22, 0, 0.26, 0.24, 0.36, W, pink);
  b.box(-0.13, -0.14, 0.36, 0.13, 0.02, 0.44, W, dark); // groin
  b.box(-0.08, -0.09, 0.44, -0.03, -0.04, 0.45, W, INK).box(0.03, -0.09, 0.44, 0.08, -0.04, 0.45, W, INK);
  b.box(-0.26, 0.18, 0.02, -0.14, 0.3, 0.12, W, dark).box(0.14, 0.18, 0.02, 0.26, 0.3, 0.12, W, dark); // oreilles
  eyes(b, p, 0.13, 0.1, 0.36, 0.07);
  b.pop();
}

function sheep(b: BoxBatch, p: AnimalPose): void {
  const wool = 0xf7f3ea;
  const face = 0x5a4a44;
  legs(b, p, 0.24, 0.38, -0.38, 0.45, 0.16, face);
  b.box(-0.42, 0.42, -0.58, 0.42, 1.05, 0.5, W, wool);
  b.box(-0.36, 1.05, -0.45, 0.36, 1.12, 0.38, W, wool); // dos bouclé
  b.push().translate(0, 0.88, 0.48).rotX(p.graze * 0.95);
  b.box(-0.22, -0.2, 0, 0.22, 0.2, 0.32, W, face);
  b.box(-0.25, 0.12, -0.02, 0.25, 0.26, 0.24, W, wool); // toupet
  b.box(-0.34, 0.0, 0.04, -0.22, 0.08, 0.16, W, face).box(0.22, 0.0, 0.04, 0.34, 0.08, 0.16, W, face); // oreilles
  b.box(-0.12, 0.02, 0.32, -0.04, 0.1, 0.33, W, 0xffffff).box(0.04, 0.02, 0.32, 0.12, 0.1, 0.33, W, 0xffffff);
  eyes(b, p, 0.08, 0.06, 0.33, 0.04);
  b.pop();
}

function chicken(b: BoxBatch, p: AnimalPose): void {
  const white = 0xffffff;
  const yellow = 0xffc61a;
  const a = Math.sin(p.walk) * 0.6 * p.speed;
  for (const [x, s] of [[-0.08, 1], [0.08, -1]] as const) {
    b.push().translate(x, 0.25, 0).rotX(a * s);
    b.box(-0.02, -0.25, -0.02, 0.02, 0, 0.02, W, yellow);
    b.box(-0.05, -0.25, -0.02, 0.05, -0.22, 0.08, W, yellow);
    b.pop();
  }
  b.box(-0.18, 0.25, -0.22, 0.18, 0.52, 0.18, W, white);
  b.box(-0.2, 0.3, -0.15, -0.18, 0.48, 0.12, W, 0xf0f0f0).box(0.18, 0.3, -0.15, 0.2, 0.48, 0.12, W, 0xf0f0f0); // ailes
  b.box(-0.1, 0.42, -0.3, 0.1, 0.6, -0.22, W, white); // queue
  b.push().translate(0, 0.5, 0.12).rotX(p.graze * 1.1);
  b.box(-0.11, 0, -0.06, 0.11, 0.24, 0.12, W, white);
  b.box(-0.05, 0.07, 0.12, 0.05, 0.13, 0.2, W, yellow); // bec
  b.box(-0.03, 0.0, 0.12, 0.03, 0.07, 0.15, W, 0xe8403c); // barbillon
  b.box(-0.03, 0.24, -0.02, 0.03, 0.32, 0.1, W, 0xe8403c); // crête
  eyes(b, p, 0.07, 0.17, 0.12, 0.035);
  b.pop();
}

function rabbit(b: BoxBatch, p: AnimalPose): void {
  const fur = 0xc9a27e;
  const light = 0xf2e6d6;
  const hop = Math.max(0, Math.sin(p.walk)) * p.speed;
  b.push().rotX(-hop * 0.25);
  b.box(-0.13, 0.04, -0.2, 0.13, 0.3, 0.12, W, fur);
  b.box(-0.06, 0.12, -0.27, 0.06, 0.24, -0.2, W, 0xffffff); // queue
  b.box(-0.14, 0, -0.18, -0.05, 0.08, 0.02, W, fur).box(0.05, 0, -0.18, 0.14, 0.08, 0.02, W, fur); // pattes arrière
  b.box(-0.1, 0, 0.06, -0.04, 0.1, 0.12, W, light).box(0.04, 0, 0.06, 0.1, 0.1, 0.12, W, light);
  b.push().translate(0, 0.28, 0.1).rotX(p.graze * 0.5);
  b.box(-0.1, -0.06, -0.04, 0.1, 0.12, 0.12, W, fur);
  b.box(-0.08, 0.12, -0.02, -0.03, 0.34, 0.02, W, fur).box(0.03, 0.12, -0.02, 0.08, 0.34, 0.02, W, fur); // oreilles
  b.box(-0.07, 0.15, 0.0, -0.04, 0.3, 0.021, W, 0xf5a3b5).box(0.04, 0.15, 0.0, 0.07, 0.3, 0.021, W, 0xf5a3b5);
  b.box(-0.02, -0.01, 0.12, 0.02, 0.02, 0.13, W, 0xf5a3b5); // nez
  eyes(b, p, 0.055, 0.05, 0.12, 0.03);
  b.pop();
  b.pop();
}

function bird(b: BoxBatch, p: AnimalPose): void {
  const blue = 0x3a8dff;
  const flap = p.speed > 0.9 ? Math.sin(p.walk * 3) * 0.9 : 0;
  b.box(-0.01, 0, -0.01, 0.01, 0.08, 0.01, W, 0xffc61a);
  b.box(-0.08, 0.08, -0.12, 0.08, 0.2, 0.08, W, blue);
  b.box(-0.05, 0.09, -0.01, 0.05, 0.17, 0.081, W, 0xff8a5a); // ventre orange
  b.box(-0.04, 0.12, -0.2, 0.04, 0.16, -0.12, W, 0x2a5fc0); // queue
  for (const s of [-1, 1]) {
    b.push().translate(s * 0.08, 0.18, -0.02).rotZ(s * flap);
    b.box(s > 0 ? 0 : -0.12, -0.01, -0.07, s > 0 ? 0.12 : 0, 0.01, 0.06, W, 0x2a5fc0);
    b.pop();
  }
  b.push().translate(0, 0.2, 0.06).rotX(p.graze * 0.8);
  b.box(-0.06, 0, -0.04, 0.06, 0.1, 0.06, W, blue);
  b.box(-0.015, 0.03, 0.06, 0.015, 0.05, 0.1, W, 0xffc61a);
  eyes(b, p, 0.035, 0.065, 0.06, 0.022);
  b.pop();
}

function dog(b: BoxBatch, p: AnimalPose): void {
  const fur = 0xc58a4a;
  const light = 0xf1dcc0;
  const dark = 0x6b4426;
  // Assis (graze) : l'arrière du corps s'abaisse.
  const sit = p.graze;
  legs(b, p, 0.13, 0.2, -0.2, 0.32, 0.1, fur);
  b.push().translate(0, 0, 0.3).rotX(-sit * 0.35).translate(0, 0, -0.3);
  b.box(-0.16, 0.32, -0.3, 0.16, 0.58, 0.3, W, fur);
  b.box(-0.1, 0.31, 0.05, 0.1, 0.33, 0.28, W, light); // ventre
  // Queue qui remue.
  b.push().translate(0, 0.52, -0.3).rotY(Math.sin(p.walk * 2 + p.speed) * 0.5 + Math.sin(p.walk * 0.7) * 0.3).rotX(-0.7);
  b.box(-0.03, -0.03, -0.26, 0.03, 0.03, 0, W, fur);
  b.pop();
  b.pop();
  b.push().translate(0, 0.62, 0.3).rotX(-sit * 0.2);
  b.box(-0.15, -0.1, -0.04, 0.15, 0.18, 0.2, W, fur);
  b.box(-0.08, -0.1, 0.2, 0.08, 0.02, 0.33, W, light); // museau
  b.box(-0.04, -0.02, 0.33, 0.04, 0.03, 0.34, W, INK); // truffe
  b.box(-0.2, -0.08, 0.0, -0.15, 0.15, 0.1, W, dark).box(0.15, -0.08, 0.0, 0.2, 0.15, 0.1, W, dark); // oreilles tombantes
  b.box(-0.03, -0.12, 0.25, 0.03, -0.1, 0.3, W, 0xff7a9a); // langue
  eyes(b, p, 0.07, 0.08, 0.2, 0.045);
  b.pop();
}

function cat(b: BoxBatch, p: AnimalPose): void {
  const fur = 0x9a9aa6;
  const stripe = 0x5e5e6c;
  const sit = p.graze;
  legs(b, p, 0.1, 0.17, -0.17, 0.25, 0.08, fur);
  b.push().translate(0, 0, 0.24).rotX(-sit * 0.35).translate(0, 0, -0.24);
  b.box(-0.12, 0.25, -0.26, 0.12, 0.46, 0.24, W, fur);
  b.box(-0.121, 0.3, -0.15, 0.121, 0.46, -0.1, W, stripe).box(-0.121, 0.3, 0.02, 0.121, 0.46, 0.07, W, stripe); // rayures
  // Queue dressée qui ondule.
  b.push().translate(0, 0.42, -0.25).rotZ(Math.sin(p.walk * 0.8) * 0.25).rotX(-0.25);
  b.box(-0.025, 0, -0.03, 0.025, 0.36, 0.02, W, fur);
  b.box(-0.026, 0.28, -0.031, 0.026, 0.36, 0.021, W, stripe);
  b.pop();
  b.pop();
  b.push().translate(0, 0.5, 0.22);
  b.box(-0.13, -0.1, -0.02, 0.13, 0.13, 0.17, W, fur);
  b.box(-0.12, 0.13, 0.02, -0.05, 0.22, 0.08, W, fur).box(0.05, 0.13, 0.02, 0.12, 0.22, 0.08, W, fur); // oreilles
  b.box(-0.1, 0.14, 0.081, -0.07, 0.19, 0.082, W, 0xf5a3b5).box(0.07, 0.14, 0.081, 0.1, 0.19, 0.082, W, 0xf5a3b5);
  b.box(-0.025, -0.04, 0.17, 0.025, -0.01, 0.18, W, 0xf5a3b5); // nez
  b.box(-0.2, -0.04, 0.16, -0.1, -0.035, 0.165, W, 0xffffff).box(0.1, -0.04, 0.16, 0.2, -0.035, 0.165, W, 0xffffff); // moustaches
  eyes(b, p, 0.06, 0.04, 0.17, 0.04);
  b.pop();
}

function horse(b: BoxBatch, p: AnimalPose): void {
  const coat = 0x8a5a36;
  const mane = 0x3a2618;
  const hoof = 0x2c2420;
  legs(b, p, 0.2, 0.48, -0.48, 0.85, 0.16, coat, hoof);
  b.box(-0.3, 0.85, -0.72, 0.3, 1.35, 0.72, W, coat);
  b.box(-0.31, 1.3, -0.22, 0.31, 1.42, 0.26, W, 0xc0392b); // selle
  b.box(-0.32, 1.0, -0.02, -0.3, 1.3, 0.06, W, 0x6b2a1e).box(0.3, 1.0, -0.02, 0.32, 1.3, 0.06, W, 0x6b2a1e); // sangles
  b.box(-0.07, 0.75, -0.8, 0.07, 1.3, -0.72, W, mane); // queue
  // Cou penché vers l'avant (et vers le sol pour brouter), tête au bout.
  b.push().translate(0, 1.15, 0.6).rotX(0.8 + p.graze * 0.8);
  b.box(-0.15, 0, -0.12, 0.15, 0.6, 0.2, W, coat);
  b.box(-0.05, 0.05, -0.17, 0.05, 0.66, -0.12, W, mane); // crinière
  b.push().translate(0, 0.55, 0.0).rotX(0.35);
  b.box(-0.15, -0.05, -0.12, 0.15, 0.22, 0.48, W, coat);
  b.box(-0.13, -0.06, 0.48, 0.13, 0.16, 0.56, W, 0x6b4426); // museau
  b.box(-0.08, 0.04, 0.56, -0.04, 0.08, 0.561, W, INK).box(0.04, 0.04, 0.56, 0.08, 0.08, 0.561, W, INK);
  b.box(-0.13, 0.22, -0.1, -0.06, 0.34, -0.02, W, coat).box(0.06, 0.22, -0.1, 0.13, 0.34, -0.02, W, coat); // oreilles
  // Yeux sur les côtés.
  const h = p.blink ? 0.02 : 0.06;
  b.box(-0.151, 0.12 - h / 2, 0.12, -0.15, 0.12 + h / 2, 0.18, W, INK).box(0.15, 0.12 - h / 2, 0.12, 0.151, 0.12 + h / 2, 0.18, W, INK);
  b.pop();
  b.pop();
}

export function emitAnimal(b: BoxBatch, kind: AnimalKind, p: AnimalPose): void {
  switch (kind) {
    case 'rabbit': rabbit(b, p); break;
    case 'bird': bird(b, p); break;
    case 'cow': cow(b, p); break;
    case 'pig': pig(b, p); break;
    case 'sheep': sheep(b, p); break;
    case 'chicken': chicken(b, p); break;
    case 'dog': dog(b, p); break;
    case 'cat': cat(b, p); break;
    case 'horse': horse(b, p); break;
  }
}
