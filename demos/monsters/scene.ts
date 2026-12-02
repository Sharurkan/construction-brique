/**
 * Petit terrain de démonstration construit avec le VRAI moteur (World) : prairie, petite maison en
 * briques avec une vraie porte du jeu (meuble DoorWood, solide quand elle est fermée), une marche
 * d'un bloc, un muret, deux arbres et une mare de LAVE.
 *
 * La lave n'existe pas encore dans le moteur : ici ses cases sont de l'AIR dans le monde (trou d'un
 * bloc) et elle est dessinée par la démo (pavés FX_LAVA, tuile Kenney lava.png). Dans le jeu, ce
 * serait un nouveau bloc NON solide (comme l'eau), à la fin de BlockId.
 */
import { BlockId } from '../../src/core/types';
import { World } from '../../src/engine';
import type { BoxBatch } from '../../src/game/monsters/box-batch';
import { FX_LAVA } from '../../src/game/monsters/box-batch';

export const SIZE = 32;
export const FLOOR = 3;
/** Dessus de la lave (un peu sous l'herbe : on voit une mare). */
export const LAVA_TOP = FLOOR - 0.18;

/** Maison : murs extérieurs [HX0, HX1] × [HZ0, HZ1], porte au sud. */
export const HOUSE = { x0: 5, x1: 10, z0: 5, z1: 10 } as const;
export const DOOR = { x: 8, y: FLOOR, z: HOUSE.z1 } as const;
export const INSIDE = { x: 7.5, z: 7.5 } as const;

export const KID_HOME = { x: 15.5, z: 16.5 } as const;

/** Cases de lave (x, z). */
export const LAVA_CELLS: [number, number][] = [];
for (let x = 18; x <= 20; x++) for (let z = 12; z <= 13; z++) LAVA_CELLS.push([x, z]);
export const LAVA_CENTER = { x: 19.5, z: 13 } as const;
const lavaSet = new Set(LAVA_CELLS.map(([x, z]) => x * 100 + z));
export function isLava(x: number, z: number): boolean {
  return lavaSet.has(Math.floor(x) * 100 + Math.floor(z));
}

/** Points d'apparition (sol sec, loin du centre). */
export const SPAWNS: [number, number][] = [
  [2.5, 27.5], [28.5, 28.5], [28.5, 3.5], [2.5, 16.5], [16.5, 2.5], [28.5, 16.5], [14.5, 29.5], [22.5, 25.5],
];

export function buildWorld(): World {
  const w = new World(SIZE, 16, SIZE);
  for (let x = 0; x < SIZE; x++) {
    for (let z = 0; z < SIZE; z++) {
      w.setBlock(x, 0, z, BlockId.Stone);
      w.setBlock(x, 1, z, BlockId.Dirt);
      w.setBlock(x, 2, z, BlockId.Grass);
    }
  }
  // Maison en briques (coins en rondins), plancher, toit plat en planches.
  for (let x = HOUSE.x0; x <= HOUSE.x1; x++) {
    for (let z = HOUSE.z0; z <= HOUSE.z1; z++) {
      w.setBlock(x, 2, z, BlockId.Planks);
      const edge = x === HOUSE.x0 || x === HOUSE.x1 || z === HOUSE.z0 || z === HOUSE.z1;
      const corner = (x === HOUSE.x0 || x === HOUSE.x1) && (z === HOUSE.z0 || z === HOUSE.z1);
      if (edge) for (let y = FLOOR; y < FLOOR + 3; y++) w.setBlock(x, y, z, corner ? BlockId.Log : BlockId.Brick);
      w.setBlock(x, FLOOR + 3, z, BlockId.Planks);
    }
  }
  for (let x = HOUSE.x0 - 1; x <= HOUSE.x1 + 1; x++) {
    w.setBlock(x, FLOOR + 3, HOUSE.z0 - 1, BlockId.Log);
    w.setBlock(x, FLOOR + 3, HOUSE.z1 + 1, BlockId.Log);
  }
  for (let z = HOUSE.z0; z <= HOUSE.z1; z++) {
    w.setBlock(HOUSE.x0 - 1, FLOOR + 3, z, BlockId.Log);
    w.setBlock(HOUSE.x1 + 1, FLOOR + 3, z, BlockId.Log);
  }
  for (let x = HOUSE.x0 + 1; x < HOUSE.x1; x++) for (let z = HOUSE.z0 + 1; z < HOUSE.z1; z++) w.setBlock(x, FLOOR + 4, z, BlockId.WoolRed);
  // Fenêtres.
  w.setBlock(6, FLOOR + 1, HOUSE.z1, BlockId.Glass);
  w.setBlock(HOUSE.x1, FLOOR + 1, 7, BlockId.Glass);
  w.setBlock(HOUSE.x1, FLOOR + 1, 8, BlockId.Glass);
  w.setBlock(HOUSE.x0, FLOOR + 1, 7, BlockId.Glass);
  // Ouverture + vraie porte du jeu (fermée), l'avant regarde le sud (+Z).
  w.setBlock(DOOR.x, FLOOR, DOOR.z, BlockId.Air);
  w.setBlock(DOOR.x, FLOOR + 1, DOOR.z, BlockId.Air);
  w.placeFurniture(DOOR.x, DOOR.y, DOOR.z, BlockId.DoorWood, 0);
  w.setBlock(DOOR.x, 2, DOOR.z + 1, BlockId.Cobblestone);
  // Marche d'un bloc (plateau herbeux) : les monstres sautent dessus.
  for (let x = 21; x <= 25; x++) for (let z = 18; z <= 22; z++) w.setBlock(x, FLOOR, z, BlockId.Grass);
  // Muret de pierre (2 de haut) : à contourner.
  for (let x = 9; x <= 13; x++) for (let y = FLOOR; y < FLOOR + 2; y++) w.setBlock(x, y, 21, BlockId.Cobblestone);
  // Mare de lave : trou d'un bloc, bord de pierre taillée.
  for (let x = 17; x <= 21; x++) for (let z = 11; z <= 14; z++) w.setBlock(x, 2, z, BlockId.Cobblestone);
  for (const [x, z] of LAVA_CELLS) {
    w.setBlock(x, 2, z, BlockId.Air);
    w.setBlock(x, 1, z, BlockId.Stone);
  }
  // Arbres et fleurs.
  const tree = (tx: number, tz: number): void => {
    for (let y = FLOOR; y < FLOOR + 4; y++) w.setBlock(tx, y, tz, BlockId.Log);
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let dy = 2; dy <= 4; dy++) {
      if (Math.abs(dx) + Math.abs(dz) + (dy === 4 ? 2 : 0) > 3) continue;
      if (dx === 0 && dz === 0 && dy < 4) continue;
      w.setBlock(tx + dx, FLOOR + dy, tz + dz, BlockId.Leaves);
    }
  };
  tree(25, 7);
  tree(4, 22);
  for (const [x, z, id] of [[13, 9, BlockId.WoolPink], [15, 10, BlockId.WoolYellow], [21, 16, BlockId.WoolPurple], [11, 15, BlockId.WoolRed]] as const) {
    w.setBlock(x, FLOOR, z, id);
  }
  return w;
}

/** Pavés de lave (dessus + tranche visible), émis à chaque image dans le lot dynamique. */
export function emitLava(b: BoxBatch): void {
  for (const [x, z] of LAVA_CELLS) b.box(x, 2, z, x + 1, LAVA_TOP, z + 1, 'lava', 0xffffff, FX_LAVA);
}
