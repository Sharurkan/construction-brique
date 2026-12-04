/**
 * Pose d'un plan dans le VRAI monde (World du moteur), et annulation. Logique pure (sans Three).
 *
 * Proposition de règle de pose (« aplanir », recommandée) :
 *   - le plan prend toute sa boîte au-dessus de la fondation : tout ce qui s'y trouve (colline,
 *     arbre, construction) est enlevé, l'intérieur est donc toujours vide et les portes libres ;
 *   - sous la fondation, les trous (pente, falaise, eau) sont bouchés en terre sur quelques blocs,
 *     pour que la maison ne flotte pas ;
 *   - rien ne change hors de l'emprise ; tout est mémorisé pour « annuler la pose ».
 * Variante « air seulement » : le plan ne remplit que les cases d'air / d'eau (rien n'est cassé),
 * mais une colline ou un arbre peut alors boucher une pièce ou une porte.
 */
import { BlockId } from '../../src/core/types';
import { FURNITURE, furnitureCells, stateOpen, statePart, stateRot, stateVariant, type Rot } from '../../src/engine/furniture';
import type { World } from '../../src/engine/world';
import { rotateCell, rotatedSize, type Blueprint } from './format';

export type StampMode = 'flatten' | 'airOnly';

/** Profondeur maximale de remblai sous la fondation (mode aplanir). */
export const FILL_DEPTH = 6;

export interface Placement {
  /** Coin de la boîte tournée (case monde de la case locale tournée (0, 0, 0)). */
  ox: number;
  oy: number;
  oz: number;
  rot: Rot;
  /** Dimensions au sol après rotation. */
  sx: number;
  sz: number;
  /** Faux si la pose est refusée (trop haut / trop bas). */
  ok: boolean;
  /** Vrai si la position a été décalée pour rester dans le monde. */
  adjusted: boolean;
  reason?: string;
}

/** Hauteur de la surface du terrain (case pleine la plus haute, hors feuilles / tronc / meuble). */
export function surfaceY(world: World, x: number, z: number): number {
  for (let y = world.sizeY - 1; y >= 0; y--) {
    const id = world.getBlock(x, y, z);
    if (id === BlockId.Air || id === BlockId.Leaves || id === BlockId.Log || FURNITURE[id]) continue;
    return y;
  }
  return 0;
}

/**
 * Place la boîte centrée sur (cx, cz) (coordonnées monde), posée sur le sol : la fondation remplace
 * la surface la plus fréquente de l'emprise. Décalée pour rester dans le monde ; refusée si elle
 * dépasse en haut.
 */
export function fitPlacement(world: World, bp: Blueprint, rot: Rot, cx: number, cz: number): Placement {
  const { sx, sz } = rotatedSize(bp, rot);
  const wantX = Math.round(cx - sx / 2);
  const wantZ = Math.round(cz - sz / 2);
  const ox = Math.max(0, Math.min(world.sizeX - sx, wantX));
  const oz = Math.max(0, Math.min(world.sizeZ - sz, wantZ));
  const adjusted = ox !== wantX || oz !== wantZ;
  // Hauteur la plus fréquente (le « niveau du terrain » sous le bâtiment).
  const counts = new Map<number, number>();
  for (let z = oz; z < oz + sz; z++) {
    for (let x = ox; x < ox + sx; x++) {
      const y = surfaceY(world, x, z);
      counts.set(y, (counts.get(y) ?? 0) + 1);
    }
  }
  let oy = 1;
  let best = -1;
  for (const [y, n] of counts) if (n > best || (n === best && y > oy)) [oy, best] = [y, n];
  oy = Math.max(1, oy);
  const p: Placement = { ox, oy, oz, rot, sx, sz, ok: true, adjusted };
  if (sx > world.sizeX || sz > world.sizeZ) return { ...p, ok: false, reason: 'trop large pour le monde' };
  if (oy + bp.sy > world.sizeY) return { ...p, ok: false, reason: 'trop haut ici' };
  return p;
}

/** Boîte monde touchée par la pose (remblai compris). */
export function placementBox(bp: Blueprint, p: Placement): { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number } {
  return { x0: p.ox, y0: Math.max(1, p.oy - FILL_DEPTH), z0: p.oz, x1: p.ox + p.sx - 1, y1: p.oy + bp.sy - 1, z1: p.oz + p.sz - 1 };
}

interface SavedFurniture {
  x: number;
  y: number;
  z: number;
  id: BlockId;
  state: number;
}

export interface UndoRecord {
  box: ReturnType<typeof placementBox>;
  blocks: Uint8Array;
  states: Uint8Array;
  /** Meubles touchés (entiers, même s'ils dépassaient de la boîte), à reposer. */
  furniture: SavedFurniture[];
  /** Nombre de cases changées par la pose. */
  changed: number;
}

function forBox(b: UndoRecord['box'], fn: (x: number, y: number, z: number, i: number) => void): void {
  let i = 0;
  for (let y = b.y0; y <= b.y1; y++) for (let z = b.z0; z <= b.z1; z++) for (let x = b.x0; x <= b.x1; x++) fn(x, y, z, i++);
}

/** Pose le plan. Renvoie de quoi l'annuler, ou null si la pose est refusée. */
export function stampBlueprint(world: World, bp: Blueprint, p: Placement, mode: StampMode = 'flatten'): UndoRecord | null {
  if (!p.ok) return null;
  const b = placementBox(bp, p);
  const n = (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1) * (b.z1 - b.z0 + 1);
  const rec: UndoRecord = { box: b, blocks: new Uint8Array(n), states: new Uint8Array(n), furniture: [], changed: 0 };
  const seen = new Set<string>();
  forBox(b, (x, y, z, i) => {
    rec.blocks[i] = world.getBlock(x, y, z);
    rec.states[i] = world.getState(x, y, z);
    const ref = FURNITURE[rec.blocks[i] as BlockId] ? world.furnitureAt(x, y, z) : null;
    if (ref && !seen.has(`${ref.x},${ref.y},${ref.z}`)) {
      seen.add(`${ref.x},${ref.y},${ref.z}`);
      rec.furniture.push({ x: ref.x, y: ref.y, z: ref.z, id: ref.def.id, state: ref.state });
    }
  });
  const set = (x: number, y: number, z: number, id: BlockId): void => {
    if (world.setBlock(x, y, z, id)) rec.changed++;
  };
  const free = (id: BlockId): boolean => id === BlockId.Air || id === BlockId.Water;

  for (let lz = 0; lz < bp.sz; lz++) {
    for (let lx = 0; lx < bp.sx; lx++) {
      const [rx, rz] = rotateCell(bp, lx, lz, p.rot);
      const x = p.ox + rx;
      const z = p.oz + rz;
      for (let ly = 0; ly < bp.sy; ly++) {
        const y = p.oy + ly;
        const id = bp.blocks[lx + bp.sx * (lz + bp.sz * ly)] as BlockId;
        const cur = world.getBlock(x, y, z);
        if (mode === 'flatten') {
          if (id !== BlockId.Air) set(x, y, z, id);
          else if (ly > 0) set(x, y, z, BlockId.Air);
        } else if (id !== BlockId.Air && free(cur)) {
          set(x, y, z, id);
        }
      }
      // Remblai sous la fondation (aplanir) : seulement sous les cases de fondation.
      if (mode === 'flatten' && bp.blocks[lx + bp.sx * lz] !== BlockId.Air) {
        for (let y = p.oy - 1; y >= Math.max(1, p.oy - FILL_DEPTH); y--) {
          if (!free(world.getBlock(x, y, z))) break;
          set(x, y, z, BlockId.Dirt);
        }
      }
    }
  }
  for (const f of bp.furniture) {
    const [rx, rz] = rotateCell(bp, f.x, f.z, p.rot);
    const rot = ((f.rot + p.rot) & 3) as Rot;
    if (world.placeFurniture(p.ox + rx, p.oy + f.y, p.oz + rz, f.id, rot, !!f.variant)) rec.changed++;
  }
  return rec;
}

/** Annule une pose : le monde redevient exactement comme avant (blocs, meubles et leur état). */
export function undoStamp(world: World, rec: UndoRecord): void {
  // 1. Retirer les meubles présents (portes du plan) et les meubles d'origine abîmés.
  forBox(rec.box, (x, y, z) => {
    if (FURNITURE[world.getBlock(x, y, z)]) world.setBlock(x, y, z, BlockId.Air);
  });
  for (const f of rec.furniture) {
    for (const [cx, cy, cz] of furnitureCells(FURNITURE[f.id]!, f.x, f.y, f.z, stateRot(f.state))) {
      if (FURNITURE[world.getBlock(cx, cy, cz)]) world.setBlock(cx, cy, cz, BlockId.Air);
    }
  }
  // 2. Blocs normaux.
  forBox(rec.box, (x, y, z, i) => {
    const id = rec.blocks[i] as BlockId;
    world.setBlock(x, y, z, FURNITURE[id] ? BlockId.Air : id);
  });
  // 3. Meubles d'origine, avec leur orientation, variante et ouverture.
  for (const f of rec.furniture) {
    if (statePart(f.state) !== 0) continue;
    world.placeFurniture(f.x, f.y, f.z, f.id, stateRot(f.state), stateVariant(f.state));
    if (stateOpen(f.state)) world.setFurnitureOpen(f.x, f.y, f.z, true);
  }
}

