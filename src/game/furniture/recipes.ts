/**
 * Recettes des meubles et portes, style « Blocs » : chaque meuble est un assemblage de PAVÉS
 * texturés avec les tuiles Kenney du jeu (Voxel Pack, CC0 — planches, rondins, laine teintée,
 * verre, feuilles, or…). Aucun fichier ajouté. Reprise fidèle de la démo choisie
 * (demos/furniture/blocks-style.ts, style A).
 *
 * Repère local : avant = +Z, origine au centre de l'emprise, au sol (voir engine/furniture.ts).
 * Les battants (portes, trappe, portillon, couvercle, portes d'armoire) sont portés par un GOND :
 * seules leurs matrices d'instance sont réécrites pendant l'animation d'ouverture.
 */
import * as THREE from 'three';
import { BlockId } from '../../core/types';
import { CROP_RIPE, furnitureDef, stateVariant, type FurnitureDef } from '../../engine/furniture';

export type Pass = 0 | 1 | 2; // opaque, découpe (feuilles), verre

export interface Hinge {
  origin: THREE.Vector3;
  axis: 'x' | 'y';
  /** Angle d'ouverture complète (radians). */
  angle: number;
}

/** Un pavé, en coordonnées locales du meuble (ou du gond s'il est sur un battant). */
export interface BoxDef {
  min: [number, number, number];
  max: [number, number, number];
  tile: string;
  tint: number;
  glow: number;
  pass: Pass;
  /** −1 = fixe, sinon index dans `hinges`. */
  hinge: number;
}

export interface Recipe {
  boxes: BoxDef[];
  hinges: Hinge[];
  /** Matrice locale (centre + taille) de chaque pavé, précalculée. */
  locals: THREE.Matrix4[];
}

/** Petit assembleur de pavés pour un type de meuble. */
class Builder {
  readonly boxes: BoxDef[] = [];
  readonly hinges: Hinge[] = [];
  private current = -1;

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tile: string, tint = 0xffffff, pass: Pass = 0, glow = 1): this {
    this.boxes.push({ min: [x0, y0, z0], max: [x1, y1, z1], tile, tint, glow, pass, hinge: this.current });
    return this;
  }

  /** Les pavés suivants sont portés par ce gond (coordonnées relatives au gond). */
  hinge(origin: [number, number, number], axis: 'x' | 'y', angle: number): this {
    this.hinges.push({ origin: new THREE.Vector3(...origin), axis, angle });
    this.current = this.hinges.length - 1;
    return this;
  }

  fixed(): this {
    this.current = -1;
    return this;
  }
}

// ---------- Teintes ----------
const WOOD_DARK = 0xb98a5e; // planches assombries (cadres, pieds)
const WOOD_MID = 0xdcb48a;
const COLOR_TILE: Record<string, string> = {
  red: 'wool_red', blue: 'wool_blue', yellow: 'wool_yellow', green: 'wool_green', pink: 'wool_pink',
};
/** Épaisseur d'une porte / d'une trappe (≈ 0,19 bloc). */
export const LEAF_T = 3 / 16;
const T = LEAF_T;

// ---------- Recettes ----------

function bed(b: Builder, color: string): void {
  const wool = COLOR_TILE[color] ?? 'wool_red';
  b.box(-0.5, 0, -1, 0.5, 0.95, -0.86, 'planks', WOOD_DARK) // tête de lit
    .box(-0.5, 0.85, -1, 0.5, 0.95, -0.82, 'log_side') // chapeau de la tête de lit
    .box(-0.5, 0, 0.86, 0.5, 0.6, 1, 'planks', WOOD_DARK) // pied de lit
    .box(-0.47, 0.12, -0.86, 0.47, 0.32, 0.86, 'planks') // sommier
    .box(-0.44, 0.32, -0.86, 0.44, 0.5, 0.86, 'wool_white') // matelas
    .box(-0.34, 0.5, -0.82, 0.34, 0.64, -0.5, 'wool_white') // oreiller
    .box(-0.47, 0.32, -0.38, 0.47, 0.56, 0.86, wool) // couverture (déborde un peu)
    .box(-0.47, 0.56, -0.38, 0.47, 0.58, -0.3, 'wool_white'); // revers du drap
}

function wardrobe(b: Builder): void {
  // Caisson creux (on voit l'intérieur quand les portes s'ouvrent).
  b.box(-0.5, 0, -0.5, 0.5, 2, -0.42, 'planks', WOOD_DARK) // fond
    .box(-0.5, 0, -0.42, -0.42, 2, 0.4, 'planks', WOOD_MID)
    .box(0.42, 0, -0.42, 0.5, 2, 0.4, 'planks', WOOD_MID)
    .box(-0.42, 0, -0.42, 0.42, 0.12, 0.4, 'planks', WOOD_MID)
    .box(-0.52, 1.9, -0.52, 0.52, 2, 0.46, 'log_side') // corniche
    .box(-0.42, 0.12, -0.42, 0.42, 1.9, -0.4, 'wool_black') // intérieur sombre
    .box(-0.42, 1.62, -0.05, 0.42, 1.66, 0.01, 'log_side'); // tringle
  // Vêtements suspendus.
  const clothes: [number, string][] = [[-0.24, 'wool_red'], [0, 'wool_yellow'], [0.24, 'wool_blue']];
  for (const [x, c] of clothes) b.box(x - 0.05, 0.95, -0.3, x + 0.05, 1.6, 0.25, c);
  // Deux portes sur gonds (s'ouvrent vers l'avant).
  b.hinge([-0.47, 0.13, 0.4], 'y', -1.9)
    .box(0, 0, 0, 0.465, 1.76, 0.08, 'planks')
    .box(0.06, 0.12, 0.08, 0.405, 0.8, 0.1, 'planks', WOOD_MID)
    .box(0.06, 0.96, 0.08, 0.405, 1.64, 0.1, 'planks', WOOD_MID)
    .box(0.38, 0.82, 0.08, 0.43, 0.96, 0.13, 'gold_block');
  b.hinge([0.47, 0.13, 0.4], 'y', 1.9)
    .box(-0.465, 0, 0, 0, 1.76, 0.08, 'planks')
    .box(-0.405, 0.12, 0.08, -0.06, 0.8, 0.1, 'planks', WOOD_MID)
    .box(-0.405, 0.96, 0.08, -0.06, 1.64, 0.1, 'planks', WOOD_MID)
    .box(-0.43, 0.82, 0.08, -0.38, 0.96, 0.13, 'gold_block')
    .fixed();
}

function table(b: Builder): void {
  b.box(-0.5, 0.78, -0.5, 0.5, 0.9, 0.5, 'planks');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.box(sx * 0.4 - 0.06, 0, sz * 0.4 - 0.06, sx * 0.4 + 0.06, 0.78, sz * 0.4 + 0.06, 'log_side');
  }
  // Une pomme et un gobelet : la table « vit ».
  b.box(-0.2, 0.9, -0.1, -0.06, 1.03, 0.04, 'wool_red')
    .box(-0.14, 1.03, -0.04, -0.12, 1.08, -0.02, 'wool_green')
    .box(0.1, 0.9, 0.06, 0.22, 1.08, 0.18, 'glass', 0xffffff, 2);
}

function chair(b: Builder, color: string): void {
  b.box(-0.34, 0.44, -0.34, 0.34, 0.52, 0.34, 'planks');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.box(sx * 0.28 - 0.05, 0, sz * 0.28 - 0.05, sx * 0.28 + 0.05, 0.44, sz * 0.28 + 0.05, 'planks', WOOD_DARK);
  }
  b.box(-0.34, 0.52, -0.34, -0.24, 1.15, -0.26, 'planks', WOOD_DARK) // montants du dossier
    .box(0.24, 0.52, -0.34, 0.34, 1.15, -0.26, 'planks', WOOD_DARK)
    .box(-0.34, 0.82, -0.34, 0.34, 1.12, -0.27, 'planks') // dossier
    .box(-0.3, 0.52, -0.24, 0.3, 0.6, 0.3, COLOR_TILE[color] ?? 'wool_red'); // coussin
}

const BOOK_COLORS = ['wool_red', 'wool_blue', 'wool_yellow', 'wool_green', 'wool_purple', 'wool_orange', 'wool_pink', 'wool_white'];

function bookshelf(b: Builder, seed: number): void {
  b.box(-0.5, 0, -0.5, 0.5, 2, -0.42, 'planks', WOOD_DARK)
    .box(-0.5, 0, -0.42, -0.42, 2, 0.45, 'planks')
    .box(0.42, 0, -0.42, 0.5, 2, 0.45, 'planks');
  const shelves = [0, 0.5, 1.0, 1.5, 1.92];
  for (const y of shelves) b.box(-0.42, y, -0.42, 0.42, y + 0.08, 0.45, 'planks');
  // Livres de hauteurs et couleurs variées (pseudo-aléatoire déterministe).
  let s = seed;
  const rnd = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 4; k++) {
    let x = -0.4;
    const y0 = shelves[k] + 0.08;
    while (x < 0.36) {
      const wdt = 0.07 + rnd() * 0.06;
      const h = 0.26 + rnd() * 0.14;
      if (rnd() < 0.12) { x += 0.08; continue; } // un trou de temps en temps
      b.box(x, y0, -0.36, Math.min(0.41, x + wdt), y0 + h, 0.3 + rnd() * 0.08, BOOK_COLORS[Math.floor(rnd() * BOOK_COLORS.length)]);
      x += wdt + 0.01;
    }
  }
}

function sofa(b: Builder, color: string): void {
  const wool = COLOR_TILE[color] ?? 'wool_red';
  b.box(-1, 0.08, -0.48, 1, 0.42, 0.46, wool) // assise
    .box(-1, 0.42, -0.48, 1, 1.0, -0.2, wool) // dossier
    .box(-1, 0.42, -0.2, -0.8, 0.72, 0.46, wool) // accoudoirs
    .box(0.8, 0.42, -0.2, 1, 0.72, 0.46, wool)
    .box(-0.79, 0.42, -0.2, -0.01, 0.56, 0.44, wool, 0xfff4e8) // coussins (un peu plus clairs)
    .box(0.01, 0.42, -0.2, 0.79, 0.56, 0.44, wool, 0xfff4e8)
    .box(0.5, 0.56, -0.2, 0.76, 0.84, -0.1, 'wool_yellow'); // petit coussin jaune
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.box(sx * 0.9 - 0.06, 0, sz * 0.38 - 0.06, sx * 0.9 + 0.06, 0.08, sz * 0.38 + 0.06, 'log_side');
  }
}

function lamp(b: Builder): void {
  b.box(-0.2, 0, -0.2, 0.2, 0.08, 0.2, 'log_side')
    .box(-0.04, 0.08, -0.04, 0.04, 1.3, 0.04, 'log_side')
    // Abat-jour allumé : laine jaune « surexposée » (teinte > 1).
    .box(-0.3, 1.24, -0.3, 0.3, 1.66, 0.3, 'wool_yellow', 0xffffff, 0, 1.3)
    .box(-0.22, 1.66, -0.22, 0.22, 1.7, 0.22, 'wool_yellow', 0xffffff, 0, 1.15);
}

function chest(b: Builder): void {
  b.box(-0.42, 0, -0.32, 0.42, 0.5, 0.32, 'planks', WOOD_DARK)
    .box(-0.44, 0, -0.34, -0.36, 0.5, 0.34, 'log_side') // coins
    .box(0.36, 0, -0.34, 0.44, 0.5, 0.34, 'log_side')
    .box(-0.36, 0.47, -0.28, 0.36, 0.5, 0.28, 'wool_black') // intérieur
    // Trésor (caché par le couvercle fermé).
    .box(-0.28, 0.5, -0.2, -0.12, 0.6, -0.04, 'gold_block')
    .box(-0.06, 0.5, -0.16, 0.08, 0.62, -0.02, 'diamond_block')
    .box(0.12, 0.5, -0.2, 0.28, 0.58, -0.04, 'gold_block')
    .box(-0.16, 0.5, 0.02, 0.0, 0.57, 0.18, 'emerald_block')
    .box(0.06, 0.5, 0.04, 0.22, 0.6, 0.2, 'gold_block');
  // Couvercle : gond à l'arrière, s'ouvre vers le haut.
  b.hinge([0, 0.5, -0.34], 'x', -1.25)
    .box(-0.44, 0, 0, 0.44, 0.2, 0.68, 'planks')
    .box(-0.44, 0.2, 0.06, 0.44, 0.24, 0.62, 'planks', WOOD_DARK)
    .box(-0.07, -0.1, 0.68, 0.07, 0.08, 0.72, 'gold_block') // serrure
    .fixed();
}

function plant(b: Builder): void {
  b.box(-0.22, 0, -0.22, 0.22, 0.36, 0.22, 'sand', 0xe0835a) // pot en terre cuite
    .box(-0.25, 0.3, -0.25, 0.25, 0.38, 0.25, 'sand', 0xd2744c)
    .box(-0.19, 0.36, -0.19, 0.19, 0.4, 0.19, 'dirt')
    .box(-0.04, 0.4, -0.04, 0.04, 0.6, 0.04, 'log_side')
    .box(-0.32, 0.55, -0.32, 0.32, 0.95, 0.32, 'leaves', 0xffffff, 1)
    .box(-0.2, 0.95, -0.2, 0.2, 1.12, 0.2, 'leaves', 0xffffff, 1)
    .box(0.12, 0.98, 0.1, 0.2, 1.06, 0.18, 'wool_pink')
    .box(-0.22, 0.82, -0.1, -0.14, 0.9, -0.02, 'wool_yellow')
    .box(0.0, 1.12, -0.06, 0.08, 1.18, 0.02, 'wool_pink');
}

/** Tapis 2 × 2 (la démo avait 3 × 3 : plus facile à placer dans une petite pièce). Mêmes 3 bandes. */
function rug(b: Builder): void {
  b.box(-1, 0, -1, 1, 0.03, 1, 'wool_blue')
    .box(-0.8, 0.03, -0.8, 0.8, 0.05, 0.8, 'wool_yellow')
    .box(-0.55, 0.05, -0.55, 0.55, 0.06, 0.55, 'wool_pink');
}

/**
 * Battant de porte pleine. `dir` = 1 : gond à gauche (x = −0.5) ; −1 : gond à droite (porte
 * double). S'ouvre vers −Z (l'arrière : à l'opposé du joueur qui l'a posée).
 */
function doorLeaf(b: Builder, hingeX: number, dir: 1 | -1, tint: number): void {
  const x0 = dir === 1 ? 0 : -1;
  const x1 = dir === 1 ? 1 : 0;
  const hx = dir === 1 ? 0.84 : -0.84;
  b.hinge([hingeX, 0, -T / 2], 'y', dir * (Math.PI / 2))
    .box(x0, 0, 0, x1, 2, T, 'planks', tint)
    // Panneaux en relief des deux côtés.
    .box(x0 + 0.14, 0.14, -0.02, x1 - 0.14, 0.9, T + 0.02, 'planks', WOOD_MID)
    .box(x0 + 0.14, 1.06, -0.02, x1 - 0.14, 1.86, T + 0.02, 'planks', WOOD_MID)
    // Poignées dorées (dedans et dehors).
    .box(hx - 0.05, 0.92, -0.08, hx + 0.05, 1.06, T + 0.08, 'gold_block');
  b.fixed();
}

function door(b: Builder, right: boolean): void {
  b.box(-0.5, 2, -0.12, 0.5, 2.06, 0.12, 'log_side'); // linteau
  if (right) doorLeaf(b, 0.5, -1, 0xffffff);
  else doorLeaf(b, -0.5, 1, 0xffffff);
}

function doorGlass(b: Builder, right: boolean): void {
  const paint = 0x9cc8ff; // bois peint en bleu ciel
  const dir = right ? -1 : 1;
  // Pavé [a, b] (en x relatif au gond) recopié en miroir pour les gonds à droite.
  const bx = (a: number, c: number, y0: number, z0: number, y1: number, z1: number, tile: string, tint: number, pass: Pass = 0): void => {
    const [u0, u1] = dir === 1 ? [a, c] : [-c, -a];
    b.box(u0, y0, z0, u1, y1, z1, tile, tint, pass);
  };
  b.box(-0.5, 2, -0.12, 0.5, 2.06, 0.12, 'log_side');
  b.hinge([right ? 0.5 : -0.5, 0, -T / 2], 'y', dir * (Math.PI / 2));
  bx(0, 0.14, 0, 0, 2, T, 'planks', paint); // montants
  bx(0.86, 1, 0, 0, 2, T, 'planks', paint);
  bx(0.14, 0.86, 0, 0, 0.7, T, 'planks', paint); // bas plein
  bx(0.14, 0.86, 1.32, 0, 1.4, T, 'planks', paint); // traverse du milieu
  bx(0.14, 0.86, 1.86, 0, 2, T, 'planks', paint);
  bx(0.14, 0.86, 0.7, T / 2 - 0.03, 1.32, T / 2 + 0.03, 'glass', 0xffffff, 2); // vitres
  bx(0.14, 0.86, 1.4, T / 2 - 0.03, 1.86, T / 2 + 0.03, 'glass', 0xffffff, 2);
  bx(0.8, 0.9, 0.92, -0.08, 1.06, T + 0.08, 'gold_block', 0xffffff);
  b.fixed();
}

function trapdoor(b: Builder): void {
  // Battant qui se relève vers le haut (gond côté arrière). Repère : le dessus du battant est à
  // y = 0 (voir furnitureBaseY : au sol ou en haut de la case).
  b.hinge([0, -T, -0.5], 'x', -Math.PI / 2 * 0.98)
    .box(-0.5, 0, 0, 0.5, T, 1, 'planks', WOOD_MID)
    .box(-0.5, T, 0.1, 0.5, T + 0.03, 0.22, 'log_side')
    .box(-0.5, T, 0.78, 0.5, T + 0.03, 0.9, 'log_side')
    .box(-0.08, T, 0.42, 0.08, T + 0.05, 0.58, 'gold_block') // anneau
    .fixed();
}

/** Tabouret : assise « en blocs » (planches + coussin orange), quatre pieds reliés. */
function stool(b: Builder): void {
  b.box(-0.3, 0.4, -0.3, 0.3, 0.48, 0.3, 'planks')
    .box(-0.26, 0.48, -0.26, 0.26, 0.54, 0.26, 'wool_orange');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    b.box(sx * 0.22 - 0.05, 0, sz * 0.22 - 0.05, sx * 0.22 + 0.05, 0.4, sz * 0.22 + 0.05, 'planks', WOOD_DARK);
  }
  b.box(-0.17, 0.16, -0.24, 0.17, 0.21, -0.2, 'planks', WOOD_DARK) // barreaux
    .box(-0.17, 0.16, 0.2, 0.17, 0.21, 0.24, 'planks', WOOD_DARK);
}

function fence(b: Builder): void {
  b.box(-0.09, 0, -0.09, 0.09, 1.0, 0.09, 'log_side')
    .box(-0.09, 1.0, -0.09, 0.09, 1.04, 0.09, 'log_top')
    .box(-0.5, 0.32, -0.04, 0.5, 0.44, 0.04, 'planks')
    .box(-0.5, 0.7, -0.04, 0.5, 0.82, 0.04, 'planks');
}

function gate(b: Builder): void {
  b.box(-0.5, 0, -0.08, -0.36, 1.05, 0.08, 'log_side')
    .box(0.36, 0, -0.08, 0.5, 1.05, 0.08, 'log_side');
  b.hinge([-0.36, 0, 0], 'y', Math.PI / 2)
    .box(0, 0.22, -0.035, 0.72, 0.34, 0.035, 'planks', 0xfff0d0)
    .box(0, 0.66, -0.035, 0.72, 0.78, 0.035, 'planks', 0xfff0d0);
  for (const x of [0.02, 0.27, 0.5]) b.box(x, 0.1, -0.05, x + 0.18, 0.95, 0.05, 'planks', 0xfff0d0);
  b.box(0.6, 0.5, -0.09, 0.68, 0.6, 0.09, 'gold_block').fixed();
}

/** Échelle : deux montants et cinq barreaux, collés au fond de la case (contre le mur, −Z). */
function ladder(b: Builder): void {
  const z0 = -0.5;
  const z1 = -0.5 + 0.1;
  b.box(-0.42, 0, z0, -0.32, 1, z1, 'log_side')
    .box(0.32, 0, z0, 0.42, 1, z1, 'log_side');
  for (let i = 0; i < 5; i++) {
    const y = 0.1 + i * 0.2;
    b.box(-0.32, y, z0 + 0.02, 0.32, y + 0.07, z1 - 0.02, 'planks', WOOD_MID);
  }
}

/** Drapeau : socle, mât de 2 blocs et étendard de laine de couleur (vers la droite). */
function flag(b: Builder, color: string): void {
  const wool = COLOR_TILE[color] ?? 'wool_red';
  b.box(-0.2, 0, -0.2, 0.2, 0.12, 0.2, 'cobblestone')
    .box(-0.05, 0.12, -0.05, 0.05, 1.95, 0.05, 'log_side')
    .box(-0.08, 1.95, -0.08, 0.08, 2.05, 0.08, 'gold_block')
    .box(0.05, 1.3, -0.03, 0.75, 1.85, 0.03, wool);
}

/**
 * Culture du potager : sillon de terre et pousses en 4 étapes (0 semis → 3 mûr). Blé doré,
 * carottes (fanes vertes, carottes orange qui dépassent), fleurs de toutes les couleurs.
 */
function crop(b: Builder, id: BlockId, stage: number): void {
  b.box(-0.45, 0, -0.45, 0.45, 0.06, 0.45, 'dirt', 0x8a6040);
  const ripe = stage >= CROP_RIPE;
  const h = [0.15, 0.35, 0.6, 0.8][Math.max(0, Math.min(3, stage))];
  const spots: Array<[number, number]> = [[-0.25, -0.25], [0.2, -0.22], [-0.2, 0.22], [0.25, 0.25], [0, 0]];
  spots.forEach(([x, z], i) => {
    const hh = h * (0.85 + ((i * 37) % 10) / 40);
    if (id === BlockId.Wheat) {
      const c = ripe ? 0xe8c84a : stage === 2 ? 0xb8d050 : 0x6cc040;
      b.box(x - 0.03, 0.06, z - 0.03, x + 0.03, 0.06 + hh, z + 0.03, 'wool_white', c);
      if (stage >= 2) b.box(x - 0.06, hh - 0.1, z - 0.06, x + 0.06, 0.06 + hh + 0.04, z + 0.06, 'wool_white', ripe ? 0xf0d060 : 0xc8d860);
    } else if (id === BlockId.Carrot) {
      b.box(x - 0.07, 0.06, z - 0.07, x + 0.07, 0.06 + hh * 0.7, z + 0.07, 'wool_white', 0x4caf3a);
      if (ripe) b.box(x - 0.06, 0.02, z - 0.06, x + 0.06, 0.14, z + 0.06, 'wool_white', 0xff8a1f);
    } else {
      const petals = [0xf06ab0, 0xffc61a, 0x3a8dff, 0xff4f5a, 0x9b5cff][i];
      b.box(x - 0.025, 0.06, z - 0.025, x + 0.025, 0.06 + hh, z + 0.025, 'wool_white', 0x4caf3a);
      if (stage >= 2) b.box(x - 0.08, 0.06 + hh - 0.02, z - 0.08, x + 0.08, 0.06 + hh + 0.06, z + 0.08, 'wool_white', ripe ? petals : 0x8ad070);
      if (ripe) b.box(x - 0.03, 0.06 + hh + 0.06, z - 0.03, x + 0.03, 0.06 + hh + 0.08, z + 0.03, 'wool_white', 0xffe14a);
    }
  });
}

function build(f: FurnitureDef, variant: boolean, stage = 0): Builder {
  const b = new Builder();
  const c = f.color ?? 'red';
  switch (f.kind) {
    case 'bed': bed(b, c); break;
    case 'wardrobe': wardrobe(b); break;
    case 'table': table(b); break;
    case 'chair': chair(b, c); break;
    case 'bookshelf': bookshelf(b, 1234); break;
    case 'sofa': sofa(b, c); break;
    case 'lamp': lamp(b); break;
    case 'chest': chest(b); break;
    case 'plant': plant(b); break;
    case 'rug': rug(b); break;
    case 'door': door(b, variant); break;
    case 'doorGlass': doorGlass(b, variant); break;
    case 'trapdoor': trapdoor(b); break;
    case 'gate': gate(b); break;
    case 'fence': fence(b); break;
    case 'stool': stool(b); break;
    case 'ladder': ladder(b); break;
    case 'flag': flag(b, c); break;
    case 'crop': crop(b, f.id, stage); break;
  }
  return b;
}

const cache = new Map<number, Recipe>();

/**
 * Recette (mise en cache) d'un meuble ; `variant` = bit 6 de l'état (porte à gonds à droite).
 * La variante de la trappe ne change que sa hauteur (furnitureBaseY), pas sa recette.
 */
export function furnitureRecipe(id: BlockId, variant = false, stage = 0): Recipe | null {
  const f = furnitureDef(id);
  if (!f) return null;
  const v = variant && (f.kind === 'door' || f.kind === 'doorGlass');
  const st = f.kind === 'crop' ? stage & 3 : 0;
  const key = id * 16 + (f.kind === 'crop' ? 8 + st : v ? 1 : 0);
  let r = cache.get(key);
  if (!r) {
    const b = build(f, v, st);
    const locals = b.boxes.map((bx) => {
      const size = new THREE.Vector3(bx.max[0] - bx.min[0], bx.max[1] - bx.min[1], bx.max[2] - bx.min[2]);
      const center = new THREE.Vector3((bx.max[0] + bx.min[0]) / 2, (bx.max[1] + bx.min[1]) / 2, (bx.max[2] + bx.min[2]) / 2);
      return new THREE.Matrix4().compose(center, new THREE.Quaternion(), size);
    });
    r = { boxes: b.boxes, hinges: b.hinges, locals };
    cache.set(key, r);
  }
  return r;
}

/**
 * Hauteur (au-dessus du bas de la case maître) de l'origine locale du meuble. Trappe : au sol
 * (battant de y à y + T) ou, variante « haut », au ras du dessus de la case (comme un plancher,
 * au-dessus d'un trou).
 */
export function furnitureBaseY(f: FurnitureDef, state: number): number {
  if (f.kind !== 'trapdoor') return 0;
  return stateVariant(state) ? 1 : T;
}

/** Quaternion de rotation d'un gond. */
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
export function hingeQuat(axis: 'x' | 'y', angle: number, out = new THREE.Quaternion()): THREE.Quaternion {
  return out.setFromAxisAngle(axis === 'x' ? AXIS_X : AXIS_Y, angle);
}
