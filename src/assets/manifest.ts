/**
 * Manifeste des assets (Kenney CC0 + police Andika OFL). Voir CREDITS.md.
 * Tous les chemins sont relatifs au base Vite (import.meta.env.BASE_URL).
 * Les fichiers vivent dans public/assets/ et sont précachés par la PWA.
 */

const BASE = import.meta.env.BASE_URL + 'assets/';
const tex = (key: string): string => `${BASE}textures/${key}.png`;
const snd = (name: string): string => `${BASE}sounds/${name}.ogg`;

/** Liste des clés de tuiles disponibles (toutes en PNG 128 × 128, Kenney Voxel Pack). */
export const TEXTURE_TILE_KEYS = [
  'grass_top',
  'grass_side',
  'dirt',
  'stone',
  'cobblestone',
  'log_top',
  'log_side',
  'planks',
  'leaves', // transparente (alpha)
  'brick',
  'glass', // transparente (alpha)
  'sand',
  // Minerais (pierre avec éclats) :
  'ore_diamond',
  'ore_gold',
  'ore_emerald',
  'ore_ruby',
  'ore_coal',
  'ore_iron',
  'ore_silver',
  'wool', // tuile claire neutre (cotton_tan) à teinter avec WOOL_TINTS
  'bedrock',
  'glass_frame', // base des blocs pleins d'or, d'émeraude et de diamant (recolorée, voir GEM_BLOCK_TILES)
  'water', // opaque dans le PNG : semi-transparence et teinte données par le matériau eau
  'lava', // non éclairée et animée par le matériau des chunks (voir engine/materials.ts)
] as const;

export type TextureTileKey = (typeof TEXTURE_TILE_KEYS)[number];

/** Taille (px) commune à toutes les tuiles. */
export const TILE_SIZE = 128;

export const TEXTURE_TILES: Record<string, string> = Object.fromEntries(
  TEXTURE_TILE_KEYS.map((k) => [k, tex(k)]),
);

const variants = (name: string, count: number): string[] =>
  Array.from({ length: count }, (_, i) => snd(`${name}_${i + 1}`));

/** Groupes de variantes : en jouer une au hasard à chaque fois. */
export const SOUNDS: Record<string, string[]> = {
  break_wood: variants('break_wood', 3),
  break_stone: variants('break_stone', 3),
  break_glass: variants('break_glass', 2),
  break_soft: variants('break_soft', 3),
  place: variants('place', 3),
  step_grass: variants('step_grass', 3),
  step_wood: variants('step_wood', 2),
  step_stone: variants('step_stone', 2),
  jump: variants('jump', 1),
  click: variants('click', 1),
  select: variants('select', 1),
  new_world: variants('new_world', 1),
  /** Entrée dans l'eau (son « goutte » Kenney Interface Sounds). */
  splash: variants('splash', 1),
  /** Ouvrir / fermer une porte, une trappe, un portillon, une armoire, un coffre (Interface Sounds). */
  open: variants('open', 1),
  close: variants('close', 1),
};

/**
 * Icônes. Les SVG/PNG Kenney sont des pictos BLANCS (sauf btn_break, pioche colorée,
 * et le joystick) : les poser sur une pastille CSS colorée.
 */
export const ICONS: Record<string, string> = {
  joystick_base: `${BASE}icons/joystick_base.svg`,
  joystick_knob: `${BASE}icons/joystick_knob.svg`,
  btn_break: `${BASE}icons/btn_break.png`,
  btn_place: `${BASE}icons/btn_place.svg`,
  btn_jump: `${BASE}icons/btn_jump.svg`,
  btn_fly: `${BASE}icons/btn_fly.png`,
  btn_fly_down: `${BASE}icons/btn_fly_down.png`,
  btn_new_world: `${BASE}icons/btn_new_world.png`,
  btn_credits: `${BASE}icons/btn_credits.png`,
  btn_fullscreen: `${BASE}icons/btn_fullscreen.svg`,
  btn_fullscreen_exit: `${BASE}icons/btn_fullscreen_exit.svg`,
  btn_sound_on: `${BASE}icons/btn_sound_on.svg`,
  btn_sound_off: `${BASE}icons/btn_sound_off.svg`,
  /** Bouton FRAPPER (épée en diamant, mode monstres seulement). */
  btn_sword: `${BASE}icons/btn_sword.svg`,
};

/** Andika (SIL, OFL 1.1). Nom de famille CSS conseillé : 'Andika'. */
export const FONTS: { regular: string; bold?: string } = {
  regular: `${BASE}fonts/Andika-Regular.woff2`,
  bold: `${BASE}fonts/Andika-Bold.woff2`,
};

/** Couleurs vives (multiplicatives) pour teinter la tuile `wool`. */
export const WOOL_TINTS: Record<string, number> = {
  white: 0xffffff,
  red: 0xe53935,
  orange: 0xff9800,
  yellow: 0xffeb3b,
  green: 0x43a047,
  blue: 0x1e88e5,
  purple: 0x8e24aa,
  pink: 0xf06292,
  black: 0x3a3a3a,
};

/**
 * Blocs PLEINS d'or, d'émeraude et de diamant : le Voxel Pack n'en a pas. Ils sont obtenus en RECOLORANT
 * une tuile lisse du pack (transformation de couleur seule, au chargement : voir
 * `recolorGem` dans src/game/atlas.ts). Clé de tuile de BLOCKS → tuile de base + couleur cible.
 */
export const GEM_BLOCK_TILES: Record<string, { base: TextureTileKey; color: number }> = {
  diamond_block: { base: 'glass_frame', color: 0x22d3f0 },
  gold_block: { base: 'glass_frame', color: 0xffc414 },
  /** Vert franc légèrement bleuté, plus saturé et plus clair que l'herbe et le minerai. */
  emerald_block: { base: 'glass_frame', color: 0x14e07c },
};
