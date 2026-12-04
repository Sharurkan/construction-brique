/**
 * Modèles en PAVÉS (tuiles du jeu uniquement : laine teintée, planches, rondin, blocs d'or,
 * de diamant et d'émeraude recolorés). Chaque modèle est une fonction qui émet ses pavés dans un
 * BoxBatch, dans un repère local : origine aux pieds, AVANT = +Z, 1 unité = 1 bloc.
 *
 * Visages : gros yeux blancs, pupilles qui suivent l'enfant, sourcils froncés « pour rire »,
 * bouche boudeuse et joues roses — jamais de griffes. E-H : vilains de dessin animé (yeux lumineux,
 * sourcils en V, sourire narquois ou dents serrées cartoon), jamais de sang ni de plaie.
 */
import { FX_DIAMOND, FX_NORMAL, FX_UNLIT, type BoxBatch } from './box-batch';

export type MonsterKind = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H';
export const MONSTER_KINDS: readonly MonsterKind[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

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
  // ----- Monstres « classiques » en VILAINS de dessin animé (chibi, espiègles et menaçants, jamais gore). -----
  E: {
    name: 'Squelette', short: 'Squelette chef de bande',
    look: 'os ivoire chaud, grosse tête ronde-carrée, yeux jaunes qui brillent au fond des orbites, sourcils en V, dents serrées et mâchoire qui claque, poing levé, nœud papillon de vilain',
    tiles: 'laine teintée (os ivoire, orbites sombres, dents, nœud), laine non éclairée (yeux lumineux)',
    colors: [0xd8283c, 0x7a3cff, 0x2b2838], colorNames: ['nœud rouge', 'nœud violet', 'nœud noir'],
    head: 1.06, gait: 'walk', radius: 0.4, height: 1.3,
  },
  F: {
    name: 'Zombie', short: 'Zombie grognon',
    look: 'peau menthe, t-shirt rapiécé à l\'ourlet déchiré, yeux rouges plissés, dents serrées, penché en avant, bras tendus qui veulent attraper, pas lourds et décidés',
    tiles: 'laine teintée (peau menthe, t-shirt, short, épi de cheveux, dents), laine non éclairée (yeux lumineux)',
    colors: [0xff7a2a, 0xe8414a, 0xe0b020], colorNames: ['t-shirt orange', 't-shirt rouge', 't-shirt moutarde'],
    head: 0.96, gait: 'walk', radius: 0.4, height: 1.25,
  },
  G: {
    name: 'Fantôme', short: 'Fantôme farceur « BOUH ! »',
    look: 'drap qui flotte un peu (mais ne traverse ni murs ni portes), yeux noirs à pupilles jaunes lumineuses, sourire narquois, bras levés pour faire peur, fonce penché en avant, bas en dents qui ondule',
    tiles: 'laine teintée (drap), laine non éclairée (yeux, pupilles lumineuses)',
    colors: [0xeef5ff, 0xd9ccff, 0xc8f7e0], colorNames: ['blanc bleuté', 'lilas', 'vert spectral'],
    head: 0.9, gait: 'float', radius: 0.4, height: 1.3,
  },
  H: {
    name: 'Momie', short: 'Momie rusée',
    look: 'bandelettes crème, un œil rouge lumineux qui dépasse sous une bandelette, sourcils en V, sourire en coin, bras tendus pour attraper, un bout de bandelette qui flotte',
    tiles: 'laine teintée (bandelettes, fente sombre), laine non éclairée (yeux lumineux)',
    colors: [0xf3e4c0, 0xe6d3a3, 0xd9d4c8], colorNames: ['crème', 'sable', 'gris cendre'],
    head: 0.93, gait: 'walk', radius: 0.4, height: 1.2,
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

/** Réglages du visage « vilain de dessin animé » (propositions E-H). */
interface VillainFace {
  /** Fond de l'œil, lumineux (jaune, rouge…). */
  eye: number;
  /** Pupille (sombre par défaut ; une couleur ici la rend lumineuse). */
  pupil?: number;
  /** Paupière qui plisse l'œil (fraction de la hauteur). */
  squint?: number;
  lid?: number;
  mouth: 'smirk' | 'teeth' | 'none';
}

interface FaceOpts {
  mouthY: number;
  sulky?: boolean;
  lids?: number;
  cheeks?: number;
  villain?: VillainFace;
}

// Réglages des visages : constantes de module (aucune allocation pendant le rendu, à chaque image).
const FACE_A: FaceOpts = { mouthY: 0.2 };
const FACE_B: FaceOpts = { mouthY: 0.24, cheeks: 0.19 };
const FACE_C: FaceOpts = { mouthY: 0.36, sulky: true, lids: 0.45 };
const FACE_D: FaceOpts = { mouthY: 0.06, cheeks: 0.21 };
const FACE_E: FaceOpts = { mouthY: 0.2, villain: { eye: 0xffd84a, mouth: 'none' } };
const ZOMBIE_SKIN = 0x9fe0a8;
const FACE_F: FaceOpts = { mouthY: 0.12, villain: { eye: 0xff4a3a, squint: 0.3, lid: ZOMBIE_SKIN, mouth: 'teeth' } };
const FACE_G: FaceOpts = { mouthY: 0.36, villain: { eye: 0x241c30, pupil: 0xffe14a, mouth: 'smirk' } };
const MUMMY_GAP = 0x3a2c2a;
const FACE_H: FaceOpts = { mouthY: 0.13, villain: { eye: 0xff3a2a, squint: 0.2, lid: MUMMY_GAP, mouth: 'smirk' } };
/** Pois du chapeau de Champi (x0, y0, z0, x1, y1, z1). */
const MUSHROOM_DOTS: readonly (readonly [number, number, number, number, number, number])[] = [
  [-0.27, 0.74, 0.45, -0.13, 0.86, 0.465], [0.15, 0.7, 0.45, 0.29, 0.82, 0.465], // devant
  [-0.08, 1.04, -0.12, 0.08, 1.06, 0.04], [0.14, 0.92, 0.12, 0.26, 0.94, 0.24], [-0.27, 0.92, -0.28, -0.15, 0.94, -0.16], // dessus
  [0.45, 0.72, -0.2, 0.465, 0.86, -0.05], [-0.465, 0.74, 0.06, -0.45, 0.88, 0.2], // côtés
  [-0.1, 0.72, -0.465, 0.06, 0.86, -0.45], // derrière
];
/** Ourlet déchiré du t-shirt du zombie. */
const ZOMBIE_HEM: readonly number[] = [0.33, 0.355, 0.335];
/** Bagues de la poignée de l'épée 2. */
const SWORD2_RINGS: readonly number[] = [-0.34, -0.22, -0.1];

/** Bouche de vilain : sourire narquois en coin, ou dents serrées (cartoon, aucune gencive ni sang). */
function villainMouth(b: BoxBatch, kind: VillainFace['mouth'], my: number, zf: number): void {
  if (kind === 'smirk') {
    b.push().translate(0.02, my, zf + 0.02).rotZ(0.22);
    b.cbox(0, 0, 0, 0.22, 0.045, 0.03, W, INK);
    b.pop();
    b.push().translate(0.13, my + 0.045, zf + 0.02).rotZ(0.9);
    b.cbox(0, 0, 0, 0.08, 0.04, 0.03, W, INK); // coin relevé
    b.pop();
    b.cbox(-0.04, my - 0.03, zf + 0.035, 0.04, 0.04, 0.02, W, 0xffffff); // une petite dent qui dépasse
  } else if (kind === 'teeth') {
    b.cbox(0, my, zf + 0.015, 0.26, 0.09, 0.02, W, INK);
    b.cbox(0, my, zf + 0.03, 0.22, 0.05, 0.02, W, 0xfffbea);
    b.cbox(0, my, zf + 0.042, 0.015, 0.05, 0.01, W, INK);
  }
}

/**
 * Yeux + sourcils + bouche sur un plan z = zf, centrés en x = 0.
 * `ex` : écart des yeux, `ew/eh` : taille du blanc, `ey` : hauteur des yeux.
 */
function face(
  b: BoxBatch, p: MonsterPose, zf: number, ey: number, ex: number, ew: number, eh: number, browTint: number,
  opts: FaceOpts,
): void {
  const d = 0.03;
  const villain = opts.villain;
  for (let s = -1; s <= 1; s += 2) {
    const cx = s * ex;
    if (p.blink) {
      b.cbox(cx, ey - eh * 0.15, zf + d / 2, ew, 0.035, d, W, INK);
    } else {
      if (villain) {
        // Yeux de vilain : fond lumineux (non éclairé), petite pupille fendue, pas de reflet « mignon ».
        b.cbox(cx, ey, zf + d / 2, ew, eh, d, W, villain.eye, FX_UNLIT, 1.1);
      } else {
        b.cbox(cx, ey, zf + d / 2, ew, eh, d, W, 0xffffff, FX_NORMAL, 1.06);
      }
      const pw = ew * (villain ? 0.26 : 0.48);
      const ph = eh * (villain ? 0.62 : 0.5);
      const px = cx + p.lookX * (ew - pw) * 0.42;
      const py = ey - eh * 0.08 + p.lookY * (eh - ph) * 0.35;
      b.cbox(px, py, zf + d + 0.01, pw, ph, 0.02, W, villain?.pupil ?? INK, villain?.pupil !== undefined ? FX_UNLIT : FX_NORMAL);
      // Petit reflet blanc dans la pupille : regard vivant.
      if (!villain) b.cbox(px - pw * 0.22, py + ph * 0.22, zf + d + 0.025, pw * 0.3, ph * 0.3, 0.01, W, 0xffffff, FX_UNLIT);
      const lids = villain ? villain.squint : opts.lids;
      if (lids) {
        // Paupière baissée (air boudeur, ou yeux plissés du vilain) sur le haut de l'œil.
        const lidTint = villain?.lid ?? (browTint === INK ? 0xffffff : mix(browTint, 0xffffff, 0.55));
        b.cbox(cx, ey + eh / 2 - (eh * lids) / 2, zf + d + 0.035, ew * 1.06, eh * lids, 0.02, W, lidTint);
      }
    }
    if (villain) {
      // Sourcils en V, épais et bas : ils mordent sur le haut de l'œil.
      b.push().translate(cx + s * 0.01, ey + eh / 2 + 0.01, zf + 0.06).rotZ(s * 0.6);
      b.cbox(0, 0, 0, ew * 1.25, 0.075, 0.04, W, browTint);
      b.pop();
    } else {
      // Sourcils froncés pour rire : l'extrémité intérieure plus basse.
      b.push().translate(cx, ey + eh / 2 + 0.06, zf + 0.04).rotZ(s * 0.38);
      b.cbox(0, 0, 0, ew * 1.1, 0.055, 0.04, W, browTint);
      b.pop();
    }
  }
  const my = opts.mouthY;
  if (villain) {
    villainMouth(b, villain.mouth, my, zf);
    return; // jamais de joues roses chez les vilains
  }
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
  for (let s = -1; s <= 1; s += 2) b.cbox(s * ck, my + 0.04, zf + 0.015, 0.08, 0.045, 0.03, W, CHEEK);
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
  face(b, p, 0.42, 0.42, 0.17, 0.2, 0.24, shade(c, 0.42), FACE_A);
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
  for (let s = -1; s <= 1; s += 2) {
    const ph = s * sw * amp;
    const lift = Math.max(0, -s * Math.cos(p.walk)) * 0.07 * amp;
    b.box(s * 0.13 - 0.09, lift, -0.12 + ph * 0.1, s * 0.13 + 0.09, lift + 0.12, 0.14 + ph * 0.1, 'planks', 0x8a5a3a);
  }
  // Dandinement du corps autour des pieds.
  b.push().translate(0, 0.12, 0).rotZ(sw * 0.13 * amp).translate(0, -0.12, 0);
  b.box(-0.25, 0.12, -0.24, 0.25, 0.62, 0.24, W, stem);
  // Petits bras qui se balancent.
  for (let s = -1; s <= 1; s += 2) {
    b.push().translate(s * 0.27, 0.48, 0).rotX(s * sw * 0.6 * amp);
    b.box(-0.04, -0.17, -0.05, 0.04, 0, 0.05, W, stem);
    b.pop();
  }
  face(b, p, 0.24, 0.42, 0.11, 0.13, 0.16, 0x7a4a2a, FACE_B);
  // Chapeau à pois.
  b.box(-0.46, 0.6, -0.46, 0.46, 0.66, 0.46, W, mix(c, 0xffffff, 0.35)); // bord clair dessous
  b.box(-0.45, 0.66, -0.45, 0.45, 0.92, 0.45, W, c);
  b.box(-0.31, 0.92, -0.31, 0.31, 1.04, 0.31, W, c);
  for (let i = 0; i < MUSHROOM_DOTS.length; i++) {
    const d = MUSHROOM_DOTS[i];
    b.box(d[0], d[1], d[2], d[3], d[4], d[5], W, 0xffffff, FX_NORMAL, 1.05);
  }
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
  face(b, p, 0.3, 0.55, 0.15, 0.15, 0.13, shade(mix(c, 0x5a4a8a, 0.6), 0.9), FACE_C);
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
  for (let sx = -1; sx <= 1; sx += 2) for (let sz = -1; sz <= 1; sz += 2) {
    const lift = Math.max(0, sx * sz * sw) * 0.07 * amp;
    b.box(sx * 0.2 - 0.08, lift, sz * 0.17 - 0.08, sx * 0.2 + 0.08, lift + 0.18, sz * 0.17 + 0.08, W, dark);
  }
  b.push().translate(0, 0.16, 0).rotZ(sw * 0.08 * amp).translate(0, -0.16, 0);
  b.box(-0.3, 0.16, -0.3, 0.3, 0.66, 0.3, W, c);
  b.box(-0.2, 0.2, 0.3, 0.2, 0.58, 0.33, W, belly);
  // Ailes (fines, battent vite de temps en temps).
  const flap = 0.35 + 0.45 * Math.max(0, Math.sin(p.t * 9)) * (Math.sin(p.t * 0.9) > 0.3 ? 1 : 0.15);
  for (let s = -1; s <= 1; s += 2) {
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
  for (let s = -1; s <= 1; s += 2) {
    b.box(s * 0.16 - 0.04, 0.44, -0.08, s * 0.16 + 0.04, 0.58, 0.0, 'gold_block', 0xfff3c0); // cornes
  }
  face(b, p, 0.24, 0.3, 0.12, 0.14, 0.17, dark, FACE_D);
  b.pop();
  b.pop();
  dizzyStars(b, p, 1.25);
}

// ---------- E. Squelette, chef de bande (yeux jaunes lumineux, dents serrées, poing levé) ----------
function skeleton(b: BoxBatch, p: MonsterPose): void {
  const bow = MONSTERS.E.colors[p.color];
  const bone = 0xf2e2bd;
  const boneD = shade(bone, 0.84);
  const socket = 0x3a2a3a;
  const sw = Math.sin(p.walk);
  const amp = p.speed;
  // Jambes-os + pieds ronds.
  for (let s = -1; s <= 1; s += 2) {
    b.push().translate(s * 0.1, 0.34, 0).rotX(s * sw * 0.6 * amp);
    b.box(-0.035, -0.28, -0.035, 0.035, 0, 0.035, W, bone);
    b.box(-0.07, -0.34, -0.06, 0.07, -0.27, 0.1, W, bone);
    b.pop();
  }
  // Corps penché en avant, qui roule des épaules.
  b.push().translate(0, 0.34 + Math.abs(sw) * 0.03 * amp, 0).rotX(0.16).rotZ(sw * 0.07 * amp).translate(0, -0.34, 0);
  b.box(-0.14, 0.3, -0.08, 0.14, 0.38, 0.08, W, bone); // bassin
  b.box(-0.035, 0.38, -0.035, 0.035, 0.64, 0.035, W, boneD); // colonne
  b.cbox(0, 0.47, 0, 0.3, 0.045, 0.16, W, bone); // côtes
  b.cbox(0, 0.56, 0, 0.26, 0.045, 0.15, W, bone);
  // Bras gauche qui balance, bras droit levé : il secoue le poing.
  for (let s = -1; s <= 1; s += 2) {
    b.push().translate(s * 0.17, 0.6, 0);
    if (s > 0) b.rotZ(2.3 + 0.2 * Math.sin(p.t * 11)).rotX(-0.3);
    else b.rotX(sw * 0.7 * amp - 0.2).rotZ(-0.25);
    b.box(-0.03, -0.24, -0.03, 0.03, 0, 0.03, W, bone);
    b.cbox(0, -0.27, 0, 0.1, 0.1, 0.1, W, bone); // poing
    b.pop();
  }
  // Nœud papillon de vilain.
  b.cbox(0, 0.6, 0.15, 0.07, 0.07, 0.05, W, shade(bow, 0.75));
  for (let s = -1; s <= 1; s += 2) {
    b.push().translate(s * 0.09, 0.6, 0.14).rotZ(s * 0.25);
    b.cbox(0, 0, 0, 0.13, 0.11, 0.04, W, bow);
    b.pop();
  }
  // Grosse tête ronde-carrée, menton baissé (regard par en dessous).
  b.push().translate(0, 0.66, 0).rotX(0.12).rotZ(0.05 * Math.sin(p.t * 1.7));
  b.box(-0.31, 0.12, -0.27, 0.31, 0.6, 0.27, W, bone);
  b.box(-0.25, 0.6, -0.21, 0.25, 0.66, 0.21, W, bone); // dessus arrondi
  for (let s = -1; s <= 1; s += 2) b.cbox(s * 0.13, 0.39, 0.275, 0.22, 0.2, 0.01, W, socket); // orbites sombres
  b.cbox(0, 0.25, 0.278, 0.07, 0.05, 0.012, W, socket); // petit nez
  // Mâchoire qui claque (par rafales) : dents serrées blanches, intérieur sombre quand elle s'ouvre.
  const clack = Math.max(0, Math.sin(p.t * 9)) * (Math.sin(p.t * 1.3) > 0.2 ? 0.3 : 0.05);
  b.box(-0.2, 0.06, -0.12, 0.2, 0.13, 0.22, W, 0x3a2030);
  b.push().translate(0, 0.14, -0.18).rotX(clack);
  b.box(-0.24, -0.12, 0, 0.24, 0, 0.43, W, bone);
  b.box(-0.18, -0.06, 0.43, 0.18, -0.005, 0.445, W, 0xfffbea); // rangée de dents
  b.box(-0.006, -0.06, 0.445, 0.006, -0.005, 0.452, W, socket);
  b.pop();
  face(b, p, 0.28, 0.39, 0.13, 0.15, 0.14, 0x4a2a2a, FACE_E);
  b.pop();
  b.pop();
  dizzyStars(b, p, 1.45);
}

// ---------- F. Zombie grognon (yeux rouges plissés, dents serrées, bras qui attrapent) ----------
function zombie(b: BoxBatch, p: MonsterPose): void {
  const shirt = MONSTERS.F.colors[p.color];
  const skin = ZOMBIE_SKIN;
  const skinD = shade(skin, 0.72);
  const sw = Math.sin(p.walk);
  const amp = p.speed;
  // Pas lourds et décidés.
  for (let s = -1; s <= 1; s += 2) {
    b.push().translate(s * 0.1, 0.3, 0).rotX(s * sw * 0.5 * amp);
    b.box(-0.075, -0.24, -0.075, 0.075, 0, 0.075, W, skin);
    b.box(-0.085, -0.3, -0.09, 0.085, -0.22, 0.12, W, 0x5a3a2a);
    b.pop();
  }
  // Penché en avant, il tangue et « pèse » sur chaque pas.
  const stomp = -Math.abs(sw) * 0.03 * amp;
  b.push().translate(0, 0.3 + stomp, 0).rotX(0.22).rotZ(sw * 0.1 * amp).translate(0, -0.3, 0);
  b.box(-0.19, 0.26, -0.13, 0.19, 0.4, 0.13, W, 0x8a5a3a); // short
  b.box(-0.2, 0.38, -0.14, 0.2, 0.68, 0.14, W, shirt);
  // Ourlet déchiré en dents + pièce rapiécée.
  for (let i = 0; i < 3; i++) b.box(-0.19 + i * 0.13, ZOMBIE_HEM[i], -0.145, -0.07 + i * 0.13, 0.39, 0.145, W, shirt);
  b.cbox(0.08, 0.55, 0.142, 0.1, 0.1, 0.01, W, shade(shirt, 0.7));
  // Bras tendus qui veulent attraper (montent et descendent en alternance).
  for (let s = -1; s <= 1; s += 2) {
    b.push().translate(s * 0.25, 0.62, 0).rotX(-1.75 + s * 0.22 * Math.sin(p.t * 3.2));
    b.box(-0.065, -0.18, -0.065, 0.065, 0.02, 0.065, W, shirt);
    b.box(-0.06, -0.42, -0.06, 0.06, -0.17, 0.06, W, skin);
    b.pop();
  }
  // Grosse tête, menton baissé, épi de cheveux en bataille.
  b.push().translate(0, 0.66, 0.02).rotX(0.12).rotZ(0.05 * Math.sin(p.t * 1.6));
  b.box(-0.3, 0, -0.27, 0.3, 0.54, 0.27, W, skin);
  b.box(-0.2, 0.54, -0.18, 0.05, 0.6, 0.1, W, skinD);
  b.box(0.02, 0.54, -0.1, 0.1, 0.68, -0.02, W, skinD);
  face(b, p, 0.27, 0.31, 0.13, 0.16, 0.15, shade(skin, 0.38), FACE_F);
  b.pop();
  b.pop();
  dizzyStars(b, p, 1.4);
}

// ---------- G. Fantôme farceur (pupilles jaunes lumineuses, sourire narquois, « BOUH ! ») ----------
function ghost(b: BoxBatch, p: MonsterPose): void {
  const c = MONSTERS.G.colors[p.color];
  const cD = shade(c, 0.88);
  // Flotte pour le décor seulement : le corps physique reste au sol (murs et portes l'arrêtent).
  const fy = 0.3 + 0.07 * Math.sin(p.t * 2.4);
  b.push().translate(0, fy, 0).rotX(0.16 + 0.14 * p.speed).rotZ(0.05 * Math.sin(p.t * 1.5));
  b.box(-0.36, 0.22, -0.32, 0.36, 0.78, 0.32, W, c);
  b.box(-0.3, 0.78, -0.27, 0.3, 0.92, 0.27, W, c);
  b.box(-0.18, 0.92, -0.16, 0.18, 0.98, 0.16, W, c);
  b.box(-0.03, 0.98, -0.03, 0.05, 1.06, 0.05, W, c); // petite pointe
  // Bas du drap en dents qui ondulent.
  for (let i = 0; i < 4; i++) {
    const x = -0.27 + i * 0.18;
    const len = (i % 2 ? 0.12 : 0.2) + 0.04 * Math.sin(p.t * 5 + i * 1.3);
    b.box(x - 0.09, 0.22 - len, -0.3, x + 0.09, 0.23, 0.3, W, i % 2 ? cD : c);
  }
  // Bras levés pour faire « BOUH ! », qui s'agitent.
  for (let s = -1; s <= 1; s += 2) {
    b.push().translate(s * 0.36, 0.55, 0.05).rotZ(s * (1.05 + 0.25 * Math.sin(p.t * 4 + s)));
    b.box(s > 0 ? 0 : -0.2, -0.065, -0.08, s > 0 ? 0.2 : 0, 0.065, 0.08, W, c);
    b.pop();
  }
  face(b, p, 0.32, 0.58, 0.14, 0.17, 0.17, 0x3a3a68, FACE_G);
  b.pop();
  dizzyStars(b, p, 1.5);
}

// ---------- H. Momie rusée (un œil rouge qui dépasse, sourire en coin, bout qui flotte) ----------
function mummy(b: BoxBatch, p: MonsterPose): void {
  const c = MONSTERS.H.colors[p.color];
  const cD = shade(c, 0.84);
  const gap = MUMMY_GAP;
  const sw = Math.sin(p.walk);
  const amp = p.speed;
  for (let s = -1; s <= 1; s += 2) {
    b.push().translate(s * 0.11, 0.26, 0).rotX(s * sw * 0.5 * amp);
    b.box(-0.09, -0.26, -0.09, 0.09, 0, 0.1, W, c);
    b.pop();
  }
  b.push().translate(0, 0.26, 0).rotX(0.16).rotZ(sw * 0.1 * amp + 0.04 * Math.sin(p.t * 1.4)).translate(0, -0.26, 0);
  b.box(-0.22, 0.22, -0.15, 0.22, 0.64, 0.15, W, c);
  // Bandes en biais un peu plus foncées.
  b.push().translate(0, 0.36, 0).rotZ(0.12);
  b.cbox(0, 0, 0, 0.47, 0.05, 0.32, W, cD);
  b.pop().push().translate(0, 0.52, 0).rotZ(-0.1);
  b.cbox(0, 0, 0, 0.47, 0.05, 0.32, W, cD);
  b.pop();
  // Bras tendus pour attraper, qui « griffent » l'air en alternance (sans griffes).
  for (let s = -1; s <= 1; s += 2) {
    b.push().translate(s * 0.27, 0.58, 0).rotX(-1.5 - 0.25 * Math.max(0, Math.sin(p.t * 3 + s * 1.5)));
    b.box(-0.06, -0.34, -0.06, 0.06, 0.02, 0.06, W, c);
    b.pop();
  }
  b.push().translate(0, 0.62, 0).rotX(0.1).rotZ(-0.05 * Math.sin(p.t * 1.4));
  b.box(-0.3, 0, -0.27, 0.3, 0.54, 0.27, W, c);
  b.cbox(0, 0.31, 0.272, 0.56, 0.2, 0.012, W, gap); // fente sombre des yeux
  b.push().translate(0, 0.47, 0).rotZ(0.1);
  b.cbox(0, 0, 0, 0.63, 0.06, 0.57, W, cD);
  b.pop().push().translate(0, 0.1, 0).rotZ(-0.08);
  b.cbox(0, 0, 0, 0.63, 0.06, 0.57, W, cD);
  b.pop();
  face(b, p, 0.28, 0.3, 0.13, 0.15, 0.14, shade(c, 0.45), FACE_H);
  // Bandelette glissée sur l'œil gauche : l'œil rouge dépasse en dessous.
  b.push().translate(-0.12, 0.34, 0.345).rotZ(0.5);
  b.cbox(0, 0, 0, 0.32, 0.08, 0.02, W, c);
  b.pop();
  // Bout de bandelette qui flotte derrière la tête (3 segments).
  const fl = p.t * 4;
  b.push().translate(0.12, 0.42, -0.27).rotX(0.5 + 0.25 * Math.sin(fl) + p.speed * 0.4);
  b.box(-0.045, -0.18, -0.012, 0.045, 0, 0.012, W, c);
  b.translate(0, -0.17, 0).rotX(0.3 * Math.sin(fl - 0.9));
  b.box(-0.045, -0.16, -0.012, 0.045, 0, 0.012, W, cD);
  b.translate(0, -0.15, 0).rotX(0.35 * Math.sin(fl - 1.8));
  b.box(-0.04, -0.12, -0.012, 0.04, 0, 0.012, W, c);
  b.pop();
  b.pop();
  b.pop();
  dizzyStars(b, p, 1.35);
}

export function emitMonster(b: BoxBatch, kind: MonsterKind, p: MonsterPose): void {
  switch (kind) {
    case 'A': slime(b, p); break;
    case 'B': mushroom(b, p); break;
    case 'C': cloud(b, p); break;
    case 'D': dragon(b, p); break;
    case 'E': skeleton(b, p); break;
    case 'F': zombie(b, p); break;
    case 'G': ghost(b, p); break;
    case 'H': mummy(b, p); break;
  }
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
    for (let i = 0; i < SWORD2_RINGS.length; i++) b.box(-0.05, SWORD2_RINGS[i], -0.05, 0.05, SWORD2_RINGS[i] + 0.035, 0.05, 'planks', 0x8a5a3a);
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
  /** Épée tenue ; 0 = mains vides (vue 3e personne du jeu). */
  sword: SwordVariant | 0;
}

const SKIN = 0xffd3ad;
const JEAN = 0x3f6fd8;
const SHOE = 0x5a3a2a;
const SHIRT = 0xffd23a;
const HAIR = 0x7a4a2a;
/** Hauteur des hanches de l'enfant debout (repère du modèle). */
export const KID_HIP = 0.72;

/** Corps (t-shirt jaune à bande rouge), tête, cheveux, visage souriant : repère debout. */
function kidTorsoHead(b: BoxBatch): void {
  b.box(-0.23, 0.72, -0.13, 0.23, 1.3, 0.13, W, SHIRT);
  b.box(-0.235, 0.98, -0.135, 0.235, 1.06, 0.135, W, 0xff5a4a);
  b.box(-0.2, 1.3, -0.2, 0.2, 1.7, 0.2, W, SKIN);
  b.box(-0.22, 1.6, -0.22, 0.22, 1.76, 0.22, W, HAIR);
  b.box(-0.22, 1.36, -0.22, 0.22, 1.6, -0.12, W, HAIR);
  b.box(-0.12, 1.5, 0.2, -0.05, 1.58, 0.215, W, INK);
  b.box(0.05, 1.5, 0.2, 0.12, 1.58, 0.215, W, INK);
  b.box(-0.08, 1.4, 0.2, 0.08, 1.43, 0.215, W, 0xc0504a);
  b.box(-0.1, 1.42, 0.2, -0.07, 1.45, 0.215, W, 0xc0504a);
  b.box(0.07, 1.42, 0.2, 0.1, 1.45, 0.215, W, 0xc0504a);
}

/**
 * Bras (manche jaune + main) à l'épaule `side` (−1 gauche, +1 droite). Le repère de l'épaule
 * reste empilé (pour y accrocher l'épée) : pop() à la charge de l'appelant.
 */
function kidArm(b: BoxBatch, side: number, rx: number, rz: number): void {
  b.push().translate(side * 0.3, 1.26, 0).rotX(rx).rotZ(rz);
  b.box(-0.07, -0.5, -0.07, 0.07, 0, 0.07, W, SHIRT);
  b.box(-0.065, -0.56, -0.065, 0.065, -0.44, 0.065, W, SKIN);
}

/** Jambe (laine bleue « jean ») + chaussure, hanche à l'origine du repère courant. */
function kidLeg(b: BoxBatch): void {
  b.box(-0.09, -0.62, -0.09, 0.09, 0, 0.09, W, JEAN);
  b.box(-0.1, -0.72, -0.11, 0.1, -0.62, 0.13, W, SHOE);
}

export function emitKid(b: BoxBatch, p: KidPose): void {
  const sw = Math.sin(p.walk) * p.speed;
  for (let s = -1; s <= 1; s += 2) {
    b.push().translate(s * 0.11, KID_HIP, 0).rotX(s * sw * 0.7);
    kidLeg(b);
    b.pop();
  }
  kidTorsoHead(b);
  // Bras gauche (balancé), bras droit (épée).
  kidArm(b, -1, -sw * 0.7, -p.cheer * 2.6);
  b.pop();
  const swingA = -0.5 - p.swing * 1.9;
  kidArm(b, 1, p.cheer > 0 ? 0 : swingA + sw * 0.3, p.cheer * 2.6);
  if (p.cheer <= 0 && p.sword) {
    // Épée tenue dans la main, lame vers l'avant.
    b.push().translate(0, -0.5, 0.02).rotX(Math.PI / 2).scale(0.55, 0.55, 0.55);
    emitSword(b, p.sword);
    b.pop();
  }
  b.pop();
}

/**
 * Enfant ASSIS (même modèle) : origine au sol sous les hanches, avant = +Z. Hanches à `seatH`
 * (dessus de l'assise), cuisses à l'horizontale, tibias à la verticale (jambes pliées à 90°),
 * mains posées sur les genoux. `t` (s) : petit balancement des pieds et respiration.
 */
export function emitKidSitting(b: BoxBatch, seatH: number, t: number): void {
  const thigh = 0.36;
  for (let s = -1; s <= 1; s += 2) {
    b.push().translate(s * 0.11, seatH, 0);
    // Cuisse vers l'avant (+Z), posée sur l'assise.
    b.box(-0.09, 0, -0.09, 0.09, 0.18, thigh, W, JEAN);
    // Tibia + chaussure pendant depuis le genou, qui se balance doucement.
    b.translate(0, 0.16, thigh - 0.09).rotX(Math.sin(t * 2.2 + (s > 0 ? 0 : 1.6)) * 0.12);
    b.box(-0.09, -0.56, -0.09, 0.09, 0, 0.09, W, JEAN);
    b.box(-0.1, -0.66, -0.11, 0.1, -0.56, 0.13, W, SHOE);
    b.pop();
  }
  const breath = Math.sin(t * 1.8) * 0.008;
  b.push().translate(0, seatH - KID_HIP + breath, 0);
  kidTorsoHead(b);
  // Bras vers l'avant, un peu rentrés : mains sur les genoux.
  for (let s = -1; s <= 1; s += 2) {
    kidArm(b, s, -0.62, s * -0.12);
    b.pop();
  }
  b.pop();
}

/** Couché : corps relevé côté tête (rad) ; la tête repose sur l'oreiller. */
const LIE_TILT = 0.06;
/** Couché : distance (le long du corps) du centre de la tête aux pieds. */
export const KID_LYING_LENGTH = 1.5;

/**
 * Enfant COUCHÉ sur le dos (même modèle) : origine = centre de la tête, visage vers le haut
 * (+Y), pieds vers l'avant (+Z), bras le long du corps. `t` (s) : respiration lente.
 */
export function emitKidLying(b: BoxBatch, t: number): void {
  // Le repère debout est basculé : rotX(−π/2) envoie la tête (+Y) vers −Z et le visage (+Z)
  // vers +Y. Pivot aux pieds, placés à KID_LYING_LENGTH devant la tête.
  const c = Math.cos(LIE_TILT), sn = Math.sin(LIE_TILT);
  b.push().translate(0, -KID_LYING_LENGTH * sn, KID_LYING_LENGTH * c).rotX(-Math.PI / 2 + LIE_TILT);
  for (let s = -1; s <= 1; s += 2) {
    b.push().translate(s * 0.11, KID_HIP, 0);
    kidLeg(b);
    b.pop();
  }
  // Respiration : la poitrine se soulève à peine.
  b.push().scale(1, 1, 1 + Math.sin(t * 1.4) * 0.03);
  kidTorsoHead(b);
  b.pop();
  for (let s = -1; s <= 1; s += 2) {
    kidArm(b, s, 0, s * 0.06);
    b.pop();
  }
  b.pop();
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
