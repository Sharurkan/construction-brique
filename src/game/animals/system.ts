/**
 * Animaux de la ferme (les deux modes de jeu) : apparition au POSER, promenade tranquille,
 * broutage, pouf au CASSER. Un lot de pavés pour tous (1 appel de dessin). Les animaux ne
 * montent jamais sur une barrière, un portillon ou une porte : un enclos les garde.
 *
 * La simulation est découplée du rendu : `update` (logique, testée sous Node avec un faux lot)
 * puis `emit` (pavés).
 */
import * as THREE from 'three';
import { BlockId } from '../../core/types';
import type { TextureAtlas } from '../../engine/atlas';
import { isFurniture } from '../../engine/furniture';
import { BoxBatch } from '../monsters/box-batch';
import { canStepUp, hazardAhead, makeBody, moveBody, overlapsSolid, turnToward, type BlockWorld, type Body } from '../monsters/logic';
import { ANIMALS, ANIMAL_KINDS, MAX_ANIMALS, WILD_KINDS, isPet, type AnimalKind, type FarmKind, type SavedAnimal } from './kinds';
import { emitAnimal, type AnimalPose } from './models';

export interface AnimalKid {
  readonly state: { position: { x: number; y: number; z: number }; yaw?: number };
  /** En vol : les animaux de compagnie attendent au sol. */
  readonly flying?: boolean;
  /** Vitesse de l'enfant (pattes du cheval monté). */
  readonly velocity?: { x: number; z: number };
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
  /** Nourri : suit l'enfant pendant ces secondes. */
  follow: number;
  /** Nourri : prêt à avoir un petit pendant ces secondes (avec un autre animal nourri). */
  love: number;
  /** Attente avant un nouveau petit (s). */
  cooldown: number;
  /** Âge (s) : un petit grandit jusqu'à GROW_SECONDS (adulte). */
  age: number;
  /** Animal sauvage (lapin, oiseau) : jamais sauvegardé, s'enfuit, disparaît au loin. */
  wild: boolean;
  /** Animal de compagnie loin de l'enfant depuis ces secondes (il le rejoint ensuite). */
  lost: number;
  /** Animal de compagnie : sa place à côté de l'enfant (0 : à gauche, 1 : à droite…). */
  slot: number;
}

/** Durée pendant laquelle un animal nourri suit l'enfant (s). */
export const FOLLOW_SECONDS = 12;
/** Durée pendant laquelle un animal nourri cherche un compagnon (s). */
export const LOVE_SECONDS = 30;
/** Attente des parents avant un nouveau petit (s). */
export const BREED_COOLDOWN = 60;
/** Un petit devient adulte en (s). */
export const GROW_SECONDS = 240;
/** Taille d'un petit à la naissance (fraction de l'adulte). */
const BABY_SCALE = 0.5;
/** Deux animaux nourris à moins de cette distance ont un petit. */
const BREED_DIST = 5;

/** Au-delà de cette distance de l'enfant, un animal est figé (rien ne tourne). */
const SIM_DIST = 64;
/** Pas dessinés au-delà (le brouillard finit à 90). */
const DRAW_DIST = 80;
const HOP_VY = 6.4;
/** L'enfant trop près : l'animal s'écarte. */
const SHY_DIST = 1.1;
const BATCH_CAPACITY = MAX_ANIMALS * 20;
/** Animal de compagnie : s'arrête à cette distance de l'enfant. */
const PET_STOP = 0.6;
/** Vitesse max d'un animal de compagnie qui rattrape l'enfant (blocs / s). */
const PET_MAX_SPEED = 6.5;
/** Plus loin que ça (ou loin depuis PET_LOST_SECONDS) : il rejoint l'enfant d'un bond. */
const PET_FAR = 20;
const PET_LOST_DIST = 6;
const PET_LOST_SECONDS = 6;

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

  /** Animaux de la ferme (sans les sauvages). */
  get count(): number {
    let n = 0;
    for (const a of this.animals) if (!a.wild) n++;
    return n;
  }

  /** Lapins et oiseaux sauvages autour de l'enfant (false : aucun, ex. tests). */
  wildEnabled = true;
  private wildTimer = 2;

  /** Fait apparaître un animal (pieds en x, y, z). false si le monde est plein ou la place prise. */
  spawn(kind: AnimalKind, x: number, y: number, z: number, yaw = this.rand() * Math.PI * 2, age = GROW_SECONDS): boolean {
    if (this.count >= MAX_ANIMALS) return false;
    const info = ANIMALS[kind];
    const k0 = age >= GROW_SECONDS ? 1 : BABY_SCALE + (1 - BABY_SCALE) * (age / GROW_SECONDS);
    if (overlapsSolid(this.world, x, y, z, info.radius * k0, info.height * k0)) return false;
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
      follow: 0,
      love: 0,
      cooldown: 0,
      age,
      wild: false,
      lost: 0,
      slot: 0,
    });
    this.applyScale(this.animals[this.animals.length - 1]);
    return true;
  }

  /** Nourrir (POSER sur l'animal) : il suit l'enfant et cherche un compagnon. */
  feed(i: number): Animal | null {
    const a = this.animals[i];
    if (!a || a.wild) return a ?? null;
    a.follow = FOLLOW_SECONDS;
    if (a.age >= GROW_SECONDS && a.cooldown <= 0) a.love = LOVE_SECONDS;
    a.want = 0;
    a.grazing = false;
    return a;
  }

  isBaby(a: Animal): boolean {
    return a.age < GROW_SECONDS;
  }

  /** Échelle d'un animal (petit : 0,5 → 1 en grandissant). */
  scaleOf(a: Animal): number {
    return a.age >= GROW_SECONDS ? 1 : BABY_SCALE + (1 - BABY_SCALE) * (a.age / GROW_SECONDS);
  }

  private applyScale(a: Animal): void {
    const info = ANIMALS[a.kind];
    const k = this.scaleOf(a);
    a.body.r = info.radius * k;
    a.body.h = info.height * k;
  }

  /** Cheval monté par l'enfant (il suit la position de l'enfant), sinon null. */
  riding: Animal | null = null;

  /** Un cheval adulte : on peut monter dessus. */
  canRide(a: Animal): boolean {
    return a.kind === 'horse' && !a.wild && a.age >= GROW_SECONDS;
  }

  /** Monte sur l'animal i (cheval adulte). Renvoie le cheval, ou null. */
  mount(i: number): Animal | null {
    const a = this.animals[i];
    if (!a || !this.canRide(a)) return null;
    this.riding = a;
    a.follow = a.love = 0;
    a.grazing = false;
    a.want = 0;
    return a;
  }

  /** Descend du cheval : il reste là où il est (et s'écarte tranquillement). */
  dismount(): Animal | null {
    const a = this.riding;
    this.riding = null;
    if (a) {
      a.body.vx = a.body.vy = a.body.vz = 0;
      a.think = 1.5;
    }
    return a;
  }

  /** Appelé à chaque naissance (sons, cœurs…). */
  onBirth?: (baby: Animal) => void;

  remove(i: number): Animal | null {
    if (i < 0 || i >= this.animals.length) return null;
    const a = this.animals.splice(i, 1)[0];
    if (a === this.riding) this.riding = null;
    return a;
  }

  /** Animal le plus proche touché par le rayon (avant `maxDist`), ou −1. Écrit la distance dans `out`. */
  pick(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, maxDist: number, out?: { t: number }): number {
    let best = -1;
    let bestT = maxDist;
    this.animals.forEach((a, i) => {
      if (a === this.riding) return; // on est assis dessus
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

  /** Sauvegarde : [sorte, x, y, z, yaw] (+ âge pour un petit), arrondis au centième. Sauvages exclus. */
  serialize(): SavedAnimal[] {
    const r = (v: number): number => Math.round(v * 100) / 100;
    return this.animals
      .filter((a) => !a.wild)
      .map((a): SavedAnimal => {
        const base: SavedAnimal = [ANIMAL_KINDS.indexOf(a.kind as FarmKind), r(a.body.x), r(a.body.y), r(a.body.z), r(a.yaw)];
        return a.age < GROW_SECONDS ? ([...base, Math.round(a.age)] as unknown as SavedAnimal) : base;
      });
  }

  /** Remplace tous les animaux (chargement, nouveau monde : liste vide). */
  load(list: readonly SavedAnimal[]): void {
    this.animals.length = 0;
    this.riding = null;
    this.wildTimer = 2;
    for (const entry of list) {
      const [k, x, y, z, yaw] = entry;
      const age = entry.length > 5 ? Math.max(0, (entry as unknown as number[])[5]) : GROW_SECONDS;
      const kind = ANIMAL_KINDS[k];
      if (!kind) continue;
      if (!this.spawn(kind, x, y, z, yaw, age)) {
        // Place prise depuis (sauvegarde ancienne…) : on le pose un peu plus haut.
        this.spawn(kind, x, this.freeY(x, y, z, ANIMALS[kind].radius, ANIMALS[kind].height), z, yaw, age);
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
    let petSlot = 0;
    for (const a of this.animals) {
      if (isPet(a.kind) && !a.wild) a.slot = petSlot++;
      const b = a.body;
      if (a === this.riding) {
        this.carry(a, dt, k);
        continue;
      }
      if (isPet(a.kind) && !a.wild) this.petCatchUp(a, dt, k);
      if (Math.hypot(b.x - k.x, b.z - k.z) > SIM_DIST) continue;
      a.follow = Math.max(0, a.follow - dt);
      a.love = Math.max(0, a.love - dt);
      a.cooldown = Math.max(0, a.cooldown - dt);
      if (a.age < GROW_SECONDS) {
        a.age = Math.min(GROW_SECONDS, a.age + dt);
        this.applyScale(a);
      }
      for (let s = 0; s < steps; s++) this.step(a, h, k);
    }
    this.breed();
    if (this.wildEnabled) this.updateWild(dt, k);
  }

  /** Cheval monté : sous l'enfant, tourné comme lui, pattes au rythme de sa vitesse. */
  private carry(a: Animal, dt: number, k: { x: number; y: number; z: number }): void {
    const b = a.body;
    b.x = k.x;
    b.y = k.y;
    b.z = k.z;
    b.vx = b.vy = b.vz = 0;
    a.yaw = (this.kid.state.yaw ?? 0) + Math.PI;
    const v = this.kid.velocity;
    const speed = v ? Math.hypot(v.x, v.z) : 0;
    a.pose.speed = Math.min(1, speed / 4);
    a.pose.walk += dt * speed * 2.2;
    a.pose.graze = 0;
    a.pop = 1;
    a.blinkTimer -= dt;
    a.pose.blink = a.blinkTimer < 0.14;
    if (a.blinkTimer <= 0) a.blinkTimer = 2 + this.rand() * 4;
  }

  /**
   * Animal de compagnie trop loin (téléportation, cheval, enfant qui court, porte fermée…) :
   * il réapparaît à côté de l'enfant. Jamais pendant le vol (il attend au sol).
   */
  private petCatchUp(a: Animal, dt: number, k: { x: number; y: number; z: number }): void {
    if (this.kid.flying) return;
    const b = a.body;
    const d = Math.hypot(b.x - k.x, b.z - k.z);
    a.lost = d > PET_LOST_DIST || Math.abs(b.y - k.y) > 3 ? a.lost + dt : 0;
    if (d <= PET_FAR && a.lost < PET_LOST_SECONDS) return;
    // Une case libre autour de l'enfant, sur un sol (pas plus de 2 blocs sous ses pieds).
    const yaw = this.kid.state.yaw ?? 0;
    for (let t = 0; t < 8; t++) {
      const ang = yaw + Math.PI + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * (Math.PI / 4);
      const x = k.x - Math.sin(ang) * 1.6;
      const z = k.z - Math.cos(ang) * 1.6;
      if (x < 1 || z < 1 || x > this.world.sizeX - 1 || z > this.world.sizeZ - 1) continue;
      let y = this.freeY(x, k.y, z, b.r, b.h);
      if (y - k.y > 1.01) continue;
      while (y > k.y - 2 && y > 1 && !overlapsSolid(this.world, x, y - 1, z, b.r, 1)) y--;
      if (!overlapsSolid(this.world, x, y - 1, z, b.r, 1)) continue; // vide en dessous
      if (this.world.isWater?.(x, y + 0.3, z)) continue;
      b.x = x;
      b.y = y;
      b.z = z;
      b.vx = b.vy = b.vz = 0;
      a.lost = 0;
      a.pop = 0;
      return;
    }
  }

  /** Sauvages : quelques-uns autour de l'enfant (18 à 34 blocs), disparus au-delà de 56. */
  private updateWild(dt: number, k: { x: number; y: number; z: number }): void {
    for (let i = this.animals.length - 1; i >= 0; i--) {
      const a = this.animals[i];
      if (!a.wild) continue;
      const far = Math.hypot(a.body.x - k.x, a.body.z - k.z) > 56;
      // Oiseau envolé : il disparaît une fois haut dans le ciel.
      if (far || a.body.y > this.world.sizeY + 4) this.animals.splice(i, 1);
    }
    this.wildTimer -= dt;
    if (this.wildTimer > 0) return;
    this.wildTimer = 4;
    let wild = 0;
    for (const a of this.animals) if (a.wild) wild++;
    if (wild >= 4) return;
    const ang = this.rand() * Math.PI * 2;
    const d = 18 + this.rand() * 16;
    const x = Math.floor(k.x + Math.sin(ang) * d) + 0.5;
    const z = Math.floor(k.z + Math.cos(ang) * d) + 0.5;
    if (x < 1 || z < 1 || x > this.world.sizeX - 1 || z > this.world.sizeZ - 1) return;
    let y = this.world.sizeY - 1;
    while (y > 0 && this.world.getBlock(x, y, z) === 0) y--;
    if (this.world.getBlock(x, y, z) !== BlockId.Grass) return; // seulement sur l'herbe, à l'air libre
    const kind = WILD_KINDS[Math.floor(this.rand() * WILD_KINDS.length)];
    if (this.spawnRaw(kind, x, y + 1, z)) {
      const a = this.animals[this.animals.length - 1];
      a.wild = true;
    }
  }

  private spawnRaw(kind: AnimalKind, x: number, y: number, z: number): boolean {
    const info = ANIMALS[kind];
    if (overlapsSolid(this.world, x, y, z, info.radius, info.height)) return false;
    const body = makeBody(info.radius, info.height);
    body.x = x;
    body.y = y;
    body.z = z;
    this.animals.push({
      kind, body, yaw: this.rand() * Math.PI * 2,
      pose: { walk: 0, speed: 0, graze: 0, blink: false },
      dirX: 0, dirZ: 0, want: 0, think: 1, grazing: false, blinkTimer: 2, pop: 0,
      follow: 0, love: 0, cooldown: 0, age: GROW_SECONDS, wild: false, lost: 0, slot: 0,
    });
    return true;
  }

  /** Deux animaux de la même sorte, nourris, côte à côte : un petit naît entre eux. */
  private breed(): void {
    const n = this.animals.length;
    for (let i = 0; i < n; i++) {
      const a = this.animals[i];
      if (a.love <= 0) continue;
      for (let j = i + 1; j < n; j++) {
        const c = this.animals[j];
        if (c.love <= 0 || c.kind !== a.kind) continue;
        if (Math.hypot(a.body.x - c.body.x, a.body.z - c.body.z) > BREED_DIST || Math.abs(a.body.y - c.body.y) > 1) continue;
        a.love = c.love = 0;
        a.cooldown = c.cooldown = BREED_COOLDOWN;
        const x = (a.body.x + c.body.x) / 2;
        const z = (a.body.z + c.body.z) / 2;
        const y = Math.max(a.body.y, c.body.y);
        if (this.spawn(a.kind, x, this.freeY(x, y, z, a.body.r * BABY_SCALE, a.body.h * BABY_SCALE), z, a.yaw, 0)) {
          this.onBirth?.(this.animals[this.animals.length - 1]);
        }
        return; // un seul petit par image
      }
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
    // Animal de compagnie : il suit toujours l'enfant, et s'assoit à côté de lui.
    const pet = isPet(a.kind) && !a.wild && !this.kid.flying;
    if (pet) {
      // Sa place : à côté de l'enfant, un peu devant (on le voit au bord de l'écran, jamais au
      // milieu), à gauche puis à droite ; les suivants un peu plus loin.
      const kyaw = this.kid.state.yaw ?? 0;
      const side = (a.slot % 2 ? 1 : -1) * (1.4 + Math.floor(a.slot / 2) * 0.9);
      const back = -1.6 + Math.floor(a.slot / 2) * 0.6;
      const tx = k.x + Math.cos(kyaw) * side + Math.sin(kyaw) * back;
      const tz = k.z - Math.sin(kyaw) * side + Math.cos(kyaw) * back;
      const fx = tx - b.x;
      const fz = tz - b.z;
      const fd = Math.hypot(fx, fz);
      if (fd > PET_STOP) {
        a.dirX = fx / fd;
        a.dirZ = fz / fd;
        a.want = Math.min(PET_MAX_SPEED, info.speed * 1.8 + (fd - PET_STOP) * 1.5);
        a.grazing = false;
      } else if (a.want > 0) {
        a.want = 0;
        a.grazing = true; // assis
      }
      a.think = Math.max(a.think, 0.5);
    } else if (a.follow > 0) {
      // Nourri : il suit l'enfant (s'arrête à côté de lui).
      const fx = k.x - b.x;
      const fz = k.z - b.z;
      const fd = Math.hypot(fx, fz);
      a.grazing = false;
      if (fd > 1.4 + info.radius * 2.4) {
        a.dirX = fx / fd;
        a.dirZ = fz / fd;
        a.want = info.speed * 1.8;
      } else a.want = 0;
      a.think = Math.max(a.think, 0.5);
    }
    // Sauvage : le lapin détale, l'oiseau s'envole quand l'enfant approche.
    if (a.wild) {
      const ex = b.x - k.x;
      const ez = b.z - k.z;
      const ed = Math.hypot(ex, ez);
      const scared = ed < (a.kind === 'bird' ? 6 : 5);
      if (a.kind === 'bird' && (scared || a.follow < 0)) {
        a.follow = -1; // envolé pour de bon
        a.yaw = turnToward(a.yaw, Math.atan2(ex, ez), h * 6);
        b.vx = Math.sin(a.yaw) * 4;
        b.vz = Math.cos(a.yaw) * 4;
        b.vy = 2.5;
        b.x += b.vx * h;
        b.y += b.vy * h;
        b.z += b.vz * h;
        a.pose.speed = 1;
        a.pose.walk += h * 6;
        return;
      }
      if (scared) {
        a.dirX = ed > 0.01 ? ex / ed : 1;
        a.dirZ = ed > 0.01 ? ez / ed : 0;
        a.want = 3.2;
        a.grazing = false;
        a.think = 1;
      }
    }
    // Trop près de l'enfant : il s'écarte tranquillement.
    const kx = b.x - k.x;
    const kz = b.z - k.z;
    const kd = Math.hypot(kx, kz);
    if (kd < SHY_DIST && Math.abs(k.y - b.y) < 1.5 && a.follow <= 0 && !pet) {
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
    // Lapin : avance par petits bonds.
    if (a.kind === 'rabbit' && want > 0 && b.onGround && !wet) b.vy = 4.2;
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
    // Animal de compagnie assis : il regarde dans la même direction que l'enfant.
    else if (pet) a.yaw = turnToward(a.yaw, (this.kid.state.yaw ?? 0) + Math.PI, h * 3);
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
      const s = (a.pop < 1 ? 0.3 + 0.7 * easeOutBack(a.pop) : 1) * this.scaleOf(a);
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
