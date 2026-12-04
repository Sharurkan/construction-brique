/**
 * Animaux de la ferme (les deux modes de jeu) : apparition au POSER, promenade tranquille,
 * broutage, pouf au CASSER. Un lot de pavés pour tous (1 appel de dessin). Les animaux ne
 * montent jamais sur une barrière, un portillon ou une porte : un enclos les garde.
 *
 * La simulation est découplée du rendu : `update` (logique, testée sous Node avec un faux lot)
 * puis `emit` (pavés).
 */
import * as THREE from 'three';
import type { TextureAtlas } from '../../engine/atlas';
import { isFurniture } from '../../engine/furniture';
import { BoxBatch } from '../monsters/box-batch';
import { canStepUp, hazardAhead, makeBody, moveBody, overlapsSolid, turnToward, type BlockWorld, type Body } from '../monsters/logic';
import { ANIMALS, ANIMAL_KINDS, MAX_ANIMALS, type AnimalKind, type SavedAnimal } from './kinds';
import { emitAnimal, type AnimalPose } from './models';

export interface AnimalKid {
  readonly state: { position: { x: number; y: number; z: number } };
}

export interface Animal {
  kind: AnimalKind;
  body: Body;
  yaw: number;
  pose: AnimalPose;
  /** Direction et vitesse voulues. */
  dirX: number;
  dirZ: number;
  want: number;
  /** Secondes avant de changer d'idée (marcher, s'arrêter, brouter). */
  think: number;
  grazing: boolean;
  blinkTimer: number;
  /** Apparition (0 → 1 : petit rebond d'échelle). */
  pop: number;
}

/** Au-delà de cette distance de l'enfant, un animal est figé (rien ne tourne). */
const SIM_DIST = 64;
/** Pas dessinés au-delà (le brouillard finit à 90). */
const DRAW_DIST = 80;
const HOP_VY = 6.4;
/** L'enfant trop près : l'animal s'écarte. */
const SHY_DIST = 1.1;
const BATCH_CAPACITY = MAX_ANIMALS * 20;

export class AnimalSystem {
  readonly animals: Animal[] = [];
  private readonly batch: BoxBatch | null;
  private time = 0;

  constructor(
    private readonly world: BlockWorld,
    private readonly kid: AnimalKid,
    scene?: THREE.Object3D,
    atlas?: TextureAtlas,
    private readonly rand: () => number = Math.random,
  ) {
    this.batch = scene && atlas ? new BoxBatch(atlas, BATCH_CAPACITY) : null;
    if (this.batch && scene) scene.add(this.batch.mesh);
  }

  get count(): number {
    return this.animals.length;
  }

  /** Fait apparaître un animal (pieds en x, y, z). false si le monde est plein ou la place prise. */
  spawn(kind: AnimalKind, x: number, y: number, z: number, yaw = this.rand() * Math.PI * 2): boolean {
    if (this.animals.length >= MAX_ANIMALS) return false;
    const info = ANIMALS[kind];
    if (overlapsSolid(this.world, x, y, z, info.radius, info.height)) return false;
    const body = makeBody(info.radius, info.height);
    body.x = x;
    body.y = y;
    body.z = z;
    this.animals.push({
      kind, body, yaw,
      pose: { walk: 0, speed: 0, graze: 0, blink: false },
      dirX: 0, dirZ: 0, want: 0,
      think: 0.5 + this.rand() * 1.5,
      grazing: false,
      blinkTimer: 1 + this.rand() * 3,
      pop: 0,
    });
    return true;
  }

  remove(i: number): Animal | null {
    if (i < 0 || i >= this.animals.length) return null;
    return this.animals.splice(i, 1)[0];
  }

  /** Animal le plus proche touché par le rayon (avant `maxDist`), ou −1. Écrit la distance dans `out`. */
  pick(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, maxDist: number, out?: { t: number }): number {
    let best = -1;
    let bestT = maxDist;
    this.animals.forEach((a, i) => {
      const b = a.body;
      const t = rayBox(o, d, b.x - b.r, b.y, b.z - b.r, b.x + b.r, b.y + b.h, b.z + b.r);
      if (t >= 0 && t < bestT) {
        bestT = t;
        best = i;
      }
    });
    if (out) out.t = bestT;
    return best;
  }

  /** Sauvegarde : [sorte, x, y, z, yaw] (arrondis au centième). */
  serialize(): SavedAnimal[] {
    const r = (v: number): number => Math.round(v * 100) / 100;
    return this.animals.map((a) => [ANIMAL_KINDS.indexOf(a.kind), r(a.body.x), r(a.body.y), r(a.body.z), r(a.yaw)]);
  }

  /** Remplace tous les animaux (chargement, nouveau monde : liste vide). */
  load(list: readonly SavedAnimal[]): void {
    this.animals.length = 0;
    for (const [k, x, y, z, yaw] of list) {
      const kind = ANIMAL_KINDS[k];
      if (!kind) continue;
      if (!this.spawn(kind, x, y, z, yaw)) {
        // Place prise depuis (sauvegarde ancienne…) : on le pose un peu plus haut.
        this.spawn(kind, x, this.freeY(x, y, z, ANIMALS[kind].radius, ANIMALS[kind].height), z, yaw);
      }
      const a = this.animals[this.animals.length - 1];
      if (a) a.pop = 1;
    }
  }

  /**
   * Pose d'un plan dans la boîte : les animaux qui s'y trouvent sont déplacés juste à côté
   * (bord le plus proche), posés sur le sol. Renvoie le nombre d'animaux déplacés.
   */
  clearBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number {
    let n = 0;
    for (const a of this.animals) {
      const b = a.body;
      if (b.x < x0 || b.x > x1 + 1 || b.z < z0 || b.z > z1 + 1 || b.y + b.h < y0 || b.y > y1 + 1) continue;
      const opts: Array<[number, number, number]> = [
        [b.x - x0, x0 - 1 - b.r, b.z], [x1 + 1 - b.x, x1 + 2 + b.r, b.z],
        [b.z - z0, b.x, z0 - 1 - b.r], [z1 + 1 - b.z, b.x, z1 + 2 + b.r],
      ];
      opts.sort((p, q) => p[0] - q[0]);
      const [, nx, nz] = opts[0];
      b.x = nx;
      b.z = nz;
      b.y = this.freeY(nx, Math.max(1, y0), nz, b.r, b.h);
      b.vx = b.vy = b.vz = 0;
      n++;
    }
    return n;
  }

  update(dt: number): void {
    this.time += dt;
    const k = this.kid.state.position;
    const steps = dt > 0.025 ? 2 : 1;
    const h = dt / steps;
    for (const a of this.animals) {
      const b = a.body;
      if (Math.hypot(b.x - k.x, b.z - k.z) > SIM_DIST) continue;
      for (let s = 0; s < steps; s++) this.step(a, h, k);
    }
  }

  private step(a: Animal, h: number, k: { x: number; y: number; z: number }): void {
    const w = this.world;
    const b = a.body;
    const info = ANIMALS[a.kind];
    a.pop = Math.min(1, a.pop + h / 0.35);
    // Coincé dans un bloc (on a construit sur lui) : il remonte.
    if (overlapsSolid(w, b.x, b.y, b.z, b.r, b.h)) {
      b.y = this.freeY(b.x, b.y, b.z, b.r, b.h);
      b.vy = 0;
    }
    a.blinkTimer -= h;
    a.pose.blink = a.blinkTimer < 0.14;
    if (a.blinkTimer <= 0) a.blinkTimer = 2 + this.rand() * 4;

    a.think -= h;
    if (a.think <= 0) {
      const r = this.rand();
      if (r < 0.45) {
        const ang = this.rand() * Math.PI * 2;
        a.dirX = Math.sin(ang);
        a.dirZ = Math.cos(ang);
        a.want = info.speed * (0.7 + this.rand() * 0.5);
        a.grazing = false;
        a.think = 1.5 + this.rand() * 3;
      } else {
        a.want = 0;
        a.grazing = r < 0.8;
        a.think = 1.5 + this.rand() * 3.5;
      }
    }
    // Trop près de l'enfant : il s'écarte tranquillement.
    const kx = b.x - k.x;
    const kz = b.z - k.z;
    const kd = Math.hypot(kx, kz);
    if (kd < SHY_DIST && Math.abs(k.y - b.y) < 1.5) {
      a.dirX = kd > 0.01 ? kx / kd : 1;
      a.dirZ = kd > 0.01 ? kz / kd : 0;
      a.want = info.speed * 1.4;
      a.grazing = false;
      a.think = Math.max(a.think, 0.8);
    }
    let want = a.want;
    if (want > 0 && hazardAhead(w, b, a.dirX, a.dirZ)) {
      // Jamais dans l'eau, la lave ou un trou exprès : demi-tour.
      a.dirX = -a.dirX;
      a.dirZ = -a.dirZ;
      want = 0;
    }
    const wet = !!w.isWater?.(b.x, b.y + 0.3, b.z);
    if (b.onGround && b.hitWall && want > 0) {
      if (canStepUp(w, b, a.dirX, a.dirZ) && !this.fenceAhead(b, a.dirX, a.dirZ)) b.vy = HOP_VY;
      else {
        // Mur, barrière : il se tourne d'un quart de tour.
        const { dirX, dirZ } = a;
        const sgn = this.rand() < 0.5 ? 1 : -1;
        a.dirX = -dirZ * sgn;
        a.dirZ = dirX * sgn;
      }
    }
    const acc = 1 - Math.exp(-h * 6);
    const sp = want * (wet ? 0.6 : 1);
    b.vx += (a.dirX * sp - b.vx) * acc;
    b.vz += (a.dirZ * sp - b.vz) * acc;
    if (wet) {
      // Il flotte : remonte doucement à la surface.
      b.vy = Math.min(1.2, b.vy + 10 * h);
      moveBody(w, b, h, 4);
    } else moveBody(w, b, h, a.kind === 'chicken' && b.vy < -2 ? 4 : undefined);
    const speed = Math.hypot(b.vx, b.vz);
    if (speed > 0.15) a.yaw = turnToward(a.yaw, Math.atan2(b.vx, b.vz), h * 4);
    a.pose.speed = Math.min(1, speed / Math.max(0.1, info.speed));
    a.pose.walk += h * speed * (a.kind === 'chicken' ? 9 : 4.5);
    a.pose.graze += ((a.grazing && b.onGround ? 1 : 0) - a.pose.graze) * Math.min(1, h * 4);
  }

  /** Une barrière, un portillon ou une porte devant : on ne saute jamais par-dessus. */
  private fenceAhead(b: Body, dx: number, dz: number): boolean {
    const ax = b.x + dx * (b.r + 0.3);
    const az = b.z + dz * (b.r + 0.3);
    const fy = Math.floor(b.y + 0.01);
    return isFurniture(this.world.getBlock(ax, fy, az)) || isFurniture(this.world.getBlock(ax, fy - 1, az));
  }

  /** Premier y (≥ y) où le corps ne chevauche rien. */
  private freeY(x: number, y: number, z: number, r: number, hgt: number): number {
    let fy = Math.floor(y);
    while (fy < this.world.sizeY + 2 && overlapsSolid(this.world, x, fy, z, r, hgt)) fy++;
    return fy;
  }

  /** Remplit le lot de pavés (après update, avant le rendu). */
  emit(camera: { position: { x: number; z: number } }): void {
    const bt = this.batch;
    if (!bt) return;
    bt.begin();
    const cp = camera.position;
    const dd = DRAW_DIST * DRAW_DIST;
    for (const a of this.animals) {
      const b = a.body;
      const dx = b.x - cp.x;
      const dz = b.z - cp.z;
      if (dx * dx + dz * dz > dd) continue;
      const s = a.pop < 1 ? 0.3 + 0.7 * easeOutBack(a.pop) : 1;
      bt.push().translate(b.x, b.y, b.z).rotY(a.yaw).scale(s, s, s);
      emitAnimal(bt, a.kind, a.pose);
      bt.pop();
    }
    bt.end(this.time);
  }

  dispose(): void {
    if (!this.batch) return;
    this.batch.mesh.removeFromParent();
    this.batch.mesh.geometry.dispose();
    this.batch.material.dispose();
    this.batch.mesh.dispose();
  }
}

function easeOutBack(t: number): number {
  const c = 1.9;
  return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
}

/** Rayon (origine o, direction d unitaire) contre une boîte : distance d'entrée, ou −1. */
export function rayBox(
  o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number },
  x0: number, y0: number, z0: number, x1: number, y1: number, z1: number,
): number {
  let tmin = 0;
  let tmax = Infinity;
  for (const [oo, dd, lo, hi] of [[o.x, d.x, x0, x1], [o.y, d.y, y0, y1], [o.z, d.z, z0, z1]]) {
    if (Math.abs(dd) < 1e-9) {
      if (oo < lo || oo > hi) return -1;
      continue;
    }
    let ta = (lo - oo) / dd;
    let tb = (hi - oo) / dd;
    if (ta > tb) [ta, tb] = [tb, ta];
    tmin = Math.max(tmin, ta);
    tmax = Math.min(tmax, tb);
    if (tmin > tmax) return -1;
  }
  return tmin;
}
