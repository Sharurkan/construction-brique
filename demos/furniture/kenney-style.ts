/**
 * Style B « Kenney » : modèles 3D low-poly glTF (.glb) des packs Kenney (CC0) :
 *  - Furniture Kit 2.0 (meubles, portes) — couleurs unies par matériau, aucune texture ;
 *  - Survival Kit 2.0 (coffre à couvercle articulé) — texture « colormap » 7 Ko ;
 *  - Fantasy Town Kit 2.0 (barrière + portillon articulé) — texture « colormap » 11 Ko.
 * Chaque modèle est mis à l'échelle de la grille (emprise en blocs) et garde ses couleurs
 * d'origine ; seuls le lit, le canapé et le coussin de chaise sont recolorés pour les variantes.
 * Matériaux convertis en non éclairés + ombrage par face « comme le jeu » (shading.ts).
 *
 * Les portes des modèles Kenney ont un nœud séparé (« door », « lid », « gate », « doorLeft »…)
 * dont l'origine est le gond : il suffit de le faire tourner.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { toGameMaterial } from './shading';
import { PLACEMENTS, hingeQuat, placementBox, placementMatrix, type Kind, type Openable, type Placement } from './layout';
import type { FurnitureStyle } from './blocks-style';

const BASE = import.meta.env.BASE_URL + 'assets/furniture/';

interface ModelDef {
  file: string;
  /** Emprise cible (blocs) ; le modèle est mis à l'échelle uniformément pour y tenir. */
  fit?: { w: number; d: number; h: number };
  /** Échelle max (Furniture Kit : 2 = la porte du kit fait 2 blocs ; garde les proportions du kit). */
  cap?: number;
  /** Échelle verticale imposée (table ronde : plateau à hauteur de chaise). */
  yScale?: number;
  /** Échelle fixe (au lieu de fit). */
  scale?: number;
  /** Rotation propre du modèle pour que son avant regarde +Z. */
  yaw?: number;
  /** Décalage local supplémentaire (blocs, repère du meuble). */
  offset?: [number, number, number];
  mirror?: boolean;
  hinges?: { node: string; axis: 'x' | 'y'; angle: number }[];
  /** Recoloration par nom de matériau glTF. */
  recolor?: Record<string, number>;
}

const FK = 'furniture-kit/';
const COLORS: Record<string, number> = { red: 0xf05e57, blue: 0x4f86e8, yellow: 0xf5c93a, green: 0x5cc25a, pink: 0xf39ac2 };

function defsFor(p: Placement): ModelDef[] {
  const c = COLORS[p.color ?? 'red'];
  switch (p.kind) {
    case 'bed': return [{ file: FK + 'bedSingle.glb', fit: { w: 1, d: 2, h: 2 }, recolor: { carpet: c } }];
    case 'wardrobe': return [{
      file: FK + 'bookcaseClosedDoors.glb', fit: { w: 1, d: 1, h: 2 },
      hinges: [{ node: 'doorLeft', axis: 'y', angle: -1.9 }, { node: 'doorRight', axis: 'y', angle: 1.9 }],
    }];
    case 'table': return [{ file: FK + 'tableRound.glb', fit: { w: 1, d: 1, h: 2 }, yScale: 2 }];
    case 'chair': return [{ file: FK + 'chairCushion.glb', fit: { w: 1, d: 1, h: 2 }, recolor: { carpet: c } }];
    case 'bookshelf': return [
      { file: FK + 'bookcaseOpen.glb', fit: { w: 1, d: 1, h: 2 } },
      // Livres du kit posés sur les étagères (dessus des planches : 0,13 / 0,37 / 0,61 × 2).
      ...([[-0.18, 0.26], [0.16, 0.26], [0.04, 0.74], [-0.16, 1.22], [0.18, 1.22]] as const).map(([x, y], i): ModelDef => ({
        file: FK + 'books.glb', scale: 2, yaw: i % 2 ? Math.PI : 0, offset: [x, y, 0.02],
      })),
    ];
    case 'sofa': return [{ file: FK + 'loungeSofa.glb', fit: { w: 2, d: 1, h: 2 }, recolor: { carpet: c } }];
    case 'lamp': return [{ file: FK + 'lampRoundFloor.glb', fit: { w: 1, d: 1, h: 2 } }];
    case 'chest': return [{ file: 'survival-kit/chest.glb', fit: { w: 0.85, d: 0.85, h: 1 }, hinges: [{ node: 'lid', axis: 'x', angle: -1.25 }] }];
    case 'plant': return [{ file: FK + 'pottedPlant.glb', fit: { w: 1, d: 1, h: 2 } }];
    case 'rug': return [{ file: FK + 'rugRectangle.glb', fit: { w: 3, d: 3, h: 0.1 }, cap: 99 }];
    case 'door': return [{ file: FK + 'doorway.glb', fit: { w: 1, d: 1, h: 2.1 }, cap: 2.1, hinges: [{ node: 'door', axis: 'y', angle: Math.PI / 2 }] }];
    case 'doorGlass': return [{ file: FK + 'doorwayFront.glb', fit: { w: 1, d: 1, h: 2.1 }, cap: 2.1, hinges: [{ node: 'door', axis: 'y', angle: Math.PI / 2 }] }];
    case 'doubleDoor': return [
      { file: FK + 'doorway.glb', fit: { w: 1, d: 1, h: 2.1 }, cap: 2.1, offset: [-0.5, 0, 0], hinges: [{ node: 'door', axis: 'y', angle: Math.PI / 2 }] },
      { file: FK + 'doorway.glb', fit: { w: 1, d: 1, h: 2.1 }, cap: 2.1, offset: [0.5, 0, 0], mirror: true, hinges: [{ node: 'door', axis: 'y', angle: Math.PI / 2 }] },
    ];
    // Aucune trappe dans les packs Kenney CC0 trouvés : case vide (voir la légende).
    case 'trapdoor': return [];
    // Barrière Fantasy Town : tronçons de 2 blocs (échelle ×2), d'où un tronçon toutes les 2 cases.
    case 'fence': return (p.x % 2 === 0) ? [{ file: 'fantasy-town-kit/fence.glb', scale: 2, yaw: Math.PI / 2, offset: [0.5, 0, 0] }] : [];
    case 'gate': return [{ file: 'fantasy-town-kit/fence-gate.glb', scale: 2, yaw: Math.PI / 2, hinges: [{ node: 'gate', axis: 'y', angle: Math.PI / 2 }] }];
  }
}

const loader = new GLTFLoader();
const cache = new Map<string, Promise<THREE.Group>>();
function load(file: string): Promise<THREE.Group> {
  let p = cache.get(file);
  if (!p) {
    p = loader.loadAsync(BASE + file).then((g) => g.scene);
    cache.set(file, p);
  }
  return p;
}

/** Fichiers utilisés (pour la légende). */
export function usedFiles(): string[] {
  const set = new Set<string>();
  for (const p of PLACEMENTS) for (const d of defsFor(p)) set.add(d.file);
  return [...set];
}

export async function buildKenneyStyle(): Promise<FurnitureStyle> {
  const group = new THREE.Group();
  group.name = 'meubles-kenney';
  const openables: Openable[] = [];
  const perKind: Partial<Record<Kind, number>> = {};
  let models = 0;

  for (const p of PLACEMENTS) {
    const defs = defsFor(p);
    if (!defs.length) continue;
    const holder = new THREE.Group();
    holder.matrixAutoUpdate = false;
    holder.matrix.copy(placementMatrix(p));
    group.add(holder);
    const hinges: { node: THREE.Object3D; base: THREE.Quaternion; axis: 'x' | 'y'; angle: number }[] = [];
    let tris = 0;

    for (const d of defs) {
      const src = await load(d.file);
      const model = src.clone(true);
      // Matériaux « jeu » (partagés entre modèles identiques).
      model.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const m = mesh.material as THREE.Material;
        mesh.material = toGameMaterial(m, d.recolor?.[m.name], d.file.startsWith(FK));
        const g = mesh.geometry;
        tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
      });
      // Rotation propre puis mise à l'échelle sur la grille.
      const oriented = new THREE.Group();
      oriented.add(model);
      oriented.rotation.y = d.yaw ?? 0;
      oriented.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(oriented);
      const size = box.getSize(new THREE.Vector3());
      const cap = d.cap ?? (d.file.startsWith(FK) ? 2 : 99);
      const s = d.scale ?? Math.min(cap, d.fit!.w / size.x, d.fit!.d / size.z, d.fit!.h / Math.max(size.y, 1e-3));
      const sy = d.yScale ?? s;
      const center = box.getCenter(new THREE.Vector3());
      const fitted = new THREE.Group();
      fitted.add(oriented);
      fitted.scale.set(d.mirror ? -s : s, sy, s);
      const off = d.offset ?? [0, 0, 0];
      fitted.position.set(off[0] - center.x * (d.mirror ? -s : s), off[1] - box.min.y * sy, off[2] - center.z * s);
      holder.add(fitted);
      models++;
      for (const h of d.hinges ?? []) {
        const node = model.getObjectByName(h.node);
        if (node) hinges.push({ node, base: node.quaternion.clone(), axis: h.axis, angle: h.angle });
      }
    }
    perKind[p.kind] = tris;
    if (hinges.length) {
      const q = new THREE.Quaternion();
      openables.push({
        placement: p,
        box: placementBox(p),
        isDoor: ['door', 'doorGlass', 'doubleDoor', 'trapdoor', 'gate'].includes(p.kind),
        t: 0,
        target: 0,
        apply(t) {
          for (const h of hinges) h.node.quaternion.copy(h.base).multiply(hingeQuat(h.axis, h.angle * t, q));
        },
      });
    }
  }

  // Coût mesuré : 1 Mesh = 1 draw call (aucune instanciation dans cette démo).
  let drawCalls = 0;
  let triangles = 0;
  const geos = new Set<string>();
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    drawCalls++;
    geos.add(mesh.geometry.uuid);
    const g = mesh.geometry;
    triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
  });

  return {
    group,
    openables,
    stats: { triangles, drawCalls, pieces: models, uniqueGeometries: geos.size, perKind },
    commit() {},
    dispose() {
      /* géométries et matériaux partagés via le cache : conservés pour rebasculer vite */
    },
  };
}
