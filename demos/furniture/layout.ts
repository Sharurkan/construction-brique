/**
 * La pièce de démonstration (vrai moteur : World + WorldRenderer) et la liste des meubles posés.
 * Les DEUX styles posent exactement les mêmes meubles aux mêmes cases : la comparaison est juste.
 *
 * Repère du jeu : X = est, Y = haut, Z = sud ; un bloc occupe [x, x+1) × [y, y+1) × [z, z+1).
 * Repère LOCAL d'un meuble : origine au centre de son emprise, au ras du sol ; x ∈ [−w/2, w/2],
 * z ∈ [−d/2, d/2] ; l'AVANT du meuble regarde +Z (rot 0). rot r = r × 90° autour de Y
 * (1 → avant vers +X, 2 → −Z, 3 → −X), comme « selon le regard du joueur à la pose ».
 */
import * as THREE from 'three';
import { BlockId } from '../../src/core/types';
import { World } from '../../src/engine';

export const WORLD_X = 32;
export const WORLD_Y = 16;
export const WORLD_Z = 32;
/** y du dessus du plancher : les meubles sont posés à cette hauteur. */
export const FLOOR = 3;
/** Intérieur de la pièce (inclus). */
export const ROOM = { x0: 8, x1: 21, z0: 8, z1: 19 } as const;
const WALL_TOP = 5;

export type Kind =
  | 'bed' | 'wardrobe' | 'table' | 'chair' | 'bookshelf' | 'sofa' | 'lamp' | 'chest' | 'plant' | 'rug'
  | 'door' | 'doorGlass' | 'doubleDoor' | 'trapdoor' | 'gate' | 'fence';

export type Rot = 0 | 1 | 2 | 3;

export interface Placement {
  kind: Kind;
  /** Case minimale de l'emprise (après rotation). */
  x: number;
  z: number;
  rot: Rot;
  /** Variante de couleur (laine teintée en A, matériau recoloré en B). */
  color?: 'red' | 'blue' | 'yellow' | 'green' | 'pink';
  /** y de base (défaut FLOOR). */
  y?: number;
}

/** Emprise locale (avant rotation) et hauteur, en blocs. */
export const FOOTPRINT: Record<Kind, { w: number; d: number; h: number }> = {
  bed: { w: 1, d: 2, h: 1 },
  wardrobe: { w: 1, d: 1, h: 2 },
  table: { w: 1, d: 1, h: 1 },
  chair: { w: 1, d: 1, h: 1 },
  bookshelf: { w: 1, d: 1, h: 2 },
  sofa: { w: 2, d: 1, h: 1 },
  lamp: { w: 1, d: 1, h: 2 },
  chest: { w: 1, d: 1, h: 1 },
  plant: { w: 1, d: 1, h: 1 },
  rug: { w: 3, d: 3, h: 0.1 },
  door: { w: 1, d: 1, h: 2 },
  doorGlass: { w: 1, d: 1, h: 2 },
  doubleDoor: { w: 2, d: 1, h: 2 },
  trapdoor: { w: 1, d: 1, h: 1 },
  gate: { w: 1, d: 1, h: 1 },
  fence: { w: 1, d: 1, h: 1 },
};

/** Noms affichés (enfants). */
export const KIND_LABEL: Record<Kind, string> = {
  bed: 'Lit', wardrobe: 'Armoire', table: 'Table', chair: 'Chaise', bookshelf: 'Bibliothèque',
  sofa: 'Canapé', lamp: 'Lampe', chest: 'Coffre', plant: 'Plante', rug: 'Tapis',
  door: 'Porte', doorGlass: 'Porte vitrée', doubleDoor: 'Porte double', trapdoor: 'Trappe',
  gate: 'Portillon', fence: 'Barrière',
};

const DOOR_Z = ROOM.z1 + 1; // mur avant (z = 20)
export const MAIN_DOOR = { x: 14, z: DOOR_Z };
const GARDEN_FENCE_Z = 25;

export const PLACEMENTS: Placement[] = [
  // Fond de la pièce (mur nord) : chambre.
  { kind: 'bed', x: 9, z: 8, rot: 0, color: 'red' },
  { kind: 'lamp', x: 10, z: 8, rot: 0 },
  { kind: 'bed', x: 11, z: 8, rot: 0, color: 'blue' },
  { kind: 'chest', x: 9, z: 10, rot: 0 },
  { kind: 'wardrobe', x: 13, z: 8, rot: 0 },
  { kind: 'bookshelf', x: 14, z: 8, rot: 0 },
  { kind: 'bookshelf', x: 15, z: 8, rot: 0 },
  { kind: 'plant', x: 16, z: 8, rot: 0 },
  { kind: 'sofa', x: 17, z: 8, rot: 0, color: 'red' },
  { kind: 'plant', x: 21, z: 8, rot: 0 },
  // Salon (mur ouest) : canapé bleu tourné vers l'est + lampe.
  { kind: 'lamp', x: 8, z: 14, rot: 1 },
  { kind: 'sofa', x: 8, z: 15, rot: 1, color: 'blue' },
  { kind: 'plant', x: 8, z: 19, rot: 1 },
  // Salle à manger au centre : tapis 3×3, table, 4 chaises tournées vers la table.
  { kind: 'rug', x: 12, z: 13, rot: 0 },
  { kind: 'table', x: 13, z: 14, rot: 0 },
  { kind: 'chair', x: 13, z: 13, rot: 0, color: 'red' },
  { kind: 'chair', x: 13, z: 15, rot: 2, color: 'yellow' },
  { kind: 'chair', x: 12, z: 14, rot: 1, color: 'green' },
  { kind: 'chair', x: 14, z: 14, rot: 3, color: 'blue' },
  // Coin est : armoire + trappe au sol vers la cave.
  { kind: 'wardrobe', x: 21, z: 18, rot: 3 },
  { kind: 'trapdoor', x: 19, z: 17, rot: 0 },
  // Portes (l'avant regarde DEHORS ; elles s'ouvrent vers l'intérieur).
  { kind: 'door', x: MAIN_DOOR.x, z: DOOR_Z, rot: 0 },
  { kind: 'doorGlass', x: 18, z: DOOR_Z, rot: 0 },
  { kind: 'doubleDoor', x: ROOM.x1 + 1, z: 13, rot: 1 },
  // Jardin : barrière + portillon face à la porte.
  ...[10, 11, 12, 13, 15, 16, 17, 18].map((x): Placement => ({ kind: 'fence', x, z: GARDEN_FENCE_Z, rot: 0 })),
  { kind: 'gate', x: MAIN_DOOR.x, z: GARDEN_FENCE_Z, rot: 0 },
];

/** Matrice monde d'un meuble (centre d'emprise au sol, rotation r × 90°). */
export function placementMatrix(p: Placement, out = new THREE.Matrix4()): THREE.Matrix4 {
  const f = FOOTPRINT[p.kind];
  const odd = p.rot % 2 === 1;
  const wx = odd ? f.d : f.w;
  const wz = odd ? f.w : f.d;
  const pos = new THREE.Vector3(p.x + wx / 2, p.y ?? FLOOR, p.z + wz / 2);
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (p.rot * Math.PI) / 2);
  return out.compose(pos, q, new THREE.Vector3(1, 1, 1));
}

/** Boîte monde de l'emprise (pour viser une porte au doigt). */
export function placementBox(p: Placement): THREE.Box3 {
  const f = FOOTPRINT[p.kind];
  const odd = p.rot % 2 === 1;
  const wx = odd ? f.d : f.w;
  const wz = odd ? f.w : f.d;
  const y = p.y ?? FLOOR;
  if (p.kind === 'trapdoor') return new THREE.Box3(new THREE.Vector3(p.x, y - 0.3, p.z), new THREE.Vector3(p.x + 1, y + 1, p.z + 1));
  return new THREE.Box3(new THREE.Vector3(p.x, y, p.z), new THREE.Vector3(p.x + wx, y + Math.max(1, f.h), p.z + wz));
}

/** Objet qui s'ouvre (porte, trappe, portillon, coffre, armoire) : animation 0 → 1 en ~0,25 s. */
export interface Openable {
  placement: Placement;
  box: THREE.Box3;
  /** Vraie porte (bouton « ouvrir les portes ») ou simple couvercle / battant de meuble. */
  isDoor: boolean;
  t: number;
  target: number;
  apply(t: number): void;
}

export const OPEN_SECONDS = 0.25;

/** Avance l'animation ; renvoie true si quelque chose a bougé. */
export function stepOpenables(list: Openable[], dt: number): boolean {
  let moved = false;
  for (const o of list) {
    if (o.t === o.target) continue;
    const step = dt / OPEN_SECONDS;
    o.t = o.target > o.t ? Math.min(o.target, o.t + step) : Math.max(o.target, o.t - step);
    const e = o.t * o.t * (3 - 2 * o.t); // smoothstep : départ et arrivée doux
    o.apply(e);
    moved = true;
  }
  return moved;
}

/** Quaternion de rotation d'un gond. */
export function hingeQuat(axis: 'x' | 'y', angle: number, out = new THREE.Quaternion()): THREE.Quaternion {
  return out.setFromAxisAngle(axis === 'x' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), angle);
}

// ---------- Construction de la pièce dans le vrai monde ----------

export function buildRoomWorld(): World {
  const w = new World(WORLD_X, WORLD_Y, WORLD_Z);
  const inRoomOrWalls = (x: number, z: number): boolean =>
    x >= ROOM.x0 - 1 && x <= ROOM.x1 + 1 && z >= ROOM.z0 - 1 && z <= ROOM.z1 + 1;
  for (let x = 0; x < WORLD_X; x++) {
    for (let z = 0; z < WORLD_Z; z++) {
      w.setBlock(x, 0, z, BlockId.Stone);
      w.setBlock(x, 1, z, BlockId.Dirt);
      w.setBlock(x, 2, z, inRoomOrWalls(x, z) ? BlockId.Planks : BlockId.Grass);
    }
  }
  // Murs en briques (coins en rondins), hauteur 4.
  for (let y = FLOOR; y <= WALL_TOP; y++) {
    for (let x = ROOM.x0 - 1; x <= ROOM.x1 + 1; x++) {
      for (const z of [ROOM.z0 - 1, ROOM.z1 + 1]) w.setBlock(x, y, z, BlockId.Brick);
    }
    for (let z = ROOM.z0 - 1; z <= ROOM.z1 + 1; z++) {
      for (const x of [ROOM.x0 - 1, ROOM.x1 + 1]) w.setBlock(x, y, z, BlockId.Brick);
    }
    for (const [x, z] of [[ROOM.x0 - 1, ROOM.z0 - 1], [ROOM.x1 + 1, ROOM.z0 - 1], [ROOM.x0 - 1, ROOM.z1 + 1], [ROOM.x1 + 1, ROOM.z1 + 1]]) {
      w.setBlock(x, y, z, BlockId.Log);
    }
  }
  // Fenêtres en verre (2 × 1, à hauteur des yeux d'un enfant).
  const win = (xs: number[], zs: number[]): void => {
    for (const x of xs) for (const z of zs) w.setBlock(x, FLOOR + 1, z, BlockId.Glass);
  };
  win([10, 11], [ROOM.z0 - 1]);
  win([18, 19], [ROOM.z0 - 1]);
  win([ROOM.x0 - 1], [10, 11]);
  win([ROOM.x0 - 1], [17, 18]);
  win([ROOM.x1 + 1], [9, 10]);
  win([ROOM.x1 + 1], [17, 18]);
  win([10, 11], [DOOR_Z]);
  // Ouvertures de portes (1 × 2 et 2 × 2).
  for (const y of [FLOOR, FLOOR + 1]) {
    w.setBlock(MAIN_DOOR.x, y, DOOR_Z, BlockId.Air);
    w.setBlock(18, y, DOOR_Z, BlockId.Air);
    w.setBlock(ROOM.x1 + 1, y, 13, BlockId.Air);
    w.setBlock(ROOM.x1 + 1, y, 14, BlockId.Air);
  }
  // Cave sous la trappe : trou de 2 blocs bordé de pierre taillée.
  w.setBlock(19, 2, 17, BlockId.Air);
  w.setBlock(19, 1, 17, BlockId.Air);
  w.setBlock(19, 0, 17, BlockId.Cobblestone);
  // Allée pavée jusqu'au portillon, et un petit seuil devant les portes.
  for (let z = DOOR_Z + 1; z <= GARDEN_FENCE_Z + 2; z++) w.setBlock(MAIN_DOOR.x, 2, z, BlockId.Cobblestone);
  w.setBlock(18, 2, DOOR_Z + 1, BlockId.Cobblestone);
  w.setBlock(ROOM.x1 + 2, 2, 13, BlockId.Cobblestone);
  w.setBlock(ROOM.x1 + 2, 2, 14, BlockId.Cobblestone);
  // Deux arbres et des fleurs (laine) dans le jardin.
  const tree = (tx: number, tz: number): void => {
    for (let y = FLOOR; y < FLOOR + 4; y++) w.setBlock(tx, y, tz, BlockId.Log);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        for (let dy = 2; dy <= 4; dy++) {
          if (Math.abs(dx) + Math.abs(dz) + (dy === 4 ? 2 : 0) > 3) continue;
          if (dx === 0 && dz === 0 && dy < 4) continue;
          w.setBlock(tx + dx, FLOOR + dy, tz + dz, BlockId.Leaves);
        }
      }
    }
  };
  tree(4, 26);
  tree(26, 25);
  tree(26, 4);
  for (const [x, z, id] of [[11, 23, BlockId.WoolPink], [16, 23, BlockId.WoolYellow], [12, 27, BlockId.WoolRed], [17, 27, BlockId.WoolPurple]] as const) {
    w.setBlock(x, FLOOR, z, id);
  }
  return w;
}
