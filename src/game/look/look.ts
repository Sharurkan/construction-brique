/**
 * PERSONNALISATION du mannequin de l'enfant (vue 3e personne assis / couché, démo monstres,
 * panneau « tenue » de l'écran d'accueil).
 *
 * Squelette et proportions du mannequin d'origine : hanches à KID_HIP, épaules à (±0.3, 1.26),
 * tête 0.4 × 0.4, bras 0.5 + main, jambe 0.62 + chaussure. Chaque partie est HABILLÉE par une
 * tenue (Outfit) : bandes de couleur le long des bras / jambes, torse, couvre-chef, dos (cape,
 * sac), robe aux hanches, objet tenu. Tout reste en pavés « laine teintée » (+ or) du jeu, dans le
 * même BoxBatch (un seul InstancedMesh).
 *
 * La tenue « classique » reproduit exactement l'ancien mannequin (t-shirt jaune à bande rouge,
 * jean, chaussures marron).
 *
 * Usage : `dress(look)` UNE fois par changement de choix (couleurs et bandes des membres
 * calculées), puis `emitLookStanding / emitLookSitting / emitLookLying(b, dressed, …)` à chaque
 * image.
 *
 * Aucune tenue ne reproduit un personnage existant ; jamais de lettre ni de logo.
 */
import { FX_DIAMOND, FX_UNLIT, type BoxBatch } from '../monsters/box-batch';
import { KID_HIP, KID_LYING_LENGTH, emitSword, type SwordVariant } from '../monsters/models';

const W = 'wool_white';
const GOLD = 'gold_block';
const INK = 0x2a2238;
const MOUTH = 0xc0504a;

// ---------- Couleurs ----------
export interface Swatch {
  hex: number;
  name: string;
}

/** Palette commune des zones (couleurs vives + quelques neutres). */
export const PALETTE: readonly Swatch[] = [
  { hex: 0xff4f5a, name: 'rouge' },
  { hex: 0xff9a1f, name: 'orange' },
  { hex: 0xffd23a, name: 'jaune' },
  { hex: 0x7ee04a, name: 'vert pomme' },
  { hex: 0x2fb85a, name: 'vert' },
  { hex: 0x22c7c0, name: 'turquoise' },
  { hex: 0x7fb6ea, name: 'jean clair' },
  { hex: 0x3a6fe0, name: 'bleu' },
  { hex: 0x9b5cff, name: 'violet' },
  { hex: 0xff7ab8, name: 'rose' },
  { hex: 0xf6f4ee, name: 'blanc' },
  { hex: 0xb8c2ce, name: 'gris' },
  { hex: 0xe2c78f, name: 'sable' },
  { hex: 0x8a5a3a, name: 'marron' },
  { hex: 0x3a3542, name: 'noir' },
];

export const HAIR_COLORS: readonly Swatch[] = [
  { hex: 0xf0c85a, name: 'blond' },
  { hex: 0xd8642a, name: 'roux' },
  { hex: 0x7a4a2a, name: 'châtain' },
  { hex: 0x4a2c1c, name: 'brun' },
  { hex: 0x242026, name: 'noir' },
  { hex: 0xff7ab8, name: 'rose' },
];

export const SKIN_TONES: readonly Swatch[] = [
  { hex: 0xffe2c8, name: 'très clair' },
  { hex: 0xffd3ad, name: 'clair' },
  { hex: 0xe9b68c, name: 'doré' },
  { hex: 0xc98d5f, name: 'mat' },
  { hex: 0x92603e, name: 'brun' },
  { hex: 0x5f3b27, name: 'foncé' },
];

export type StacheId = 'none' | 'small' | 'round' | 'handlebar' | 'gaulish';
export const STACHES: readonly StacheId[] = ['none', 'small', 'round', 'handlebar', 'gaulish'];
export type GlassesId = 'none' | 'round' | 'sun';
export const GLASSES: readonly GlassesId[] = ['none', 'round', 'sun'];

export function shade(c: number, k: number): number {
  const r = Math.min(255, Math.round(((c >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((c >> 8) & 255) * k));
  const b = Math.min(255, Math.round((c & 255) * k));
  return (r << 16) | (g << 8) | b;
}

function luminance(c: number): number {
  return (0.299 * ((c >> 16) & 255) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255)) / 255;
}

// ---------- Tenues ----------
export type ZoneIcon = 'cap' | 'hat' | 'helmet' | 'plume' | 'shirt' | 'stripes' | 'vest' | 'armor' | 'robe' | 'pants' | 'shoes' | 'cape' | 'bag' | 'star' | 'light' | 'panel' | 'head';
export interface Zone {
  icon: ZoneIcon;
  label: string;
  def: number;
}

/** Bande le long d'un membre : distance depuis l'épaule / la hanche [d0, d1], couleur, demi-largeur. */
export type Band = readonly [number, number, number, number?];

export type PoseKind = 'stand' | 'sit' | 'lie';

export interface Ctx {
  b: BoxBatch;
  /** Couleurs des zones de la tenue. */
  c: readonly number[];
  skin: number;
  hair: number;
  pose: PoseKind;
  t: number;
  speed: number;
}

export type OutfitId = 'overalls' | 'knight' | 'astronaut' | 'pirate' | 'wizard' | 'explorer' | 'robot' | 'classic';

export interface Outfit {
  id: OutfitId;
  name: string;
  zones: readonly Zone[];
  /** Cheveux visibles : tous, seulement derrière (couvre-chef), aucun (casque, robot). */
  hair: 'all' | 'back' | 'none';
  /** Tête dessinée par la tenue (robot) ; décalage du visage (moustache, lunettes) vers l'avant. */
  ownHead?: number;
  torso(x: Ctx): void;
  head?(x: Ctx): void;
  back?(x: Ctx): void;
  /** Robe / jupe aux hanches (debout et couché seulement). */
  hip?(x: Ctx): void;
  arm(x: Ctx): readonly Band[];
  hand(x: Ctx): number;
  /** Ajout dans le repère de l'épaule (épaulière, bouclier…). */
  armExtra?(x: Ctx, side: number): void;
  /** Objet tenu dans la main droite (repère de l'épaule, main à y = −0.5). */
  held?(x: Ctx): void;
  leg(x: Ctx): readonly Band[];
  shoe(x: Ctx): number;
  shoeBig?: boolean;
  sole?: number;
}

/** Torse de base (même pavé que le mannequin du jeu). */
function torsoBox(b: BoxBatch, color: number): void {
  b.box(-0.23, 0.72, -0.13, 0.23, 1.3, 0.13, W, color);
}

/** Petite étoile en croix (non éclairée : elle « brille »), dans le plan XY, face à +Z. */
function star(b: BoxBatch, x: number, y: number, z: number, s: number, color: number): void {
  b.box(x - s, y - s * 0.32, z, x + s, y + s * 0.32, z + 0.008, W, color, FX_UNLIT);
  b.box(x - s * 0.32, y - s, z, x + s * 0.32, y + s, z + 0.008, W, color, FX_UNLIT);
}

const BELT = 0x6a4a2a;
const BUCKLE = 0xffe08a;

const OVERALLS: Outfit = {
  id: 'overalls',
  name: 'Salopette',
  zones: [
    { icon: 'cap', label: 'Casquette', def: 0xff9a1f },
    { icon: 'stripes', label: 'T-shirt', def: 0xf6f4ee },
    { icon: 'pants', label: 'Salopette', def: 0x7fb6ea },
    { icon: 'shoes', label: 'Baskets', def: 0xff4f5a },
  ],
  hair: 'back',
  torso({ b, c }) {
    const [cap, tee, ov] = c;
    torsoBox(b, tee);
    // T-shirt rayé (rayures de la couleur de la casquette).
    for (const y of [1.0, 1.1, 1.2]) b.box(-0.235, y, -0.135, 0.235, y + 0.04, 0.135, W, cap);
    b.box(-0.24, 0.72, -0.14, 0.24, 0.92, 0.14, W, ov);
    b.box(-0.15, 0.92, 0.13, 0.15, 1.15, 0.15, W, ov);
    b.box(-0.08, 0.98, 0.15, 0.08, 1.08, 0.158, W, shade(ov, 0.86));
    for (let s = -1; s <= 1; s += 2) {
      const x0 = s > 0 ? 0.09 : -0.15;
      b.box(x0, 1.15, 0.13, x0 + 0.06, 1.31, 0.15, W, ov);
      b.box(x0, 0.92, -0.15, x0 + 0.06, 1.31, -0.13, W, ov);
      b.box(x0, 1.3, -0.15, x0 + 0.06, 1.315, 0.15, W, ov);
      b.box(s * 0.12 - 0.017, 1.1, 0.148, s * 0.12 + 0.017, 1.135, 0.16, GOLD, BUCKLE);
    }
  },
  head({ b, c }) {
    const cap = c[0];
    b.box(-0.215, 1.6, -0.215, 0.215, 1.77, 0.215, W, cap);
    b.box(-0.03, 1.77, -0.03, 0.03, 1.795, 0.03, W, shade(cap, 0.85));
    b.box(-0.18, 1.6, 0.2, 0.18, 1.635, 0.37, W, shade(cap, 0.9));
  },
  arm: ({ c, skin }) => [[0, 0.2, c[1], 0.075], [0.11, 0.15, c[0], 0.078], [0.2, 0.5, skin, 0.06]],
  hand: ({ skin }) => skin,
  leg: ({ c }) => [[0, 0.52, c[2], 0.095], [0.52, 0.62, shade(c[2], 1.14), 0.105]],
  shoe: ({ c }) => c[3],
  sole: 0xf6f4ee,
};

const KNIGHT: Outfit = {
  id: 'knight',
  name: 'Chevalier',
  zones: [
    { icon: 'plume', label: 'Plumet', def: 0xffd23a },
    { icon: 'armor', label: 'Armure', def: 0xb8c2ce },
    { icon: 'shirt', label: 'Tunique', def: 0x3a6fe0 },
    { icon: 'cape', label: 'Cape', def: 0xff4f5a },
  ],
  hair: 'none',
  torso({ b, c }) {
    const [plume, armor, tunic] = c;
    torsoBox(b, armor);
    b.box(-0.16, 1.28, -0.15, 0.16, 1.33, 0.15, W, shade(armor, 0.88));
    b.box(-0.17, 0.66, 0.13, 0.17, 1.24, 0.148, W, tunic);
    b.box(-0.17, 0.66, -0.148, 0.17, 1.24, -0.13, W, tunic);
    // Blason : simple losange (pas de lettre ni de logo).
    b.push().translate(0, 1.05, 0.152).rotZ(Math.PI / 4);
    b.box(-0.05, -0.05, -0.004, 0.05, 0.05, 0.006, W, plume);
    b.pop();
    b.box(-0.24, 0.76, -0.15, 0.24, 0.82, 0.15, W, BELT);
    b.box(-0.035, 0.752, 0.15, 0.035, 0.828, 0.162, GOLD, BUCKLE);
  },
  head({ b, c }) {
    const [plume, armor] = c;
    const helm = shade(armor, 1.04);
    b.box(-0.235, 1.7, -0.235, 0.235, 1.82, 0.235, W, helm);
    b.box(-0.235, 1.32, -0.235, -0.2, 1.7, 0.235, W, helm);
    b.box(0.2, 1.32, -0.235, 0.235, 1.7, 0.235, W, helm);
    b.box(-0.2, 1.32, -0.235, 0.2, 1.7, -0.2, W, helm);
    b.box(-0.2, 1.36, 0.2, -0.155, 1.62, 0.235, W, helm);
    b.box(0.155, 1.36, 0.2, 0.2, 1.62, 0.235, W, helm);
    // Visière relevée sur le front (on voit le visage).
    b.box(-0.24, 1.62, 0.2, 0.24, 1.715, 0.255, W, shade(armor, 0.92));
    b.box(-0.16, 1.655, 0.255, 0.16, 1.675, 0.26, W, INK);
    b.box(-0.04, 1.82, -0.1, 0.04, 1.95, 0.08, W, plume);
    b.box(-0.04, 1.84, -0.24, 0.04, 1.98, -0.1, W, plume);
    b.box(-0.04, 1.74, -0.32, 0.04, 1.92, -0.22, W, plume);
  },
  back({ b, c, pose, t, speed }) {
    const cape = c[3];
    b.box(-0.25, 1.25, -0.165, 0.25, 1.31, -0.12, W, cape);
    if (pose === 'lie') return;
    const len = pose === 'sit' ? 0.5 : 0.95;
    const flare = pose === 'sit' ? 0.05 : 0.07 + speed * 0.22 + Math.sin(t * 2.1) * 0.025;
    b.push().translate(0, 1.29, -0.15).rotX(flare);
    b.box(-0.25, -len, -0.025, 0.25, 0, 0, W, cape);
    b.pop();
  },
  arm: ({ c }) => [[0, 0.5, c[1], 0.075], [0.24, 0.29, shade(c[1], 0.84), 0.08]],
  hand: ({ c }) => shade(c[1], 0.78),
  armExtra({ b, c }, side) {
    b.box(-0.1 + side * 0.01, -0.15, -0.1, 0.1 + side * 0.01, 0.05, 0.1, W, shade(c[1], 1.06));
    if (side < 0) {
      // Petit bouclier sur l'avant-bras gauche.
      b.box(-0.115, -0.44, -0.11, -0.08, -0.14, 0.11, W, c[2]);
      b.box(-0.125, -0.32, -0.025, -0.11, -0.26, 0.025, GOLD, BUCKLE);
    }
  },
  leg: ({ c }) => [[0, 0.42, c[1], 0.095], [0.24, 0.3, shade(c[1], 0.84), 0.1], [0.42, 0.62, shade(c[1], 0.74), 0.1]],
  shoe: ({ c }) => shade(c[1], 0.68),
};

const ASTRONAUT: Outfit = {
  id: 'astronaut',
  name: 'Astronaute',
  zones: [
    { icon: 'helmet', label: 'Casque', def: 0xb8c2ce },
    { icon: 'shirt', label: 'Combinaison', def: 0xf6f4ee },
    { icon: 'stripes', label: 'Bandes', def: 0xff9a1f },
    { icon: 'bag', label: 'Sac à dos', def: 0x3a6fe0 },
  ],
  hair: 'all',
  torso({ b, c }) {
    const [helm, suit, band] = c;
    torsoBox(b, suit);
    b.box(-0.11, 0.98, 0.13, 0.11, 1.16, 0.145, W, shade(helm, 0.72));
    b.box(-0.085, 1.05, 0.145, -0.045, 1.09, 0.152, W, 0xff5a5a, FX_UNLIT);
    b.box(-0.02, 1.05, 0.145, 0.02, 1.09, 0.152, W, 0x6cff7a, FX_UNLIT);
    b.box(0.045, 1.05, 0.145, 0.085, 1.09, 0.152, W, 0xffe14a, FX_UNLIT);
    b.box(-0.235, 0.8, -0.135, 0.235, 0.86, 0.135, W, band);
    b.box(-0.24, 1.27, -0.24, 0.24, 1.335, 0.24, W, band);
  },
  head({ b, c }) {
    // Casque « bulle » : coque arrière + dessus pleins, fenêtre ouverte devant (on voit le visage).
    const h = c[0];
    const e = 0.27, t = 0.035, y0 = 1.335, y1 = 1.86;
    b.box(-e, y1 - t, -e, e, y1, e, W, h);
    b.box(-e, y0, -e, e, y1 - t, -e + t, W, h);
    for (let s = -1; s <= 1; s += 2) {
      const xa = s > 0 ? e - t : -e;
      b.box(xa, y0, -e + t, xa + t, y1 - t, 0.02, W, h);
      b.box(xa, y0, e - t, xa + t, y1 - t, e, W, h);
      b.box(xa, y0, 0.02, xa + t, y0 + 0.04, e - t, W, h);
      b.box(xa, y1 - t - 0.04, 0.02, xa + t, y1 - t, e - t, W, h);
    }
    b.box(-e + t, y0, e - t, e - t, y0 + 0.04, e, W, h);
    b.box(e, 1.66, -0.12, e + 0.03, 1.72, -0.04, W, 0xfff2a0, FX_UNLIT);
  },
  back({ b, c }) {
    const pack = c[3];
    b.box(-0.2, 0.84, -0.3, 0.2, 1.22, -0.13, W, pack);
    b.box(-0.21, 1.2, -0.31, 0.21, 1.28, -0.13, W, shade(pack, 0.82));
    b.box(-0.06, 0.95, -0.31, 0.06, 1.0, -0.3, W, 0x6cff7a, FX_UNLIT);
  },
  arm: ({ c }) => [[0, 0.5, c[1], 0.08], [0.1, 0.15, c[2], 0.085]],
  hand: ({ c }) => c[0],
  leg: ({ c }) => [[0, 0.62, c[1], 0.095], [0.26, 0.31, c[2], 0.1]],
  shoe: ({ c }) => shade(c[0], 0.8),
  shoeBig: true,
};

const PIRATE: Outfit = {
  id: 'pirate',
  name: 'Pirate',
  zones: [
    { icon: 'hat', label: 'Tricorne', def: 0x3a3542 },
    { icon: 'vest', label: 'Gilet', def: 0xff4f5a },
    { icon: 'stripes', label: 'Rayures', def: 0x3a6fe0 },
    { icon: 'pants', label: 'Pantalon', def: 0xe2c78f },
  ],
  hair: 'back',
  torso({ b, c }) {
    const [, vest, stripe] = c;
    torsoBox(b, 0xf6f4ee);
    for (const y of [0.88, 0.98, 1.08, 1.18]) b.box(-0.235, y, -0.135, 0.235, y + 0.045, 0.135, W, stripe);
    b.box(-0.24, 0.82, -0.148, 0.24, 1.3, -0.13, W, vest);
    for (let s = -1; s <= 1; s += 2) {
      b.box(s > 0 ? 0.23 : -0.245, 0.82, -0.145, s > 0 ? 0.245 : -0.23, 1.3, 0.148, W, vest);
      b.box(s > 0 ? 0.09 : -0.24, 0.82, 0.13, s > 0 ? 0.24 : -0.09, 1.3, 0.148, W, vest);
    }
    b.box(-0.245, 0.76, -0.152, 0.245, 0.84, 0.152, W, BELT);
    b.box(-0.045, 0.75, 0.152, 0.045, 0.85, 0.165, GOLD, BUCKLE);
  },
  head({ b, c }) {
    const hat = c[0];
    b.box(-0.17, 1.68, -0.17, 0.17, 1.86, 0.17, W, hat);
    b.box(-0.23, 1.65, -0.23, 0.23, 1.7, 0.14, W, shade(hat, 0.9));
    // Bord relevé en triangle (deux pans vers l'avant + un pan arrière), liseré doré.
    const wall = (x: number, z: number, a: number, len: number): void => {
      b.push().translate(x, 1.68, z).rotY(a);
      b.box(0, 0, -0.022, len, 0.12, 0.022, W, hat);
      b.box(0, 0.12, -0.026, len, 0.145, 0.026, GOLD, BUCKLE);
      b.pop();
    };
    wall(-0.29, -0.24, 0, 0.58);
    wall(-0.29, -0.06, -0.86, 0.47);
    wall(0.29, -0.06, -(Math.PI - 0.86), 0.47);
    // Petite boucle d'oreille dorée (côté droit).
    b.box(0.2, 1.37, 0.0, 0.215, 1.41, 0.03, GOLD, BUCKLE);
  },
  arm: ({ c }) => [[0, 0.42, 0xf6f4ee, 0.08], [0.1, 0.145, c[2], 0.083], [0.22, 0.265, c[2], 0.083], [0.38, 0.45, 0xf6f4ee, 0.088]],
  hand: ({ skin }) => skin,
  leg: ({ c }) => [[0, 0.36, c[3], 0.095], [0.36, 0.62, 0x2c2630, 0.1], [0.36, 0.43, 0x3c3442, 0.112]],
  shoe: () => 0x2c2630,
};

const WIZARD: Outfit = {
  id: 'wizard',
  name: 'Magicien',
  zones: [
    { icon: 'hat', label: 'Chapeau', def: 0x9b5cff },
    { icon: 'star', label: 'Étoiles', def: 0xffd23a },
    { icon: 'robe', label: 'Robe', def: 0x3a6fe0 },
    { icon: 'stripes', label: 'Bordures', def: 0x22c7c0 },
  ],
  hair: 'back',
  torso({ b, c }) {
    const [, st, robe, trim] = c;
    torsoBox(b, robe);
    b.box(-0.235, 1.24, -0.135, 0.235, 1.3, 0.135, W, trim);
    b.box(-0.24, 0.8, -0.14, 0.24, 0.86, 0.14, W, trim);
    b.box(-0.03, 0.72, 0.13, 0.03, 1.24, 0.142, W, trim);
    star(b, -0.13, 1.08, 0.13, 0.045, st);
    b.push().rotY(Math.PI);
    star(b, 0.06, 1.02, 0.13, 0.055, st);
    b.pop();
  },
  hip({ b, c }) {
    const [, , robe, trim] = c;
    b.box(-0.25, 0.42, -0.16, 0.25, 0.74, 0.16, W, robe);
    b.box(-0.255, 0.42, -0.165, 0.255, 0.47, 0.165, W, trim);
  },
  head({ b, c }) {
    const [hat, st] = c;
    b.box(-0.3, 1.64, -0.3, 0.3, 1.69, 0.3, W, shade(hat, 0.9));
    b.push().translate(0, 1.69, 0);
    const ws = [0.21, 0.17, 0.13, 0.09, 0.055];
    for (let i = 0; i < ws.length; i++) {
      const w = ws[i];
      b.box(-w, 0, -w, w, 0.115, w, W, hat);
      if (i === 0) star(b, -0.08, 0.06, w, 0.04, st);
      if (i === 2) star(b, 0.03, 0.06, w, 0.03, st);
      b.translate(0, 0.1, -0.012 * i).rotX(-0.13);
    }
    b.push().translate(0, 0.08, 0).rotZ(Math.PI / 4).rotX(Math.PI / 4);
    b.cbox(0, 0, 0, 0.07, 0.07, 0.07, 'diamond_block', st, FX_DIAMOND);
    b.pop();
    b.pop();
  },
  arm: ({ c }) => [[0, 0.4, c[2], 0.085], [0.34, 0.45, c[3], 0.1]],
  hand: ({ skin }) => skin,
  held({ b, c }) {
    b.box(-0.018, -0.53, -0.02, 0.018, -0.49, 0.3, W, BELT);
    b.push().translate(0, -0.51, 0.33).rotX(-Math.PI / 2);
    star(b, 0, 0, -0.004, 0.06, c[1]);
    b.pop();
  },
  leg: ({ c }) => [[0, 0.62, c[2], 0.115], [0.5, 0.56, c[3], 0.12]],
  shoe: ({ c }) => c[0],
};

const EXPLORER: Outfit = {
  id: 'explorer',
  name: 'Explorateur',
  zones: [
    { icon: 'hat', label: 'Chapeau', def: 0xe2c78f },
    { icon: 'vest', label: 'Gilet', def: 0x2fb85a },
    { icon: 'shirt', label: 'Chemise', def: 0xff9a1f },
    { icon: 'bag', label: 'Sacoche', def: 0x8a5a3a },
  ],
  hair: 'back',
  torso({ b, c }) {
    const [, vest, shirt, bag] = c;
    torsoBox(b, shirt);
    b.box(-0.12, 1.24, 0.13, -0.02, 1.3, 0.145, W, shade(shirt, 0.88));
    b.box(0.02, 1.24, 0.13, 0.12, 1.3, 0.145, W, shade(shirt, 0.88));
    b.box(-0.245, 0.76, -0.148, 0.245, 1.28, -0.13, W, vest);
    for (let s = -1; s <= 1; s += 2) {
      b.box(s > 0 ? 0.23 : -0.245, 0.76, -0.145, s > 0 ? 0.245 : -0.23, 1.28, 0.148, W, vest);
      b.box(s > 0 ? 0.05 : -0.245, 0.76, 0.13, s > 0 ? 0.245 : -0.05, 1.28, 0.148, W, vest);
      for (const y of [0.82, 1.04]) b.box(s > 0 ? 0.08 : -0.2, y, 0.148, s > 0 ? 0.2 : -0.08, y + 0.11, 0.158, W, shade(vest, 0.84));
    }
    // Bandoulière en travers (épaule droite → hanche gauche).
    b.push().translate(0, 1.0, 0.158).rotZ(-0.9);
    b.box(-0.34, -0.026, 0, 0.34, 0.026, 0.012, W, bag);
    b.pop();
    b.push().translate(0, 1.0, -0.17).rotZ(0.9);
    b.box(-0.34, -0.026, 0, 0.34, 0.026, 0.012, W, bag);
    b.pop();
    b.box(-0.34, 0.64, -0.09, -0.245, 0.9, 0.1, W, bag);
    b.box(-0.348, 0.8, -0.095, -0.24, 0.9, 0.105, W, shade(bag, 0.82));
    b.box(-0.352, 0.79, -0.015, -0.346, 0.83, 0.015, GOLD, BUCKLE);
  },
  head({ b, c }) {
    const hat = c[0];
    b.box(-0.2, 1.62, -0.2, 0.2, 1.81, 0.2, W, hat);
    b.box(-0.205, 1.645, -0.205, 0.205, 1.69, 0.205, W, BELT);
    b.box(-0.33, 1.61, -0.33, 0.33, 1.645, 0.33, W, shade(hat, 0.94));
  },
  arm: ({ c, skin }) => [[0, 0.16, c[2], 0.075], [0.13, 0.18, shade(c[2], 0.88), 0.08], [0.18, 0.5, skin, 0.06]],
  hand: ({ skin }) => skin,
  leg: ({ skin }) => [[0, 0.28, 0xb89a62, 0.1], [0.28, 0.44, skin, 0.075], [0.44, 0.56, 0xf6f4ee, 0.085], [0.56, 0.62, 0x6a4a2a, 0.095]],
  shoe: () => 0x6a4a2a,
  shoeBig: true,
};

const ROBOT: Outfit = {
  id: 'robot',
  name: 'Robot',
  zones: [
    { icon: 'head', label: 'Tête', def: 0xb8c2ce },
    { icon: 'armor', label: 'Corps', def: 0x7fb6ea },
    { icon: 'panel', label: 'Panneaux', def: 0xff9a1f },
    { icon: 'light', label: 'Lumières', def: 0x7ee04a },
  ],
  hair: 'none',
  ownHead: 0.045,
  torso({ b, c }) {
    const [head, body, panel, light] = c;
    torsoBox(b, body);
    b.box(-0.14, 0.86, 0.13, 0.14, 1.18, 0.15, W, panel);
    b.box(-0.1, 1.08, 0.15, -0.06, 1.12, 0.157, W, light, FX_UNLIT);
    b.box(-0.02, 1.08, 0.15, 0.02, 1.12, 0.157, W, 0xff5a5a, FX_UNLIT);
    b.box(0.06, 1.08, 0.15, 0.1, 1.12, 0.157, W, 0xffe14a, FX_UNLIT);
    b.box(-0.09, 0.92, 0.15, 0.09, 1.02, 0.156, W, shade(head, 0.55));
    for (const y of [0.92, 1.0, 1.08]) b.box(-0.15, y, -0.145, 0.15, y + 0.03, -0.13, W, shade(body, 0.75));
  },
  head({ b, c }) {
    const [head, , panel, light] = c;
    b.box(-0.24, 1.3, -0.24, 0.24, 1.76, 0.24, W, head);
    b.box(-0.18, 1.38, 0.24, 0.18, 1.68, 0.25, W, 0x22303f);
    b.box(-0.13, 1.53, 0.25, -0.05, 1.61, 0.256, W, light, FX_UNLIT);
    b.box(0.05, 1.53, 0.25, 0.13, 1.61, 0.256, W, light, FX_UNLIT);
    b.box(-0.08, 1.425, 0.25, 0.08, 1.45, 0.256, W, light, FX_UNLIT);
    b.box(-0.11, 1.445, 0.25, -0.08, 1.475, 0.256, W, light, FX_UNLIT);
    b.box(0.08, 1.445, 0.25, 0.11, 1.475, 0.256, W, light, FX_UNLIT);
    b.box(-0.285, 1.44, -0.07, 0.285, 1.6, 0.07, W, panel);
    b.box(-0.015, 1.76, -0.015, 0.015, 1.9, 0.015, W, shade(head, 0.75));
    b.box(-0.045, 1.88, -0.045, 0.045, 1.97, 0.045, W, light, FX_UNLIT);
  },
  arm: ({ c }) => [[0, 0.5, c[1], 0.072], [0, 0.07, c[2], 0.085], [0.24, 0.3, c[2], 0.082]],
  hand: ({ c }) => c[2],
  leg: ({ c }) => [[0, 0.62, c[1], 0.095], [0.26, 0.33, c[2], 0.105]],
  shoe: ({ c }) => c[2],
  shoeBig: true,
};

/** Le mannequin du jeu tel quel (référence : rendu par défaut inchangé). */
const CLASSIC: Outfit = {
  id: 'classic',
  name: 'Classique (jeu actuel)',
  zones: [
    { icon: 'shirt', label: 'T-shirt', def: 0xffd23a },
    { icon: 'stripes', label: 'Bande', def: 0xff5a4a },
    { icon: 'pants', label: 'Pantalon', def: 0x3f6fd8 },
    { icon: 'shoes', label: 'Chaussures', def: 0x5a3a2a },
  ],
  hair: 'all',
  torso({ b, c }) {
    torsoBox(b, c[0]);
    b.box(-0.235, 0.98, -0.135, 0.235, 1.06, 0.135, W, c[1]);
  },
  arm: ({ c }) => [[0, 0.5, c[0], 0.07]],
  hand: ({ skin }) => skin,
  leg: ({ c }) => [[0, 0.62, c[2], 0.09]],
  shoe: ({ c }) => c[3],
};

export const OUTFITS: readonly Outfit[] = [OVERALLS, KNIGHT, ASTRONAUT, PIRATE, WIZARD, EXPLORER, ROBOT, CLASSIC];
export const OUTFIT_BY_ID: Record<OutfitId, Outfit> = Object.fromEntries(OUTFITS.map((o) => [o.id, o])) as Record<OutfitId, Outfit>;

// ---------- Choix complet ----------
export interface Look {
  outfit: OutfitId;
  /** Couleurs choisies par tenue (chaque tenue garde les siennes). */
  colors: Partial<Record<OutfitId, number[]>>;
  hair: number;
  skin: number;
  stache: StacheId;
  glasses: GlassesId;
}

export function defaultLook(): Look {
  return { outfit: 'overalls', colors: {}, hair: 0x7a4a2a, skin: 0xffd3ad, stache: 'none', glasses: 'none' };
}

export function lookColors(l: Look, id: OutfitId = l.outfit): number[] {
  const o = OUTFIT_BY_ID[id];
  const saved = l.colors[id];
  return o.zones.map((z, i) => saved?.[i] ?? z.def);
}

export function isOutfitId(v: unknown): v is OutfitId {
  return typeof v === 'string' && OUTFITS.some((o) => o.id === v);
}

/**
 * Relit un choix mémorisé (localStorage) : chaque valeur doit être une valeur proposée par le
 * panneau (tenue connue, couleur de la palette ou couleur d'origine de la zone, cheveux et peau
 * des listes…) ; tout le reste est ignoré (valeur par défaut à la place).
 */
export function parseLook(raw: unknown): Look {
  const l = defaultLook();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return l;
  const r = raw as Record<string, unknown>;
  const inList = (list: readonly Swatch[], v: unknown): v is number => typeof v === 'number' && list.some((s) => s.hex === v);
  if (isOutfitId(r.outfit)) l.outfit = r.outfit;
  if (inList(HAIR_COLORS, r.hair)) l.hair = r.hair;
  if (inList(SKIN_TONES, r.skin)) l.skin = r.skin;
  if (STACHES.includes(r.stache as StacheId)) l.stache = r.stache as StacheId;
  if (GLASSES.includes(r.glasses as GlassesId)) l.glasses = r.glasses as GlassesId;
  if (r.colors && typeof r.colors === 'object' && !Array.isArray(r.colors)) {
    for (const o of OUTFITS) {
      const v = Object.prototype.hasOwnProperty.call(r.colors, o.id) ? (r.colors as Record<string, unknown>)[o.id] : undefined;
      if (!Array.isArray(v)) continue;
      // Zone par zone : couleur inconnue → couleur d'origine de la zone.
      l.colors[o.id] = o.zones.map((z, i) => (typeof v[i] === 'number' && (v[i] === z.def || inList(PALETTE, v[i])) ? (v[i] as number) : z.def));
    }
  }
  return l;
}

// ---------- Émission ----------
export interface StandPose {
  walk: number;
  speed: number;
  /** Bras levés en l'air (petit saut de joie quand on choisit). */
  cheer: number;
  /** Coup d'épée 0..1 (démo monstres). */
  swing?: number;
  /** Épée tenue dans la main droite (démo monstres) ; 0 / absent = mains vides. */
  sword?: SwordVariant | 0;
}

/**
 * Choix « habillé » : couleurs et bandes des membres calculées une fois (rien n'est recalculé
 * pour les membres à chaque image). À refaire (dress) quand le choix change.
 */
export interface DressedLook {
  readonly look: Look;
  readonly outfit: Outfit;
  readonly ctx: Ctx;
  readonly arm: readonly Band[];
  readonly leg: readonly Band[];
  readonly hand: number;
  readonly shoe: number;
}

export function dress(l: Look): DressedLook {
  const outfit = OUTFIT_BY_ID[l.outfit] ?? CLASSIC;
  const look: Look = { ...l, outfit: outfit.id, colors: { ...l.colors } };
  const ctx: Ctx = { b: null as unknown as BoxBatch, c: lookColors(look), skin: l.skin, hair: l.hair, pose: 'stand', t: 0, speed: 0 };
  return { look, outfit, ctx, arm: outfit.arm(ctx), leg: outfit.leg(ctx), hand: outfit.hand(ctx), shoe: outfit.shoe(ctx) };
}

function ctxOf(b: BoxBatch, d: DressedLook, pose: PoseKind, t: number, speed: number): Ctx {
  const x = d.ctx;
  x.b = b;
  x.pose = pose;
  x.t = t;
  x.speed = speed;
  return x;
}

function emitBandsDown(b: BoxBatch, bands: readonly Band[], def: number): void {
  for (const [d0, d1, col, w = def] of bands) b.box(-w, -d1, -w, w, -d0, w, W, col);
}

function emitShoe(b: BoxBatch, d: DressedLook): void {
  const o = d.outfit;
  const col = d.shoe;
  if (o.shoeBig) b.box(-0.11, -0.72, -0.12, 0.11, -0.6, 0.15, W, col);
  else if (o.sole !== undefined) {
    b.box(-0.1, -0.69, -0.11, 0.1, -0.62, 0.13, W, col);
    b.box(-0.105, -0.72, -0.115, 0.105, -0.69, 0.135, W, o.sole);
  } else b.box(-0.1, -0.72, -0.11, 0.1, -0.62, 0.13, W, col);
}

/** Jambe debout : hanche à l'origine. */
function emitLeg(b: BoxBatch, d: DressedLook): void {
  emitBandsDown(b, d.leg, 0.09);
  emitShoe(b, d);
}

/**
 * Bras à l'épaule `side`. `holding` : la main droite tient l'objet de la tenue (baguette…) ;
 * `sword` : elle tient l'épée à la place (démo monstres).
 */
function emitArm(x: Ctx, d: DressedLook, side: number, rx: number, rz: number, holding: boolean, sword: SwordVariant | 0 = 0): void {
  const { b } = x;
  const o = d.outfit;
  b.push().translate(side * 0.3, 1.26, 0).rotX(rx).rotZ(rz);
  emitBandsDown(b, d.arm, 0.07);
  b.box(-0.065, -0.56, -0.065, 0.065, -0.44, 0.065, W, d.hand);
  o.armExtra?.(x, side);
  if (holding && side > 0) {
    if (sword) {
      // Épée tenue dans la main, lame vers l'avant (comme l'ancien mannequin).
      b.push().translate(0, -0.5, 0.02).rotX(Math.PI / 2).scale(0.55, 0.55, 0.55);
      emitSword(b, sword);
      b.pop();
    } else o.held?.(x);
  }
  b.pop();
}

function emitStache(b: BoxBatch, id: StacheId, color: number, dz: number): void {
  const z0 = 0.2 + dz, z1 = 0.226 + dz;
  switch (id) {
    case 'small':
      b.box(-0.06, 1.448, z0, 0.06, 1.48, z1, W, color);
      break;
    case 'round':
      b.box(-0.05, 1.445, z0, 0.05, 1.485, z1 + 0.006, W, color);
      for (let s = -1; s <= 1; s += 2) b.box(s > 0 ? 0.035 : -0.135, 1.425, z0, s > 0 ? 0.135 : -0.035, 1.49, z1 + 0.012, W, color);
      break;
    case 'handlebar':
      b.box(-0.08, 1.45, z0, 0.08, 1.482, z1, W, color);
      for (let s = -1; s <= 1; s += 2) {
        b.box(s > 0 ? 0.075 : -0.13, 1.458, z0, s > 0 ? 0.13 : -0.075, 1.478, z1, W, color);
        b.box(s > 0 ? 0.12 : -0.155, 1.468, z0, s > 0 ? 0.155 : -0.12, 1.53, z1, W, color);
      }
      break;
    case 'gaulish':
      b.box(-0.11, 1.448, z0, 0.11, 1.488, z1, W, color);
      for (let s = -1; s <= 1; s += 2) b.box(s > 0 ? 0.075 : -0.13, 1.35, z0, s > 0 ? 0.13 : -0.075, 1.46, z1, W, color);
      break;
    default:
      break;
  }
}

function emitGlasses(b: BoxBatch, id: GlassesId, dz: number): void {
  if (id === 'none') return;
  const z0 = 0.214 + dz, z1 = 0.232 + dz;
  const frame = id === 'sun' ? 0x1e1c26 : 0x6a3a5a;
  for (let s = -1; s <= 1; s += 2) {
    const xa = s > 0 ? 0.015 : -0.155, xb = s > 0 ? 0.155 : -0.015;
    if (id === 'sun') {
      b.box(xa, 1.48, z0, xb, 1.6, z1, W, 0x24222e);
      b.box(xa + 0.02, 1.565, z1, xa + 0.05, 1.585, z1 + 0.004, W, 0xffffff, FX_UNLIT);
    } else {
      // Monture « ronde » : coins coupés.
      const t = 0.022;
      b.box(xa + t, 1.588, z0, xb - t, 1.61, z1, W, frame);
      b.box(xa + t, 1.47, z0, xb - t, 1.492, z1, W, frame);
      b.box(xa, 1.492, z0, xa + t, 1.588, z1, W, frame);
      b.box(xb - t, 1.492, z0, xb, 1.588, z1, W, frame);
    }
    // Branche jusqu'à l'oreille.
    const ex = s > 0 ? xb : xa;
    b.box(Math.min(ex, s * (0.215 + dz)), 1.565, z0 - 0.01, Math.max(ex, s * (0.215 + dz)), 1.585, z0, W, frame);
    b.box(s > 0 ? 0.2 + dz : -0.215 - dz, 1.565, -0.02, s > 0 ? 0.215 + dz : -0.2 - dz, 1.585, z0, W, frame);
  }
  b.box(-0.015, 1.555, z0, 0.015, 1.575, z1, W, frame);
}

/** Torse, tête, visage, cheveux, couvre-chef, dos, hanches : repère debout. */
function emitBody(x: Ctx, d: DressedLook): void {
  const { b } = x;
  const o = d.outfit;
  const l = d.look;
  o.torso(x);
  if (!o.ownHead) {
    b.box(-0.2, 1.3, -0.2, 0.2, 1.7, 0.2, W, l.skin);
    if (o.hair === 'all') b.box(-0.22, 1.6, -0.22, 0.22, 1.76, 0.22, W, l.hair);
    if (o.hair !== 'none') b.box(-0.22, 1.36, -0.22, 0.22, 1.6, -0.12, W, l.hair);
    b.box(-0.12, 1.5, 0.2, -0.05, 1.58, 0.215, W, INK);
    b.box(0.05, 1.5, 0.2, 0.12, 1.58, 0.215, W, INK);
    if (luminance(l.skin) < 0.5) {
      // Peau foncée : petit reflet blanc dans l'œil (sinon les yeux sombres se perdent).
      b.box(-0.1, 1.55, 0.215, -0.075, 1.575, 0.219, W, 0xffffff, FX_UNLIT);
      b.box(0.07, 1.55, 0.215, 0.095, 1.575, 0.219, W, 0xffffff, FX_UNLIT);
    }
    b.box(-0.08, 1.4, 0.2, 0.08, 1.43, 0.215, W, MOUTH);
    b.box(-0.1, 1.42, 0.2, -0.07, 1.45, 0.215, W, MOUTH);
    b.box(0.07, 1.42, 0.2, 0.1, 1.45, 0.215, W, MOUTH);
  }
  o.head?.(x);
  const dz = o.ownHead ?? 0;
  emitStache(b, l.stache, l.hair, dz);
  emitGlasses(b, l.glasses, dz);
  o.back?.(x);
  if (x.pose !== 'sit') o.hip?.(x);
}

/**
 * Debout / marche : origine aux pieds, avant = +Z. Bras gauche balancé ; bras droit qui tient
 * l'objet de la tenue, ou l'épée (pose.sword) avec le coup d'épée (pose.swing).
 */
export function emitLookStanding(b: BoxBatch, d: DressedLook, p: StandPose, t: number): void {
  const x = ctxOf(b, d, 'stand', t, p.speed);
  const sw = Math.sin(p.walk) * p.speed;
  for (let s = -1; s <= 1; s += 2) {
    b.push().translate(s * 0.11, KID_HIP, 0).rotX(s * sw * 0.7);
    emitLeg(b, d);
    b.pop();
  }
  emitBody(x, d);
  emitArm(x, d, -1, -sw * 0.7, -p.cheer * 2.6, false);
  const swingA = -0.5 - (p.swing ?? 0) * 1.9;
  emitArm(x, d, 1, p.cheer > 0 ? 0 : swingA + sw * 0.3, p.cheer * 2.6, p.cheer <= 0, p.sword ?? 0);
}

/**
 * Assis : origine au sol sous les hanches, avant = +Z, hanches à `seatH` (dessus de l'assise).
 * Cuisses = haut de la jambe, tibias = bas (bandes étirées), mains sur les genoux. `t` (s) :
 * balancement des pieds et respiration.
 */
export function emitLookSitting(b: BoxBatch, d: DressedLook, seatH: number, t: number): void {
  const x = ctxOf(b, d, 'sit', t, 0);
  const thigh = 0.36;
  const bands = d.leg;
  const SPLIT = 0.3;
  for (let s = -1; s <= 1; s += 2) {
    b.push().translate(s * 0.11, seatH, 0);
    for (const [d0, d1, col, w = 0.09] of bands) {
      if (d0 >= SPLIT) continue;
      const z0 = -0.09 + d0 * 1.5, z1 = -0.09 + Math.min(d1, SPLIT) * 1.5;
      b.box(-w, 0.09 - w, z0, w, 0.09 + w, z1, W, col);
    }
    b.translate(0, 0.16, thigh - 0.09).rotX(Math.sin(t * 2.2 + (s > 0 ? 0 : 1.6)) * 0.12);
    const k = 0.56 / (0.62 - SPLIT);
    for (const [d0, d1, col, w = 0.09] of bands) {
      if (d1 <= SPLIT) continue;
      b.box(-w, -(d1 - SPLIT) * k, -w, w, -(Math.max(d0, SPLIT) - SPLIT) * k, w, W, col);
    }
    b.translate(0, 0.06, 0);
    emitShoe(b, d);
    b.pop();
  }
  const breath = Math.sin(t * 1.8) * 0.008;
  b.push().translate(0, seatH - KID_HIP + breath, 0);
  emitBody(x, d);
  for (let s = -1; s <= 1; s += 2) emitArm(x, d, s, -0.62, s * -0.12, true);
  b.pop();
}

/** Couché : corps relevé côté tête (rad) ; la tête repose sur l'oreiller. */
const LIE_TILT = 0.06;

/**
 * Couché sur le dos : origine = centre de la tête, visage vers le haut (+Y), pieds vers l'avant
 * (+Z), bras le long du corps. `t` (s) : respiration lente.
 */
export function emitLookLying(b: BoxBatch, d: DressedLook, t: number): void {
  const x = ctxOf(b, d, 'lie', t, 0);
  // Le repère debout est basculé : rotX(−π/2) envoie la tête (+Y) vers −Z et le visage (+Z)
  // vers +Y. Pivot aux pieds, placés à KID_LYING_LENGTH devant la tête.
  const c = Math.cos(LIE_TILT), sn = Math.sin(LIE_TILT);
  b.push().translate(0, -KID_LYING_LENGTH * sn, KID_LYING_LENGTH * c).rotX(-Math.PI / 2 + LIE_TILT);
  for (let s = -1; s <= 1; s += 2) {
    b.push().translate(s * 0.11, KID_HIP, 0);
    emitLeg(b, d);
    b.pop();
  }
  b.push().scale(1, 1, 1 + Math.sin(t * 1.4) * 0.03);
  emitBody(x, d);
  b.pop();
  for (let s = -1; s <= 1; s += 2) emitArm(x, d, s, 0, s * 0.06, false);
  b.pop();
}
