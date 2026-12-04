import { BlockId, type BlockDef, type TileKey } from '../core/types';

/** Raccourci : même tuile sur les 6 faces. */
function all(key: TileKey) {
  return { top: key, side: key, bottom: key };
}

function def(
  id: BlockId,
  tiles: BlockDef['tiles'],
  color: number,
  opts: Partial<Pick<BlockDef, 'transparent' | 'solid' | 'breakable' | 'inPalette'>> = {},
): BlockDef {
  return {
    id,
    tiles,
    color,
    transparent: opts.transparent ?? false,
    solid: opts.solid ?? true,
    breakable: opts.breakable ?? true,
    inPalette: opts.inPalette ?? true,
  };
}

/** Définition de tous les blocs. Couleurs vives mais « réalistes » (herbe verte, terre brune…). */
export const BLOCKS: Record<BlockId, BlockDef> = {
  [BlockId.Air]: def(BlockId.Air, all('air'), 0x000000, {
    transparent: true,
    solid: false,
    breakable: false,
    inPalette: false,
  }),
  [BlockId.Grass]: def(BlockId.Grass, { top: 'grass_top', side: 'grass_side', bottom: 'dirt' }, 0x5fbf3a),
  [BlockId.Dirt]: def(BlockId.Dirt, all('dirt'), 0x8b5a2b),
  [BlockId.Stone]: def(BlockId.Stone, all('stone'), 0x8c8c8c),
  [BlockId.Cobblestone]: def(BlockId.Cobblestone, all('cobblestone'), 0x6f6f6f),
  [BlockId.Log]: def(BlockId.Log, { top: 'log_top', side: 'log_side', bottom: 'log_top' }, 0x6b4a2a),
  [BlockId.Planks]: def(BlockId.Planks, all('planks'), 0xc8a165),
  [BlockId.Leaves]: def(BlockId.Leaves, all('leaves'), 0x3f9b2f, { transparent: true }),
  [BlockId.Brick]: def(BlockId.Brick, all('brick'), 0xb5482f),
  [BlockId.Glass]: def(BlockId.Glass, all('glass'), 0xbfe8ff, { transparent: true }),
  [BlockId.Sand]: def(BlockId.Sand, all('sand'), 0xe8d68f),
  // Blocs PLEINS : tuiles recolorées au chargement (game/atlas.ts, GEM_BLOCK_TILES).
  [BlockId.Diamond]: def(BlockId.Diamond, all('diamond_block'), 0x2fd6f0),
  [BlockId.Gold]: def(BlockId.Gold, all('gold_block'), 0xffc81a),
  [BlockId.WoolWhite]: def(BlockId.WoolWhite, all('wool_white'), 0xf4f4f4),
  [BlockId.WoolRed]: def(BlockId.WoolRed, all('wool_red'), 0xe03a3a),
  [BlockId.WoolOrange]: def(BlockId.WoolOrange, all('wool_orange'), 0xf58a1f),
  [BlockId.WoolYellow]: def(BlockId.WoolYellow, all('wool_yellow'), 0xf7d83a),
  [BlockId.WoolGreen]: def(BlockId.WoolGreen, all('wool_green'), 0x5cc23a),
  [BlockId.WoolBlue]: def(BlockId.WoolBlue, all('wool_blue'), 0x3a6fe0),
  [BlockId.WoolPurple]: def(BlockId.WoolPurple, all('wool_purple'), 0x9b4fd0),
  [BlockId.WoolPink]: def(BlockId.WoolPink, all('wool_pink'), 0xf39ac2),
  [BlockId.WoolBlack]: def(BlockId.WoolBlack, all('wool_black'), 0x2a2a2a),
  [BlockId.Bedrock]: def(BlockId.Bedrock, all('bedrock'), 0x3a3a3a, { breakable: false, inPalette: false }),
  // Minerais (pierre + éclats). Couleur = celle des éclats (vignette de secours, particules).
  [BlockId.DiamondOre]: def(BlockId.DiamondOre, all('ore_diamond'), 0x5ac8f0),
  [BlockId.GoldOre]: def(BlockId.GoldOre, all('ore_gold'), 0xf0c040),
  [BlockId.EmeraldOre]: def(BlockId.EmeraldOre, all('ore_emerald'), 0x2fc86a),
  [BlockId.RubyOre]: def(BlockId.RubyOre, all('ore_ruby'), 0xe8403c),
  [BlockId.CoalOre]: def(BlockId.CoalOre, all('ore_coal'), 0x4a4a4e),
  [BlockId.IronOre]: def(BlockId.IronOre, all('ore_iron'), 0x3cb8a0),
  [BlockId.SilverOre]: def(BlockId.SilverOre, all('ore_silver'), 0xc8dce0),
  // Bloc PLEIN ajouté après les minerais (ids figés) : tuile recolorée comme or et diamant.
  [BlockId.EmeraldBlock]: def(BlockId.EmeraldBlock, all('emerald_block'), 0x14e07c),
  // Eau : on passe à travers (solid: false) ; rendue dans sa propre passe (matériau eau animé).
  [BlockId.Water]: def(BlockId.Water, all('water'), 0x3f9be8, { transparent: true, solid: false }),
  // Meubles et portes (engine/furniture.ts) : jamais maillés par le greedy mesher (rendu
  // InstancedMesh, game/furniture/), « transparents » pour ne pas cacher les faces des blocs
  // voisins. `solid` est la valeur par défaut : la collision réelle dépend de l'état (porte
  // ouverte, tapis…), voir World.isSolid. Tuiles = celles des vignettes de secours / particules.
  [BlockId.BedRed]: furn(BlockId.BedRed, 'wool_red', 0xe03a3a),
  [BlockId.BedBlue]: furn(BlockId.BedBlue, 'wool_blue', 0x3a6fe0),
  [BlockId.Wardrobe]: furn(BlockId.Wardrobe, 'planks', 0xb98a5e),
  [BlockId.Table]: furn(BlockId.Table, 'planks', 0xc8a165),
  [BlockId.ChairRed]: furn(BlockId.ChairRed, 'wool_red', 0xe03a3a),
  [BlockId.ChairYellow]: furn(BlockId.ChairYellow, 'wool_yellow', 0xf7d83a),
  [BlockId.ChairGreen]: furn(BlockId.ChairGreen, 'wool_green', 0x5cc23a),
  [BlockId.ChairBlue]: furn(BlockId.ChairBlue, 'wool_blue', 0x3a6fe0),
  [BlockId.Bookshelf]: furn(BlockId.Bookshelf, 'planks', 0xb98a5e),
  [BlockId.SofaRed]: furn(BlockId.SofaRed, 'wool_red', 0xe03a3a),
  [BlockId.SofaBlue]: furn(BlockId.SofaBlue, 'wool_blue', 0x3a6fe0),
  [BlockId.Lamp]: furn(BlockId.Lamp, 'wool_yellow', 0xf7d83a),
  [BlockId.Chest]: furn(BlockId.Chest, 'planks', 0xb98a5e),
  [BlockId.Plant]: furn(BlockId.Plant, 'leaves', 0x3f9b2f),
  [BlockId.Rug]: furn(BlockId.Rug, 'wool_blue', 0x3a6fe0, false),
  [BlockId.DoorWood]: furn(BlockId.DoorWood, 'planks', 0xc8a165),
  [BlockId.DoorGlass]: furn(BlockId.DoorGlass, 'glass', 0x9cc8ff),
  [BlockId.Trapdoor]: furn(BlockId.Trapdoor, 'planks', 0xdcb48a),
  [BlockId.Gate]: furn(BlockId.Gate, 'planks', 0xfff0d0),
  [BlockId.Fence]: furn(BlockId.Fence, 'log_side', 0x6b4a2a),
  // Lave : bloc plein (solide : on ne s'y enfonce jamais, donc jamais coincé), maillé dans la
  // passe opaque mais non éclairé et animé (isLava, voir materials.ts). Rebond de l'enfant et
  // « pouf » des monstres : game/lava.ts et game/monsters/.
  [BlockId.Lava]: def(BlockId.Lava, all('lava'), 0xff6a1a),
  // Tabouret (meuble ajouté après la lave : ids figés).
  [BlockId.Stool]: furn(BlockId.Stool, 'planks', 0xc8a165),
  // Échelle et drapeaux (ids figés, ajoutés à la fin). Traversables : collision réelle = jamais.
  [BlockId.Ladder]: furn(BlockId.Ladder, 'planks', 0xb98a5e, false),
  [BlockId.FlagRed]: furn(BlockId.FlagRed, 'wool_red', 0xe03a3a, false),
  [BlockId.FlagBlue]: furn(BlockId.FlagBlue, 'wool_blue', 0x3a6fe0, false),
  [BlockId.FlagYellow]: furn(BlockId.FlagYellow, 'wool_yellow', 0xf7d83a, false),
  [BlockId.FlagGreen]: furn(BlockId.FlagGreen, 'wool_green', 0x5cc23a, false),
  // Potager (traversable).
  [BlockId.Wheat]: furn(BlockId.Wheat, 'wool_yellow', 0xe8c84a, false),
  [BlockId.Carrot]: furn(BlockId.Carrot, 'wool_orange', 0xff9a1f, false),
  [BlockId.Flowers]: furn(BlockId.Flowers, 'wool_pink', 0xf06ab0, false),
};

/** Bloc « meuble » (voir le commentaire ci-dessus). */
function furn(id: BlockId, tile: TileKey, color: number, solid = true): BlockDef {
  return def(id, all(tile), color, { transparent: true, solid });
}

/**
 * Ordre de la palette : nature d'abord (ce qu'on voit autour de soi), puis construction,
 * puis les laines dans l'ordre de l'arc-en-ciel, puis les minerais (du plus commun au plus
 * précieux) et les « trésors » à la fin : blocs pleins d'or, d'émeraude et de diamant
 * (du jaune au bleu en passant par le vert : dégradé agréable en bout de palette).
 */
export const PALETTE: BlockId[] = [
  BlockId.Grass,
  BlockId.Dirt,
  BlockId.Sand,
  BlockId.Water,
  BlockId.Lava,
  BlockId.Stone,
  BlockId.Cobblestone,
  BlockId.Brick,
  BlockId.Planks,
  BlockId.Log,
  BlockId.Leaves,
  BlockId.Glass,
  BlockId.WoolRed,
  BlockId.WoolOrange,
  BlockId.WoolYellow,
  BlockId.WoolGreen,
  BlockId.WoolBlue,
  BlockId.WoolPurple,
  BlockId.WoolPink,
  BlockId.WoolWhite,
  BlockId.WoolBlack,
  BlockId.CoalOre,
  BlockId.IronOre,
  BlockId.SilverOre,
  BlockId.GoldOre,
  BlockId.RubyOre,
  BlockId.EmeraldOre,
  BlockId.DiamondOre,
  BlockId.Gold,
  BlockId.EmeraldBlock,
  BlockId.Diamond,
];

/** Nombre d'identifiants de blocs (taille des tables de correspondance). */
export const BLOCK_COUNT = Object.keys(BLOCKS).length;

/** Toutes les clés de tuiles utilisées par les blocs (sans 'air'), dans un ordre stable. */
export const ALL_TILE_KEYS: TileKey[] = (() => {
  const keys: TileKey[] = [];
  for (let id = 1; id < BLOCK_COUNT; id++) {
    const t = BLOCKS[id as BlockId].tiles;
    for (const k of [t.top, t.side, t.bottom]) if (!keys.includes(k)) keys.push(k);
  }
  return keys;
})();

/**
 * Mode de rendu interne (non exposé dans BlockDef) :
 * - 'cutout' : alpha binaire (feuilles), dessiné avec alphaTest et écriture de profondeur ;
 * - 'blend'  : semi-transparent (verre), mélange alpha sans écriture de profondeur.
 */
export function isCutout(id: BlockId): boolean {
  return id === BlockId.Leaves;
}

/**
 * Blocs précieux PLEINS (diamant, or, émeraude) : opaques, mais dessinés dans une passe à part
 * avec le matériau « gemme » (reflet + étincelles, voir materials.ts). Les minerais n'en font
 * pas partie (pierre avec éclats : matériau opaque normal).
 */
export function isGem(id: BlockId): boolean {
  return id === BlockId.Diamond || id === BlockId.Gold || id === BlockId.EmeraldBlock;
}

/**
 * Eau : semi-transparente, non solide, dessinée dans une passe à part (matériau eau animé,
 * voir materials.ts). Pas de face entre deux blocs d'eau ni contre un bloc opaque.
 */
export function isWater(id: number): boolean {
  return id === BlockId.Water;
}

/** Lave : bloc plein opaque dont la tuile est non éclairée et défile (matériau des chunks). */
export function isLava(id: number): boolean {
  return id === BlockId.Lava;
}

export function isValidBlockId(id: number): id is BlockId {
  return Number.isInteger(id) && id >= 0 && id < BLOCK_COUNT;
}
