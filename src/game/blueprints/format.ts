/**
 * PLANS (bâtiments tout faits) : format de données et outil de construction.
 *
 * Un plan est une petite boîte de sx × sy × sz cases en coordonnées LOCALES :
 *   x = largeur (est), y = hauteur, z = profondeur ; l'ENTRÉE est du côté +Z (le « devant »).
 *   y = 0 est la couche de FONDATION : elle remplace la case de surface du terrain (herbe…),
 *   le plancher du rez-de-chaussée est donc au ras du sol (on entre sans marche).
 *
 * Données (pensées pour l'intégration au jeu, sans Three ni DOM) :
 *   - `blocks` : un octet BlockId par case, index = x + sx * (z + sz * y) (même ordre que World) ;
 *     les cases des portes / barrières y sont de l'AIR ;
 *   - `furniture` : portes (DoorWood / DoorGlass, 2 cases de haut), portillons (Gate) et barrières
 *     (Fence) avec leur orientation (même convention que engine/furniture.ts : 0 → l'avant regarde
 *     +Z) et la variante (porte double : gonds à droite) ;
 *   - `rooms` : pièces (boîtes d'air) qui doivent rester VIDES, pour la validation et la vue coupe ;
 *   - `stairs` : cases des marches (les seuls blocs pleins autorisés dans une pièce) ;
 *   - `entrance` : case dehors, devant la porte principale (vue « entrer »).
 * Forme compacte sérialisable (JSON) : voir encodeBlueprint / decodeBlueprint (RLE par couche).
 */
import { BlockId } from '../../core/types';
import { rotateXZ, type Rot } from '../../engine/furniture';

/** Limites d'un plan (le monde fait 192 × 48 × 192). */
export const MAX_SX = 24;
export const MAX_SY = 20;
export const MAX_SZ = 24;

export interface FurnitureSpec {
  x: number;
  y: number;
  z: number;
  id: BlockId;
  rot: Rot;
  /** Porte : gonds à droite (2e battant d'une porte double). */
  variant?: boolean;
}

/** Boîte inclusive en coordonnées locales. */
export interface Box {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
}

export interface RoomSpec {
  name: string;
  /** Une ou plusieurs boîtes d'air (y0 = premier niveau d'air au-dessus du plancher). */
  boxes: Box[];
}

export interface Blueprint {
  id: string;
  name: string;
  /** Emoji de secours (la palette du jeu utilisera la miniature rendue). */
  emoji: string;
  sx: number;
  sy: number;
  sz: number;
  blocks: Uint8Array;
  furniture: FurnitureSpec[];
  rooms: RoomSpec[];
  stairs: Array<[number, number, number]>;
  entrance: { x: number; z: number };
  /** Nombre d'étages accessibles (affichage). */
  floors: number;
  /** Hauteurs (y local) proposées pour la vue coupe, du bas vers le haut. */
  cutLevels: number[];
  /** Trémies d'escalier (entourées de barrières par le Builder, voir railings). */
  wells: Stairwell[];
  /** Ouvrage d'extérieur (pont…) : aucune porte exigée. */
  outdoor?: boolean;
}

/**
 * Trémie : trou dans la dalle `y` (cases `cells`) au-dessus d'un escalier. `landing` : cases de
 * sol par lesquelles on arrive en haut des marches (jamais barrées).
 */
export interface Stairwell {
  y: number;
  cells: Array<[number, number]>;
  landing: Array<[number, number]>;
}

const copyCells = (c: Array<[number, number]>): Array<[number, number]> => c.map(([a, b]) => [a, b]);

/** Outil de construction : pose de blocs en coordonnées locales, puis build(). */
export class Builder {
  readonly blocks: Uint8Array;
  private readonly furniture: FurnitureSpec[] = [];
  private readonly rooms: RoomSpec[] = [];
  private readonly stairCells = new Map<number, [number, number, number]>();
  private entrance = { x: 0, z: 0 };
  private cutLevels: number[] = [];
  private floors = 1;
  private readonly wells: Stairwell[] = [];
  private outdoor = false;

  constructor(readonly sx: number, readonly sy: number, readonly sz: number) {
    this.blocks = new Uint8Array(sx * sy * sz);
  }

  inBounds(x: number, y: number, z: number): boolean {
    return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz;
  }

  idx(x: number, y: number, z: number): number {
    return x + this.sx * (z + this.sz * y);
  }

  get(x: number, y: number, z: number): BlockId {
    return this.inBounds(x, y, z) ? (this.blocks[this.idx(x, y, z)] as BlockId) : BlockId.Air;
  }

  set(x: number, y: number, z: number, id: BlockId): this {
    if (this.inBounds(x, y, z)) this.blocks[this.idx(x, y, z)] = id;
    return this;
  }

  /** Remplit une boîte (bornes incluses, dans n'importe quel ordre). */
  fill(xa: number, ya: number, za: number, xb: number, yb: number, zb: number, id: BlockId): this {
    const [x0, x1] = xa <= xb ? [xa, xb] : [xb, xa];
    const [y0, y1] = ya <= yb ? [ya, yb] : [yb, ya];
    const [z0, z1] = za <= zb ? [za, zb] : [zb, za];
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.set(x, y, z, id);
    return this;
  }

  clear(xa: number, ya: number, za: number, xb: number, yb: number, zb: number): this {
    return this.fill(xa, ya, za, xb, yb, zb, BlockId.Air);
  }

  /** Murs d'un rectangle (périmètre) de y0 à y1 ; `corner` : matériau des 4 coins. */
  walls(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, id: BlockId, corner = id): this {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        this.set(x, y, z0, id);
        this.set(x, y, z1, id);
      }
      for (let z = z0; z <= z1; z++) {
        this.set(x0, y, z, id);
        this.set(x1, y, z, id);
      }
      for (const [cx, cz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) this.set(cx, y, cz, corner);
    }
    return this;
  }

  /** Applique `fn` à chaque case (x, y, z) d'une boîte. */
  each(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, fn: (x: number, y: number, z: number) => void): this {
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) fn(x, y, z);
    return this;
  }

  /**
   * Porte de 2 cases (DoorWood / DoorGlass) : les 2 cases deviennent de l'air (ouverture dans le
   * mur) et la porte est notée. `rot` : 0 → l'avant regarde +Z.
   */
  door(x: number, y: number, z: number, rot: Rot, id: BlockId = BlockId.DoorWood, variant = false): this {
    this.set(x, y, z, BlockId.Air).set(x, y + 1, z, BlockId.Air);
    this.furniture.push({ x, y, z, id, rot, variant: variant || undefined });
    return this;
  }

  /**
   * Porte double : battant normal en (x, y, z), second battant (gonds à droite) sur la case à
   * droite du premier vu de devant (même convention que le jeu, voir rightNeighbor).
   */
  doubleDoor(x: number, y: number, z: number, rot: Rot, id: BlockId = BlockId.DoorWood): this {
    const [dx, dz] = rotateXZ(1, 0, rot);
    return this.door(x, y, z, rot, id).door(x + dx, y, z + dz, rot, id, true);
  }

  /** Barrière / portillon (1 case). */
  fence(x: number, y: number, z: number, id: BlockId = BlockId.Fence, rot: Rot = 0): this {
    this.set(x, y, z, BlockId.Air);
    this.furniture.push({ x, y, z, id, rot });
    return this;
  }

  /**
   * Échelle de y0 à y1 (une case d'échelle par niveau), dos contre le mur : `rot` 0 → le mur est
   * côté −Z, l'échelle regarde +Z (comme une porte). Les cases deviennent de l'air.
   */
  ladder(x: number, y0: number, y1: number, z: number, rot: Rot = 0): this {
    for (let y = y0; y <= y1; y++) {
      this.set(x, y, z, BlockId.Air);
      this.furniture.push({ x, y, z, id: BlockId.Ladder, rot });
    }
    return this;
  }

  /** Ouvrage d'extérieur (pont…) : aucune porte exigée. */
  setOutdoor(): this {
    this.outdoor = true;
    return this;
  }

  room(name: string, ...boxes: Box[]): this {
    this.rooms.push({ name, boxes });
    return this;
  }

  /** Marche : bloc plein noté comme case d'escalier. */
  step(x: number, y: number, z: number, id: BlockId): this {
    this.set(x, y, z, id);
    this.stairCells.set(this.idx(x, y, z), [x, y, z]);
    return this;
  }

  /**
   * Volée droite de `n` marches pleines (colonnes) qui part de (x, z) dans la direction (dx, dz),
   * depuis un plancher dont le premier niveau d'air est `floorY`. La marche i (1..n) monte d'un
   * bloc ; la case suivante (i = n + 1) est le palier, au niveau de la dalle `floorY + n`.
   * La dalle au-dessus des marches est percée (trémie) : place pour la tête et le saut.
   */
  flight(x: number, z: number, dx: number, dz: number, floorY: number, n: number, id: BlockId, columns = true): this {
    const cells: Array<[number, number]> = [];
    for (let i = 1; i <= n; i++) {
      const cx = x + dx * (i - 1);
      const cz = z + dz * (i - 1);
      for (let y = columns ? floorY : floorY + i - 1; y <= floorY + i - 1; y++) this.step(cx, y, cz, id);
      this.set(cx, floorY + n, cz, BlockId.Air);
      cells.push([cx, cz]);
    }
    return this.stairwell(floorY + n, cells, [[x + dx * n, z + dz * n]]);
  }

  /** Déclare une trémie (trou déjà percé dans la dalle `y`) ; `landing` : arrivée en haut. */
  stairwell(y: number, cells: Array<[number, number]>, landing: Array<[number, number]>): this {
    this.wells.push({ y, cells: copyCells(cells), landing: copyCells(landing) });
    return this;
  }

  /**
   * RAMBARDES : une barrière sur chaque case de plancher qui borde une trémie (sauf l'arrivée de
   * l'escalier), pour ne pas retomber à l'étage du dessous en marchant à l'étage. Seulement sur
   * un vrai plancher (dalle pleine, 2 cases d'air au-dessus, pas une marche ni un meuble).
   */
  private railings(): void {
    for (const w of this.wells) {
      const skip = new Set([...w.cells, ...w.landing].map(([x, z]) => `${x},${z}`));
      for (const [hx, hz] of w.cells) {
        if (this.get(hx, w.y, hz) !== BlockId.Air) continue; // pas de trou : rien à barrer
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const x = hx + dx;
          const z = hz + dz;
          const y = w.y + 1;
          if (skip.has(`${x},${z}`) || !this.inBounds(x, y + 1, z)) continue;
          skip.add(`${x},${z}`);
          const floor = this.get(x, w.y, z);
          if (floor === BlockId.Air || floor === BlockId.Water) continue;
          if (this.get(x, y, z) !== BlockId.Air || this.get(x, y + 1, z) !== BlockId.Air) continue;
          if (this.stairCells.has(this.idx(x, y, z))) continue;
          if (this.furniture.some((f) => f.x === x && f.z === z && Math.abs(f.y - y) <= 1)) continue;
          this.fence(x, y, z);
        }
      }
    }
  }

  setEntrance(x: number, z: number): this {
    this.entrance = { x, z };
    return this;
  }

  setCuts(...levels: number[]): this {
    this.cutLevels = levels;
    return this;
  }

  setFloors(n: number): this {
    this.floors = n;
    return this;
  }

  build(id: string, name: string, emoji: string): Blueprint {
    this.railings();
    return {
      id,
      name,
      emoji,
      sx: this.sx,
      sy: this.sy,
      sz: this.sz,
      blocks: this.blocks,
      furniture: this.furniture.slice(),
      rooms: this.rooms.slice(),
      stairs: Array.from(this.stairCells.values()),
      entrance: { ...this.entrance },
      floors: this.floors,
      cutLevels: this.cutLevels.length ? this.cutLevels : [this.sy],
      wells: this.wells.map((w) => ({ y: w.y, cells: copyCells(w.cells), landing: copyCells(w.landing) })),
      ...(this.outdoor ? { outdoor: true } : {}),
    };
  }
}

/** Nombre de blocs pleins (hors air) + meubles (portes comptées une fois). */
export function blockCount(bp: Blueprint): { blocks: number; furniture: number } {
  let n = 0;
  for (let i = 0; i < bp.blocks.length; i++) if (bp.blocks[i] !== BlockId.Air) n++;
  return { blocks: n, furniture: bp.furniture.length };
}

// ---------- Rotation (pose tournée de r × 90°) ----------

/** Dimensions au sol après rotation. */
export function rotatedSize(bp: Blueprint, rot: number): { sx: number; sz: number } {
  return rot & 1 ? { sx: bp.sz, sz: bp.sx } : { sx: bp.sx, sz: bp.sz };
}

/**
 * Case locale (x, z) → case dans la boîte tournée (toujours dans [0, sx') × [0, sz')).
 * Même sens que rotateXZ (donc que l'orientation des meubles) : une porte d'orientation r devient
 * (r + rot) & 3 et garde sa variante.
 */
export function rotateCell(bp: Blueprint, x: number, z: number, rot: number): [number, number] {
  switch (rot & 3) {
    case 0: return [x, z];
    case 1: return [z, bp.sx - 1 - x];
    case 2: return [bp.sx - 1 - x, bp.sz - 1 - z];
    default: return [bp.sz - 1 - z, x];
  }
}

// ---------- Forme compacte (JSON) ----------

/**
 * Plan sérialisé : palette d'ids + RLE de toutes les couches (paires [index palette, longueur]),
 * meubles en tuples [x, y, z, id, rot, variant]. ~1 à 4 Ko par plan en JSON.
 */
export interface BlueprintData {
  v: 1;
  id: string;
  name: string;
  emoji: string;
  size: [number, number, number];
  palette: number[];
  rle: number[];
  furniture: Array<[number, number, number, number, number, 0 | 1]>;
  rooms: Array<{ name: string; boxes: Array<[number, number, number, number, number, number]> }>;
  stairs: Array<[number, number, number]>;
  entrance: [number, number];
  floors: number;
  cuts: number[];
  /** Trémies [y, cases, arrivée] (absent = aucune). */
  wells?: Array<[number, Array<[number, number]>, Array<[number, number]>]>;
  /** Ouvrage d'extérieur (absent = bâtiment). */
  outdoor?: 1;
}

export function encodeBlueprint(bp: Blueprint): BlueprintData {
  const palette: number[] = [];
  const rle: number[] = [];
  let cur = -1;
  let run = 0;
  for (let i = 0; i < bp.blocks.length; i++) {
    let p = palette.indexOf(bp.blocks[i]);
    if (p < 0) p = palette.push(bp.blocks[i]) - 1;
    if (p === cur) run++;
    else {
      if (run) rle.push(cur, run);
      cur = p;
      run = 1;
    }
  }
  if (run) rle.push(cur, run);
  return {
    v: 1,
    id: bp.id,
    name: bp.name,
    emoji: bp.emoji,
    size: [bp.sx, bp.sy, bp.sz],
    palette,
    rle,
    furniture: bp.furniture.map((f) => [f.x, f.y, f.z, f.id, f.rot, f.variant ? 1 : 0]),
    rooms: bp.rooms.map((r) => ({ name: r.name, boxes: r.boxes.map((b) => [b.x0, b.y0, b.z0, b.x1, b.y1, b.z1]) })),
    stairs: bp.stairs.map((s) => [...s] as [number, number, number]),
    entrance: [bp.entrance.x, bp.entrance.z],
    floors: bp.floors,
    cuts: bp.cutLevels.slice(),
    wells: bp.wells.map((w) => [w.y, copyCells(w.cells), copyCells(w.landing)]),
    ...(bp.outdoor ? { outdoor: 1 as const } : {}),
  };
}

export function decodeBlueprint(d: BlueprintData): Blueprint {
  const [sx, sy, sz] = d.size;
  const blocks = new Uint8Array(sx * sy * sz);
  let o = 0;
  for (let i = 0; i < d.rle.length; i += 2) {
    blocks.fill(d.palette[d.rle[i]], o, o + d.rle[i + 1]);
    o += d.rle[i + 1];
  }
  if (o !== blocks.length) throw new Error(`Plan ${d.id} : ${o} cases au lieu de ${blocks.length}`);
  return {
    id: d.id,
    name: d.name,
    emoji: d.emoji,
    sx,
    sy,
    sz,
    blocks,
    furniture: d.furniture.map(([x, y, z, id, rot, v]) => ({ x, y, z, id: id as BlockId, rot: (rot & 3) as Rot, variant: v ? true : undefined })),
    rooms: d.rooms.map((r) => ({
      name: r.name,
      boxes: r.boxes.map(([x0, y0, z0, x1, y1, z1]) => ({ x0, y0, z0, x1, y1, z1 })),
    })),
    stairs: d.stairs.map((s) => [...s] as [number, number, number]),
    entrance: { x: d.entrance[0], z: d.entrance[1] },
    floors: d.floors,
    cutLevels: d.cuts.slice(),
    wells: (d.wells ?? []).map(([y, cells, landing]) => ({ y, cells: copyCells(cells), landing: copyCells(landing) })),
    ...(d.outdoor ? { outdoor: true } : {}),
  };
}

/** Raccourci : boîte. */
export function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box {
  return { x0, y0, z0, x1, y1, z1 };
}
