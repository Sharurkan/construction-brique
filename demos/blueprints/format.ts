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
import { BlockId } from '../../src/core/types';
import { rotateXZ, type Rot } from '../../src/engine/furniture';

/** Limites d'un plan (le monde fait 96 × 48 × 96). */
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
}

/** Outil de construction : pose de blocs en coordonnées locales, puis build(). */
export class Builder {
  readonly blocks: Uint8Array;
  private readonly furniture: FurnitureSpec[] = [];
  private readonly rooms: RoomSpec[] = [];
  private readonly stairCells = new Map<number, [number, number, number]>();
  private entrance = { x: 0, z: 0 };
  private cutLevels: number[] = [];
  private floors = 1;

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
    for (let i = 1; i <= n; i++) {
      const cx = x + dx * (i - 1);
      const cz = z + dz * (i - 1);
      for (let y = columns ? floorY : floorY + i - 1; y <= floorY + i - 1; y++) this.step(cx, y, cz, id);
      this.set(cx, floorY + n, cz, BlockId.Air);
    }
    return this;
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
  };
}

/** Raccourci : boîte. */
export function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box {
  return { x0, y0, z0, x1, y1, z1 };
}
