/**
 * S'asseoir (chaises, canapés, tabouret) et se coucher (lits) : logique pure, sans Three ni DOM.
 *
 * - `seatKind` : quels meubles sont « asseyables » / « couchables ».
 * - `seatPose` : où placer le joueur (centre de l'assise, case oreiller pour le lit), son
 *   orientation (dos au dossier : il regarde l'AVANT du meuble) et la hauteur des yeux.
 * - `findExitSpot` : où se relever : une case libre à côté du meuble (jamais dans un bloc) ;
 *   sinon au-dessus.
 */
import { furnitureCells, partOffset, rotateXZ, type FurnitureDef } from '../engine/furniture';

export type SeatKind = 'sit' | 'lie';

/** 'sit' (chaise, canapé, tabouret), 'lie' (lit), ou null (pas un siège). */
export function seatKind(f: FurnitureDef | undefined): SeatKind | null {
  if (!f) return null;
  switch (f.kind) {
    case 'chair':
    case 'sofa':
    case 'stool':
      return 'sit';
    case 'bed':
      return 'lie';
    default:
      return null;
  }
}

/** Hauteur des yeux (au-dessus du bas de la case) : assis selon le siège, couché sur le lit. */
export const SEAT_EYE: Readonly<Record<'chair' | 'sofa' | 'stool' | 'bed', number>> = {
  chair: 1.22,
  sofa: 1.16,
  stool: 1.14,
  // Couché : la tête sur l'oreiller (dans la case du lit : voir le raycast dans game.ts).
  bed: 0.78,
};
/** Couché : on regarde vers le haut (le plafond), un peu vers les pieds. */
export const LIE_PITCH = 1.2;
/**
 * Décalage de l'assise vers l'avant local (+Z) depuis le centre de la case : on s'assoit au
 * bord du canapé, pas dans le dossier ; couché, la tête est vers la tête de lit (−Z).
 */
const SEAT_FORWARD: Readonly<Record<'chair' | 'sofa' | 'stool' | 'bed', number>> = {
  chair: 0.04,
  sofa: 0.1,
  stool: 0,
  bed: -0.12,
};

export interface SeatPose {
  /** Pieds du joueur : centre de l'assise, y = bas de la case du meuble. */
  x: number;
  y: number;
  z: number;
  /** Hauteur des yeux au-dessus de `y`. */
  eye: number;
  yaw: number;
  pitch: number;
  lying: boolean;
  /** Meuble (id, case maître, orientation) et case occupée par le joueur. */
  id: number;
  mx: number;
  my: number;
  mz: number;
  rot: number;
  cx: number;
  cy: number;
  cz: number;
}

export function createSeatPose(): SeatPose {
  return { x: 0, y: 0, z: 0, eye: 0, yaw: 0, pitch: 0, lying: false, id: 0, mx: 0, my: 0, mz: 0, rot: 0, cx: 0, cy: 0, cz: 0 };
}

export function copySeatPose(from: SeatPose, to: SeatPose): SeatPose {
  to.x = from.x; to.y = from.y; to.z = from.z;
  to.eye = from.eye; to.yaw = from.yaw; to.pitch = from.pitch; to.lying = from.lying;
  to.id = from.id; to.mx = from.mx; to.my = from.my; to.mz = from.mz; to.rot = from.rot;
  to.cx = from.cx; to.cy = from.cy; to.cz = from.cz;
  return to;
}

/**
 * Regard (yaw, convention du joueur : 0 = vers −Z) de quelqu'un qui regarde l'AVANT d'un meuble
 * d'orientation `rot` (avant local = +Z, tourné de rot × 90°) : dos au dossier.
 */
export function seatYaw(rot: number): number {
  const [fx, fz] = rotateXZ(0, 1, rot);
  return Math.atan2(-fx, -fz) + 0; // + 0 : jamais −0
}

/**
 * Pose du joueur sur le meuble `f` (case maître mx, my, mz ; orientation rot). `hit` = case
 * visée : sur un canapé, on s'assoit sur la place visée ; un lit se prend toujours par la case
 * de la tête (oreiller). Renvoie null si le meuble n'est pas un siège.
 */
export function seatPose(
  f: FurnitureDef, mx: number, my: number, mz: number, rot: number,
  hit: readonly [number, number, number] | null, out: SeatPose = createSeatPose(),
): SeatPose | null {
  const kind = seatKind(f);
  if (!kind) return null;
  const k = f.kind as 'chair' | 'sofa' | 'stool' | 'bed';
  let cx = mx, cz = mz;
  if (k === 'bed') {
    // Case d'index 1 = la case du fond (−Z local), celle de la tête de lit et de l'oreiller.
    const [dx, , dz] = partOffset(f, 1, rot);
    cx = mx + dx;
    cz = mz + dz;
  } else if (hit && hit[1] === my) {
    // Canapé : la place visée, si elle fait partie du meuble.
    for (const [x, y, z] of furnitureCells(f, mx, my, mz, rot)) {
      if (x === hit[0] && y === hit[1] && z === hit[2]) { cx = x; cz = z; break; }
    }
  }
  const [ox, oz] = rotateXZ(0, SEAT_FORWARD[k], rot);
  out.x = cx + 0.5 + ox;
  out.y = my;
  out.z = cz + 0.5 + oz;
  out.eye = SEAT_EYE[k];
  out.yaw = seatYaw(rot);
  out.pitch = kind === 'lie' ? LIE_PITCH : 0;
  out.lying = kind === 'lie';
  out.id = f.id;
  out.mx = mx; out.my = my; out.mz = mz; out.rot = rot & 3;
  out.cx = cx; out.cy = my; out.cz = cz;
  return out;
}

/** Directions locales testées autour du meuble, par préférence : devant, droite, gauche, derrière. */
const EXIT_DIRS: ReadonlyArray<readonly [number, number]> = [[0, 1], [1, 0], [-1, 0], [0, -1]];
/** Hauteur max (au-dessus du meuble) cherchée en dernier recours. */
const EXIT_UP_MAX = 64;

export interface ExitTests {
  /** Le joueur (pieds au centre de la case) tient-il à cet endroit sans toucher de bloc ? */
  fits(x: number, y: number, z: number): boolean;
  /** Case solide (pour préférer une case avec un sol). */
  solid(x: number, y: number, z: number): boolean;
}

/**
 * Où se relever (pieds, centre de case) : à côté du meuble, sur une case libre. Ordre : autour
 * de la case occupée d'abord (devant, droite, gauche, derrière, relatif au meuble), puis autour
 * des autres cases du meuble ; même hauteur puis une marche plus haut ; d'abord une case avec un
 * sol, sinon n'importe quelle case libre. Meuble disparu (`gone`) : on se lève sur place si
 * possible. En dernier recours : au-dessus du meuble (premier espace libre). Renvoie false si
 * rien n'est libre (le joueur garde alors sa position ; son anti-blocage s'en charge).
 */
export function findExitSpot(
  t: ExitTests, f: FurnitureDef, seat: SeatPose, gone: boolean, out: { x: number; y: number; z: number },
): boolean {
  const y0 = seat.my;
  if (gone && t.fits(seat.cx + 0.5, y0, seat.cz + 0.5)) return set(out, seat.cx, y0, seat.cz);
  const cells = furnitureCells(f, seat.mx, seat.my, seat.mz, seat.rot).filter((c) => c[1] === y0);
  // La case occupée en premier.
  cells.sort((a, b) => Number(b[0] === seat.cx && b[2] === seat.cz) - Number(a[0] === seat.cx && a[2] === seat.cz));
  const inside = (x: number, z: number): boolean => !gone && cells.some((c) => c[0] === x && c[2] === z);
  for (let pass = 0; pass < 2; pass++) {
    for (let dy = 0; dy <= 1; dy++) {
      const y = y0 + dy;
      for (const [cx, , cz] of cells) {
        for (const [lx, lz] of EXIT_DIRS) {
          const [dx, dz] = rotateXZ(lx, lz, seat.rot);
          const x = cx + dx, z = cz + dz;
          if (inside(x, z)) continue;
          if (pass === 0 && !t.solid(x, y - 1, z)) continue;
          if (t.fits(x + 0.5, y, z + 0.5)) return set(out, x, y, z);
        }
      }
    }
  }
  // Tout est bouché : au-dessus (sur le meuble), premier espace libre.
  for (let y = y0 + f.h; y <= y0 + f.h + EXIT_UP_MAX; y++) {
    if (t.fits(seat.cx + 0.5, y, seat.cz + 0.5)) return set(out, seat.cx, y, seat.cz);
  }
  return false;
}

function set(out: { x: number; y: number; z: number }, x: number, y: number, z: number): true {
  out.x = x + 0.5;
  out.y = y;
  out.z = z + 0.5;
  return true;
}
