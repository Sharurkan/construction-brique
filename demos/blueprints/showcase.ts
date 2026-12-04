/**
 * Terrain d'exposition : tous les plans alignés sur une prairie plate (vrai World du moteur),
 * posés avec la vraie fonction de pose (stampBlueprint). Vue coupe : on enlève tout ce qui est
 * au-dessus d'un niveau dans la boîte d'un modèle (et on le remet en le reposant).
 */
import { BlockId } from '../../src/core/types';
import { World } from '../../src/engine/world';
import type { Blueprint } from '../../src/game/blueprints/format';
import { stampBlueprint, type Placement } from '../../src/game/blueprints/stamp';

export const GROUND_Y = 7;
const MARGIN = 4;
const GAP_X = 5;
const GAP_Z = 7;
const MAX_ROW = 104;

export interface Showcase {
  world: World;
  placements: Placement[];
}

/** Rangées de modèles (largeur ≤ MAX_ROW), centrées ; taille du monde arrondie aux chunks. */
export function buildShowcase(plans: Blueprint[]): Showcase {
  const rows: Blueprint[][] = [[]];
  let w = 0;
  for (const bp of plans) {
    const add = (rows[rows.length - 1].length ? GAP_X : 0) + bp.sx;
    if (w + add > MAX_ROW) {
      rows.push([]);
      w = 0;
    }
    rows[rows.length - 1].push(bp);
    w += rows[rows.length - 1].length > 1 ? GAP_X + bp.sx : bp.sx;
  }
  const rowW = rows.map((r) => r.reduce((s, b) => s + b.sx, 0) + GAP_X * (r.length - 1));
  const rowD = rows.map((r) => Math.max(...r.map((b) => b.sz)));
  const ceil16 = (v: number): number => Math.ceil(v / 16) * 16;
  const sizeX = ceil16(Math.max(...rowW) + 2 * MARGIN);
  const sizeZ = ceil16(rowD.reduce((s, d) => s + d, 0) + GAP_Z * (rows.length - 1) + 2 * MARGIN);
  const world = new World(sizeX, 48, sizeZ);
  for (let y = 0; y <= GROUND_Y; y++) {
    const id = y === 0 ? BlockId.Bedrock : y === GROUND_Y ? BlockId.Grass : y >= GROUND_Y - 2 ? BlockId.Dirt : BlockId.Stone;
    for (let z = 0; z < sizeZ; z++) for (let x = 0; x < sizeX; x++) world.setBlockRaw(x, y, z, id);
  }
  const byPlan = new Map<Blueprint, Placement>();
  let z = Math.floor((sizeZ - (rowD.reduce((s, d) => s + d, 0) + GAP_Z * (rows.length - 1))) / 2);
  rows.forEach((row, ri) => {
    let x = Math.floor((sizeX - rowW[ri]) / 2);
    for (const bp of row) {
      // Alignés sur le devant de la rangée (les entrées regardent +Z).
      const p: Placement = { ox: x, oy: GROUND_Y, oz: z + rowD[ri] - bp.sz, rot: 0, sx: bp.sx, sz: bp.sz, ok: true, adjusted: false };
      byPlan.set(bp, p);
      // Petite allée de gravier devant chaque entrée.
      for (let dz = bp.sz; dz < bp.sz + 3 && p.oz + dz < sizeZ; dz++) world.setBlockRaw(x + bp.entrance.x, GROUND_Y, p.oz + dz, BlockId.Cobblestone);
      x += bp.sx + GAP_X;
    }
    z += rowD[ri] + GAP_Z;
  });
  world.markAllDirty();
  const placements = plans.map((bp) => byPlan.get(bp)!);
  plans.forEach((bp, i) => stampBlueprint(world, bp, placements[i], 'flatten'));
  return { world, placements };
}

/** Monde d'UN modèle (vue Modèle, coupe, visite) : prairie 48 × 48, modèle au centre. */
export function buildModelWorld(bp: Blueprint): { world: World; placement: Placement } {
  const S = 48;
  const world = new World(S, 32, S);
  for (let y = 0; y <= GROUND_Y; y++) {
    const id = y === 0 ? BlockId.Bedrock : y === GROUND_Y ? BlockId.Grass : y >= GROUND_Y - 2 ? BlockId.Dirt : BlockId.Stone;
    for (let z = 0; z < S; z++) for (let x = 0; x < S; x++) world.setBlockRaw(x, y, z, id);
  }
  const p: Placement = { ox: Math.floor((S - bp.sx) / 2), oy: GROUND_Y, oz: Math.floor((S - bp.sz) / 2), rot: 0, sx: bp.sx, sz: bp.sz, ok: true, adjusted: false };
  for (let z = p.oz + bp.sz; z < S; z++) world.setBlockRaw(p.ox + bp.entrance.x, GROUND_Y, z, BlockId.Cobblestone);
  world.markAllDirty();
  stampBlueprint(world, bp, p, 'flatten');
  return { world, placement: p };
}

/** Vue coupe : enlève tout ce qui est à `level` (y local) et au-dessus ; null = remet le modèle. */
export function setCut(world: World, bp: Blueprint, p: Placement, level: number | null): void {
  stampBlueprint(world, bp, p, 'flatten');
  if (level === null) return;
  for (let y = p.oy + level; y < p.oy + bp.sy; y++) {
    for (let z = p.oz; z < p.oz + p.sz; z++) for (let x = p.ox; x < p.ox + p.sx; x++) world.setBlock(x, y, z, BlockId.Air);
  }
}
