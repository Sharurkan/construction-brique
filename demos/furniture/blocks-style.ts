/**
 * Style A « Blocs » : meubles et portes construits en PAVÉS texturés avec les tuiles Kenney du jeu
 * (Voxel Pack, CC0 — l'atlas RÉEL : planches, rondins, laine teintée, verre, feuilles, or…).
 * Aucun fichier ajouté. Même principe que le ciel (src/game/sky/blocks.ts).
 *
 * Rendu : 3 InstancedMesh seulement pour TOUS les meubles (opaque / découpe / verre), un cube
 * unitaire partagé ; chaque pavé = une instance (tuile + teinte par instance). Les battants
 * (portes, trappe, portillon, couvercle, portes d'armoire) tournent autour d'un gond : seules leurs
 * matrices d'instance sont réécrites pendant l'animation.
 */
import * as THREE from 'three';
import type { TextureAtlas } from '../../src/engine';
import { createBoxMaterials } from './shading';
import {
  PLACEMENTS, hingeQuat, placementBox, placementMatrix,
  type Kind, type Openable, type Placement,
} from './layout';

type Pass = 0 | 1 | 2; // opaque, découpe, verre

interface Hinge {
  origin: THREE.Vector3;
  axis: 'x' | 'y';
  angle: number;
}

/** Un pavé, en coordonnées locales du meuble (ou du gond s'il est sur un battant). */
interface BoxDef {
  min: [number, number, number];
  max: [number, number, number];
  tile: string;
  tint: number;
  glow: number;
  pass: Pass;
  hinge: number; // −1 = fixe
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
const T = 3 / 16; // épaisseur d'une porte (comme un battant fin, ≈ 0,19 bloc)

// ---------- Recettes (repère local : avant = +Z, origine au centre de l'emprise, au sol) ----------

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

function rug(b: Builder): void {
  b.box(-1.5, 0, -1.5, 1.5, 0.03, 1.5, 'wool_blue')
    .box(-1.25, 0.03, -1.25, 1.25, 0.05, 1.25, 'wool_yellow')
    .box(-0.9, 0.05, -0.9, 0.9, 0.06, 0.9, 'wool_pink');
}

/** Battant de porte pleine : gond à gauche (x = −0.5), côté intérieur ; s'ouvre vers −Z (dedans). */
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

function door(b: Builder): void {
  b.box(-0.5, 2, -0.12, 0.5, 2.06, 0.12, 'log_side'); // linteau
  doorLeaf(b, -0.5, 1, 0xffffff);
}

function doorGlass(b: Builder): void {
  const paint = 0x9cc8ff; // bois peint en bleu ciel
  b.box(-0.5, 2, -0.12, 0.5, 2.06, 0.12, 'log_side');
  b.hinge([-0.5, 0, -T / 2], 'y', Math.PI / 2)
    .box(0, 0, 0, 0.14, 2, T, 'planks', paint) // montants
    .box(0.86, 0, 0, 1, 2, T, 'planks', paint)
    .box(0.14, 0, 0, 0.86, 0.7, T, 'planks', paint) // bas plein
    .box(0.14, 1.32, 0, 0.86, 1.4, T, 'planks', paint) // traverse du milieu
    .box(0.14, 1.86, 0, 0.86, 2, T, 'planks', paint)
    .box(0.14, 0.7, T / 2 - 0.03, 0.86, 1.32, T / 2 + 0.03, 'glass', 0xffffff, 2) // vitres
    .box(0.14, 1.4, T / 2 - 0.03, 0.86, 1.86, T / 2 + 0.03, 'glass', 0xffffff, 2)
    .box(0.8, 0.92, -0.08, 0.9, 1.06, T + 0.08, 'gold_block')
    .fixed();
}

function doubleDoor(b: Builder): void {
  b.box(-1, 2, -0.12, 1, 2.06, 0.12, 'log_side');
  doorLeaf(b, -1, 1, 0xff9a86); // battants peints en rouge doux
  doorLeaf(b, 1, -1, 0xff9a86);
}

function trapdoor(b: Builder): void {
  // Cadre au ras du plancher + battant qui se relève vers le haut (gond côté nord).
  b.hinge([0, -T, -0.5], 'x', -Math.PI / 2 * 0.98)
    .box(-0.5, 0, 0, 0.5, T, 1, 'planks', WOOD_MID)
    .box(-0.5, T, 0.1, 0.5, T + 0.03, 0.22, 'log_side')
    .box(-0.5, T, 0.78, 0.5, T + 0.03, 0.9, 'log_side')
    .box(-0.08, T, 0.42, 0.08, T + 0.05, 0.58, 'gold_block') // anneau
    .fixed();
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

function recipe(p: Placement, index: number): Builder {
  const b = new Builder();
  const c = p.color ?? 'red';
  const kinds: Record<Kind, () => void> = {
    bed: () => bed(b, c), wardrobe: () => wardrobe(b), table: () => table(b), chair: () => chair(b, c),
    bookshelf: () => bookshelf(b, 1234 + index * 977), sofa: () => sofa(b, c), lamp: () => lamp(b),
    chest: () => chest(b), plant: () => plant(b), rug: () => rug(b), door: () => door(b),
    doorGlass: () => doorGlass(b), doubleDoor: () => doubleDoor(b), trapdoor: () => trapdoor(b),
    gate: () => gate(b), fence: () => fence(b),
  };
  kinds[p.kind]();
  return b;
}

// ---------------------------------------------------------------------------

export interface StyleStats {
  triangles: number;
  drawCalls: number;
  /** Style A : nombre de pavés ; style B : nombre de modèles posés. */
  pieces: number;
  uniqueGeometries: number;
  perKind: Partial<Record<Kind, number>>;
}

export interface FurnitureStyle {
  group: THREE.Group;
  openables: Openable[];
  stats: StyleStats;
  /** À appeler après chaque pas d'animation. */
  commit(): void;
  dispose(): void;
}

interface InstanceRef {
  pass: Pass;
  index: number;
  el: THREE.Matrix4;
  hinge: Hinge | null;
  local: THREE.Matrix4;
}

export function buildBlocksStyle(atlas: TextureAtlas): FurnitureStyle {
  const group = new THREE.Group();
  group.name = 'meubles-blocs';
  const mats = createBoxMaterials(atlas);
  const passMats = [mats.opaque, mats.cutout, mats.blend];
  const geo = new THREE.BoxGeometry(1, 1, 1);

  const perPass: { tiles: number[]; colors: THREE.Color[]; refs: InstanceRef[] }[] = [0, 1, 2].map(() => ({ tiles: [], colors: [], refs: [] }));
  const openables: Openable[] = [];
  const hingeAngles = new Map<Hinge, number>();
  const perKind: Partial<Record<Kind, number>> = {};

  PLACEMENTS.forEach((p, i) => {
    const el = placementMatrix(p);
    const b = recipe(p, i);
    perKind[p.kind] = b.boxes.length;
    for (const bx of b.boxes) {
      const size = new THREE.Vector3(bx.max[0] - bx.min[0], bx.max[1] - bx.min[1], bx.max[2] - bx.min[2]);
      const center = new THREE.Vector3((bx.max[0] + bx.min[0]) / 2, (bx.max[1] + bx.min[1]) / 2, (bx.max[2] + bx.min[2]) / 2);
      const local = new THREE.Matrix4().compose(center, new THREE.Quaternion(), size);
      const pp = perPass[bx.pass];
      pp.tiles.push(atlas.tileIndex(bx.tile));
      pp.colors.push(new THREE.Color(bx.tint).multiplyScalar(bx.glow));
      pp.refs.push({ pass: bx.pass, index: pp.refs.length, el, hinge: bx.hinge >= 0 ? b.hinges[bx.hinge] : null, local });
    }
    if (b.hinges.length) {
      for (const h of b.hinges) hingeAngles.set(h, 0);
      const hinges = b.hinges;
      openables.push({
        placement: p,
        box: placementBox(p),
        isDoor: ['door', 'doorGlass', 'doubleDoor', 'trapdoor', 'gate'].includes(p.kind),
        t: 0,
        target: 0,
        apply(t) {
          for (const h of hinges) hingeAngles.set(h, h.angle * t);
          dirty = true;
        },
      });
    }
  });

  let dirty = true;
  const meshes: THREE.InstancedMesh[] = [];
  perPass.forEach((pp, pass) => {
    if (!pp.refs.length) return;
    const g = geo.clone();
    g.setAttribute('aTile', new THREE.InstancedBufferAttribute(new Float32Array(pp.tiles), 1));
    const mesh = new THREE.InstancedMesh(g, passMats[pass], pp.refs.length);
    pp.colors.forEach((c, i) => mesh.setColorAt(i, c));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = pass; // verre en dernier
    mesh.name = ['meubles-opaques', 'meubles-feuilles', 'meubles-verre'][pass];
    meshes[pass] = mesh;
    group.add(mesh);
  });

  const m = new THREE.Matrix4();
  const h = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  function commit(): void {
    if (!dirty) return;
    dirty = false;
    perPass.forEach((pp, pass) => {
      const mesh = meshes[pass];
      if (!mesh) return;
      for (const r of pp.refs) {
        if (r.hinge) {
          hingeQuat(r.hinge.axis, hingeAngles.get(r.hinge) ?? 0, q);
          h.compose(r.hinge.origin, q, one);
          m.multiplyMatrices(r.el, h).multiply(r.local);
        } else {
          m.multiplyMatrices(r.el, r.local);
        }
        mesh.setMatrixAt(r.index, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    });
  }
  commit();

  const pieces = perPass.reduce((s, pp) => s + pp.refs.length, 0);
  return {
    group,
    openables,
    stats: { triangles: pieces * 12, drawCalls: meshes.filter(Boolean).length, pieces, uniqueGeometries: 1, perKind },
    commit,
    dispose() {
      for (const mesh of meshes) mesh?.geometry.dispose();
      geo.dispose();
      for (const mt of passMats) mt.dispose();
    },
  };
}

