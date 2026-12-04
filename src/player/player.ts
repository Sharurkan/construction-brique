import type { PerspectiveCamera } from 'three';
import type { CollisionWorld, InputState, PlayerState } from '../core/types';
import { clampPitch } from '../controls/gestures';
import { furnitureDef } from '../engine/furniture';
import { copySeatPose, createSeatPose, findExitSpot, type ExitTests, type SeatPose } from './seat';

/** Durée de la transition de caméra en s'asseyant / se couchant / se relevant (s). */
export const SEAT_TRANSITION = 0.3;
/** Joystick / touches au-delà de ce seuil : on se relève. */
const SEAT_MOVE_THRESHOLD = 0.25;
/** Dimensions et réglages physiques (unités = blocs = mètres). */
export const PLAYER_WIDTH = 0.6;
export const PLAYER_HEIGHT = 1.7;
export const EYE_HEIGHT = 1.6;
export const WALK_SPEED = 4.3;
export const FLY_SPEED = 6;
/** Gravité « douce » (Terre ≈ 9.8 mais les jeux de blocs utilisent ~32 ; on reste entre les deux). */
export const GRAVITY = 18;
export const JUMP_HEIGHT = 1.25;
export const JUMP_VELOCITY = Math.sqrt(2 * GRAVITY * JUMP_HEIGHT);
export const MAX_FALL_SPEED = 30;
export const MAX_DT = 0.05;
/** Durée max d'un sous-pas : à 30 blocs/s, 1/120 s = 0.25 bloc < demi-largeur du joueur. */
export const SUBSTEP = 1 / 120;
export const RESPAWN_Y = -5;

// ---------- Nage (aucune noyade, aucun dégât : on peut toujours remonter et sortir) ----------
/** Vitesse horizontale dans l'eau, en fraction de la marche. */
export const SWIM_SPEED_FACTOR = 0.6;
/** Gravité dans l'eau : on coule doucement. */
export const WATER_GRAVITY = 4;
/** Vitesse de descente max dans l'eau (une chute depuis la cascade est vite amortie). */
export const MAX_SINK_SPEED = 1.5;
/** SAUTER maintenu dans l'eau = nager vers le haut à cette vitesse. */
export const SWIM_UP_SPEED = 3.2;
/**
 * Sortie de l'eau : en avançant contre un bord, près de la surface, petit bond qui fait passer
 * une berge d'un bloc au-dessus de l'eau (≈ 1,5 bloc). Plus bas, on « grimpe » le bord à
 * SWIM_UP_SPEED : on sort ainsi d'un trou profond rempli d'eau sans rien savoir faire d'autre.
 */
export const WATER_EXIT_VELOCITY = JUMP_VELOCITY * 1.1;
// ---------- Échelle ----------
/** Vitesse pour monter / descendre une échelle (avancer ou SAUTER = monter, reculer = descendre). */
export const CLIMB_SPEED = 3;
/**
 * Hauteur (sous les pieds) testée pour « sur l'échelle » : on grimpe jusqu'à avoir les pieds un
 * peu AU-DESSUS du dernier barreau, assez pour avancer ensuite sur le palier.
 */
const CLIMB_PROBE = -0.05;
/** Hauteurs (au-dessus des pieds) testées pour « dans l'eau » : pieds et taille. */
const WATER_FEET = 0.1;
const WATER_WAIST = 0.9;
/** Au-dessus des pieds : plus d'eau à cette hauteur = proche de la surface (bond de sortie). */
const WATER_SURFACE_PROBE = 0.6;

/** Freinage de l'élan externe (`Player.push`), par seconde : au sol / en l'air. */
export const PUSH_GROUND_DRAG = 10;
export const PUSH_AIR_DRAG = 0.6;

const HALF_W = PLAYER_WIDTH / 2;
const EPS = 1e-4;
/** Hauteur max de recherche d'un espace libre pour l'anti-blocage. */
const UNSTUCK_MAX = 512;

export interface Vec3 { x: number; y: number; z: number }
export interface LookRay { origin: Vec3; dir: Vec3 }

/** Entrées du joueur : le contrat + options internes à l'Agent D (descendre en vol). */
export type PlayerInput = InputState & { descend?: boolean };

export interface HorizontalBounds { minX: number; maxX: number; minZ: number; maxZ: number }
export interface VerticalBounds { maxY: number }

/** Vrai si le bloc [x,x+1)×[y,y+1)×[z,z+1) chevauche l'AABB d'un joueur dont les pieds sont en `feet`. */
export function blockIntersectsPlayer(feet: Vec3, x: number, y: number, z: number): boolean {
  return (
    x < feet.x + HALF_W && x + 1 > feet.x - HALF_W &&
    y < feet.y + PLAYER_HEIGHT && y + 1 > feet.y &&
    z < feet.z + HALF_W && z + 1 > feet.z - HALF_W
  );
}

export class Player {
  readonly state: PlayerState;
  readonly velocity: Vec3 = { x: 0, y: 0, z: 0 };
  onGround = false;
  flying = false;
  /** Le corps (pieds ou taille) est dans l'eau : nage (mis à jour à chaque sous-pas). */
  inWater = false;
  /** Sur une échelle (mis à jour à chaque pas de physique). */
  climbing = false;
  /** Les yeux sont sous l'eau (voile bleu à l'écran). Mis à jour à chaque update(). */
  headInWater = false;
  /** Multiplie la vitesse de marche (à cheval : plus vite). Sans effet en vol. */
  speedFactor = 1;
  /** Yeux plus haut que d'habitude (à cheval). */
  eyeLift = 0;
  /** Active l'auto-saut des marches d'un bloc. */
  autoJump = true;
  /**
   * Élan horizontal EXTERNE (poussée d'un monstre, rebond sur la lave), en blocs / s. Il s'ajoute
   * à la marche, est presque conservé en l'air et vite freiné au sol ; au sol, un mur l'annule sur son
   * axe (jamais de poussée « en boucle » contre un mur). Voir `impulse()`.
   */
  readonly push = { x: 0, z: 0 };
  /**
   * Assis / couché sur un meuble (voir sit()), sinon null. Pas de gravité ni de collision tant
   * qu'on est assis ; on se relève en bougeant, en sautant, poussé par un monstre, en passant
   * en vol, ou si le meuble disparaît (update()).
   */
  get seat(): Readonly<SeatPose> | null {
    return this.seated ? this.seatPose : null;
  }
  private seated = false;
  private readonly seatPose = createSeatPose();
  /** Relever demandé (vol, élan externe) : traité au prochain update(), qui a le monde. */
  private standRequested = false;
  /** Élan externe reçu assis : appliqué juste après s'être relevé. */
  private readonly pendingImpulse = { on: false, x: 0, y: 0, z: 0 };
  /** Hauteur des yeux au-dessus des pieds (abaissée assis / couché). */
  private eyeHeight = EYE_HEIGHT;
  /** Transition douce de la caméra (0 → 1) depuis `camFrom`, et du regard vers `lookTo`. */
  private camT = 1;
  private readonly camFrom = { x: 0, y: 0, z: 0 };
  private readonly lookFrom = { yaw: 0, pitch: 0 };
  private readonly lookTo = { yaw: 0, pitch: 0 };
  private turning = false;
  /** SAUTER sert à se relever : ignoré jusqu'à ce qu'on le relâche (pas de saut en plus). */
  private jumpLatch = false;
  /** SAUTER effectif de la frame (lu par step()). */
  private jumpNow = false;
  private readonly exitOut = { x: 0, y: 0, z: 0 };
  private readonly eyeScratch = { x: 0, y: 0, z: 0 };
  private exitWorld: CollisionWorld | null = null;
  private readonly exitTests: ExitTests = {
    fits: (x, y, z) => !!this.exitWorld && !this.collides(this.exitWorld, x, y, z),
    solid: (x, y, z) => !!this.exitWorld && this.solidAt(this.exitWorld, x, y, z),
  };
  private spawn: Vec3;
  private bounds: HorizontalBounds | null = null;
  private maxY = Infinity;

  constructor(spawn: Vec3 = { x: 0, y: 0, z: 0 }, yaw = 0, pitch = 0) {
    this.spawn = { ...spawn };
    this.state = { position: { ...spawn }, yaw, pitch };
  }

  /** Point de réapparition (chute sous y = -5). */
  setSpawn(p: Vec3): void {
    this.spawn = { ...p };
  }

  /** Limites horizontales optionnelles (murs invisibles) : hors de ces limites, tout est solide. */
  setBounds(b: HorizontalBounds | null): void {
    this.bounds = b ? { ...b } : null;
  }

  /**
   * Plafond optionnel : hauteur max des PIEDS (ex. `world.sizeY + 8`), en vol comme au saut.
   * Évite de monter si haut qu'on ne voit plus que le ciel.
   */
  setVerticalBounds(b: VerticalBounds | null): void {
    this.maxY = b ? b.maxY : Infinity;
  }

  /** Téléporte (pieds) et remet la vitesse à zéro. */
  teleport(p: Vec3): void {
    this.state.position.x = p.x;
    this.state.position.y = p.y;
    this.state.position.z = p.z;
    this.velocity.x = this.velocity.y = this.velocity.z = 0;
    this.push.x = this.push.z = 0;
    // Téléporté (nouveau monde, restauration…) : debout, sans transition.
    this.seated = false;
    this.standRequested = false;
    this.pendingImpulse.on = false;
    this.eyeHeight = EYE_HEIGHT;
    this.camT = 1;
    this.turning = false;
  }

  /**
   * S'asseoir / se coucher : le joueur est placé sur le meuble (pose calculée par seatPose),
   * tourné selon le meuble, caméra abaissée avec une transition douce. Quitte le mode vol.
   */
  sit(pose: SeatPose): void {
    this.startTransition();
    this.lookFrom.yaw = this.state.yaw;
    this.lookFrom.pitch = this.state.pitch;
    this.lookTo.yaw = pose.yaw;
    this.lookTo.pitch = clampPitch(pose.pitch);
    this.turning = true;
    copySeatPose(pose, this.seatPose);
    this.seated = true;
    this.standRequested = false;
    this.pendingImpulse.on = false;
    this.flying = false;
    const p = this.state.position;
    p.x = pose.x;
    p.y = pose.y;
    p.z = pose.z;
    this.velocity.x = this.velocity.y = this.velocity.z = 0;
    this.push.x = this.push.z = 0;
    this.onGround = true;
    this.eyeHeight = pose.eye;
  }

  /** Se relève tout de suite à côté du meuble (case libre, sinon au-dessus). Sans effet debout. */
  standUp(world: CollisionWorld): void {
    if (!this.seated) return;
    const gone = !world.isSolid(this.seatPose.cx, this.seatPose.cy, this.seatPose.cz);
    const found = this.exitSpotInto(world, this.exitOut, gone);
    this.startTransition();
    this.turning = false;
    this.seated = false;
    this.standRequested = false;
    this.eyeHeight = EYE_HEIGHT;
    const p = this.state.position;
    if (found) {
      p.x = this.exitOut.x;
      p.y = this.exitOut.y;
      p.z = this.exitOut.z;
    }
    this.velocity.x = this.velocity.y = this.velocity.z = 0;
    this.onGround = false;
    // Lit couché : on se redresse en regardant devant soi.
    if (this.state.pitch > 0.6) this.state.pitch = 0.3;
    const imp = this.pendingImpulse;
    if (imp.on) {
      imp.on = false;
      this.impulse(imp.x, imp.y, imp.z);
    }
  }

  /**
   * Où l'on se relèverait (pieds) si l'on quittait le siège maintenant ; position actuelle si
   * debout. Sert aussi à la sauvegarde (l'état assis n'est pas sauvegardé). Renvoie false si
   * rien n'est libre (out = position actuelle).
   */
  exitSpotInto(world: CollisionWorld, out: Vec3, gone = false): boolean {
    const p = this.state.position;
    out.x = p.x;
    out.y = p.y;
    out.z = p.z;
    if (!this.seated) return true;
    const f = furnitureDef(this.seatPose.id);
    if (!f) return false;
    this.exitWorld = world;
    const ok = findExitSpot(this.exitTests, f, this.seatPose, gone, out);
    this.exitWorld = null;
    return ok;
  }

  /** Point de départ de la transition de caméra : l'œil tel qu'affiché maintenant. */
  private startTransition(): void {
    this.getEyePositionInto(this.camFrom);
    this.camT = 0;
  }

  /**
   * Petit saut imposé de l'extérieur : élan horizontal (vx, vz) et vitesse verticale `vy`
   * (ignorée si ≤ 0). Sans effet en vol. Les collisions restent celles de la marche : on ne
   * traverse jamais un bloc et on ne sort jamais du monde.
   */
  impulse(vx: number, vy: number, vz: number): void {
    if (this.seated) {
      // Assis : on se relève d'abord (prochain update), puis l'élan s'applique normalement.
      const imp = this.pendingImpulse;
      imp.on = true;
      imp.x = vx;
      imp.y = vy;
      imp.z = vz;
      this.standRequested = true;
      return;
    }
    if (this.flying) return;
    this.push.x = vx;
    this.push.z = vz;
    if (vy > 0) {
      this.velocity.y = vy;
      this.onGround = false;
    }
  }

  toggleFly(): boolean {
    // Assis : on se relève d'abord (au prochain update, avant toute physique).
    if (this.seated) this.standRequested = true;
    this.flying = !this.flying;
    this.velocity.y = 0;
    this.onGround = false;
    return this.flying;
  }

  /**
   * Avance la simulation. Lit `input.look` (à remettre à zéro ensuite via `InputManager.consumeLook()`),
   * `input.move`, `input.jump` et `input.descend` (optionnel, mode vol).
   */
  update(dt: number, input: PlayerInput, world: CollisionWorld): void {
    if (!(dt > 0)) dt = 0;
    dt = Math.min(dt, MAX_DT);

    // Transition de caméra (s'asseoir / se relever) ; on peut regarder autour pendant ce temps.
    if (this.camT < 1) this.camT = Math.min(1, this.camT + dt / SEAT_TRANSITION);
    if (this.turning) {
      this.lookTo.yaw = wrapAngle(this.lookTo.yaw + (input.look.yaw || 0));
      this.lookTo.pitch = clampPitch(this.lookTo.pitch + (input.look.pitch || 0));
      const e = smooth(this.camT);
      this.state.yaw = wrapAngle(this.lookFrom.yaw + wrapAngle(this.lookTo.yaw - this.lookFrom.yaw) * e);
      this.state.pitch = this.lookFrom.pitch + (this.lookTo.pitch - this.lookFrom.pitch) * e;
      if (this.camT >= 1) this.turning = false;
    } else {
      this.state.yaw = wrapAngle(this.state.yaw + (input.look.yaw || 0));
      this.state.pitch = clampPitch(this.state.pitch + (input.look.pitch || 0));
    }

    if (!input.jump) this.jumpLatch = false;
    if (this.seated) {
      const s = this.seatPose;
      const moving = Math.abs(input.move.x || 0) > SEAT_MOVE_THRESHOLD || Math.abs(input.move.z || 0) > SEAT_MOVE_THRESHOLD;
      const jump = input.jump && !this.jumpLatch;
      // Meuble cassé (sa case n'est plus solide) : on se relève aussi.
      if (this.standRequested || moving || jump || !world.isSolid(s.cx, s.cy, s.cz)) {
        if (jump) this.jumpLatch = true;
        this.standUp(world);
      } else {
        // Assis : aucune gravité, aucune collision (le joueur est « dans » la case du meuble).
        this.velocity.x = this.velocity.y = this.velocity.z = 0;
        this.onGround = true;
        const p = this.state.position;
        this.headInWater = !!world.isWater?.(p.x, p.y + this.eyeHeight, p.z);
        this.inWater = false;
        return;
      }
    }
    this.jumpNow = input.jump && !this.jumpLatch;

    this.unstuck(world);

    const steps = Math.max(1, Math.ceil(dt / SUBSTEP - 1e-9));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) this.step(h, input, world);

    if (this.state.position.y < RESPAWN_Y) {
      this.teleport(this.spawn);
      this.unstuck(world);
    }
    const p = this.state.position;
    this.headInWater = !!world.isWater?.(p.x, p.y + this.eyeHeight, p.z);
    this.inWater = this.waterAt(world);
  }

  /** Pieds ou taille dans l'eau (au centre du joueur : simple et suffisant). */
  private waterAt(world: CollisionWorld): boolean {
    if (!world.isWater) return false;
    const p = this.state.position;
    return world.isWater(p.x, p.y + WATER_FEET, p.z) || world.isWater(p.x, p.y + WATER_WAIST, p.z);
  }

  /** Vrai si un bloc posé en (x,y,z) chevaucherait le joueur (à refuser). */
  wouldIntersectPlayer(x: number, y: number, z: number): boolean {
    return blockIntersectsPlayer(this.state.position, x, y, z);
  }

  /** Vrai si le joueur tiendrait debout (sans chevaucher de bloc) avec les pieds en (x, y, z). */
  fitsAt(world: CollisionWorld, x: number, y: number, z: number): boolean {
    return !this.collides(world, x, y, z);
  }

  /** Vrai si l'AABB du joueur chevauche un bloc solide. */
  isStuck(world: CollisionWorld): boolean {
    const p = this.state.position;
    return this.collides(world, p.x, p.y, p.z);
  }

  getEyePosition(): Vec3 {
    return this.getEyePositionInto({ x: 0, y: 0, z: 0 });
  }

  /** Comme getEyePosition(), sans allocation. */
  getEyePositionInto(out: Vec3): Vec3 {
    const p = this.state.position;
    const x = p.x;
    const y = p.y + this.eyeHeight + (this.seated ? 0 : this.eyeLift);
    const z = p.z;
    if (this.camT < 1) {
      // Transition douce depuis l'œil d'avant (s'asseoir, se coucher, se relever).
      const e = smooth(this.camT);
      const f = this.camFrom;
      out.x = f.x + (x - f.x) * e;
      out.y = f.y + (y - f.y) * e;
      out.z = f.z + (z - f.z) * e;
      return out;
    }
    out.x = x;
    out.y = y;
    out.z = z;
    return out;
  }

  /** Rayon de visée : origine aux yeux, direction unitaire (yaw 0 = vers -Z, pitch > 0 = vers le haut). */
  getLookRay(): LookRay {
    return this.getLookRayInto({ origin: { x: 0, y: 0, z: 0 }, dir: { x: 0, y: 0, z: 0 } });
  }

  /** Comme getLookRay(), sans allocation : remplit et renvoie `out` (à appeler à chaque frame). */
  getLookRayInto(out: LookRay): LookRay {
    const { yaw, pitch } = this.state;
    const cp = Math.cos(pitch);
    this.getEyePositionInto(out.origin);
    out.dir.x = -Math.sin(yaw) * cp;
    out.dir.y = Math.sin(pitch);
    out.dir.z = -Math.cos(yaw) * cp;
    return out;
  }

  applyToCamera(camera: PerspectiveCamera): void {
    const e = this.getEyePositionInto(this.eyeScratch);
    camera.position.set(e.x, e.y, e.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(this.state.pitch, this.state.yaw, 0);
  }

  // ---------- physique ----------

  private step(h: number, input: PlayerInput, world: CollisionWorld): void {
    const { yaw } = this.state;
    let mx = input.move.x || 0;
    let mz = input.move.z || 0;
    const n = Math.hypot(mx, mz);
    if (n > 1) { mx /= n; mz /= n; }
    // Nage (jamais en vol : on vole au-dessus / à travers l'eau comme dans l'air).
    const wet = !this.flying && (this.inWater = this.waterAt(world));
    const p0 = this.state.position;
    const climbing =
      !this.flying && !wet && !!world.isClimbable &&
      (world.isClimbable(p0.x, p0.y + CLIMB_PROBE, p0.z) || world.isClimbable(p0.x, p0.y + 0.9, p0.z));
    this.climbing = climbing;
    // avant = (-sin yaw, -cos yaw), droite = (cos yaw, -sin yaw)
    const speed = this.flying ? FLY_SPEED : (wet ? WALK_SPEED * SWIM_SPEED_FACTOR : WALK_SPEED) * this.speedFactor;
    this.velocity.x = (Math.cos(yaw) * mx - Math.sin(yaw) * mz) * speed;
    this.velocity.z = (-Math.sin(yaw) * mx - Math.cos(yaw) * mz) * speed;

    if (this.flying) {
      this.velocity.y = ((this.jumpNow ? 1 : 0) - (input.descend ? 1 : 0)) * FLY_SPEED;
    } else if (climbing) {
      // Échelle : jamais de chute. Avancer / SAUTER = monter, reculer = descendre, sinon on reste.
      const up = this.jumpNow || mz > 0.3;
      const down = !up && (input.descend || mz < -0.3);
      this.velocity.y = up ? CLIMB_SPEED : down ? -CLIMB_SPEED : 0;
    } else if (wet) {
      let vy = this.velocity.y;
      if (this.jumpNow) vy += (SWIM_UP_SPEED - vy) * Math.min(1, h * 8); // nager vers le haut
      // Couler doucement : la gravité de l'eau ne dépasse jamais MAX_SINK_SPEED.
      else vy = Math.max(vy - WATER_GRAVITY * h, Math.min(vy, -MAX_SINK_SPEED));
      // Freinage de l'eau : chute amortie, élan vers le haut (saut dans la cascade) absorbé.
      if (vy < -MAX_SINK_SPEED) vy += (-MAX_SINK_SPEED - vy) * Math.min(1, h * 12);
      else if (vy > SWIM_UP_SPEED) vy += (SWIM_UP_SPEED - vy) * Math.min(1, h * 4);
      this.velocity.y = vy;
      this.onGround = false;
    } else {
      if (this.jumpNow && this.onGround) {
        this.velocity.y = JUMP_VELOCITY;
        this.onGround = false;
      }
      this.velocity.y = Math.max(-MAX_FALL_SPEED, this.velocity.y - GRAVITY * h);
    }

    const push = this.push;
    const pushed = push.x !== 0 || push.z !== 0;
    const dx = (this.velocity.x + push.x) * h;
    const dz = (this.velocity.z + push.z) * h;
    const blockedX = this.moveAxis(world, 0, dx);
    const blockedZ = this.moveAxis(world, 2, dz);
    if (pushed) {
      // Mur : au sol, l'élan s'arrête sur cet axe (jamais de poussée en boucle contre un mur).
      // En l'air, il est gardé : un rebond passe ainsi par-dessus une marche d'un bloc.
      if (blockedX && this.onGround) push.x = 0;
      if (blockedZ && this.onGround) push.z = 0;
      // Au sol, freinage fort ; en l'air, presque conservé.
      const k = Math.exp(-h * (this.onGround ? PUSH_GROUND_DRAG : PUSH_AIR_DRAG));
      push.x *= k;
      push.z *= k;
      if (Math.abs(push.x) + Math.abs(push.z) < 0.05) push.x = push.z = 0;
    }

    if (wet && n > 0.3 && (blockedX || blockedZ)) {
      // Auto-sortie : on avance contre un bord en nageant → on grimpe ; près de la surface,
      // petit bond pour passer la berge.
      const p = this.state.position;
      const nearSurface = !world.isWater?.(p.x, p.y + WATER_SURFACE_PROBE, p.z);
      this.velocity.y = Math.max(this.velocity.y, nearSurface ? WATER_EXIT_VELOCITY : SWIM_UP_SPEED);
    } else if (this.autoJump && !this.flying && !wet && this.onGround && n > 0.3 && (blockedX || blockedZ)) {
      // Auto-saut : on avance contre un obstacle d'UN bloc et l'espace au-dessus est libre.
      if (this.canStepUp(world, dx, dz)) {
        this.velocity.y = JUMP_VELOCITY;
        this.onGround = false;
      }
    }

    const vy = this.velocity.y * h;
    const blockedY = this.moveAxis(world, 1, vy);
    if (blockedY) {
      if (vy < 0) this.onGround = true;
      this.velocity.y = 0;
    } else if (vy !== 0) {
      this.onGround = false;
    }
    if (this.state.position.y > this.maxY) {
      // Plafond : on reste dessous (vitesse montante annulée).
      this.state.position.y = this.maxY;
      if (this.velocity.y > 0) this.velocity.y = 0;
    }
    if (!blockedY && vy === 0 && !this.flying) {
      // Vitesse nulle exactement (rare) : vérifier s'il y a un sol sous les pieds.
      const p = this.state.position;
      this.onGround = this.collides(world, p.x, p.y - 0.01, p.z);
    }
  }

  /** Déplace sur un axe (0=x, 1=y, 2=z). Renvoie true si une collision a bloqué le mouvement. */
  private moveAxis(world: CollisionWorld, axis: 0 | 1 | 2, delta: number): boolean {
    if (delta === 0) return false;
    const p = this.state.position;
    const nx = axis === 0 ? p.x + delta : p.x;
    const ny = axis === 1 ? p.y + delta : p.y;
    const nz = axis === 2 ? p.z + delta : p.z;
    const minX = nx - HALF_W, maxX = nx + HALF_W;
    const minY = ny, maxY = ny + PLAYER_HEIGHT;
    const minZ = nz - HALF_W, maxZ = nz + HALF_W;

    let hit = false;
    let limit = delta > 0 ? Infinity : -Infinity;
    for (let x = Math.floor(minX); x < maxX; x++) {
      for (let y = Math.floor(minY); y < maxY; y++) {
        for (let z = Math.floor(minZ); z < maxZ; z++) {
          if (!this.solidAt(world, x, y, z)) continue;
          // Ignore les blocs déjà chevauchés avant le déplacement sur cet axe (évite d'être « aspiré »).
          const c = axis === 0 ? x : axis === 1 ? y : z;
          const cur = axis === 0 ? p.x : axis === 1 ? p.y : p.z;
          const lo = axis === 1 ? 0 : -HALF_W;
          const hi = axis === 1 ? PLAYER_HEIGHT : HALF_W;
          if (delta > 0) {
            if (c < cur + hi - EPS) continue; // déjà en chevauchement (ou derrière)
            hit = true;
            limit = Math.min(limit, c - hi - EPS);
          } else {
            if (c + 1 > cur + lo + EPS) continue;
            hit = true;
            limit = Math.max(limit, c + 1 - lo + EPS);
          }
        }
      }
    }

    if (!hit) {
      if (axis === 0) p.x = nx; else if (axis === 1) p.y = ny; else p.z = nz;
      return false;
    }
    const cur = axis === 0 ? p.x : axis === 1 ? p.y : p.z;
    // On ne recule jamais à cause de la résolution (cas limite flottant).
    const target = delta > 0 ? Math.max(cur, limit) : Math.min(cur, limit);
    if (axis === 0) p.x = target; else if (axis === 1) p.y = target; else p.z = target;
    return true;
  }

  /** L'obstacle devant fait exactement un bloc et l'espace au-dessus (tête comprise) est libre. */
  private canStepUp(world: CollisionWorld, dx: number, dz: number): boolean {
    const p = this.state.position;
    const len = Math.hypot(dx, dz);
    if (len === 0) return false;
    const probe = 0.3; // sonde un peu devant le joueur
    const px = p.x + (dx / len) * probe;
    const pz = p.z + (dz / len) * probe;
    const up = Math.floor(p.y + EPS) + 1 + EPS;
    if (up - p.y > 1.2) return false;
    // Obstacle bien présent au niveau des pieds devant…
    if (!this.collides(world, px, p.y + EPS, pz)) return false;
    // …et libre une marche plus haut, devant comme sur place (place pour la tête).
    return !this.collides(world, p.x, up, p.z) && !this.collides(world, px, up, pz);
  }

  private collides(world: CollisionWorld, fx: number, fy: number, fz: number): boolean {
    const maxX = fx + HALF_W, maxY = fy + PLAYER_HEIGHT, maxZ = fz + HALF_W;
    for (let x = Math.floor(fx - HALF_W); x < maxX; x++) {
      for (let y = Math.floor(fy); y < maxY; y++) {
        for (let z = Math.floor(fz - HALF_W); z < maxZ; z++) {
          if (this.solidAt(world, x, y, z)) return true;
        }
      }
    }
    return false;
  }

  private solidAt(world: CollisionWorld, x: number, y: number, z: number): boolean {
    const b = this.bounds;
    if (b && (x < b.minX || x >= b.maxX || z < b.minZ || z >= b.maxZ)) return true;
    return world.isSolid(x, y, z);
  }

  /** Anti-blocage : si le joueur est DANS un bloc, le remonter au premier espace libre. */
  private unstuck(world: CollisionWorld): void {
    const p = this.state.position;
    if (!this.collides(world, p.x, p.y, p.z)) return;
    const base = Math.floor(p.y);
    for (let k = 1; k <= UNSTUCK_MAX; k++) {
      const y = base + k;
      if (!this.collides(world, p.x, y, p.z)) {
        p.y = y;
        this.velocity.y = 0;
        this.onGround = true;
        return;
      }
    }
    // Rien trouvé (monde plein ?) : retour au point d'apparition.
    this.teleport(this.spawn);
  }
}

/** Courbe douce 0 → 1 (départ et arrivée lents). */
function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function wrapAngle(a: number): number {
  const TWO_PI = Math.PI * 2;
  a %= TWO_PI;
  if (a > Math.PI) a -= TWO_PI;
  else if (a < -Math.PI) a += TWO_PI;
  return a;
}
