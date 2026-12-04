import {
  BlockId,
  CHUNK_SIZE,
  WORLD_SIZE_X,
  WORLD_SIZE_Y,
  WORLD_SIZE_Z,
  type RaycastHit,
  type VoxelWorld,
} from '../core/types';
import { BLOCKS, BLOCK_COUNT, isValidBlockId } from './blocks';
import { raycastVoxels, type Vec3Like } from './raycast';
import {
  FURNITURE,
  STATE_OPEN,
  furnitureCells,
  furnitureSolid,
  makeState,
  partCount,
  partOffset,
  stateOpen,
  statePart,
  stateRot,
  type FurnitureDef,
} from './furniture';

type ChangeListener = (x: number, y: number, z: number, id: BlockId) => void;
/** Ouverture / fermeture d'un meuble, notifiée pour sa case MAÎTRE. */
type StateListener = (x: number, y: number, z: number) => void;

/** Table « solide » par id, pour éviter un accès objet dans les boucles chaudes. */
const SOLID = new Uint8Array(BLOCK_COUNT);
for (let i = 0; i < BLOCK_COUNT; i++) SOLID[i] = BLOCKS[i as BlockId].solid ? 1 : 0;
/** Meubles dont la collision dépend de l'état (porte, trappe, portillon) : SOLID = 2. */
for (const f of Object.values(FURNITURE)) if (f && f.solid === 'closed') SOLID[f.id] = 2;

/** Meuble trouvé par World.furnitureAt : case maître, définition et état de la case maître. */
export interface FurnitureRef {
  def: FurnitureDef;
  x: number;
  y: number;
  z: number;
  state: number;
}

/**
 * Monde voxel en mémoire. Stockage plat : index = x + sizeX * (z + sizeZ * y).
 *
 * Hors limites :
 * - getBlock → Air, sauf y < 0 → Bedrock ;
 * - isSolid → true sur les côtés (murs invisibles) et en dessous, false au-dessus.
 */
export class World implements VoxelWorld {
  readonly sizeX: number;
  readonly sizeY: number;
  readonly sizeZ: number;
  /** Nombre de chunks par axe. */
  readonly chunksX: number;
  readonly chunksY: number;
  readonly chunksZ: number;
  /** Données brutes (lecture directe autorisée, écriture via setBlock / setBlockRaw). */
  readonly data: Uint8Array;
  /**
   * États des meubles, même index que `data` (voir engine/furniture.ts) ; 0 pour les blocs
   * normaux. Écriture via placeFurniture / setFurnitureOpen / load.
   */
  readonly states: Uint8Array;
  /**
   * Incrémenté à chaque changement EN BLOC (load, clear, génération) : les vues (rendu des
   * meubles) se reconstruisent alors entièrement.
   */
  bulkRevision = 0;

  private readonly listeners = new Set<ChangeListener>();
  private readonly stateListeners = new Set<StateListener>();
  private statesCache: Uint8Array | null = null;
  /** Chunks à remailler, clé = cx + chunksX * (cz + chunksZ * cy). */
  private readonly dirty = new Set<number>();
  /** Copie des blocs partagée par snapshot(), invalidée à chaque modification. */
  private snapshotCache: Uint8Array | null = null;
  /** > 0 pendant batch() : aucune notification par case. */
  private batchDepth = 0;
  /** Première case changée pendant batch() (null = rien n'a changé). */
  private batchFirst: [number, number, number, BlockId] | null = null;

  constructor(sizeX = WORLD_SIZE_X, sizeY = WORLD_SIZE_Y, sizeZ = WORLD_SIZE_Z) {
    if (sizeX % CHUNK_SIZE || sizeY % CHUNK_SIZE || sizeZ % CHUNK_SIZE) {
      throw new Error(`Taille du monde non multiple de ${CHUNK_SIZE}`);
    }
    this.sizeX = sizeX;
    this.sizeY = sizeY;
    this.sizeZ = sizeZ;
    this.chunksX = sizeX / CHUNK_SIZE;
    this.chunksY = sizeY / CHUNK_SIZE;
    this.chunksZ = sizeZ / CHUNK_SIZE;
    this.data = new Uint8Array(sizeX * sizeY * sizeZ);
    this.states = new Uint8Array(sizeX * sizeY * sizeZ);
  }

  inBounds(x: number, y: number, z: number): boolean {
    return x >= 0 && y >= 0 && z >= 0 && x < this.sizeX && y < this.sizeY && z < this.sizeZ;
  }

  index(x: number, y: number, z: number): number {
    return x + this.sizeX * (z + this.sizeZ * y);
  }

  getBlock(x: number, y: number, z: number): BlockId {
    x = Math.floor(x);
    y = Math.floor(y);
    z = Math.floor(z);
    if (y < 0) return BlockId.Bedrock;
    if (x < 0 || z < 0 || x >= this.sizeX || y >= this.sizeY || z >= this.sizeZ) return BlockId.Air;
    return this.data[x + this.sizeX * (z + this.sizeZ * y)] as BlockId;
  }

  isSolid(x: number, y: number, z: number): boolean {
    x = Math.floor(x);
    y = Math.floor(y);
    z = Math.floor(z);
    if (y < 0) return true;
    if (x < 0 || z < 0 || x >= this.sizeX || z >= this.sizeZ) return true; // murs invisibles
    if (y >= this.sizeY) return false;
    const i = x + this.sizeX * (z + this.sizeZ * y);
    const s = SOLID[this.data[i]];
    if (s === 2) return furnitureSolid(FURNITURE[this.data[i] as BlockId]!, this.states[i]);
    return s === 1;
  }

  /** État (octet) de la case ; 0 hors limites. */
  getState(x: number, y: number, z: number): number {
    if (!this.inBounds(x, y, z)) return 0;
    return this.states[x + this.sizeX * (z + this.sizeZ * y)];
  }

  /**
   * Pose / casse un bloc. Renvoie false (et ne fait rien) si : hors limites, id invalide,
   * id = Bedrock, bloc actuel non cassable (bedrock), ou aucun changement.
   */
  setBlock(x: number, y: number, z: number, id: BlockId): boolean {
    if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z)) return false;
    if (!this.inBounds(x, y, z)) return false;
    if (!isValidBlockId(id) || id === BlockId.Bedrock) return false;
    const i = x + this.sizeX * (z + this.sizeZ * y);
    const current = this.data[i] as BlockId;
    if (current === id) return false;
    if (current !== BlockId.Air && !BLOCKS[current].breakable) return false;
    // Toucher une case de meuble enlève TOUT le meuble (jamais de demi-lit).
    if (FURNITURE[current]) {
      this.removeFurniture(x, y, z);
      if (id === BlockId.Air) return true;
    }
    this.write(i, x, y, z, id, 0);
    return true;
  }

  /** Écrit une case et son état, marque le chunk et notifie. */
  private write(i: number, x: number, y: number, z: number, id: BlockId, state: number): void {
    this.data[i] = id;
    if (this.states[i] !== state) {
      this.states[i] = state;
      this.statesCache = null;
    }
    this.snapshotCache = null;
    this.markBlockDirty(x, y, z);
    if (this.batchDepth === 0) for (const cb of this.listeners) cb(x, y, z, id);
    else if (!this.batchFirst) this.batchFirst = [x, y, z, id];
  }

  // ---------- Meubles ----------

  /**
   * Cases libres pour un meuble : dans le monde, et Air (ou Eau, comme pour un bloc).
   * `blocked` (optionnel) : refus supplémentaire par case (ex. la case chevauche le joueur).
   */
  canPlaceFurniture(
    x: number, y: number, z: number, id: BlockId, rot: number,
    blocked?: (x: number, y: number, z: number) => boolean,
  ): boolean {
    const f = FURNITURE[id];
    if (!f) return false;
    for (const [cx, cy, cz] of furnitureCells(f, x, y, z, rot)) {
      if (!this.inBounds(cx, cy, cz)) return false;
      const cur = this.data[this.index(cx, cy, cz)];
      if (cur !== BlockId.Air && cur !== BlockId.Water) return false;
      if (blocked?.(cx, cy, cz)) return false;
    }
    return true;
  }

  /**
   * Pose un meuble dont la case maître est (x, y, z), orienté `rot` (voir rotFromYaw).
   * Toutes les cases doivent être libres (canPlaceFurniture) ; sinon rien n'est posé (false).
   */
  placeFurniture(
    x: number, y: number, z: number, id: BlockId, rot: number, variant = false,
    blocked?: (x: number, y: number, z: number) => boolean,
  ): boolean {
    if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z)) return false;
    if (!this.canPlaceFurniture(x, y, z, id, rot, blocked)) return false;
    const f = FURNITURE[id]!;
    // Case maître en dernier : quand la vue la voit apparaître, tout le meuble est là.
    const cells = furnitureCells(f, x, y, z, rot);
    for (let part = cells.length - 1; part >= 0; part--) {
      const [cx, cy, cz] = cells[part];
      this.write(this.index(cx, cy, cz), cx, cy, cz, id, makeState(rot, part, false, variant));
    }
    return true;
  }

  /**
   * Meuble occupant la case (x, y, z) (n'importe laquelle de ses cases), ou null.
   * La case maître est retrouvée grâce à l'index de case et à l'orientation stockés.
   */
  furnitureAt(x: number, y: number, z: number): FurnitureRef | null {
    if (!this.inBounds(x, y, z)) return null;
    const i = this.index(x, y, z);
    const f = FURNITURE[this.data[i] as BlockId];
    if (!f) return null;
    const s = this.states[i];
    const [dx, dy, dz] = partOffset(f, statePart(s), stateRot(s));
    const mx = x - dx;
    const my = y - dy;
    const mz = z - dz;
    if (!this.inBounds(mx, my, mz)) return null;
    const mi = this.index(mx, my, mz);
    if (this.data[mi] !== f.id || statePart(this.states[mi]) !== 0) return null;
    return { def: f, x: mx, y: my, z: mz, state: this.states[mi] };
  }

  /**
   * Enlève le meuble qui occupe (x, y, z) : toutes ses cases redeviennent de l'air. Renvoie le
   * meuble enlevé, ou null s'il n'y en a pas (une case orpheline est alors vidée seule).
   */
  removeFurniture(x: number, y: number, z: number): FurnitureRef | null {
    if (!this.inBounds(x, y, z)) return null;
    const i = this.index(x, y, z);
    const id = this.data[i] as BlockId;
    if (!FURNITURE[id]) return null;
    const ref = this.furnitureAt(x, y, z);
    if (!ref) {
      this.write(i, x, y, z, BlockId.Air, 0);
      return null;
    }
    // Case maître en premier : la vue retire le meuble dès la première notification.
    for (const [cx, cy, cz] of furnitureCells(ref.def, ref.x, ref.y, ref.z, stateRot(ref.state))) {
      if (!this.inBounds(cx, cy, cz)) continue;
      const ci = this.index(cx, cy, cz);
      if (this.data[ci] !== id) continue;
      this.write(ci, cx, cy, cz, BlockId.Air, 0);
    }
    return ref;
  }

  /**
   * Ouvre / ferme le meuble occupant (x, y, z). Le bit « ouvert » est écrit dans TOUTES ses
   * cases (la collision est lue case par case). Renvoie false si rien n'a changé.
   */
  setFurnitureOpen(x: number, y: number, z: number, open: boolean): boolean {
    const ref = this.furnitureAt(x, y, z);
    if (!ref || !ref.def.openable || stateOpen(ref.state) === open) return false;
    for (const [cx, cy, cz] of furnitureCells(ref.def, ref.x, ref.y, ref.z, stateRot(ref.state))) {
      if (!this.inBounds(cx, cy, cz)) continue;
      const ci = this.index(cx, cy, cz);
      if (this.data[ci] !== ref.def.id) continue;
      this.states[ci] = open ? this.states[ci] | STATE_OPEN : this.states[ci] & ~STATE_OPEN;
    }
    this.statesCache = null;
    if (this.batchDepth === 0) for (const cb of this.stateListeners) cb(ref.x, ref.y, ref.z);
    else if (!this.batchFirst) this.batchFirst = [ref.x, ref.y, ref.z, ref.def.id];
    return true;
  }

  /**
   * Change l'état d'une case de meuble d'UNE case (ex. étape de pousse d'une culture) : chunk
   * marqué et écouteurs onChange appelés comme pour une pose. Renvoie false si rien ne change.
   */
  setCellState(x: number, y: number, z: number, state: number): boolean {
    if (!this.inBounds(x, y, z)) return false;
    const i = this.index(x, y, z);
    const f = FURNITURE[this.data[i] as BlockId];
    if (!f || partCount(f) !== 1 || this.states[i] === (state & 0x7f)) return false;
    this.write(i, x, y, z, this.data[i] as BlockId, state & 0x7f);
    return true;
  }

  /** Appelé après chaque ouverture / fermeture (case maître). Renvoie le désabonnement. */
  onStateChange(cb: StateListener): () => void {
    this.stateListeners.add(cb);
    return () => {
      this.stateListeners.delete(cb);
    };
  }

  /** Copie PARTAGÉE des états (comme snapshot() pour les blocs). Ne pas la modifier. */
  statesSnapshot(): Uint8Array {
    if (!this.statesCache) this.statesCache = this.states.slice();
    return this.statesCache;
  }

  /** Remet tous les états à zéro (génération d'un monde : aucun meuble). */
  clearStates(): void {
    this.states.fill(0);
    this.statesCache = null;
    this.snapshotCache = null;
    this.bulkRevision++;
  }

  /**
   * Écriture brute pour la génération : aucune vérification de règle, aucune notification,
   * aucun chunk marqué. Appeler markAllDirty() ensuite.
   */
  setBlockRaw(x: number, y: number, z: number, id: BlockId): void {
    if (!this.inBounds(x, y, z)) return;
    const i = x + this.sizeX * (z + this.sizeZ * y);
    this.data[i] = id;
    if (this.states[i] !== 0) {
      this.states[i] = 0;
      this.statesCache = null;
    }
    this.snapshotCache = null;
  }

  /** Vide le monde (tout en Air) et marque tous les chunks. */
  clear(): void {
    this.data.fill(BlockId.Air);
    this.snapshotCache = null;
    this.clearStates();
    this.markAllDirty();
  }

  /** Vrai si le point (x, y, z) est dans une échelle (le joueur y grimpe). */
  isClimbable(x: number, y: number, z: number): boolean {
    return this.getBlock(x, y, z) === BlockId.Ladder;
  }

  /** Vrai si le bloc contenant le point (x, y, z) est de l'eau (nage du joueur, voile bleu). */
  isWater(x: number, y: number, z: number): boolean {
    return this.getBlock(x, y, z) === BlockId.Water;
  }

  /**
   * Visée : depuis l'extérieur, l'eau arrête le rayon comme un bloc (on la casse, ou on pose
   * contre elle). Si l'ŒIL est dans l'eau, l'eau qui l'entoure est traversée (on vise le fond
   * ou la berge, pour construire sous l'eau) ; voir `ignore` dans raycastVoxels.
   */
  private eyeIgnore(origin: Vec3Like): number {
    return this.getBlock(origin.x, origin.y, origin.z) === BlockId.Water ? BlockId.Water : -1;
  }

  raycast(origin: Vec3Like, dir: Vec3Like, maxDist: number): RaycastHit | null {
    return raycastVoxels(this.rawGet, this.sizeX, this.sizeY, this.sizeZ, origin, dir, maxDist, undefined, this.eyeIgnore(origin));
  }

  /**
   * Comme raycast(), sans allocation : remplit et renvoie `out` (ou `null` si rien n'est touché).
   * `ignore` (optionnel) : id traversé tant que le rayon n'a pas rencontré d'air, à la place de
   * l'eau autour de l'œil (ex. le lit dans lequel l'enfant est couché, l'œil dans sa case).
   */
  raycastInto(origin: Vec3Like, dir: Vec3Like, maxDist: number, out: RaycastHit, ignore?: number): RaycastHit | null {
    return raycastVoxels(this.rawGet, this.sizeX, this.sizeY, this.sizeZ, origin, dir, maxDist, out, ignore ?? this.eyeIgnore(origin));
  }

  /** Lecture sans contrôle (coordonnées dans le volume), créée une fois pour le raycast. */
  private readonly rawGet = (x: number, y: number, z: number): number =>
    this.data[x + this.sizeX * (z + this.sizeZ * y)];

  /**
   * ÉCRITURE GROUPÉE (pose d'un bâtiment : des milliers de cases). Pendant `fn`, les règles de
   * setBlock / placeFurniture s'appliquent et les chunks sont marqués, mais aucun écouteur n'est
   * appelé case par case. À la fin, s'il y a eu des changements, `bulkRevision` est incrémenté
   * (les vues se reconstruisent une fois) et chaque écouteur onChange reçoit UNE notification
   * (première case changée) ; onStateChange n'est pas appelé (la révision suffit).
   */
  batch<T>(fn: () => T): T {
    if (this.batchDepth === 0) this.batchFirst = null;
    this.batchDepth++;
    try {
      return fn();
    } finally {
      this.batchDepth--;
      const first = this.batchFirst;
      if (this.batchDepth === 0 && first) {
        this.batchFirst = null;
        this.bulkRevision++;
        for (const cb of this.listeners) cb(first[0], first[1], first[2], first[3]);
      }
    }
  }

  onChange(cb: ChangeListener): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  serialize(): Uint8Array {
    return this.data.slice();
  }

  /**
   * Comme serialize(), mais la copie est PARTAGÉE et réutilisée tant qu'aucun bloc ne change
   * (sauvegarde fréquente sans recopier ~440 Ko). Ne pas la modifier.
   */
  snapshot(): Uint8Array {
    if (!this.snapshotCache) this.snapshotCache = this.data.slice();
    return this.snapshotCache;
  }

  /**
   * Charge blocs et états (`states` absent = sauvegarde v1 : tout à zéro). Les états des blocs
   * normaux sont remis à zéro et les meubles incohérents (case sans sa case maître, sauvegarde
   * abîmée) sont enlevés : on ne charge jamais un demi-meuble.
   */
  load(data: Uint8Array, states?: Uint8Array): void {
    if (data.length !== this.data.length) {
      throw new Error(`Taille de sauvegarde invalide : ${data.length} au lieu de ${this.data.length}`);
    }
    if (states && states.length !== this.states.length) {
      throw new Error(`Taille des états invalide : ${states.length} au lieu de ${this.states.length}`);
    }
    let furniture = false;
    for (let i = 0; i < data.length; i++) {
      // Valeurs inconnues (sauvegarde corrompue / future) → Air.
      const id = data[i] < BLOCK_COUNT ? data[i] : BlockId.Air;
      this.data[i] = id;
      const isF = FURNITURE[id as BlockId] !== undefined;
      this.states[i] = isF && states ? states[i] & 0x7f : 0;
      if (isF) furniture = true;
    }
    if (furniture) this.sanitizeFurniture();
    this.snapshotCache = null;
    this.statesCache = null;
    this.bulkRevision++;
    this.markAllDirty();
  }

  /** Vide les cases de meuble dont l'emprise n'est pas complète et cohérente. */
  private sanitizeFurniture(): void {
    const { sizeX, sizeZ } = this;
    for (let i = 0; i < this.data.length; i++) {
      const f = FURNITURE[this.data[i] as BlockId];
      if (!f) continue;
      const x = i % sizeX;
      const z = Math.floor(i / sizeX) % sizeZ;
      const y = Math.floor(i / (sizeX * sizeZ));
      const ref = statePart(this.states[i]) < partCount(f) ? this.furnitureAt(x, y, z) : null;
      // Toutes les cases du meuble doivent exister, avec le même id et la même orientation.
      const ok = !!ref && furnitureCells(f, ref.x, ref.y, ref.z, stateRot(ref.state)).every(([cx, cy, cz], part) => {
        if (!this.inBounds(cx, cy, cz)) return false;
        const ci = this.index(cx, cy, cz);
        const cs = this.states[ci];
        return this.data[ci] === f.id && statePart(cs) === part && stateRot(cs) === stateRot(ref.state);
      });
      if (!ok) {
        this.data[i] = BlockId.Air;
        this.states[i] = 0;
      }
    }
  }

  // ---------- Chunks sales ----------

  /** Marque le chunk contenant (x,y,z) et ses voisins si le bloc est en bordure (y compris diagonaux, pour l'AO). */
  markBlockDirty(x: number, y: number, z: number): void {
    const cx = (x / CHUNK_SIZE) | 0;
    const cy = (y / CHUNK_SIZE) | 0;
    const cz = (z / CHUNK_SIZE) | 0;
    const lx = x - cx * CHUNK_SIZE;
    const ly = y - cy * CHUNK_SIZE;
    const lz = z - cz * CHUNK_SIZE;
    const x0 = lx === 0 ? -1 : 0;
    const x1 = lx === CHUNK_SIZE - 1 ? 1 : 0;
    const y0 = ly === 0 ? -1 : 0;
    const y1 = ly === CHUNK_SIZE - 1 ? 1 : 0;
    const z0 = lz === 0 ? -1 : 0;
    const z1 = lz === CHUNK_SIZE - 1 ? 1 : 0;
    for (let oy = y0; oy <= y1; oy++) {
      for (let oz = z0; oz <= z1; oz++) {
        for (let ox = x0; ox <= x1; ox++) this.markChunkDirty(cx + ox, cy + oy, cz + oz);
      }
    }
  }

  markChunkDirty(cx: number, cy: number, cz: number): void {
    if (cx < 0 || cy < 0 || cz < 0 || cx >= this.chunksX || cy >= this.chunksY || cz >= this.chunksZ) return;
    this.dirty.add(cx + this.chunksX * (cz + this.chunksZ * cy));
  }

  markAllDirty(): void {
    for (let cy = 0; cy < this.chunksY; cy++) {
      for (let cz = 0; cz < this.chunksZ; cz++) {
        for (let cx = 0; cx < this.chunksX; cx++) this.markChunkDirty(cx, cy, cz);
      }
    }
  }

  hasDirtyChunks(): boolean {
    return this.dirty.size > 0;
  }

  /** Renvoie et vide l'ensemble des chunks à remailler (ordre d'insertion). */
  takeDirtyChunks(): Array<[number, number, number]> {
    const out: Array<[number, number, number]> = [];
    const cxz = this.chunksX * this.chunksZ;
    for (const key of this.dirty) {
      const cy = Math.floor(key / cxz);
      const rem = key - cy * cxz;
      const cz = Math.floor(rem / this.chunksX);
      const cx = rem - cz * this.chunksX;
      out.push([cx, cy, cz]);
    }
    this.dirty.clear();
    return out;
  }
}
