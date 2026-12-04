/**
 * Contrats partagés entre modules. Toute modification doit passer par l'orchestrateur.
 * Repère : X = est, Y = haut, Z = sud. Un bloc occupe [x, x+1) × [y, y+1) × [z, z+1).
 */

// ---------- Blocs ----------
export enum BlockId {
  Air = 0,
  Grass,
  Dirt,
  Stone,
  Cobblestone,
  Log,
  Planks,
  Leaves,
  Brick,
  Glass,
  Sand,
  /** Bloc PLEIN de diamant (tuile Kenney recolorée, voir game/atlas.ts). Le minerai = DiamondOre. */
  Diamond,
  /** Bloc PLEIN d'or (tuile Kenney recolorée, voir game/atlas.ts). Le minerai = GoldOre. */
  Gold,
  WoolWhite,
  WoolRed,
  WoolOrange,
  WoolYellow,
  WoolGreen,
  WoolBlue,
  WoolPurple,
  WoolPink,
  WoolBlack,
  /** Socle indestructible au fond du monde (y = 0). Non présent dans la palette. */
  Bedrock,
  // Nouveaux blocs : TOUJOURS ajoutés à la fin (les numéros sont stockés dans les sauvegardes).
  /** Minerais du Voxel Pack (pierre avec éclats). */
  DiamondOre,
  GoldOre,
  EmeraldOre,
  RubyOre,
  CoalOre,
  IronOre,
  SilverOre,
  /** Bloc PLEIN d'émeraude (tuile Kenney recolorée, voir game/atlas.ts). Le minerai = EmeraldOre. */
  EmeraldBlock,
  /**
   * Eau (id 31) : non solide (on la traverse en nageant), semi-transparente, posable et cassable.
   * Aucun écoulement : elle reste là où elle est posée / générée.
   */
  Water,
  // ---------- Meubles et portes (style « Blocs ») : ids 32 à 51, AJOUTÉS À LA FIN ----------
  // Chaque case d'un meuble porte l'id du meuble ; son état (orientation, ouvert, case partie…)
  // est dans le tableau d'états parallèle du monde (voir engine/furniture.ts).
  BedRed,
  BedBlue,
  Wardrobe,
  Table,
  ChairRed,
  ChairYellow,
  ChairGreen,
  ChairBlue,
  Bookshelf,
  SofaRed,
  SofaBlue,
  Lamp,
  Chest,
  Plant,
  Rug,
  DoorWood,
  DoorGlass,
  Trapdoor,
  Gate,
  Fence,
  /**
   * Lave (id 52) : bloc PLEIN (solide, on ne s'y enfonce jamais), lumineux et animé. Ne coule
   * pas, ne brûle rien. Marcher dessus fait rebondir l'enfant (aucun dégât) ; un monstre y fait
   * « pouf » et réapparaît plus loin. Jamais générée : seulement posée par le joueur.
   */
  Lava,
  /** Tabouret (id 53) : meuble d'une case, sans dossier, on s'y assoit (voir player/seat.ts). */
  Stool,
  /** Échelle (id 54) : meuble d'une case, contre un mur ; on y grimpe (voir player/player.ts). */
  Ladder,
  /** Drapeaux (ids 55 à 58) : repères de couleur, affichés sur la carte. On les traverse. */
  FlagRed,
  FlagBlue,
  FlagYellow,
  FlagGreen,
  /**
   * Potager (ids 59 à 61) : cultures d'une case, traversables, qui poussent en 4 étapes
   * (étape dans l'état du meuble, voir cropStage dans engine/furniture.ts).
   */
  Wheat,
  Carrot,
  Flowers,
}

/** Clé de tuile dans l'atlas (ex. 'grass_top'). L'atlas final viendra du pack choisi en Phase 2. */
export type TileKey = string;

export interface BlockDef {
  id: BlockId;
  /** Clés de tuiles par face. */
  tiles: { top: TileKey; side: TileKey; bottom: TileKey };
  /** Rendu dans la passe transparente (verre, feuilles) : pas de culling des faces voisines identiques sauf même id. */
  transparent: boolean;
  /** Collision avec le joueur. */
  solid: boolean;
  /** Peut être cassé par le joueur. */
  breakable: boolean;
  /** Visible dans la palette. */
  inPalette: boolean;
  /** Couleur moyenne (hex) : icônes de secours, particules, couleur provisoire. */
  color: number;
}

// ---------- Monde ----------
export const CHUNK_SIZE = 16;
/**
 * Monde : 12 × 3 × 12 chunks = 192 × 48 × 192 blocs (96 × 48 × 96 avant décembre 2026 : une
 * ancienne sauvegarde plus petite est placée au centre du nouveau monde, voir engine/resize.ts).
 */
export const WORLD_SIZE_X = 192;
export const WORLD_SIZE_Y = 48;
export const WORLD_SIZE_Z = 192;

export type Vec3i = [number, number, number];

export interface RaycastHit {
  /** Bloc touché. */
  block: Vec3i;
  /** Normale de la face touchée (un seul axe = ±1). Bloc à poser = block + normal. */
  normal: Vec3i;
  id: BlockId;
  distance: number;
}

/** Vue minimale du monde pour les collisions (utilisée par le joueur, Agent D). */
export interface CollisionWorld {
  isSolid(x: number, y: number, z: number): boolean;
  /** Eau au point (x, y, z) : nage du joueur. Absent = pas d'eau. */
  isWater?(x: number, y: number, z: number): boolean;
  /** Échelle au point (x, y, z) : on y grimpe. Absent = pas d'échelle. */
  isClimbable?(x: number, y: number, z: number): boolean;
}

export interface VoxelWorld extends CollisionWorld {
  readonly sizeX: number;
  readonly sizeY: number;
  readonly sizeZ: number;
  getBlock(x: number, y: number, z: number): BlockId;
  /** Renvoie false si hors limites ou interdit (bedrock). Marque les chunks à remailler. */
  setBlock(x: number, y: number, z: number, id: BlockId): boolean;
  raycast(origin: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, maxDist: number): RaycastHit | null;
  /** Appelé après chaque setBlock réussi. Renvoie une fonction de désabonnement. */
  onChange(cb: (x: number, y: number, z: number, id: BlockId) => void): () => void;
  /** Copie brute des blocs, index = x + sizeX * (z + sizeZ * y). */
  serialize(): Uint8Array;
  /** `states` : tableau d'états des meubles (même index) ; absent = tout à zéro. */
  load(data: Uint8Array, states?: Uint8Array): void;
}

// ---------- Entrées / joueur ----------
/** État d'entrée lu à chaque frame (tactile + clavier/souris fusionnés). */
export interface InputState {
  /** Déplacement relatif à la caméra, chaque axe dans [-1, 1]. x = droite, z = avant. */
  move: { x: number; z: number };
  /** Rotation demandée depuis la dernière frame, en radians. Remis à zéro par consumeLook(). */
  look: { yaw: number; pitch: number };
  jump: boolean;
  /** Descendre en mode vol (Maj au clavier, bouton DESCENDRE en tactile). Absent = false. */
  descend?: boolean;
}

export interface PlayerState {
  position: { x: number; y: number; z: number }; // pieds
  yaw: number;
  pitch: number;
}

/** Actions déclenchées par l'interface (boutons, palette). */
export interface GameActions {
  /** CASSER. `repeat` = répétition automatique du bouton maintenu (optionnel). */
  breakBlock(repeat?: boolean): void;
  /**
   * POSER, ou ouvrir / fermer la porte, le coffre… visé. `repeat` = répétition automatique du
   * bouton maintenu : elle n'ouvre ni ne ferme rien (une porte ne claque pas en boucle).
   */
  placeBlock(repeat?: boolean): void;
  selectBlock(id: BlockId): void;
  /** Déclenché uniquement après l'appui long sur le bouton « nouveau monde ». */
  newWorld(): void;
  /**
   * Bascule le mode vol et renvoie le nouvel état réel (affiché par le HUD).
   * Tolérance : une implémentation qui ne renvoie rien reste acceptée (le HUD bascule alors localement).
   */
  toggleFly?(): boolean | void;
}

// ---------- Sauvegarde ----------
/**
 * v1 : blocs seuls. v2 : + tableau d'états des meubles (`states`). Une sauvegarde v1 est migrée
 * au chargement (états à zéro).
 */
export const SAVE_VERSION = 2;

export interface SavedWorld {
  version: number;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  seed: number;
  /** Même format que VoxelWorld.serialize(). */
  blocks: Uint8Array;
  /** États des meubles (orientation, ouvert…), même taille et même index que `blocks` (v2). */
  states: Uint8Array;
  player: PlayerState;
  selected: BlockId;
  savedAt: number;
  /** « Maison » (dernier lit où l'on s'est couché), cible du bouton maison de la carte. Absent = point d'apparition. */
  home?: { x: number; y: number; z: number };
  /** Animaux de la ferme : [sorte, x, y, z, yaw, âge d'un petit ?] (voir game/animals/kinds.ts). Absent = aucun. */
  animals?: Array<[number, number, number, number, number] | [number, number, number, number, number, number]>;
}

export interface SaveStore {
  load(): Promise<SavedWorld | null>;
  save(world: SavedWorld): Promise<void>;
  clear(): Promise<void>;
}

// ---------- Sons (Phase 2) ----------
export type SoundName = 'break' | 'place' | 'step' | 'jump' | 'click' | 'select' | 'newWorld' | 'splash' | 'open' | 'close';
export interface SoundOptions {
  blockId?: BlockId;
  rate?: number;
  volume?: number;
}
export interface SoundPlayer {
  /**
   * `rate` : hauteur (1 = normale, multipliée par la petite variation aléatoire) ; `volume` :
   * 0..1 relatif au volume global (défaut 1). Utilisés par le mode monstres (« boing » grave…).
   */
  play(name: SoundName, opts?: SoundOptions): void;
  /** Doit être appelé sur un geste utilisateur (politique autoplay). */
  unlock(): void;
}
