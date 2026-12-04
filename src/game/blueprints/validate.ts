/**
 * Vérifications d'un plan (logique pure, utilisée par le test Vitest et par le panneau d'info) :
 *   - dans les limites (≤ 24 × 20 × 24), ids valides, aucun meuble « d'intérieur » ;
 *   - portes : 2 cases d'air dans les limites, sol plein dessous, une case de mur (ou l'autre
 *     battant) de chaque côté, passage libre devant et derrière ;
 *   - pièces VIDES : aucun bloc plein dans les boîtes des pièces, sauf les marches ; hauteur ≥ 3 ;
 *   - ACCESSIBLE : depuis l'entrée, en marchant (marches d'un bloc, portes ouvertes), on atteint
 *     chaque pièce (donc chaque étage a son escalier).
 */
import { BlockId } from '../../core/types';
import { BLOCKS, isValidBlockId } from '../../engine/blocks';
import { FURNITURE, rotateXZ } from '../../engine/furniture';
import { MAX_SX, MAX_SY, MAX_SZ, type Blueprint } from './format';

/** Meubles autorisés dans un plan : portes, portillon, barrière (pas de meuble d'intérieur). */
export const ALLOWED_FURNITURE = new Set<BlockId>([BlockId.DoorWood, BlockId.DoorGlass, BlockId.Gate, BlockId.Fence, BlockId.Ladder]);
const DOORS = new Set<BlockId>([BlockId.DoorWood, BlockId.DoorGlass]);

/** Grille de marche : plan + marge dehors (sol plat au niveau de la fondation). */
class WalkGrid {
  readonly m = 3;
  private readonly fence = new Set<number>();
  private readonly door = new Set<number>();
  private readonly ladders = new Set<number>();

  constructor(private readonly bp: Blueprint) {
    for (const f of bp.furniture) {
      const def = FURNITURE[f.id];
      if (!def) continue;
      for (let j = 0; j < def.h; j++) {
        const k = this.key(f.x, f.y + j, f.z);
        if (f.id === BlockId.Fence) this.fence.add(k);
        else if (f.id === BlockId.Ladder) this.ladders.add(k); // traversée, on y grimpe
        else this.door.add(k); // portes et portillon : ouverts pour la marche
      }
    }
  }

  key(x: number, y: number, z: number): number {
    return (x + 64) + 256 * ((z + 64) + 256 * (y + 64));
  }

  solid(x: number, y: number, z: number): boolean {
    const { bp } = this;
    if (y < 0) return true;
    const inside = x >= 0 && z >= 0 && x < bp.sx && z < bp.sz && y < bp.sy;
    if (!inside) return y <= 0 && y < bp.sy;
    const k = this.key(x, y, z);
    if (this.fence.has(k)) return true;
    if (this.door.has(k)) return false;
    const id = bp.blocks[x + bp.sx * (z + bp.sz * y)] as BlockId;
    if (id === BlockId.Air) return y === 0; // trou dans la fondation : le terrain est dessous
    return BLOCKS[id].solid;
  }

  /** Échelle dans la case (x, y, z). */
  ladder(x: number, y: number, z: number): boolean {
    return this.ladders.has(this.key(x, y, z));
  }

  /** On peut s'y tenir : sol plein dessous, 2 cases libres (le joueur fait 1,7). */
  standable(x: number, y: number, z: number): boolean {
    return this.solid(x, y - 1, z) && !this.solid(x, y, z) && !this.solid(x, y + 1, z);
  }

  inGrid(x: number, y: number, z: number): boolean {
    const { m, bp } = this;
    return x >= -m && z >= -m && x < bp.sx + m && z < bp.sz + m && y >= 1 && y < bp.sy + 2;
  }

  /** Cases atteignables (pieds) depuis (x, y, z). */
  reach(x: number, y: number, z: number): Set<number> {
    const seen = new Set<number>();
    if (!this.standable(x, y, z)) return seen;
    const queue: Array<[number, number, number]> = [[x, y, z]];
    seen.add(this.key(x, y, z));
    const push = (nx: number, ny: number, nz: number): void => {
      const k = this.key(nx, ny, nz);
      if (seen.has(k) || !this.inGrid(nx, ny, nz)) return;
      seen.add(k);
      queue.push([nx, ny, nz]);
    };
    while (queue.length) {
      const [cx, cy, cz] = queue.pop()!;
      // Échelle : on monte (jusqu'à avoir les pieds au-dessus du dernier barreau) et on descend.
      if (this.ladder(cx, cy, cz)) {
        if (!this.solid(cx, cy + 1, cz) && !this.solid(cx, cy + 2, cz)) push(cx, cy + 1, cz);
        if (this.ladder(cx, cy - 1, cz) || this.standable(cx, cy - 1, cz)) push(cx, cy - 1, cz);
      } else if (this.ladder(cx, cy - 1, cz)) push(cx, cy - 1, cz);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (this.standable(nx, cy, nz)) push(nx, cy, nz);
        // Entrer dans une échelle (pieds dedans, tête libre).
        else if (this.ladder(nx, cy, nz) && !this.solid(nx, cy + 1, nz)) push(nx, cy, nz);
        // Monter d'un bloc : place pour le saut au-dessus de soi (tête à ~2,95).
        else if (this.standable(nx, cy + 1, nz) && !this.solid(cx, cy + 2, cz)) push(nx, cy + 1, nz);
        // Descendre (on tombe sans dégât) : passage libre puis chute jusqu'au premier sol.
        else if (!this.solid(nx, cy, nz) && !this.solid(nx, cy + 1, nz)) {
          for (let ny = cy - 1; ny >= 1; ny--) {
            if (this.solid(nx, ny, nz)) break;
            if (this.standable(nx, ny, nz)) {
              push(nx, ny, nz);
              break;
            }
          }
        }
      }
    }
    return seen;
  }
}

export interface ValidationReport {
  errors: string[];
  /** Pour chaque pièce : cases de sol atteintes / cases de sol (hors trémies). */
  rooms: Array<{ name: string; reached: number; floor: number }>;
}

export function validateBlueprint(bp: Blueprint): ValidationReport {
  const errors: string[] = [];
  const err = (m: string): void => {
    errors.push(`${bp.id} : ${m}`);
  };
  if (bp.sx > MAX_SX || bp.sy > MAX_SY || bp.sz > MAX_SZ) err(`trop grand (${bp.sx}×${bp.sy}×${bp.sz})`);
  if (bp.blocks.length !== bp.sx * bp.sy * bp.sz) err('taille du tableau de blocs');
  const get = (x: number, y: number, z: number): BlockId =>
    x >= 0 && y >= 0 && z >= 0 && x < bp.sx && y < bp.sy && z < bp.sz ? (bp.blocks[x + bp.sx * (z + bp.sz * y)] as BlockId) : BlockId.Air;
  for (let i = 0; i < bp.blocks.length; i++) {
    const id = bp.blocks[i];
    if (!isValidBlockId(id) || id === BlockId.Bedrock) err(`id interdit ${id} (case ${i})`);
    else if (FURNITURE[id as BlockId]) err(`meuble ${BlockId[id]} dans les blocs (case ${i}) : il doit être dans « furniture »`);
  }

  // ---------- Meubles (portes, portillons, barrières) ----------
  const grid = new WalkGrid(bp);
  const occupied = new Set<number>();
  const doorAt = new Map<number, { rot: number; variant: boolean }>();
  for (const f of bp.furniture) {
    const def = FURNITURE[f.id];
    if (!def || !ALLOWED_FURNITURE.has(f.id)) {
      err(`meuble non autorisé ${BlockId[f.id]}`);
      continue;
    }
    for (let j = 0; j < def.h; j++) {
      const [x, y, z] = [f.x, f.y + j, f.z];
      if (x < 0 || z < 0 || y < 1 || x >= bp.sx || z >= bp.sz || y >= bp.sy) err(`${BlockId[f.id]} (${f.x},${f.y},${f.z}) hors limites`);
      else if (get(x, y, z) !== BlockId.Air) err(`${BlockId[f.id]} (${f.x},${f.y},${f.z}) : case ${j} occupée`);
      const k = grid.key(x, y, z);
      if (occupied.has(k)) err(`${BlockId[f.id]} (${f.x},${f.y},${f.z}) chevauche un autre meuble`);
      occupied.add(k);
    }
    if (f.id === BlockId.Ladder) {
      // Échelle : posée au sol ou sur une autre échelle, dos contre un bloc plein.
      if (!grid.solid(f.x, f.y - 1, f.z) && !grid.ladder(f.x, f.y - 1, f.z)) err(`échelle (${f.x},${f.y},${f.z}) sans sol ni échelle dessous`);
      const [bx, bz] = rotateXZ(0, -1, f.rot);
      if (!grid.solid(f.x + bx, f.y, f.z + bz)) err(`échelle (${f.x},${f.y},${f.z}) : pas de mur derrière`);
    } else if (!grid.solid(f.x, f.y - 1, f.z)) {
      err(`${BlockId[f.id]} (${f.x},${f.y},${f.z}) sans sol dessous`);
    }
    if (DOORS.has(f.id)) doorAt.set(grid.key(f.x, f.y, f.z), { rot: f.rot, variant: !!f.variant });
  }
  for (const f of bp.furniture) {
    if (!DOORS.has(f.id)) continue;
    const tag = `porte (${f.x},${f.y},${f.z})`;
    const [sx, sz] = rotateXZ(1, 0, f.rot);
    const [fx, fz] = rotateXZ(0, 1, f.rot);
    for (const s of [1, -1]) {
      const nx = f.x + sx * s;
      const nz = f.z + sz * s;
      // Côté : mur plein sur les 2 cases, ou l'autre battant d'une porte double.
      const partner = doorAt.get(grid.key(nx, f.y, nz));
      const isPartner = !!partner && partner.rot === f.rot && partner.variant !== !!f.variant && (f.variant ? s === -1 : s === 1);
      if (!isPartner) {
        for (let j = 0; j < 2; j++) if (!BLOCKS[get(nx, f.y + j, nz)].solid) err(`${tag} : pas de mur sur le côté (${nx},${f.y + j},${nz})`);
      }
      // Devant / derrière : passage libre (2 cases).
      const px = f.x + fx * s;
      const pz = f.z + fz * s;
      for (let j = 0; j < 2; j++) if (grid.solid(px, f.y + j, pz)) err(`${tag} : passage bouché en (${px},${f.y + j},${pz})`);
    }
  }

  // ---------- Pièces vides ----------
  const stairs = new Set(bp.stairs.map(([x, y, z]) => grid.key(x, y, z)));
  for (const r of bp.rooms) {
    for (const b of r.boxes) {
      if (b.y1 - b.y0 + 1 < 3) err(`${r.name} : plafond trop bas (${b.y1 - b.y0 + 1})`);
      for (let y = b.y0; y <= b.y1; y++) {
        for (let z = b.z0; z <= b.z1; z++) {
          for (let x = b.x0; x <= b.x1; x++) {
            const id = get(x, y, z);
            if (id === BlockId.Air || stairs.has(grid.key(x, y, z))) continue;
            err(`${r.name} : bloc ${BlockId[id]} dans la pièce (${x},${y},${z})`);
          }
        }
      }
    }
  }
  if (bp.rooms.length === 0) err('aucune pièce');
  const upper = bp.rooms.some((r) => r.boxes.some((b) => b.y0 > 1));
  if (upper && bp.stairs.length === 0 && !bp.furniture.some((f) => f.id === BlockId.Ladder)) err('étages sans escalier ni échelle');

  // ---------- Accessibilité ----------
  const reached = grid.reach(bp.entrance.x, 1, bp.entrance.z);
  if (reached.size === 0) err(`entrée (${bp.entrance.x}, ${bp.entrance.z}) : on ne peut pas s'y tenir`);
  const rooms: ValidationReport['rooms'] = [];
  for (const r of bp.rooms) {
    let floor = 0;
    let ok = 0;
    for (const b of r.boxes) {
      for (let z = b.z0; z <= b.z1; z++) {
        for (let x = b.x0; x <= b.x1; x++) {
          // Case de sol de la pièce (ou marche) : on cherche la position des pieds dans la boîte.
          for (let y = b.y0; y <= b.y1; y++) {
            if (!grid.standable(x, y, z)) continue;
            floor++;
            if (reached.has(grid.key(x, y, z))) ok++;
            break;
          }
        }
      }
    }
    rooms.push({ name: r.name, reached: ok, floor });
    if (floor === 0 || ok < floor * 0.9) err(`${r.name} : ${ok}/${floor} cases atteintes depuis l'entrée`);
  }
  return { errors, rooms };
}
