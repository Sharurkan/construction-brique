import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { TextureAtlas } from '../engine/atlas';
import { GLASSES, OUTFITS, SKIN_TONES, STACHES, defaultLook, dress, emitLookLying, emitLookSitting, emitLookStanding, type Look } from './look/look';
import { BoxBatch } from './monsters/box-batch';
import { KID_HIP, KID_LYING_LENGTH } from './monsters/models';
import { THIRD_PERSON_CAPACITY } from './thirdPerson';

const atlas: TextureAtlas = {
  texture: new THREE.Texture(),
  tilesPerRow: 4,
  tileSize: 16,
  padding: 2,
  width: 80,
  height: 80,
  tileIndex: () => 0,
};

const STILL = { walk: 0, speed: 0, cheer: 0 };

describe('vue 3e personne : capacité du lot de pavés', () => {
  it('aucune combinaison tenue × moustache × lunettes × peau × pose ne dépasse la capacité', () => {
    const b = new BoxBatch(atlas, 1000, false);
    let max = 0;
    let worst = '';
    const dark = SKIN_TONES[SKIN_TONES.length - 1].hex; // peau foncée : reflets dans les yeux (+2)
    for (const o of OUTFITS) for (const stache of STACHES) for (const glasses of GLASSES) for (const skin of [defaultLook().skin, dark]) {
      const d = dress({ ...defaultLook(), outfit: o.id, stache, glasses, skin });
      const poses: [string, () => void][] = [
        ['debout', () => emitLookStanding(b, d, STILL, 0)],
        ['assis', () => emitLookSitting(b, d, 0.5, 0)],
        ['couché', () => emitLookLying(b, d, 0)],
      ];
      for (const [name, emit] of poses) {
        b.begin();
        emit();
        if (b.count > max) {
          max = b.count;
          worst = `${o.id} ${stache} ${glasses} ${name}`;
        }
      }
    }
    expect(max, `pire cas : ${worst}`).toBeLessThanOrEqual(THIRD_PERSON_CAPACITY);
    // Pire cas actuel : 68 pavés (pirate, moustache en guidon, lunettes rondes, assis).
    // Marge raisonnable, sans gaspiller (le lot est un seul InstancedMesh).
    expect(THIRD_PERSON_CAPACITY - max).toBeLessThan(30);
  });
});

// ---------- Ancien mannequin (avant les tenues), recopié tel quel comme référence ----------
const W = 'wool_white';
const INK = 0x2a2238;
const SKIN = 0xffd3ad;
const JEAN = 0x3f6fd8;
const SHOE = 0x5a3a2a;
const SHIRT = 0xffd23a;
const HAIR = 0x7a4a2a;

function kidTorsoHead(b: BoxBatch): void {
  b.box(-0.23, 0.72, -0.13, 0.23, 1.3, 0.13, W, SHIRT);
  b.box(-0.235, 0.98, -0.135, 0.235, 1.06, 0.135, W, 0xff5a4a);
  b.box(-0.2, 1.3, -0.2, 0.2, 1.7, 0.2, W, SKIN);
  b.box(-0.22, 1.6, -0.22, 0.22, 1.76, 0.22, W, HAIR);
  b.box(-0.22, 1.36, -0.22, 0.22, 1.6, -0.12, W, HAIR);
  b.box(-0.12, 1.5, 0.2, -0.05, 1.58, 0.215, W, INK);
  b.box(0.05, 1.5, 0.2, 0.12, 1.58, 0.215, W, INK);
  b.box(-0.08, 1.4, 0.2, 0.08, 1.43, 0.215, W, 0xc0504a);
  b.box(-0.1, 1.42, 0.2, -0.07, 1.45, 0.215, W, 0xc0504a);
  b.box(0.07, 1.42, 0.2, 0.1, 1.45, 0.215, W, 0xc0504a);
}
function kidArm(b: BoxBatch, side: number, rx: number, rz: number): void {
  b.push().translate(side * 0.3, 1.26, 0).rotX(rx).rotZ(rz);
  b.box(-0.07, -0.5, -0.07, 0.07, 0, 0.07, W, SHIRT);
  b.box(-0.065, -0.56, -0.065, 0.065, -0.44, 0.065, W, SKIN);
}
function kidLeg(b: BoxBatch): void {
  b.box(-0.09, -0.62, -0.09, 0.09, 0, 0.09, W, JEAN);
  b.box(-0.1, -0.72, -0.11, 0.1, -0.62, 0.13, W, SHOE);
}
function oldStanding(b: BoxBatch): void {
  for (let s = -1; s <= 1; s += 2) {
    b.push().translate(s * 0.11, KID_HIP, 0);
    kidLeg(b);
    b.pop();
  }
  kidTorsoHead(b);
  kidArm(b, -1, 0, 0);
  b.pop();
  kidArm(b, 1, -0.5, 0);
  b.pop();
}
function oldSitting(b: BoxBatch, seatH: number, t: number): void {
  const thigh = 0.36;
  for (let s = -1; s <= 1; s += 2) {
    b.push().translate(s * 0.11, seatH, 0);
    b.box(-0.09, 0, -0.09, 0.09, 0.18, thigh, W, JEAN);
    b.translate(0, 0.16, thigh - 0.09).rotX(Math.sin(t * 2.2 + (s > 0 ? 0 : 1.6)) * 0.12);
    b.box(-0.09, -0.56, -0.09, 0.09, 0, 0.09, W, JEAN);
    b.box(-0.1, -0.66, -0.11, 0.1, -0.56, 0.13, W, SHOE);
    b.pop();
  }
  b.push().translate(0, seatH - KID_HIP + Math.sin(t * 1.8) * 0.008, 0);
  kidTorsoHead(b);
  for (let s = -1; s <= 1; s += 2) {
    kidArm(b, s, -0.62, s * -0.12);
    b.pop();
  }
  b.pop();
}
function oldLying(b: BoxBatch, t: number): void {
  const c = Math.cos(0.06), sn = Math.sin(0.06);
  b.push().translate(0, -KID_LYING_LENGTH * sn, KID_LYING_LENGTH * c).rotX(-Math.PI / 2 + 0.06);
  for (let s = -1; s <= 1; s += 2) {
    b.push().translate(s * 0.11, KID_HIP, 0);
    kidLeg(b);
    b.pop();
  }
  b.push().scale(1, 1, 1 + Math.sin(t * 1.4) * 0.03);
  kidTorsoHead(b);
  b.pop();
  for (let s = -1; s <= 1; s += 2) {
    kidArm(b, s, 0, s * 0.06);
    b.pop();
  }
  b.pop();
}

function snapshot(draw: (b: BoxBatch) => void): { count: number; m: number[]; c: number[] } {
  const b = new BoxBatch(atlas, 200, false);
  b.begin();
  draw(b);
  return {
    count: b.count,
    m: Array.from(b.mesh.instanceMatrix.array.slice(0, b.count * 16)),
    c: Array.from(b.mesh.instanceColor!.array.slice(0, b.count * 3)),
  };
}

function expectSame(a: ReturnType<typeof snapshot>, b: ReturnType<typeof snapshot>): void {
  expect(a.count).toBe(b.count);
  for (let i = 0; i < a.m.length; i++) expect(a.m[i]).toBeCloseTo(b.m[i], 6);
  for (let i = 0; i < a.c.length; i++) expect(a.c[i]).toBeCloseTo(b.c[i], 6);
}

describe('tenue « classique » = ancien mannequin, pavé pour pavé', () => {
  const classic: Look = { ...defaultLook(), outfit: 'classic' };
  const d = dress(classic);
  it('debout', () => expectSame(snapshot((b) => emitLookStanding(b, d, STILL, 0)), snapshot(oldStanding)));
  it('assis', () => expectSame(snapshot((b) => emitLookSitting(b, d, 0.5, 1.3)), snapshot((b) => oldSitting(b, 0.5, 1.3))));
  it('couché', () => expectSame(snapshot((b) => emitLookLying(b, d, 2.1)), snapshot((b) => oldLying(b, 2.1))));
});
