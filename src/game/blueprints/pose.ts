/**
 * Pose d'un plan dans le jeu : où va le fantôme, est-ce permis, pose / annulation groupées, et
 * filets de sécurité pour l'enfant. Logique pure (sans Three ni DOM), testée par pose.test.ts.
 *
 * Règle de pose retenue : « aplanir » (voir stamp.ts) — l'emprise est vidée, les creux sous la
 * fondation sont bouchés (6 blocs max), le socle (y = 0) n'est jamais touché.
 */
import { rotFromYaw, type Rot } from '../../engine/furniture';
import type { World } from '../../engine/world';
import { PLAYER_HEIGHT, PLAYER_WIDTH } from '../../player/player';
import { rotateCell, type Blueprint } from './format';
import { fitPlacement, placementBox, stampBlueprint, undoStamp, type Placement, type UndoRecord } from './stamp';

export interface Feet {
  x: number;
  y: number;
  z: number;
}

/** Pourquoi le fantôme est rouge : sur l'enfant, trop haut, trop grand pour le monde. */
export type Refusal = 'kid' | 'high' | 'wide';

export interface Aim {
  placement: Placement;
  valid: boolean;
  refusal: Refusal | null;
}

/** Orientation de la pose : l'entrée (côté +Z du plan) regarde l'enfant, + quarts de tour choisis. */
export function aimRot(yaw: number, userRot: number): Rot {
  return ((rotFromYaw(yaw) + userRot) & 3) as Rot;
}

/** Vrai si le corps de l'enfant (pieds `feet`) touche la boîte du bâtiment posé. */
export function overlapsKid(bp: Blueprint, p: Placement, feet: Feet): boolean {
  const r = PLAYER_WIDTH / 2;
  return (
    feet.x + r > p.ox && feet.x - r < p.ox + p.sx &&
    feet.z + r > p.oz && feet.z - r < p.oz + p.sz &&
    feet.y + PLAYER_HEIGHT > p.oy && feet.y < p.oy + bp.sy
  );
}

/** Vérifie une pose déjà calculée (coin donné). */
export function checkPlacement(world: World, bp: Blueprint, p: Placement, feet: Feet): Aim {
  let refusal: Refusal | null = null;
  if (p.ox < 0 || p.oz < 0 || p.ox + p.sx > world.sizeX || p.oz + p.sz > world.sizeZ) refusal = 'wide';
  else if (p.oy < 1 || p.oy + bp.sy > world.sizeY) refusal = 'high';
  else if (!p.ok) refusal = p.reason?.includes('large') ? 'wide' : 'high';
  else if (overlapsKid(bp, p, feet)) refusal = 'kid';
  return { placement: p, valid: refusal === null, refusal };
}

/**
 * Fantôme devant l'enfant : centré à quelques pas dans la direction du regard, posé sur le sol,
 * entrée tournée vers lui (+ `userRot` quarts de tour), décalé pour rester dans le monde.
 */
export function aimBlueprint(world: World, bp: Blueprint, userRot: number, feet: Feet, yaw: number): Aim {
  const rot = aimRot(yaw, userRot);
  const depth = userRot & 1 ? bp.sx : bp.sz;
  // Assez loin pour voir le bâtiment en entier (demande de l'utilisateur : « un peu plus loin »).
  const dist = depth / 2 + 6 + Math.max(bp.sx, bp.sz) * 0.35;
  const p = fitPlacement(world, bp, rot, feet.x - Math.sin(yaw) * dist, feet.z - Math.cos(yaw) * dist);
  return checkPlacement(world, bp, p, feet);
}

/** Pose groupée (une seule notification du monde). Renvoie l'annulation, ou null si refusée. */
export function placeBlueprint(world: World, bp: Blueprint, p: Placement): UndoRecord | null {
  if (!p.ok) return null;
  return world.batch(() => stampBlueprint(world, bp, p, 'flatten'));
}

/** Annulation groupée : le monde redevient exactement comme avant la pose. */
export function undoBlueprint(world: World, rec: UndoRecord): void {
  world.batch(() => undoStamp(world, rec));
}

/** Boîte monde touchée par la pose (remblai compris), bornes incluses. */
export function touchedBox(bp: Blueprint, p: Placement): ReturnType<typeof placementBox> {
  return placementBox(bp, p);
}

/** Corps de l'enfant (pieds en `feet`) libre : aucune case solide dans sa boîte. */
export function kidFits(world: World, x: number, y: number, z: number): boolean {
  const r = PLAYER_WIDTH / 2 - 0.001;
  for (let by = Math.floor(y); by <= Math.floor(y + PLAYER_HEIGHT - 0.001); by++) {
    for (let bz = Math.floor(z - r); bz <= Math.floor(z + r); bz++) {
      for (let bx = Math.floor(x - r); bx <= Math.floor(x + r); bx++) if (world.isSolid(bx, by, bz)) return false;
    }
  }
  return true;
}

/** Premier endroit libre (pieds) en montant depuis `y` à la colonne (x, z), ou null. */
export function freeSpotAbove(world: World, x: number, y: number, z: number): Feet | null {
  for (let fy = Math.max(1, Math.floor(y)); fy < world.sizeY; fy++) if (kidFits(world, x, fy, z)) return { x, y: fy, z };
  return null;
}

/**
 * Case devant l'entrée du bâtiment posé (pieds, centre de case), ramenée dans le monde ; on monte
 * jusqu'au premier endroit libre. Sert de refuge si l'enfant se retrouvait dans un bloc.
 */
export function entranceSpot(world: World, bp: Blueprint, p: Placement): Feet | null {
  const [rx, rz] = rotateCell(bp, bp.entrance.x, bp.entrance.z, p.rot);
  const x = Math.max(0, Math.min(world.sizeX - 1, p.ox + rx)) + 0.5;
  const z = Math.max(0, Math.min(world.sizeZ - 1, p.oz + rz)) + 0.5;
  return freeSpotAbove(world, x, p.oy, z);
}
