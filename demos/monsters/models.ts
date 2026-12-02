/**
 * Modèles en PAVÉS (tuiles du jeu uniquement : laine teintée, planches, rondin, blocs d'or,
 * de diamant et d'émeraude recolorés). Chaque modèle est une fonction qui émet ses pavés dans un
 * BoxBatch, dans un repère local : origine aux pieds, AVANT = +Z, 1 unité = 1 bloc.
 *
 * Visages : gros yeux blancs, pupilles qui suivent l'enfant, sourcils froncés « pour rire »,
 * bouche boudeuse et joues roses — jamais de dents ni de griffes.
 */
import { FX_DIAMOND, FX_NORMAL, FX_UNLIT, type BoxBatch } from './box-batch';

export type MonsterKind = 'A' | 'B' | 'C' | 'D';

export interface MonsterPose {
  /** Temps (s), propre au monstre (décalé pour que tous ne bougent pas en même temps). */
  t: number;
  /** Phase de marche (rad). */
  walk: number;
  /** Vitesse horizontale relative 0..1 (amplitude du dandinement). */
  speed: number;
  /** Vitesse verticale (saut / vol plané). */
  vy: number;
  onGround: boolean;
  /** Écrasement du slime 0..1 (à l'atterrissage). */
  squash: number;
  blink: boolean;
  /** Regard (pupilles) −1..1 en x, −1..1 en y. */
  lookX: number;
  lookY: number;
  /** Secondes restantes d'étourdissement (étoiles qui tournent). */
  dizzy: number;
  /** Index de couleur 0..2. */
  color: number;
}

export interface MonsterInfo {
  name: string;
  short: string;
  look: string;
  tiles: string;
  colors: [number, number, number];
  colorNames: [string, string, string];
  /** Hauteur des yeux (pour les étoiles d'étourdissement). */
  head: number;
  gait: 'hop' | 'walk' | 'float';
  radius: number;
  height: number;
}

const W = 'wool_white'; // laine blanc cassé : teintée par instance → n'importe quelle couleur
const INK = 0x2a2238; // pupilles, bouche (laine teintée très sombre)
const CHEEK = 0xff8fb0;

export const MONSTERS: Record<MonsterKind, MonsterInfo> = {
  A: {
    name: 'Gloup', short: 'Cube gélatineux',
    look: 'cube de gelée qui avance en rebondissant, s\'écrase à chaque atterrissage',
    tiles: 'laine teintée (corps, reflet), laine sombre (yeux, sourcils)',
    colors: [0x7be05a, 0xff8fd0, 0x6cc6ff], colorNames: ['vert pomme', 'rose bonbon', 'bleu ciel'],
    head: 0.75, gait: 'hop', radius: 0.42, height: 0.75,
  },
  B: {
    name: 'Champi', short: 'Bonhomme-champignon',
    look: 'chapeau à pois, petits pieds qui trottinent, se dandine',
    tiles: 'laine teintée (chapeau, pois blancs, tige), planches foncées (pieds)',
    colors: [0xff4a4a, 0x4f8dff, 0xb46bff], colorNames: ['rouge', 'bleu', 'violet'],
    head: 1.0, gait: 'walk', radius: 0.4, height: 1.05,
  },
  C: {
    name: 'Bouboule', short: 'Nuage boudeur',
    look: 'petit nuage qui flotte, bras croisés, moue boudeuse',
    tiles: 'laine teintée (nuage), laine sombre (visage)',
    colors: [0xffffff, 0xd9c7ff, 0xbff2df], colorNames: ['blanc', 'lilas', 'menthe'],
    head: 1.15, gait: 'float', radius: 0.45, height: 1.1,
  },
  D: {
    name: 'Dragonnet', short: 'Bébé dragon',
    look: 'ventre jaune, petites ailes qui battent, queue qui remue, éternue un nuage',
    tiles: 'laine teintée (corps, ventre, ailes), or recoloré (cornes)',
    colors: [0xff9a3c, 0x55d16a, 0xa979ff], colorNames: ['orange', 'vert', 'violet'],
    head: 1.05, gait: 'walk', radius: 0.4, height: 1.05,
  },
};

function shade(c: number, k: number): number {
  const r = Math.min(255, Math.round(((c >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((c >> 8) & 255) * k));
  const b = Math.min(255, Math.round((c & 255) * k));
  return (r << 16) | (g << 8) | b;
}

function mix(a: number, b: number, t: number): number {
  const ch = (s: number): number => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/**
 * Yeux + sourcils + bouche sur un plan z = zf, centrés en x = 0.
 * `ex` : écart des yeux, `ew/eh` : taille du blanc, `ey` : hauteur des yeux.
 */
function face(
  b: BoxBatch, p: MonsterPose, zf: number, ey: number, ex: number, ew: number, eh: number, browTint: number,
  opts: { mouthY: number; sulky?: boolean; lids?: number; cheeks?: number } = { mouthY: ey - 0.2 },
): void {
  const d = 0.03;
  for (const s of [-1, 1]) {
    const cx = s * ex;
    if (p.blink) {
      b.cbox(cx, ey - eh * 0.15, zf + d / 2, ew, 0.035, d, W, INK);
    } else {
      b.cbox(cx, ey, zf + d / 2, ew, eh, d, W, 0xffffff, FX_NORMAL, 1.06);
      const pw = ew * 0.48;
      const ph = eh * 0.5;
      const px = cx + p.lookX * (ew - pw) * 0.42;
      const py = ey - eh * 0.08 + p.lookY * (eh - ph) * 0.35;
      b.cbox(px, py, zf + d + 0.01, pw, ph, 0.02, W, INK);
      // Petit reflet blanc dans la pupille : regard vivant.
      b.cbox(px - pw * 0.22, py + ph * 0.22, zf + d + 0.025, pw * 0.3, ph * 0.3, 0.01, W, 0xffffff, FX_UNLIT);
      if (opts.lids) {
        // Paupière à moitié baissée (air boudeur) : pavé de la couleur du corps sur le haut de l'œil.
        b.cbox(cx, ey + eh / 2 - (eh * opts.lids) / 2, zf + d + 0.035, ew * 1.06, eh * opts.lids, 0.02, W, browTint === INK ? 0xffffff : mix(browTint, 0xffffff, 0.55));
      }
    }
    // Sourcils froncés pour rire : l'extrémité intérieure plus basse.
    b.push().translate(cx, ey + eh / 2 + 0.06, zf + 0.04).rotZ(s * 0.38);
    b.cbox(0, 0, 0, ew * 1.1, 0.055, 0.04, W, browTint);
    b.pop();
  }
  const my = opts.mouthY;
  if (opts.sulky) {
    // Moue : bouche en arc vers le bas.
    b.cbox(0, my, zf + 0.02, 0.12, 0.04, 0.03, W, INK);
    b.cbox(-0.08, my - 0.03, zf + 0.02, 0.05, 0.04, 0.03, W, INK);
    b.cbox(0.08, my - 0.03, zf + 0.02, 0.05, 0.04, 0.03, W, INK);
  } else {
    // Petite bouche en « o » pincée.
    b.cbox(0, my, zf + 0.02, 0.09, 0.07, 0.03, W, INK);
  }
  const ck = opts.cheeks ?? ex + ew * 0.55;
  for (const s of [-1, 1]) b.cbox(s * ck, my + 0.04, zf + 0.015, 0.08, 0.045, 0.03, W, CHEEK);
}

/** Étoiles d'étourdissement qui tournent au-dessus de la tête (après un coup d'épée). */
function dizzyStars(b: BoxBatch, p: MonsterPose, y: number): void {
  if (p.dizzy <= 0) return;
  const n = 3;
  for (let i = 0; i < n; i++) {
    const a = p.t * 5 + (i * Math.PI * 2) / n;
    b.push().translate(Math.cos(a) * 0.38, y + 0.05 * Math.sin(p.t * 9 + i), Math.sin(a) * 0.38).rotY(p.t * 6).rotZ(0.785);
    b.cbox(0, 0, 0, 0.11, 0.11, 0.11, 'wool_yellow', 0xffffff, FX_UNLIT, 1.15);
    b.pop();
  }
}

// ---------- A. Gloup, le cube gélatineux ----------
function slime(b: BoxBatch, p: MonsterPose): void {
  const c = MONSTERS.A.colors[p.color];
  // Étirement en l'air, écrasement à l'atterrissage.
  const stretch = p.onGround ? -p.squash * 0.28 : Math.min(0.18, Math.abs(p.vy) * 0.035);
  const sy = 1 + stretch;
  const sxz = 1 - stretch * 0.55;
  const H = 0.72;
  b.push().scale(sxz, sy, sxz);
  b.box(-0.42, 0, -0.42, 0.42, H, 0.42, W, c);
  // Bord inférieur plus foncé et reflet clair sur le dessus : effet « gelée ».
  b.box(-0.43, 0, -0.43, 0.43, 0.08, 0.43, W, shade(c, 0.78));
  b.box(-0.3, H, -0.25, 0.05, H + 0.03, 0.1, W, mix(c, 0xffffff, 0.6));
  b.box(-0.36, 0.48, 0.42, -0.28, 0.62, 0.435, W, mix(c, 0xffffff, 0.7));
  face(b, p, 0.42, 0.42, 0.17, 0.2, 0.24, shade(c, 0.42), { mouthY: 0.2 });
  b.pop();
  dizzyStars(b, p, H * sy + 0.2);
}

// ---------- B. Champi, le bonhomme-champignon ----------
function mushroom(b: BoxBatch, p: MonsterPose): void {
  const c = MONSTERS.B.colors[p.color];
  const stem = 0xffe9c9;
  const sw = Math.sin(p.walk);
  const amp = p.speed;
  // Pieds qui trottinent (planches foncées).
  for (const s of [-1, 1]) {
    const ph = s * sw * amp;
    const lift = Math.max(0, -s * Math.cos(p.walk)) * 0.07 * amp;
    b.box(s * 0.13 - 0.09, lift, -0.12 + ph * 0.1, s * 0.13 + 0.09, lift + 0.12, 0.14 + ph * 0.1, 'planks', 0x8a5a3a);
  }
  // Dandinement du corps autour des pieds.
  b.push().translate(0, 0.12, 0).rotZ(sw * 0.13 * amp).translate(0, -0.12, 0);
  b.box(-0.25, 0.12, -0.24, 0.25, 0.62, 0.24, W, stem);
  // Petits bras qui se balancent.
  for (const s of [-1, 1]) {
    b.push().translate(s * 0.27, 0.48, 0).rotX(s * sw * 0.6 * amp);
    b.box(-0.04, -0.17, -0.05, 0.04, 0, 0.05, W, stem);
    b.pop();
  }
  face(b, p, 0.24, 0.42, 0.11, 0.13, 0.16, 0x7a4a2a, { mouthY: 0.24, cheeks: 0.19 });
  // Chapeau à pois.
  b.box(-0.46, 0.6, -0.46, 0.46, 0.66, 0.46, W, mix(c, 0xffffff, 0.35)); // bord clair dessous
  b.box(-0.45, 0.66, -0.45, 0.45, 0.92, 0.45, W, c);
  b.box(-0.31, 0.92, -0.31, 0.31, 1.04, 0.31, W, c);
  const dots: [number, number, number, number, number, number][] = [
    [-0.27, 0.74, 0.45, -0.13, 0.86, 0.465], [0.15, 0.7, 0.45, 0.29, 0.82, 0.465], // devant
    [-0.08, 1.04, -0.12, 0.08, 1.06, 0.04], [0.14, 0.92, 0.12, 0.26, 0.94, 0.24], [-0.27, 0.92, -0.28, -0.15, 0.94, -0.16], // dessus
    [0.45, 0.72, -0.2, 0.465, 0.86, -0.05], [-0.465, 0.74, 0.06, -0.45, 0.88, 0.2], // côtés
    [-0.1, 0.72, -0.465, 0.06, 0.86, -0.45], // derrière
  ];
  for (const d of dots) b.box(d[0], d[1], d[2], d[3], d[4], d[5], W, 0xffffff, FX_NORMAL, 1.05);
  b.pop();
  dizzyStars(b, p, 1.2);
}

// ---------- C. Bouboule, le nuage boudeur ----------
function cloud(b: BoxBatch, p: MonsterPose): void {
  const c = MONSTERS.C.colors[p.color];
  const c2 = shade(c, 0.93);
  const fy = 0.3 + 0.07 * Math.sin(p.t * 2.2);
  b.push().translate(0, fy, 0).rotZ(0.06 * Math.sin(p.t * 1.3));
  b.box(-0.45, 0.2, -0.3, 0.45, 0.72, 0.3, W, c);
  b.box(-0.38, 0.72, -0.24, 0.1, 0.98, 0.22, W, c);
  b.box(0.02, 0.72, -0.2, 0.36, 0.9, 0.18, W, c2);
  b.box(-0.6, 0.3, -0.22, -0.45, 0.6, 0.2, W, c2);
  b.box(0.45, 0.28, -0.2, 0.62, 0.56, 0.18, W, c2);
  // « Franges » du bas qui ondulent (comme une jupe de nuage).
  for (let i = 0; i < 3; i++) {
    const x = -0.3 + i * 0.3;
    const dy = 0.04 * Math.sin(p.t * 4 + i * 1.7);
    b.box(x - 0.12, 0.06 + dy, -0.2, x + 0.12, 0.22, 0.2, W, i === 1 ? c : c2);
  }
  face(b, p, 0.3, 0.55, 0.15, 0.15, 0.13, shade(mix(c, 0x5a4a8a, 0.6), 0.9), { mouthY: 0.36, sulky: true, lids: 0.45 });
  // Bras croisés (boudeur !).
  b.push().translate(0, 0.27, 0.33);
  b.push().rotZ(0.35);
  b.cbox(0, 0, 0, 0.42, 0.09, 0.08, W, c2);
  b.pop().push().rotZ(-0.35);
  b.cbox(0, 0, 0.02, 0.42, 0.09, 0.08, W, c);
  b.pop().pop();
  b.pop();
  dizzyStars(b, p, 1.35);
}

// ---------- D. Dragonnet, le bébé dragon ----------
function dragon(b: BoxBatch, p: MonsterPose): void {
  const c = MONSTERS.D.colors[p.color];
  const dark = shade(c, 0.78);
  const light = mix(c, 0xffffff, 0.35);
  const belly = 0xffe27a;
  const sw = Math.sin(p.walk);
  const amp = p.speed;
  // Pattes courtes.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const lift = Math.max(0, sx * sz * sw) * 0.07 * amp;
    b.box(sx * 0.2 - 0.08, lift, sz * 0.17 - 0.08, sx * 0.2 + 0.08, lift + 0.18, sz * 0.17 + 0.08, W, dark);
  }
  b.push().translate(0, 0.16, 0).rotZ(sw * 0.08 * amp).translate(0, -0.16, 0);
  b.box(-0.3, 0.16, -0.3, 0.3, 0.66, 0.3, W, c);
  b.box(-0.2, 0.2, 0.3, 0.2, 0.58, 0.33, W, belly);
  // Ailes (fines, battent vite de temps en temps).
  const flap = 0.35 + 0.45 * Math.max(0, Math.sin(p.t * 9)) * (Math.sin(p.t * 0.9) > 0.3 ? 1 : 0.15);
  for (const s of [-1, 1]) {
    b.push().translate(s * 0.27, 0.6, -0.08).rotZ(s * flap);
    b.box(s > 0 ? 0 : -0.3, -0.02, -0.14, s > 0 ? 0.3 : 0, 0.02, 0.12, W, light);
    b.box(s > 0 ? 0.2 : -0.3, -0.03, -0.14, s > 0 ? 0.3 : -0.2, 0.03, 0.04, W, dark);
    b.pop();
  }
  // Petites crêtes dorsales.
  for (let i = 0; i < 3; i++) b.box(-0.04, 0.66, -0.26 + i * 0.13, 0.04, 0.74 - i * 0.015, -0.18 + i * 0.13, W, light);
  // Queue qui remue (3 segments).
  b.push().translate(0, 0.32, -0.3).rotY(0.45 * Math.sin(p.t * 3.5));
  b.box(-0.1, -0.08, -0.22, 0.1, 0.1, 0, W, c);
  b.translate(0, 0, -0.2).rotY(0.4 * Math.sin(p.t * 3.5 - 0.8));
  b.box(-0.07, -0.08, -0.18, 0.07, 0.06, 0, W, c);
  b.translate(0, 0, -0.17);
  b.box(-0.09, -0.09, -0.1, 0.09, 0.04, 0, W, light);
  b.pop();
  // Tête.
  b.push().translate(0, 0.62, 0.12).rotX(-0.05 + 0.05 * Math.sin(p.t * 2));
  b.box(-0.26, 0, -0.2, 0.26, 0.44, 0.24, W, c);
  b.box(-0.17, 0.02, 0.24, 0.17, 0.18, 0.4, W, light); // museau
  b.box(-0.1, 0.12, 0.4, -0.05, 0.16, 0.41, W, INK); // narines
  b.box(0.05, 0.12, 0.4, 0.1, 0.16, 0.41, W, INK);
  for (const s of [-1, 1]) {
    b.box(s * 0.16 - 0.04, 0.44, -0.08, s * 0.16 + 0.04, 0.58, 0.0, 'gold_block', 0xfff3c0); // cornes
  }
  face(b, p, 0.24, 0.3, 0.12, 0.14, 0.17, dark, { mouthY: 0.06, cheeks: 0.21 });
  b.pop();
  b.pop();
  dizzyStars(b, p, 1.25);
}

export function emitMonster(b: BoxBatch, kind: MonsterKind, p: MonsterPose): void {
  if (kind === 'A') slime(b, p);
  else if (kind === 'B') mushroom(b, p);
  else if (kind === 'C') cloud(b, p);
  else dragon(b, p);
}

// ---------- Épée en diamant ----------
export type SwordVariant = 1 | 2;
export const SWORD_INFO: Record<SwordVariant, { name: string; look: string }> = {
  1: { name: 'Épée 1 · courte et large', look: 'lame large en bloc de diamant, garde dorée, poignée en rondin, pommeau d\'or' },
  2: { name: 'Épée 2 · longue et fine', look: 'lame longue et fine, garde dorée relevée avec une émeraude, pommeau diamant' },
};

/** Épée, poignée à l'origine, lame vers +Y. */
export function emitSword(b: BoxBatch, v: SwordVariant): void {
  const D = 'diamond_block';
  const ridge = 0xd8fbff;
  if (v === 1) {
    b.cbox(0, -0.36, 0, 0.17, 0.15, 0.17, 'gold_block');
    b.box(-0.055, -0.3, -0.055, 0.055, 0, 0.055, 'log_side');
    b.box(-0.065, -0.2, -0.065, 0.065, -0.16, 0.065, 'planks', 0x8a5a3a);
    b.box(-0.065, -0.1, -0.065, 0.065, -0.06, 0.065, 'planks', 0x8a5a3a);
    b.box(-0.3, 0, -0.08, 0.3, 0.1, 0.08, 'gold_block');
    b.box(-0.3, 0.1, -0.06, -0.22, 0.16, 0.06, 'gold_block');
    b.box(0.22, 0.1, -0.06, 0.3, 0.16, 0.06, 'gold_block');
    b.cbox(0, 0.05, 0.085, 0.08, 0.06, 0.02, D, 0xffffff, FX_DIAMOND);
    b.box(-0.13, 0.1, -0.035, 0.13, 0.95, 0.035, D, 0xffffff, FX_DIAMOND);
    b.box(-0.035, 0.12, -0.045, 0.035, 0.92, 0.045, D, ridge, FX_DIAMOND);
    b.box(-0.09, 0.95, -0.035, 0.09, 1.05, 0.035, D, 0xffffff, FX_DIAMOND);
    b.box(-0.045, 1.05, -0.03, 0.045, 1.12, 0.03, D, ridge, FX_DIAMOND);
  } else {
    b.cbox(0, -0.46, 0, 0.12, 0.12, 0.12, D, 0xffffff, FX_DIAMOND);
    b.box(-0.042, -0.42, -0.042, 0.042, 0, 0.042, 'log_side');
    for (const y of [-0.34, -0.22, -0.1]) b.box(-0.05, y, -0.05, 0.05, y + 0.035, 0.05, 'planks', 0x8a5a3a);
    b.box(-0.24, 0, -0.06, 0.24, 0.08, 0.06, 'gold_block');
    b.box(-0.3, 0.02, -0.05, -0.22, 0.2, 0.05, 'gold_block');
    b.box(0.22, 0.02, -0.05, 0.3, 0.2, 0.05, 'gold_block');
    b.cbox(0, 0.04, 0.065, 0.07, 0.07, 0.02, 'emerald_block');
    b.box(-0.065, 0.08, -0.025, 0.065, 1.42, 0.025, D, 0xffffff, FX_DIAMOND);
    b.box(-0.02, 0.1, -0.032, 0.02, 1.38, 0.032, D, ridge, FX_DIAMOND);
    b.box(-0.04, 1.42, -0.022, 0.04, 1.5, 0.022, D, ridge, FX_DIAMOND);
  }
}

// ---------- Mannequin de l'enfant ----------
export interface KidPose {
  walk: number;
  speed: number;
  /** Coup d'épée 0..1 (0 = repos). */
  swing: number;
  /** Bras levés en l'air (rebond joyeux). */
  cheer: number;
  sword: SwordVariant;
}

const SKIN = 0xffd3ad;
export function emitKid(b: BoxBatch, p: KidPose): void {
  const sw = Math.sin(p.walk) * p.speed;
  // Jambes (laine bleue « jean »), chaussures.
  for (const s of [-1, 1]) {
    b.push().translate(s * 0.11, 0.72, 0).rotX(s * sw * 0.7);
    b.box(-0.09, -0.62, -0.09, 0.09, 0, 0.09, W, 0x3f6fd8);
    b.box(-0.1, -0.72, -0.11, 0.1, -0.62, 0.13, W, 0x5a3a2a);
    b.pop();
  }
  // Corps (t-shirt jaune à bande rouge).
  b.box(-0.23, 0.72, -0.13, 0.23, 1.3, 0.13, W, 0xffd23a);
  b.box(-0.235, 0.98, -0.135, 0.235, 1.06, 0.135, W, 0xff5a4a);
  // Bras gauche (balancé), bras droit (épée).
  b.push().translate(-0.3, 1.26, 0).rotX(-sw * 0.7).rotZ(-p.cheer * 2.6);
  b.box(-0.07, -0.5, -0.07, 0.07, 0, 0.07, W, 0xffd23a);
  b.box(-0.065, -0.56, -0.065, 0.065, -0.44, 0.065, W, SKIN);
  b.pop();
  const swingA = -0.5 - p.swing * 1.9;
  b.push().translate(0.3, 1.26, 0).rotX(p.cheer > 0 ? 0 : swingA + sw * 0.3).rotZ(p.cheer * 2.6);
  b.box(-0.07, -0.5, -0.07, 0.07, 0, 0.07, W, 0xffd23a);
  b.box(-0.065, -0.56, -0.065, 0.065, -0.44, 0.065, W, SKIN);
  if (p.cheer <= 0) {
    // Épée tenue dans la main, lame vers l'avant.
    b.push().translate(0, -0.5, 0.02).rotX(Math.PI / 2).scale(0.55, 0.55, 0.55);
    emitSword(b, p.sword);
    b.pop();
  }
  b.pop();
  // Tête + cheveux + visage souriant.
  b.box(-0.2, 1.3, -0.2, 0.2, 1.7, 0.2, W, SKIN);
  b.box(-0.22, 1.6, -0.22, 0.22, 1.76, 0.22, W, 0x7a4a2a);
  b.box(-0.22, 1.36, -0.22, 0.22, 1.6, -0.12, W, 0x7a4a2a);
  b.box(-0.12, 1.5, 0.2, -0.05, 1.58, 0.215, W, INK);
  b.box(0.05, 1.5, 0.2, 0.12, 1.58, 0.215, W, INK);
  b.box(-0.08, 1.4, 0.2, 0.08, 1.43, 0.215, W, 0xc0504a);
  b.box(-0.1, 1.42, 0.2, -0.07, 1.45, 0.215, W, 0xc0504a);
  b.box(0.07, 1.42, 0.2, 0.1, 1.45, 0.215, W, 0xc0504a);
}

// ---------- Fleur (icône « sans monstres ») ----------
export function emitFlower(b: BoxBatch): void {
  b.box(-0.05, 0, -0.05, 0.05, 0.8, 0.05, W, 0x43b347);
  b.push().translate(0.05, 0.3, 0).rotZ(-0.6);
  b.box(0, -0.05, -0.04, 0.26, 0.05, 0.04, W, 0x5fd35f);
  b.pop();
  b.push().translate(-0.05, 0.45, 0).rotZ(0.6);
  b.box(-0.24, -0.05, -0.04, 0, 0.05, 0.04, W, 0x5fd35f);
  b.pop();
  const petal = 0xff6fb5;
  for (const [x, y] of [[0, 0.24], [0, -0.24], [0.24, 0], [-0.24, 0], [0.17, 0.17], [-0.17, 0.17], [0.17, -0.17], [-0.17, -0.17]]) {
    b.cbox(x, 0.95 + y, 0, 0.2, 0.2, 0.08, W, petal);
  }
  b.cbox(0, 0.95, 0.02, 0.24, 0.24, 0.1, W, 0xffd23a);
}

export function makePose(color: number): MonsterPose {
  return { t: 0, walk: 0, speed: 0, vy: 0, onGround: true, squash: 0, blink: false, lookX: 0, lookY: 0, dizzy: 0, color };
}
