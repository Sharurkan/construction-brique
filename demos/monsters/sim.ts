/**
 * Simulation de la démo (prototype du futur mode monstres) :
 * - corps en boîte AABB contre le VRAI monde (`world.isSolid`) : murs, porte fermée, marche d'un
 *   bloc (saut), muret à contourner ; la lave est de l'air (on tombe dedans) ;
 * - monstres lents qui marchent vers l'enfant, évitent la lave, repoussent l'enfant au contact
 *   (petit recul + son, rien d'autre) puis attendent un peu ;
 * - épée : cône devant l'enfant, le monstre touché est projeté avec des étoiles ;
 * - lave : monstre → « pouf » d'étoiles, réapparition loin 3 s plus tard ; enfant → rebond en
 *   cloche hors de la lave, bras en l'air, aucun dégât.
 */
import * as THREE from 'three';
import type { World } from '../../src/engine';
import { FX_NORMAL, FX_UNLIT, type BoxBatch } from '../../src/game/monsters/box-batch';
import { MONSTERS, emitMonster, makePose, type MonsterKind, type MonsterPose, type SwordVariant } from '../../src/game/monsters/models';
import { dress, emitLookStanding } from '../../src/game/look/look';
import { loadLook } from '../../src/game/look/store';

/** L'enfant porte la tenue choisie dans le jeu (localStorage « cb-look »), relue au chargement. */
const KID_LOOK = dress(loadLook());
import { FLOOR, INSIDE, KID_HOME, LAVA_CELLS, LAVA_CENTER, LAVA_TOP, SPAWNS, isLava } from './scene';
import { play } from './sound';

const GRAVITY = 18;
const MONSTER_SPEED = 0.75; // blocs / s (l'enfant marche à ~4,3)
const CONTACT = 0.85;
const SWORD_RANGE = 2.4;
const SWORD_CONE = (60 * Math.PI) / 180;
export const SWING_SECONDS = 0.25;
const RESPAWN_SECONDS = 3;

interface Body {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  r: number;
  h: number;
  onGround: boolean;
  hitWall: boolean;
}

function makeBody(x: number, y: number, z: number, r: number, h: number): Body {
  return { pos: new THREE.Vector3(x, y, z), vel: new THREE.Vector3(), r, h, onGround: false, hitWall: false };
}

function overlaps(world: World, x: number, y: number, z: number, r: number, h: number): boolean {
  const e = 1e-3;
  for (let ix = Math.floor(x - r + e); ix <= Math.floor(x + r - e); ix++) {
    for (let iy = Math.floor(y); iy <= Math.floor(y + h - e); iy++) {
      for (let iz = Math.floor(z - r + e); iz <= Math.floor(z + r - e); iz++) {
        if (world.isSolid(ix, iy, iz)) return true;
      }
    }
  }
  return false;
}

function moveBody(world: World, b: Body, dt: number): void {
  b.hitWall = false;
  const nx = b.pos.x + b.vel.x * dt;
  if (!overlaps(world, nx, b.pos.y, b.pos.z, b.r, b.h)) b.pos.x = nx;
  else {
    b.hitWall = true;
    b.vel.x = 0;
  }
  const nz = b.pos.z + b.vel.z * dt;
  if (!overlaps(world, b.pos.x, b.pos.y, nz, b.r, b.h)) b.pos.z = nz;
  else {
    b.hitWall = true;
    b.vel.z = 0;
  }
  b.vel.y -= GRAVITY * dt;
  const ny = b.pos.y + b.vel.y * dt;
  if (!overlaps(world, b.pos.x, ny, b.pos.z, b.r, b.h)) {
    b.pos.y = ny;
    b.onGround = false;
  } else {
    if (b.vel.y < 0) {
      b.pos.y = Math.floor(ny) + 1;
      b.onGround = true;
    }
    b.vel.y = 0;
  }
}

/** Peut monter d'un bloc devant (case pleine aux pieds, libre au-dessus) ? */
function canStepUp(world: World, b: Body, dx: number, dz: number): boolean {
  const ax = b.pos.x + dx * (b.r + 0.3);
  const az = b.pos.z + dz * (b.r + 0.3);
  const fy = Math.floor(b.pos.y + 0.01);
  if (!world.isSolid(ax, fy, az)) return false;
  for (let y = fy + 1; y <= fy + Math.ceil(b.h); y++) if (world.isSolid(ax, y, az)) return false;
  return true;
}

export interface Monster {
  kind: MonsterKind;
  body: Body;
  yaw: number;
  pose: MonsterPose;
  alive: boolean;
  respawn: number;
  cooldown: number;
  knock: number;
  hopTimer: number;
  blinkTimer: number;
  blinkLeft: number;
  detour: number;
  detourTime: number;
  pop: number;
  sneeze: number;
  tOffset: number;
  wasGround: boolean;
}

interface Particle {
  p: THREE.Vector3;
  v: THREE.Vector3;
  life: number;
  max: number;
  size: number;
  tile: string;
  tint: number;
  fx: number;
  glow: number;
  spin: number;
  grav: number;
}

export interface Kid {
  body: Body;
  home: { x: number; z: number };
  yaw: number;
  rest: number;
  push: number;
  swingT: number;
  pendingHit: boolean;
  cheer: number;
  walk: number;
  speed: number;
  inLavaFlight: boolean;
}

export class Sim {
  monsters: Monster[] = [];
  readonly particles: Particle[] = [];
  readonly kid: Kid;
  /** Faux en vue « yeux de l'enfant » : le regard est piloté par la caméra. */
  autoFace = true;
  sword: SwordVariant = 1;
  time = 0;
  /** Compteurs pour la légende. */
  pavesPerKind: Partial<Record<MonsterKind, number>> = {};
  hits = 0;
  pushes = 0;
  private lavaBubble = 0;

  constructor(private readonly world: World) {
    this.kid = {
      body: makeBody(KID_HOME.x, FLOOR, KID_HOME.z, 0.3, 1.75),
      home: { ...KID_HOME },
      yaw: Math.PI * 0.75,
      rest: 0,
      push: 0,
      swingT: -1,
      pendingHit: false,
      cheer: 0,
      walk: 0,
      speed: 0,
      inLavaFlight: false,
    };
  }

  setRoster(list: { kind: MonsterKind; color: number }[]): void {
    this.monsters = list.map((r, i) => {
      const info = MONSTERS[r.kind];
      const [sx, sz] = SPAWNS[(i * 3 + 1) % SPAWNS.length];
      const m: Monster = {
        kind: r.kind,
        body: makeBody(sx, this.groundY(sx, sz), sz, info.radius, info.height),
        yaw: 0,
        pose: makePose(r.color),
        alive: true,
        respawn: 0,
        cooldown: 0.5 + i * 0.4,
        knock: 0,
        hopTimer: Math.random() * 0.6,
        blinkTimer: 1 + Math.random() * 3,
        blinkLeft: 0,
        detour: 0,
        detourTime: 0,
        pop: 0,
        sneeze: 3 + Math.random() * 5,
        tOffset: i * 1.37,
        wasGround: true,
      };
      // Départ réparti autour de l'enfant, à mi-distance, pour voir tout de suite les monstres.
      const a = (i / list.length) * Math.PI * 2 + 0.6;
      const px = KID_HOME.x + Math.cos(a) * 7;
      const pz = KID_HOME.z + Math.sin(a) * 7;
      if (!isLava(px, pz) && !this.world.isSolid(px, FLOOR, pz)) {
        m.body.pos.set(px, this.groundY(px, pz), pz);
      }
      return m;
    });
  }

  private groundY(x: number, z: number): number {
    for (let y = 14; y > 0; y--) if (this.world.isSolid(x, y - 1, z)) return y;
    return FLOOR;
  }

  // ---------- Actions ----------

  /** Coup d'épée. Renvoie le nombre de monstres touchés (résolu à 40 % du geste). */
  strike(): void {
    if (this.kid.swingT >= 0 && this.kid.swingT < 0.7) return;
    this.kid.swingT = 0;
    this.kid.pendingHit = true;
    play('click', 1.5, 0.35);
  }

  private resolveHit(): void {
    const k = this.kid;
    const fx = Math.sin(k.yaw);
    const fz = Math.cos(k.yaw);
    let n = 0;
    for (const m of this.monsters) {
      if (!m.alive) continue;
      const dx = m.body.pos.x - k.body.pos.x;
      const dz = m.body.pos.z - k.body.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > SWORD_RANGE || Math.abs(m.body.pos.y - k.body.pos.y) > 1.6) continue;
      const cos = d < 0.01 ? 1 : (dx * fx + dz * fz) / d;
      if (Math.acos(Math.max(-1, Math.min(1, cos))) > SWORD_CONE) continue;
      const nx = d < 0.01 ? fx : dx / d;
      const nz = d < 0.01 ? fz : dz / d;
      m.body.vel.set(nx * 7.5, 5.8, nz * 7.5);
      m.body.onGround = false;
      m.knock = 1.1;
      m.cooldown = 2.5;
      m.pose.dizzy = 1.8;
      const at = m.body.pos.clone().add(new THREE.Vector3(-nx * 0.3, MONSTERS[m.kind].head, -nz * 0.3));
      this.stars(at, 16, 3.2);
      n++;
    }
    if (n) {
      this.hits += n;
      play('break_soft', 1.25, 0.6);
      play('select', 1.2, 0.5);
    }
  }

  /** Lance le monstre vivant le plus proche dans la mare (trajectoire en cloche). */
  pushIntoLava(): boolean {
    let best: Monster | null = null;
    let bestD = Infinity;
    for (const m of this.monsters) {
      if (!m.alive) continue;
      const d = Math.hypot(m.body.pos.x - LAVA_CENTER.x, m.body.pos.z - LAVA_CENTER.z);
      if (d < bestD) {
        bestD = d;
        best = m;
      }
    }
    if (!best) return false;
    const [cx, cz] = LAVA_CELLS[Math.floor(Math.random() * LAVA_CELLS.length)];
    this.launch(best.body, cx + 0.5, LAVA_TOP - 0.3, cz + 0.5, 1.1, 3.2);
    best.knock = 3;
    best.pose.dizzy = 1;
    this.stars(best.body.pos.clone().setY(best.body.pos.y + 0.6), 8, 2);
    play('jump', 0.8, 0.5);
    return true;
  }

  /** L'enfant saute dans la lave… et rebondit tout seul. */
  kidIntoLava(): void {
    const k = this.kid;
    const [cx, cz] = LAVA_CELLS[1];
    this.launch(k.body, cx + 0.5, LAVA_TOP - 0.3, cz + 0.5, 0.9, 2.4);
    k.push = 2;
    k.cheer = 0;
    k.inLavaFlight = true;
    play('jump', 1, 0.5);
  }

  /** Vitesse initiale pour atteindre (tx, ty, tz) en `T` s, en passant au moins `apex` plus haut. */
  private launch(b: Body, tx: number, ty: number, tz: number, T: number, apex: number): void {
    const vy0 = (ty - b.pos.y + 0.5 * GRAVITY * T * T) / T;
    const vyMin = Math.sqrt(2 * GRAVITY * apex);
    const vy = Math.max(vy0, vyMin);
    // Si la cloche est plus haute que prévu, on recalcule la durée de vol jusqu'à ty.
    const disc = vy * vy + 2 * GRAVITY * (b.pos.y - ty);
    const t = (vy + Math.sqrt(Math.max(0, disc))) / GRAVITY;
    b.vel.set((tx - b.pos.x) / t, vy, (tz - b.pos.z) / t);
    b.pos.y += 0.05;
    b.onGround = false;
  }

  hideInHouse(hide: boolean): void {
    const k = this.kid;
    k.home = hide ? { ...INSIDE } : { ...KID_HOME };
    k.body.pos.set(k.home.x, FLOOR, k.home.z);
    k.body.vel.set(0, 0, 0);
    this.puff(k.body.pos.clone().setY(FLOOR + 0.8), 10);
    play('select', 0.9, 0.5);
  }

  // ---------- Particules ----------

  stars(at: THREE.Vector3, n: number, speed: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = 0.4 + Math.random() * 0.9;
      const s = speed * (0.5 + Math.random() * 0.6);
      const white = i % 4 === 3;
      this.particles.push({
        p: at.clone(),
        v: new THREE.Vector3(Math.cos(a) * s, up * s, Math.sin(a) * s),
        life: 0, max: 0.6 + Math.random() * 0.45,
        size: white ? 0.09 : 0.13 + Math.random() * 0.05,
        tile: white ? 'wool_white' : 'wool_yellow', tint: 0xffffff, fx: FX_UNLIT, glow: white ? 1.1 : 1.2,
        spin: (Math.random() - 0.5) * 14, grav: 7,
      });
    }
  }

  puff(at: THREE.Vector3, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 0.8 + Math.random() * 1.2;
      this.particles.push({
        p: at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4)),
        v: new THREE.Vector3(Math.cos(a) * s, 0.6 + Math.random(), Math.sin(a) * s),
        life: 0, max: 0.5 + Math.random() * 0.4, size: 0.22 + Math.random() * 0.12,
        tile: 'wool_white', tint: 0xffffff, fx: FX_NORMAL, glow: 1.05, spin: (Math.random() - 0.5) * 4, grav: -1.5,
      });
    }
  }

  private sparks(at: THREE.Vector3, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 0.6 + Math.random() * 1.6;
      this.particles.push({
        p: at.clone(),
        v: new THREE.Vector3(Math.cos(a) * s, 2 + Math.random() * 2.5, Math.sin(a) * s),
        life: 0, max: 0.5 + Math.random() * 0.4, size: 0.08 + Math.random() * 0.06,
        tile: i % 2 ? 'wool_orange' : 'wool_yellow', tint: 0xffffff, fx: FX_UNLIT, glow: 1.15, spin: 8, grav: 9,
      });
    }
  }

  // ---------- Mise à jour ----------

  update(dt: number): void {
    const steps = dt > 0.025 ? 2 : 1;
    for (let s = 0; s < steps; s++) this.step(dt / steps);
  }

  private step(dt: number): void {
    this.time += dt;
    this.updateKid(dt);
    for (const m of this.monsters) this.updateMonster(m, dt);
    this.separate();
    // Bulles de lave (petits éclats orange de temps en temps).
    this.lavaBubble -= dt;
    if (this.lavaBubble <= 0) {
      this.lavaBubble = 0.35 + Math.random() * 0.6;
      const [x, z] = LAVA_CELLS[Math.floor(Math.random() * LAVA_CELLS.length)];
      this.particles.push({
        p: new THREE.Vector3(x + 0.2 + Math.random() * 0.6, LAVA_TOP, z + 0.2 + Math.random() * 0.6),
        v: new THREE.Vector3(0, 1.2 + Math.random(), 0), life: 0, max: 0.45, size: 0.1,
        tile: 'lava', tint: 0xffffff, fx: FX_UNLIT, glow: 1.3, spin: 3, grav: 5,
      });
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.max) {
        this.particles.splice(i, 1);
        continue;
      }
      p.v.y -= p.grav * dt;
      p.p.addScaledVector(p.v, dt);
      if (p.grav < 0) p.v.multiplyScalar(Math.exp(-dt * 3));
    }
  }

  private updateKid(dt: number): void {
    const k = this.kid;
    const b = k.body;
    if (k.swingT >= 0) {
      k.swingT += dt / SWING_SECONDS;
      if (k.pendingHit && k.swingT >= 0.4) {
        k.pendingHit = false;
        this.resolveHit();
      }
      if (k.swingT >= 1) k.swingT = -1;
    }
    k.push -= dt;
    k.cheer = Math.max(0, k.cheer - dt * (b.onGround ? 1.5 : 0));
    // Lave : rebond en cloche vers la terre ferme, bras en l'air.
    if (isLava(b.pos.x, b.pos.z) && b.pos.y < LAVA_TOP + 0.05) {
      let dx = k.home.x - LAVA_CENTER.x;
      let dz = k.home.z - LAVA_CENTER.z;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      b.pos.y = LAVA_TOP + 0.06;
      b.vel.set(dx * 3.7, 8, dz * 3.7);
      b.onGround = false;
      k.push = 1.2;
      k.cheer = 1;
      k.inLavaFlight = true;
      this.sparks(b.pos.clone(), 14);
      play('jump', 1.35, 0.6);
      play('splash', 1.6, 0.35);
    }
    if (b.onGround && k.push <= 0) {
      // Retour tranquille à sa place après un petit moment.
      const dx = k.home.x - b.pos.x;
      const dz = k.home.z - b.pos.z;
      const d = Math.hypot(dx, dz);
      k.rest -= dt;
      let vx = 0;
      let vz = 0;
      if (d > 0.2 && k.rest <= 0) {
        vx = (dx / d) * 1.6;
        vz = (dz / d) * 1.6;
        if (b.hitWall && canStepUp(this.world, b, dx / d, dz / d)) b.vel.y = 6.4;
      }
      const a = 1 - Math.exp(-dt * 10);
      b.vel.x += (vx - b.vel.x) * a;
      b.vel.z += (vz - b.vel.z) * a;
    } else if (b.onGround) {
      const f = Math.exp(-dt * 7);
      b.vel.x *= f;
      b.vel.z *= f;
    }
    moveBody(this.world, b, dt);
    if (b.onGround) k.inLavaFlight = false;
    const sp = Math.hypot(b.vel.x, b.vel.z);
    k.speed = b.onGround ? Math.min(1, sp / 1.6) : 0;
    k.walk += dt * sp * 6;
    if (this.autoFace) {
      // Se tourne vers le monstre le plus proche (sinon garde son regard).
      let best: Monster | null = null;
      let bestD = 9;
      for (const m of this.monsters) {
        if (!m.alive) continue;
        const d = m.body.pos.distanceTo(b.pos);
        if (d < bestD) {
          bestD = d;
          best = m;
        }
      }
      if (best) {
        const target = Math.atan2(best.body.pos.x - b.pos.x, best.body.pos.z - b.pos.z);
        k.yaw = turn(k.yaw, target, dt * 4);
      }
    }
  }

  private updateMonster(m: Monster, dt: number): void {
    const info = MONSTERS[m.kind];
    const b = m.body;
    const p = m.pose;
    p.t = this.time + m.tOffset;
    if (!m.alive) {
      m.respawn -= dt;
      if (m.respawn <= 0) this.respawn(m);
      return;
    }
    m.pop = Math.min(1, m.pop + dt / 0.35);
    m.cooldown -= dt;
    m.knock -= dt;
    p.dizzy = Math.max(0, p.dizzy - dt);
    // Clignement des yeux.
    m.blinkTimer -= dt;
    if (m.blinkTimer <= 0) {
      m.blinkLeft = 0.14;
      m.blinkTimer = 2 + Math.random() * 3;
    }
    m.blinkLeft -= dt;
    p.blink = m.blinkLeft > 0 || p.dizzy > 0.9;

    const kid = this.kid.body;
    const tx = kid.pos.x - b.pos.x;
    const tz = kid.pos.z - b.pos.z;
    const dist = Math.hypot(tx, tz);
    let dirX = dist > 0.01 ? tx / dist : 0;
    let dirZ = dist > 0.01 ? tz / dist : 1;

    // Contact : l'enfant est repoussé (petit recul + son), le monstre rebondit en arrière.
    if (m.knock <= 0 && m.cooldown <= 0 && dist < CONTACT + info.radius * 0.3 && Math.abs(kid.pos.y - b.pos.y) < 1.2 && !this.kid.inLavaFlight) {
      this.pushKid(dirX, dirZ);
      b.vel.set(-dirX * 2.6, 3.4, -dirZ * 2.6);
      b.onGround = false;
      m.knock = 0.6;
      m.cooldown = 2.4;
    }

    let wantSpeed = 0;
    if (m.knock <= 0) {
      if (m.detourTime > 0) {
        m.detourTime -= dt;
        const c = Math.cos(m.detour);
        const s = Math.sin(m.detour);
        [dirX, dirZ] = [dirX * c - dirZ * s, dirX * s + dirZ * c];
      }
      // Éviter la lave : sonder devant, sinon tourner.
      if (isLava(b.pos.x + dirX * 0.9, b.pos.z + dirZ * 0.9)) {
        for (const a of [0.8, -0.8, 1.6, -1.6, 2.4, -2.4]) {
          const c = Math.cos(a);
          const s = Math.sin(a);
          const nx = dirX * c - dirZ * s;
          const nz = dirX * s + dirZ * c;
          if (!isLava(b.pos.x + nx * 0.9, b.pos.z + nz * 0.9)) {
            dirX = nx;
            dirZ = nz;
            break;
          }
        }
      }
      wantSpeed = m.cooldown > 0 || dist < CONTACT * 0.8 ? 0 : MONSTER_SPEED;
      if (b.onGround && b.hitWall) {
        if (canStepUp(this.world, b, dirX, dirZ)) b.vel.y = 6.4;
        else if (m.detourTime <= 0) {
          m.detourTime = 1.4;
          m.detour = Math.random() < 0.5 ? 1.3 : -1.3;
        }
      }
      if (info.gait === 'hop') {
        // Le slime n'avance qu'en sautant.
        if (b.onGround) {
          b.vel.x = 0;
          b.vel.z = 0;
          m.hopTimer -= dt;
          if (m.hopTimer <= 0 && wantSpeed > 0) {
            m.hopTimer = 0.75 + Math.random() * 0.35;
            b.vel.set(dirX * 1.5, 6.4, dirZ * 1.5);
            b.onGround = false;
          }
        }
      } else {
        const a = 1 - Math.exp(-dt * 6);
        b.vel.x += (dirX * wantSpeed - b.vel.x) * a;
        b.vel.z += (dirZ * wantSpeed - b.vel.z) * a;
      }
      const look = Math.atan2(tx, tz);
      const moveYaw = Math.hypot(b.vel.x, b.vel.z) > 0.2 ? Math.atan2(b.vel.x, b.vel.z) : look;
      m.yaw = turn(m.yaw, wantSpeed > 0 ? moveYaw : look, dt * 5);
    } else if (b.onGround) {
      const f = Math.exp(-dt * 5);
      b.vel.x *= f;
      b.vel.z *= f;
    } else {
      m.yaw += dt * (p.dizzy > 0 ? 7 : 0); // petite pirouette en vol après un coup
    }
    moveBody(this.world, b, dt);

    // Lave : « pouf » d'étoiles, réapparition plus loin dans 3 s.
    if (isLava(b.pos.x, b.pos.z) && b.pos.y < LAVA_TOP + 0.02) {
      const at = b.pos.clone().setY(LAVA_TOP + 0.4);
      this.stars(at, 30, 3.8);
      this.puff(at, 14);
      this.sparks(at, 8);
      play('splash', 1.8, 0.5);
      play('select', 1.4, 0.5);
      m.alive = false;
      m.respawn = RESPAWN_SECONDS;
      return;
    }
    if (b.pos.y < -2) this.respawn(m);

    // Pose (animation).
    const sp = Math.hypot(b.vel.x, b.vel.z);
    p.speed = b.onGround ? Math.min(1, sp / MONSTER_SPEED) : 0.3;
    p.walk += dt * (2 + sp * 9);
    p.vy = b.vel.y;
    if (b.onGround && !m.wasGround) p.squash = 1;
    m.wasGround = b.onGround;
    p.onGround = b.onGround;
    p.squash *= Math.exp(-dt * 9);
    // Regard : les pupilles suivent l'enfant.
    const lx = tx * Math.cos(m.yaw) - tz * Math.sin(m.yaw);
    const lz = tx * Math.sin(m.yaw) + tz * Math.cos(m.yaw);
    p.lookX = clamp(Math.atan2(lx, lz) * 1.3, -1, 1);
    p.lookY = clamp((kid.pos.y + 1.5 - (b.pos.y + info.head)) / 2, -1, 1);
    // Le dragonnet éternue un petit nuage de temps en temps.
    if (m.kind === 'D') {
      m.sneeze -= dt;
      if (m.sneeze <= 0) {
        m.sneeze = 5 + Math.random() * 5;
        const fx = Math.sin(m.yaw);
        const fz = Math.cos(m.yaw);
        const at = b.pos.clone().add(new THREE.Vector3(fx * 0.6, 0.72, fz * 0.6));
        for (let i = 0; i < 6; i++) {
          this.particles.push({
            p: at.clone(), v: new THREE.Vector3(fx * (1 + Math.random()), 0.4 + Math.random() * 0.5, fz * (1 + Math.random())),
            life: 0, max: 0.7, size: 0.12 + Math.random() * 0.08, tile: 'wool_white', tint: 0xdddde6, fx: FX_NORMAL, glow: 1,
            spin: 3, grav: -1,
          });
        }
      }
    }
  }

  private pushKid(dx: number, dz: number): void {
    const k = this.kid;
    k.body.vel.set(dx * 3.4, 3.4, dz * 3.4);
    k.body.onGround = false;
    k.push = 0.45;
    k.rest = 1.3;
    this.pushes++;
    play('jump', 0.75, 0.55);
    play('break_soft', 1.4, 0.25);
  }

  private separate(): void {
    const ms = this.monsters;
    for (let i = 0; i < ms.length; i++) {
      for (let j = i + 1; j < ms.length; j++) {
        const a = ms[i];
        const c = ms[j];
        if (!a.alive || !c.alive) continue;
        const dx = c.body.pos.x - a.body.pos.x;
        const dz = c.body.pos.z - a.body.pos.z;
        const d = Math.hypot(dx, dz);
        const min = a.body.r + c.body.r + 0.05;
        if (d < min && d > 1e-4) {
          const push = (min - d) * 0.5;
          const nx = (dx / d) * push;
          const nz = (dz / d) * push;
          if (!overlaps(this.world, a.body.pos.x - nx, a.body.pos.y, a.body.pos.z - nz, a.body.r, a.body.h)) {
            a.body.pos.x -= nx;
            a.body.pos.z -= nz;
          }
          if (!overlaps(this.world, c.body.pos.x + nx, c.body.pos.y, c.body.pos.z + nz, c.body.r, c.body.h)) {
            c.body.pos.x += nx;
            c.body.pos.z += nz;
          }
        }
      }
    }
  }

  private respawn(m: Monster): void {
    const kid = this.kid.body.pos;
    // Sur un sol sec, loin de l'enfant ; on prend au hasard parmi les 3 plus lointains.
    const cands = SPAWNS
      .filter(([x, z]) => !isLava(x, z))
      .map(([x, z]) => ({ x, z, d: Math.hypot(x - kid.x, z - kid.z) }))
      .sort((a, b) => b.d - a.d)
      .slice(0, 3);
    const c = cands[Math.floor(Math.random() * cands.length)];
    m.body.pos.set(c.x, this.groundY(c.x, c.z), c.z);
    m.body.vel.set(0, 0, 0);
    m.alive = true;
    m.knock = 0;
    m.cooldown = 1;
    m.pop = 0;
    m.pose.dizzy = 0;
    this.puff(m.body.pos.clone().setY(m.body.pos.y + 0.5), 8);
  }

  // ---------- Rendu ----------

  emit(b: BoxBatch, showKid: boolean): void {
    for (const m of this.monsters) {
      if (!m.alive) continue;
      const before = b.count;
      const s = m.pop < 1 ? easeOutBack(m.pop) : 1;
      b.push().translate(m.body.pos.x, m.body.pos.y, m.body.pos.z).rotY(m.yaw).scale(s, s, s);
      emitMonster(b, m.kind, m.pose);
      b.pop();
      if (m.pose.dizzy <= 0) this.pavesPerKind[m.kind] = Math.max(this.pavesPerKind[m.kind] ?? 0, b.count - before);
    }
    const k = this.kid;
    if (showKid) {
      b.push().translate(k.body.pos.x, k.body.pos.y, k.body.pos.z).rotY(k.yaw);
      emitLookStanding(b, KID_LOOK, { walk: k.walk, speed: k.speed, swing: swingCurve(k.swingT), cheer: k.cheer, sword: this.sword }, performance.now() / 1000);
      b.pop();
    }
    for (const p of this.particles) {
      const t = p.life / p.max;
      const s = p.size * (t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85 * 0.9);
      b.push().translate(p.p.x, p.p.y, p.p.z).rotY(p.spin * p.life).rotX(p.spin * 0.6 * p.life);
      b.cbox(0, 0, 0, s, s, s, p.tile, p.tint, p.fx, p.glow);
      b.pop();
    }
  }
}

export function swingCurve(t: number): number {
  if (t < 0) return 0;
  if (t < 0.4) {
    const u = t / 0.4;
    return 1 - (1 - u) * (1 - u);
  }
  const u = (t - 0.4) / 0.6;
  return 1 - u * u * (3 - 2 * u);
}

function easeOutBack(t: number): number {
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
}

function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

function turn(from: number, to: number, maxStep: number): number {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return from + Math.max(-maxStep, Math.min(maxStep, d));
}
