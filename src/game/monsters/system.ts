/**
 * Mode monstres : simulation, rendu et épée. Créé SEULEMENT en mode monstres (le mode calme
 * n'instancie rien d'ici), détruit au retour en mode calme.
 *
 * - 6 monstres au plus, des 8 espèces de la démo (A–H) tirées au hasard, qui apparaissent loin
 *   de l'enfant et hors de son champ de vue (jamais dans un bloc), puis réapparaissent après un
 *   « pouf » dans la lave, une chute ou s'ils se sont trop éloignés.
 * - Ils errent, puis marchent vers l'enfant quand il est proche, sautent une marche d'un bloc,
 *   se cognent aux murs, portes fermées et meubles solides (world.isSolid), évitent la lave,
 *   l'eau et les trous, ne cassent JAMAIS rien. Le fantôme flotte pour le décor seulement.
 * - Contact : l'enfant est repoussé d'environ un bloc avec un petit saut et un « boing », le
 *   monstre recule et attend ~2,4 s. Pas de vie, pas de mort, rien de perdu.
 * - Épée en diamant (épée 1) : coup de 0,25 s, portée 2,4 blocs, cône ±60°, monstre projeté
 *   avec des étoiles.
 *
 * Rendu : TOUS les monstres et les étoiles dans un seul InstancedMesh (BoxBatch, 1 appel de
 * dessin), l'épée en main dans un second lot (petite scène dessinée par-dessus, profondeur
 * effacée). Aucune allocation par image : corps, poses et particules sont préalloués.
 * L'IA (choix de direction, sondes de danger) tourne à 15 Hz ; la physique à chaque image.
 */
import * as THREE from 'three';
import { BlockId, type SoundName, type SoundOptions } from '../../core/types';
import type { TextureAtlas } from '../../engine';
import { BoxBatch, FX_NORMAL, FX_UNLIT } from './box-batch';
import { MONSTERS, MONSTER_KINDS, emitMonster, emitSword, makePose, type MonsterKind, type MonsterPose } from './models';
import {
  CONTACT_COOLDOWN,
  PUSH_SPEED,
  PUSH_VY,
  canStepUp,
  choosePushDir,
  findMonsterSpawn,
  hazardAhead,
  inSwordCone,
  makeBody,
  moveBody,
  overlapsSolid,
  monsterInLava,
  turnToward,
  type BlockWorld,
  type Body,
} from './logic';

/** Ce que le système lit et modifie de l'enfant (le Player du jeu le satisfait). */
export interface MonsterKid {
  readonly state: { position: { x: number; y: number; z: number }; yaw: number };
  readonly velocity: { x: number; y: number; z: number };
  readonly onGround: boolean;
  readonly flying: boolean;
  impulse(vx: number, vy: number, vz: number): void;
}

export type PlaySound = (name: SoundName, opts?: SoundOptions) => void;

export interface MonsterSystemOptions {
  /** Appelé quand un monstre repousse l'enfant (le jeu évite alors un 2e son de saut). */
  onKidPushed?: () => void;
  /** Nombre max de monstres en même temps. Défaut 6. */
  max?: number;
  rand?: () => number;
}

export const MAX_MONSTERS = 6;
/** Vitesses (blocs / s) : poursuite (l'enfant marche à 4,3) et promenade. */
const CHASE_SPEED = 0.75;
const WANDER_SPEED = 0.45;
/** L'enfant est « proche » en deçà de cette distance : le monstre marche vers lui. */
const CHASE_RADIUS = 12;
const CONTACT = 0.85;
/** Réapparition après un « pouf » (s). */
const RESPAWN_MIN = 3;
const RESPAWN_MAX = 5;
/** Trop loin trop longtemps : le monstre disparaît et réapparaîtra plus près. */
const FAR_DIST = 50;
const FAR_TIME = 4;
/** Fréquence de l'IA (choix de direction, sondes). */
const AI_INTERVAL = 1 / 15;
const HOP_VY = 6.4;
/** Monstres dessinés jusqu'à cette distance (le brouillard finit à 90). */
const DRAW_DIST = 72;
/** Coup d'épée. */
export const SWING_SECONDS = 0.25;
const PARTICLES = 200;
const BATCH_CAPACITY = 1100;
/** Directions de détour essayées devant un danger (radians). */
const AVOID_ANGLES: readonly number[] = [0.8, -0.8, 1.6, -1.6, 2.4, -2.4];

export interface Monster {
  kind: MonsterKind;
  body: Body;
  /** Orientation du modèle : AVANT = (sin yaw, cos yaw). */
  yaw: number;
  pose: MonsterPose;
  alive: boolean;
  /** Secondes avant l'apparition (si !alive). */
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
  // IA (15 Hz)
  ai: number;
  chase: boolean;
  dirX: number;
  dirZ: number;
  want: number;
  wanderT: number;
  wanderIdle: boolean;
  wanderA: number;
  far: number;
}

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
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

/** Courbe du coup d'épée (0 → 1 rapide → retour en douceur), t ∈ [0, 1] ; −1 = repos. */
export function swingCurve(t: number): number {
  if (t < 0) return 0;
  if (t < 0.4) {
    const u = t / 0.4;
    return 1 - (1 - u) * (1 - u);
  }
  const u = Math.min(1, (t - 0.4) / 0.6);
  return 1 - u * u * (3 - 2 * u);
}

function easeOutBack(t: number): number {
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
}

function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

export class MonsterSystem {
  readonly monsters: Monster[] = [];
  /** Compteurs (débogage, tests navigateur). */
  readonly stats = { pushes: 0, hits: 0, poufs: 0, spawns: 0 };
  private readonly batch: BoxBatch;
  private readonly hand: BoxBatch;
  private readonly handScene = new THREE.Scene();
  private readonly handCamera = new THREE.PerspectiveCamera(50, 1, 0.05, 10);
  private readonly parts: Particle[] = [];
  private nextPart = 0;
  private readonly rand: () => number;
  private readonly spawnOut = { x: 0, y: 0, z: 0 };
  private readonly pushOut = { x: 0, z: 0 };
  private time = 0;
  /** Coup d'épée : −1 au repos, sinon progression 0..1. */
  private swingT = -1;
  private pendingHit = false;
  private walk = 0;
  private kidSpeed = 0;
  private disposed = false;

  constructor(
    private readonly scene: THREE.Scene,
    atlas: TextureAtlas,
    private readonly world: BlockWorld,
    private readonly kid: MonsterKid,
    private readonly play: PlaySound,
    private readonly opts: MonsterSystemOptions = {},
  ) {
    this.rand = opts.rand ?? Math.random;
    this.batch = new BoxBatch(atlas, BATCH_CAPACITY);
    this.batch.mesh.name = 'monstres';
    scene.add(this.batch.mesh);
    this.hand = new BoxBatch(atlas, 32, false);
    this.hand.mesh.name = 'épée-en-main';
    this.handScene.add(this.hand.mesh);
    const max = Math.max(0, Math.min(16, opts.max ?? MAX_MONSTERS));
    for (let i = 0; i < max; i++) {
      this.monsters.push({
        kind: 'A',
        body: makeBody(),
        yaw: 0,
        pose: makePose(0),
        alive: false,
        // Arrivée échelonnée : pas une foule d'un coup au début.
        respawn: 1.5 + i * 1.6,
        cooldown: 0,
        knock: 0,
        hopTimer: 0,
        blinkTimer: 1,
        blinkLeft: 0,
        detour: 0,
        detourTime: 0,
        pop: 0,
        sneeze: 5,
        tOffset: i * 1.37,
        wasGround: true,
        ai: 0,
        chase: false,
        dirX: 0,
        dirZ: 1,
        want: 0,
        wanderT: 0,
        wanderIdle: false,
        wanderA: 0,
        far: 0,
      });
    }
    for (let i = 0; i < PARTICLES; i++) {
      this.parts.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, max: 0, size: 0, tile: 'wool_white', tint: 0xffffff, fx: 0, glow: 1, spin: 0, grav: 0 });
    }
  }

  /** Monstres présents dans le monde. */
  get aliveCount(): number {
    let n = 0;
    for (const m of this.monsters) if (m.alive) n++;
    return n;
  }

  /** Pavés du lot des monstres à la dernière image (≈ 12 triangles chacun, 1 appel de dessin). */
  get paves(): number {
    return this.batch.count;
  }

  /** Coup d'épée (bouton FRAPPER, touche E, clic molette). Ignoré pendant un coup en cours. */
  strike(): boolean {
    if (this.swingT >= 0 && this.swingT < 0.7) return false;
    this.swingT = 0;
    this.pendingHit = true;
    this.play('click', { rate: 1.5, volume: 0.35 });
    return true;
  }

  /** Monde changé (nouveau monde, restauration) : tous repartent et réapparaîtront plus tard, loin. */
  reset(): void {
    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      m.alive = false;
      m.respawn = 1.5 + i * 1.6;
    }
    this.swingT = -1;
    this.pendingHit = false;
    for (const p of this.parts) p.life = p.max;
  }

  /**
   * Un bâtiment vient d'être posé (ou retiré) dans la boîte de cases [x0..x1] × [y0..y1] × [z0..z1]
   * (bornes incluses) : chaque monstre qui la touche fait « pouf » (nuage, aucun dégât) et
   * réapparaîtra un peu plus tard ailleurs, jamais dans un bloc. Renvoie le nombre de monstres.
   */
  clearBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number {
    let n = 0;
    for (const m of this.monsters) {
      if (!m.alive) continue;
      const b = m.body;
      if (b.x + b.r <= x0 || b.x - b.r >= x1 + 1 || b.z + b.r <= z0 || b.z - b.r >= z1 + 1) continue;
      if (b.y + b.h <= y0 || b.y >= y1 + 1) continue;
      this.puff(b.x, b.y + b.h / 2, b.z, 12);
      m.alive = false;
      m.respawn = 1.5 + this.rand() * 1.5;
      this.stats.poufs++;
      n++;
    }
    return n;
  }

  /** Débogage : fait apparaître un monstre (le premier libre, sinon le plus ancien) en (x, y, z). */
  debugSpawn(x: number, y: number, z: number, kind?: MonsterKind): Monster | null {
    const m = this.monsters.find((q) => !q.alive) ?? this.monsters[0];
    if (!m) return null;
    this.place(m, x, y, z, kind);
    return m;
  }

  update(dt: number): void {
    if (this.disposed) return;
    const steps = dt > 0.025 ? 2 : 1;
    const h = dt / steps;
    for (let s = 0; s < steps; s++) this.step(h);
    const v = this.kid.velocity;
    const sp = Math.hypot(v.x, v.z);
    this.kidSpeed = this.kid.onGround ? Math.min(1, sp / 4.3) : 0;
    this.walk += dt * sp * 2.2;
    this.updateParticles(dt);
  }

  /** Remplit les lots de pavés (après update, avant le rendu de la scène). */
  emit(camera: THREE.Camera): void {
    if (this.disposed) return;
    const b = this.batch;
    b.begin();
    const cp = camera.position;
    const dd = DRAW_DIST * DRAW_DIST;
    for (const m of this.monsters) {
      if (!m.alive) continue;
      const mb = m.body;
      const dx = mb.x - cp.x;
      const dz = mb.z - cp.z;
      if (dx * dx + dz * dz > dd) continue;
      const s = m.pop < 1 ? easeOutBack(m.pop) : 1;
      b.push().translate(mb.x, mb.y, mb.z).rotY(m.yaw).scale(s, s, s);
      emitMonster(b, m.kind, m.pose);
      b.pop();
    }
    for (const p of this.parts) {
      if (p.life >= p.max) continue;
      const t = p.life / p.max;
      const s = p.size * (t < 0.15 ? t / 0.15 : 1 - ((t - 0.15) / 0.85) * 0.9);
      b.push().translate(p.x, p.y, p.z).rotY(p.spin * p.life).rotX(p.spin * 0.6 * p.life);
      b.cbox(0, 0, 0, s, s, s, p.tile, p.tint, p.fx, p.glow);
      b.pop();
    }
    b.end(this.time);

    // Épée en main (vue première personne) : repos qui respire, petit balancement de marche, coup.
    const hd = this.hand;
    hd.begin();
    const sw = swingCurve(this.swingT);
    const idle = Math.sin(this.time * 2) * 0.012;
    const bob = this.kidSpeed * Math.abs(Math.sin(this.walk)) * 0.03;
    hd.translate(0.56 - sw * 0.36, -0.5 + idle - bob + sw * 0.3, -1.3)
      .rotY(-0.25 + sw * 0.2)
      .rotX(-0.32 - sw * 0.35)
      .rotZ(0.42 + sw * 0.85)
      .scale(0.4, 0.4, 0.4);
    emitSword(hd, 1);
    hd.end(this.time);
  }

  /** Dessine l'épée par-dessus l'image (après le rendu de la scène). */
  renderHand(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void {
    if (this.disposed) return;
    if (this.handCamera.aspect !== camera.aspect) {
      this.handCamera.aspect = camera.aspect;
      this.handCamera.updateProjectionMatrix();
    }
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.handScene, this.handCamera);
    renderer.autoClear = autoClear;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.scene.remove(this.batch.mesh);
    for (const b of [this.batch, this.hand]) {
      b.mesh.geometry.dispose();
      b.material.dispose();
      b.mesh.dispose();
    }
  }

  // ---------- Simulation ----------

  private step(h: number): void {
    this.time += h;
    if (this.swingT >= 0) {
      this.swingT += h / SWING_SECONDS;
      if (this.pendingHit && this.swingT >= 0.4) {
        this.pendingHit = false;
        this.resolveHit();
      }
      if (this.swingT >= 1) this.swingT = -1;
    }
    for (const m of this.monsters) this.updateMonster(m, h);
    this.separate();
  }

  private spawn(m: Monster): void {
    const k = this.kid.state;
    const kind = MONSTER_KINDS[Math.floor(this.rand() * MONSTER_KINDS.length)] ?? 'A';
    const info = MONSTERS[kind];
    const o = this.spawnOut;
    if (!findMonsterSpawn(this.world, k.position.x, k.position.z, k.yaw, this.rand, o, info.radius, info.height, 12)) {
      m.respawn = 0.5 + this.rand(); // pas de place pour l'instant : on réessaiera
      return;
    }
    this.place(m, o.x, o.y, o.z, kind);
  }

  private place(m: Monster, x: number, y: number, z: number, kind?: MonsterKind): void {
    const k = kind ?? MONSTER_KINDS[Math.floor(this.rand() * MONSTER_KINDS.length)] ?? 'A';
    const info = MONSTERS[k];
    const b = m.body;
    m.kind = k;
    m.pose.color = Math.floor(this.rand() * 3) % 3;
    m.pose.dizzy = 0;
    m.pose.squash = 0;
    b.r = info.radius;
    b.h = info.height;
    b.x = x;
    b.y = y;
    b.z = z;
    b.vx = b.vy = b.vz = 0;
    b.onGround = false;
    m.alive = true;
    m.knock = 0;
    m.cooldown = 1;
    m.pop = 0;
    m.far = 0;
    m.ai = 0;
    m.detourTime = 0;
    m.wanderT = 0;
    m.yaw = this.rand() * Math.PI * 2;
    this.stats.spawns++;
    this.puff(x, y + 0.5, z, 8);
  }

  private updateMonster(m: Monster, h: number): void {
    const p = m.pose;
    p.t = this.time + m.tOffset;
    if (!m.alive) {
      m.respawn -= h;
      if (m.respawn <= 0) this.spawn(m);
      return;
    }
    const w = this.world;
    const b = m.body;
    const info = MONSTERS[m.kind];
    const kp = this.kid.state.position;
    const tx = kp.x - b.x;
    const tz = kp.z - b.z;
    const dist = Math.hypot(tx, tz);
    const dy = kp.y - b.y;

    if (dist > FAR_DIST) {
      m.far += h;
      if (m.far > FAR_TIME) {
        m.alive = false; // disparaît sans bruit, loin des yeux
        m.respawn = 0.5;
        return;
      }
    } else m.far = 0;

    m.pop = Math.min(1, m.pop + h / 0.35);
    m.cooldown -= h;
    m.knock -= h;
    p.dizzy = Math.max(0, p.dizzy - h);
    m.blinkTimer -= h;
    if (m.blinkTimer <= 0) {
      m.blinkLeft = 0.14;
      m.blinkTimer = 2 + this.rand() * 3;
    }
    m.blinkLeft -= h;
    p.blink = m.blinkLeft > 0 || p.dizzy > 0.9;

    // Contact : l'enfant est repoussé, le monstre recule et attend.
    if (m.knock <= 0 && m.cooldown <= 0 && !this.kid.flying && dist < CONTACT + b.r * 0.3 && Math.abs(dy) < 1.2) {
      const ix = dist > 0.01 ? tx / dist : 0;
      const iz = dist > 0.01 ? tz / dist : 1;
      this.pushKid(ix, iz);
      b.vx = -ix * 2.6;
      b.vy = 3.4;
      b.vz = -iz * 2.6;
      b.onGround = false;
      m.knock = 0.6;
      m.cooldown = CONTACT_COOLDOWN;
    }

    m.ai -= h;
    if (m.ai <= 0) {
      m.ai = AI_INTERVAL;
      this.think(m, tx, tz, dist, dy);
    }

    const wet = !!w.isWater?.(b.x, b.y + 0.3, b.z);
    if (m.knock <= 0) {
      const want = m.want * (wet ? 0.6 : 1);
      const dirX = m.dirX;
      const dirZ = m.dirZ;
      if (b.onGround && b.hitWall && want > 0) {
        if (canStepUp(w, b, dirX, dirZ)) b.vy = HOP_VY;
        else if (m.detourTime <= 0) {
          m.detourTime = 1.4;
          m.detour = this.rand() < 0.5 ? 1.3 : -1.3;
        }
      }
      if (info.gait === 'hop' && !wet) {
        // Gloup n'avance qu'en sautant.
        if (b.onGround) {
          b.vx = 0;
          b.vz = 0;
          m.hopTimer -= h;
          if (m.hopTimer <= 0 && want > 0) {
            m.hopTimer = 0.75 + this.rand() * 0.35;
            b.vx = dirX * 1.5;
            b.vy = HOP_VY;
            b.vz = dirZ * 1.5;
            b.onGround = false;
          }
        }
      } else {
        const a = 1 - Math.exp(-h * 6);
        b.vx += (dirX * want - b.vx) * a;
        b.vz += (dirZ * want - b.vz) * a;
      }
      const moving = Math.hypot(b.vx, b.vz) > 0.2;
      const target = want > 0 && moving ? Math.atan2(b.vx, b.vz) : m.chase ? Math.atan2(tx, tz) : m.yaw;
      m.yaw = turnToward(m.yaw, target, h * 5);
    } else if (b.onGround) {
      const f = Math.exp(-h * 5);
      b.vx *= f;
      b.vz *= f;
    } else if (p.dizzy > 0) {
      m.yaw += h * 7; // petite pirouette en vol après un coup
    }
    if (wet) {
      // Dans l'eau (poussé dedans) : il remonte doucement et regagne le bord.
      b.vy += (1.2 - b.vy) * Math.min(1, h * 3);
      moveBody(w, b, h, 3);
    } else {
      moveBody(w, b, h);
    }

    // Lave : « pouf » d'étoiles, réapparition plus tard, loin.
    if (monsterInLava(w, b, m.knock > 0)) {
      const y = b.y + 0.4;
      this.stars(b.x, y, b.z, 30, 3.8);
      this.puff(b.x, y, b.z, 14);
      this.sparks(b.x, y, b.z, 8);
      this.play('splash', { rate: 1.8, volume: 0.5 });
      this.play('select', { rate: 1.4, volume: 0.5 });
      this.stats.poufs++;
      m.alive = false;
      m.respawn = RESPAWN_MIN + this.rand() * (RESPAWN_MAX - RESPAWN_MIN);
      return;
    }
    if (b.y < -2) {
      m.alive = false;
      m.respawn = 1;
      return;
    }

    // Pose (animation).
    const sp = Math.hypot(b.vx, b.vz);
    p.speed = b.onGround ? Math.min(1, sp / CHASE_SPEED) : 0.3;
    p.walk += h * (2 + sp * 9);
    p.vy = b.vy;
    if (b.onGround && !m.wasGround) p.squash = 1;
    m.wasGround = b.onGround;
    p.onGround = b.onGround;
    p.squash *= Math.exp(-h * 9);
    // Regard : les pupilles suivent l'enfant.
    const cy = Math.cos(m.yaw);
    const sy = Math.sin(m.yaw);
    p.lookX = clamp(Math.atan2(tx * cy - tz * sy, tx * sy + tz * cy) * 1.3, -1, 1);
    p.lookY = clamp((kp.y + 1.5 - (b.y + info.head)) / 2, -1, 1);
    // Le dragonnet éternue un petit nuage de temps en temps.
    if (m.kind === 'D') {
      m.sneeze -= h;
      if (m.sneeze <= 0) {
        m.sneeze = 5 + this.rand() * 5;
        for (let i = 0; i < 6; i++) {
          const q = this.part();
          q.x = b.x + sy * 0.6;
          q.y = b.y + 0.72;
          q.z = b.z + cy * 0.6;
          q.vx = sy * (1 + this.rand());
          q.vy = 0.4 + this.rand() * 0.5;
          q.vz = cy * (1 + this.rand());
          q.max = 0.7;
          q.size = 0.12 + this.rand() * 0.08;
          q.tile = 'wool_white';
          q.tint = 0xdddde6;
          q.fx = FX_NORMAL;
          q.glow = 1;
          q.spin = 3;
          q.grav = -1;
        }
      }
    }
  }

  /** IA (15 Hz) : poursuite ou promenade, détour, évitement des dangers. */
  private think(m: Monster, tx: number, tz: number, dist: number, dy: number): void {
    const b = m.body;
    let dx: number;
    let dz: number;
    let want: number;
    m.chase = dist < CHASE_RADIUS && Math.abs(dy) < 5 && !this.kid.flying;
    if (m.chase) {
      dx = dist > 0.01 ? tx / dist : 0;
      dz = dist > 0.01 ? tz / dist : 1;
      want = m.cooldown > 0 || dist < CONTACT * 0.8 ? 0 : CHASE_SPEED;
    } else {
      m.wanderT -= AI_INTERVAL;
      if (m.wanderT <= 0) {
        m.wanderT = 2 + this.rand() * 3;
        m.wanderIdle = this.rand() < 0.3;
        m.wanderA = this.rand() * Math.PI * 2;
      }
      dx = Math.sin(m.wanderA);
      dz = Math.cos(m.wanderA);
      want = m.wanderIdle ? 0 : WANDER_SPEED;
    }
    if (m.detourTime > 0) {
      m.detourTime -= AI_INTERVAL;
      const c = Math.cos(m.detour);
      const s = Math.sin(m.detour);
      const nx = dx * c - dz * s;
      dz = dx * s + dz * c;
      dx = nx;
    }
    if (want > 0 && hazardAhead(this.world, b, dx, dz)) {
      let ok = false;
      for (let i = 0; i < AVOID_ANGLES.length; i++) {
        const c = Math.cos(AVOID_ANGLES[i]);
        const s = Math.sin(AVOID_ANGLES[i]);
        const nx = dx * c - dz * s;
        const nz = dx * s + dz * c;
        if (!hazardAhead(this.world, b, nx, nz)) {
          dx = nx;
          dz = nz;
          ok = true;
          break;
        }
      }
      if (!ok) {
        want = 0;
        m.wanderT = 0; // promenade : nouvelle direction au prochain tour
      }
    }
    m.dirX = dx;
    m.dirZ = dz;
    m.want = want;
  }

  private pushKid(ix: number, iz: number): void {
    const k = this.kid;
    const p = k.state.position;
    const o = this.pushOut;
    if (choosePushDir(this.world, p.x, p.y, p.z, ix, iz, o)) k.impulse(o.x * PUSH_SPEED, PUSH_VY, o.z * PUSH_SPEED);
    else k.impulse(0, PUSH_VY, 0); // tout est bouché : petit saut sur place, jamais contre un mur
    this.stats.pushes++;
    this.play('jump', { rate: 0.75, volume: 0.55 });
    this.play('break', { blockId: BlockId.WoolWhite, rate: 1.4, volume: 0.25 });
    this.opts.onKidPushed?.();
  }

  private resolveHit(): void {
    const k = this.kid.state;
    const kp = k.position;
    const fx = -Math.sin(k.yaw);
    const fz = -Math.cos(k.yaw);
    let n = 0;
    for (const m of this.monsters) {
      if (!m.alive) continue;
      const b = m.body;
      if (!inSwordCone(kp.x, kp.y, kp.z, k.yaw, b.x, b.y, b.z)) continue;
      const dx = b.x - kp.x;
      const dz = b.z - kp.z;
      const d = Math.hypot(dx, dz);
      const nx = d < 0.01 ? fx : dx / d;
      const nz = d < 0.01 ? fz : dz / d;
      b.vx = nx * 7.5;
      b.vy = 5.8;
      b.vz = nz * 7.5;
      b.onGround = false;
      m.knock = 1.1;
      m.cooldown = 2.5;
      m.pose.dizzy = 1.8;
      this.stars(b.x - nx * 0.3, b.y + MONSTERS[m.kind].head, b.z - nz * 0.3, 16, 3.2);
      n++;
    }
    if (n) {
      this.stats.hits += n;
      this.play('break', { blockId: BlockId.WoolWhite, rate: 1.25, volume: 0.6 });
      this.play('select', { rate: 1.2, volume: 0.5 });
    }
  }

  /** Les monstres ne se marchent pas dessus (jamais poussés dans un bloc). */
  private separate(): void {
    const ms = this.monsters;
    const w = this.world;
    for (let i = 0; i < ms.length; i++) {
      const a = ms[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < ms.length; j++) {
        const c = ms[j];
        if (!c.alive) continue;
        const ab = a.body;
        const cb = c.body;
        if (Math.abs(cb.y - ab.y) > 1.5) continue;
        const dx = cb.x - ab.x;
        const dz = cb.z - ab.z;
        const d = Math.hypot(dx, dz);
        const min = ab.r + cb.r + 0.05;
        if (d >= min || d < 1e-4) continue;
        const push = (min - d) * 0.5;
        const nx = (dx / d) * push;
        const nz = (dz / d) * push;
        if (!overlapsSolid(w, ab.x - nx, ab.y, ab.z - nz, ab.r, ab.h)) {
          ab.x -= nx;
          ab.z -= nz;
        }
        if (!overlapsSolid(w, cb.x + nx, cb.y, cb.z + nz, cb.r, cb.h)) {
          cb.x += nx;
          cb.z += nz;
        }
      }
    }
  }

  // ---------- Particules (anneau préalloué) ----------

  private part(): Particle {
    const p = this.parts[this.nextPart];
    this.nextPart = (this.nextPart + 1) % this.parts.length;
    p.life = 0;
    return p;
  }

  private stars(x: number, y: number, z: number, n: number, speed: number): void {
    for (let i = 0; i < n; i++) {
      const a = this.rand() * Math.PI * 2;
      const up = 0.4 + this.rand() * 0.9;
      const s = speed * (0.5 + this.rand() * 0.6);
      const white = i % 4 === 3;
      const p = this.part();
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(a) * s;
      p.vy = up * s;
      p.vz = Math.sin(a) * s;
      p.max = 0.6 + this.rand() * 0.45;
      p.size = white ? 0.09 : 0.13 + this.rand() * 0.05;
      p.tile = white ? 'wool_white' : 'wool_yellow';
      p.tint = 0xffffff;
      p.fx = FX_UNLIT;
      p.glow = white ? 1.1 : 1.2;
      p.spin = (this.rand() - 0.5) * 14;
      p.grav = 7;
    }
  }

  private puff(x: number, y: number, z: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = this.rand() * Math.PI * 2;
      const s = 0.8 + this.rand() * 1.2;
      const p = this.part();
      p.x = x + (this.rand() - 0.5) * 0.4;
      p.y = y + (this.rand() - 0.5) * 0.4;
      p.z = z + (this.rand() - 0.5) * 0.4;
      p.vx = Math.cos(a) * s;
      p.vy = 0.6 + this.rand();
      p.vz = Math.sin(a) * s;
      p.max = 0.5 + this.rand() * 0.4;
      p.size = 0.22 + this.rand() * 0.12;
      p.tile = 'wool_white';
      p.tint = 0xffffff;
      p.fx = FX_NORMAL;
      p.glow = 1.05;
      p.spin = (this.rand() - 0.5) * 4;
      p.grav = -1.5;
    }
  }

  private sparks(x: number, y: number, z: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = this.rand() * Math.PI * 2;
      const s = 0.6 + this.rand() * 1.6;
      const p = this.part();
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(a) * s;
      p.vy = 2 + this.rand() * 2.5;
      p.vz = Math.sin(a) * s;
      p.max = 0.5 + this.rand() * 0.4;
      p.size = 0.08 + this.rand() * 0.06;
      p.tile = i % 2 ? 'wool_orange' : 'wool_yellow';
      p.tint = 0xffffff;
      p.fx = FX_UNLIT;
      p.glow = 1.15;
      p.spin = 8;
      p.grav = 9;
    }
  }

  private updateParticles(dt: number): void {
    for (const p of this.parts) {
      if (p.life >= p.max) continue;
      p.life += dt;
      p.vy -= p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.grav < 0) {
        const f = Math.exp(-dt * 3);
        p.vx *= f;
        p.vy *= f;
        p.vz *= f;
      }
    }
  }
}

