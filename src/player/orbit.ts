/**
 * Vue 3e personne quand on est assis ou couché : logique pure, sans Three ni DOM.
 *
 * - `kidSeatPose` : pose du personnage selon le meuble (hauteur d'assise, couché ou non).
 * - `orbitTarget` / `orbitDefaults` : point visé (l'enfant) et angle de départ (3/4 de face).
 * - `orbitOffsetInto` : direction de la caméra autour de l'enfant (yaw libre, pitch borné).
 * - `freeOrbitDistance` : anti-murs, distance libre entre l'enfant et la caméra (pas à pas sur la
 *   grille, aucune allocation) : jamais de caméra dans un bloc.
 *
 * Conventions : yaw du joueur (0 = regard vers −Z). Le yaw de l'orbite est celui du REGARD de la
 * caméra ; `pitch` > 0 = caméra au-dessus de l'enfant (elle regarde vers le bas).
 */
import type { FurnitureDef } from '../engine/furniture';

/** Distance de la caméra à l'enfant (blocs). */
export const ORBIT_DISTANCE = 3.5;
/** Rapprochement maximal par un mur (sauf si même ce point est dans un bloc). */
export const ORBIT_MIN_DISTANCE = 0.6;
/** Pitch de l'orbite : de presque à l'horizontale à presque à la verticale. */
export const ORBIT_PITCH_MIN = 0.05;
export const ORBIT_PITCH_MAX = 1.35;
/** Angle de départ : assis, 3/4 de face un peu au-dessus ; couché, plus en hauteur. */
export const ORBIT_SIT_PITCH = 0.32;
export const ORBIT_LIE_PITCH = 0.95;
const ORBIT_SIT_SIDE = 0.45;
const ORBIT_LIE_SIDE = 0.55;
/** Demi-taille du « cube » gardé libre autour de la caméra (plan proche, pas de bord de bloc collé). */
export const ORBIT_CAMERA_RADIUS = 0.2;
/** Pas de la marche le long du rayon enfant → caméra. */
const ORBIT_STEP = 0.1;

/** Dessus de l'assise (au-dessus du bas de la case) : hanches de l'enfant assis. */
export const KID_SEAT_HEIGHT: Readonly<Record<'chair' | 'sofa' | 'stool', number>> = {
  chair: 0.6,
  sofa: 0.56,
  stool: 0.54,
};
/** Couché : hauteur du centre de la tête (posée sur l'oreiller) au-dessus du bas de la case. */
export const KID_LIE_HEAD_HEIGHT = 0.74;

export interface KidSeatPose {
  lying: boolean;
  /** Assis : hauteur des hanches (dessus de l'assise). Couché : hauteur du centre de la tête. */
  height: number;
}

/** Pose du personnage sur ce meuble, ou null si ce n'est pas un siège. */
export function kidSeatPose(f: FurnitureDef | undefined): KidSeatPose | null {
  if (!f) return null;
  switch (f.kind) {
    case 'chair':
    case 'sofa':
    case 'stool':
      return { lying: false, height: KID_SEAT_HEIGHT[f.kind] };
    case 'bed':
      return { lying: true, height: KID_LIE_HEAD_HEIGHT };
    default:
      return null;
  }
}

export interface V3 { x: number; y: number; z: number }
export interface OrbitAngles { yaw: number; pitch: number }
/** Ce que la vue 3e personne lit du siège (sous-ensemble de SeatPose). */
export interface OrbitSeat { x: number; y: number; z: number; yaw: number; lying: boolean }

/** Hauteur du point visé au-dessus des pieds : assis, la poitrine ; couché, le ventre. */
const TARGET_SIT_Y = 1.05;
const TARGET_LIE_Y = 0.75;
/** Couché : le point visé est au milieu du corps (vers les pieds). */
const TARGET_LIE_FORWARD = 0.55;

/** Point que la caméra regarde (l'enfant). */
export function orbitTarget(seat: OrbitSeat, out: V3): V3 {
  out.x = seat.x;
  out.y = seat.y + (seat.lying ? TARGET_LIE_Y : TARGET_SIT_Y);
  out.z = seat.z;
  if (seat.lying) {
    // Avant du joueur (= vers les pieds) : (−sin yaw, −cos yaw).
    out.x -= Math.sin(seat.yaw) * TARGET_LIE_FORWARD;
    out.z -= Math.cos(seat.yaw) * TARGET_LIE_FORWARD;
  }
  return out;
}

/**
 * Angle de départ : la caméra est DEVANT l'enfant (elle regarde vers lui, donc yaw du siège + π),
 * décalée sur le côté (3/4 de face : on voit le visage), un peu au-dessus ; couché, plus haut et
 * côté pieds.
 */
export function orbitDefaults(seat: OrbitSeat, out: OrbitAngles): OrbitAngles {
  out.yaw = wrap(seat.yaw + Math.PI + (seat.lying ? ORBIT_LIE_SIDE : ORBIT_SIT_SIDE));
  out.pitch = seat.lying ? ORBIT_LIE_PITCH : ORBIT_SIT_PITCH;
  return out;
}

export function clampOrbitPitch(p: number): number {
  return p < ORBIT_PITCH_MIN ? ORBIT_PITCH_MIN : p > ORBIT_PITCH_MAX ? ORBIT_PITCH_MAX : p;
}

/**
 * Glisser pour tourner (même sens que regarder autour en 1re personne : la vue suit le doigt).
 * `look.pitch` > 0 = regarder vers le haut = caméra qui descend.
 */
export function applyOrbitLook(o: OrbitAngles, dYaw: number, dPitch: number): OrbitAngles {
  o.yaw = wrap(o.yaw + (dYaw || 0));
  o.pitch = clampOrbitPitch(o.pitch - (dPitch || 0));
  return o;
}

/** Direction unitaire enfant → caméra pour cet angle. */
export function orbitOffsetInto(yaw: number, pitch: number, out: V3): V3 {
  const cp = Math.cos(pitch);
  out.x = Math.sin(yaw) * cp;
  out.y = Math.sin(pitch);
  out.z = Math.cos(yaw) * cp;
  return out;
}

/** Position de la caméra : cible + direction × distance. */
export function orbitPositionInto(target: V3, yaw: number, pitch: number, dist: number, out: V3): V3 {
  orbitOffsetInto(yaw, pitch, out);
  out.x = target.x + out.x * dist;
  out.y = target.y + out.y * dist;
  out.z = target.z + out.z * dist;
  return out;
}

/** Case (coordonnées entières) solide pour la caméra ? */
export type CellBlocked = (x: number, y: number, z: number) => boolean;

/** Le petit cube (demi-taille r) autour de (x, y, z) touche-t-il une case solide ? */
export function boxBlocked(blocked: CellBlocked, x: number, y: number, z: number, r: number): boolean {
  const x0 = Math.floor(x - r), x1 = Math.floor(x + r);
  const y0 = Math.floor(y - r), y1 = Math.floor(y + r);
  const z0 = Math.floor(z - r), z1 = Math.floor(z + r);
  for (let cx = x0; cx <= x1; cx++) {
    for (let cy = y0; cy <= y1; cy++) {
      for (let cz = z0; cz <= z1; cz++) if (blocked(cx, cy, cz)) return true;
    }
  }
  return false;
}

/**
 * Anti-murs : plus grande distance (≤ maxDist) à laquelle la caméra peut se tenir le long de
 * l'orbite sans qu'un bloc soit entre elle et l'enfant ni contre elle. Marche pas à pas depuis
 * l'enfant ; le premier point gêné arrête la marche. Résultat ≥ ORBIT_MIN_DISTANCE si ce point
 * est lui-même hors des blocs, sinon la dernière distance libre (jamais dans un bloc ; 0 = sur
 * la cible, qui est hors des blocs).
 */
export function freeOrbitDistance(
  blocked: CellBlocked, target: V3, yaw: number, pitch: number, maxDist: number,
  r = ORBIT_CAMERA_RADIUS,
): number {
  const cp = Math.cos(pitch);
  const dx = Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = Math.cos(yaw) * cp;
  let free = 0;
  for (let t = ORBIT_STEP; t <= maxDist + 1e-9; t += ORBIT_STEP) {
    // Près de l'enfant, le cube grandit progressivement (sa tête peut frôler un mur).
    const rr = Math.min(r, t * 0.5);
    if (boxBlocked(blocked, target.x + dx * t, target.y + dy * t, target.z + dz * t, rr)) break;
    free = t;
  }
  if (free >= maxDist - 1e-9) return maxDist;
  if (free < ORBIT_MIN_DISTANCE) {
    // Coin très étroit : on garde la distance minimale si ce point (seul) est libre… et que
    // rien ne le sépare de l'enfant (marche au centre, sans marge).
    for (let t = 0; t <= ORBIT_MIN_DISTANCE + 1e-9; t += ORBIT_STEP) {
      const x = target.x + dx * t, y = target.y + dy * t, z = target.z + dz * t;
      if (blocked(Math.floor(x), Math.floor(y), Math.floor(z))) return free;
    }
    return ORBIT_MIN_DISTANCE;
  }
  return free;
}

/**
 * Lissage de la distance : un mur qui arrive rapproche la caméra TOUT DE SUITE (jamais à travers
 * un bloc) ; quand il s'éloigne, elle recule doucement.
 */
export function smoothOrbitDistance(current: number, free: number, dt: number): number {
  if (free <= current) return free;
  return current + (free - current) * Math.min(1, dt * 5);
}

function wrap(a: number): number {
  const TWO_PI = Math.PI * 2;
  a %= TWO_PI;
  if (a > Math.PI) a -= TWO_PI;
  else if (a < -Math.PI) a += TWO_PI;
  return a + 0; // jamais −0
}
