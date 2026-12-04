/**
 * Rendu des meubles posés dans le monde : 3 InstancedMesh pour TOUS les meubles (opaque /
 * découpe / verre), un cube unitaire partagé ; chaque pavé d'une recette = une instance (tuile +
 * teinte par instance). Coût fixe : au plus 3 appels de dessin, quel que soit le nombre de meubles.
 *
 * Les instances ne sont recalculées qu'à la pose / casse (et au chargement d'un monde) ; pendant
 * l'animation d'ouverture (~0,25 s), seules les matrices des pavés portés par un gond du meuble
 * qui bouge sont réécrites et envoyées au GPU (plage partielle du tampon).
 */
import * as THREE from 'three';
import { BlockId } from '../../core/types';
import {
  furnitureDef,
  isFurniture,
  rotateXZ,
  stateOpen,
  statePart,
  stateRot,
  stateVariant,
  cropStage,
  type FurnitureDef,
  type TextureAtlas,
  type World,
} from '../../engine';
import { createBoxMaterials, type BoxMaterials } from './shading';
import { furnitureBaseY, furnitureRecipe, hingeQuat, type Pass, type Recipe } from './recipes';

/** Durée d'ouverture / fermeture. */
export const OPEN_SECONDS = 0.25;

interface Entry {
  key: number;
  def: FurnitureDef;
  recipe: Recipe;
  /** Matrice monde de l'origine locale du meuble (position + orientation). */
  el: THREE.Matrix4;
  /** Avancement de l'ouverture (0 fermé → 1 ouvert) et cible. */
  t: number;
  target: number;
  /** Première instance de ce meuble dans chaque passe, et nombre de pavés par passe. */
  start: [number, number, number];
  count: [number, number, number];
}

interface PassBuf {
  mesh: THREE.InstancedMesh | null;
  capacity: number;
  count: number;
}

const PASS_NAMES = ['meubles-opaques', 'meubles-feuilles', 'meubles-verre'];

/** Matrice monde d'un meuble dont la case maître est (x, y, z) avec l'état `state`. */
export function furnitureMatrix(f: FurnitureDef, x: number, y: number, z: number, state: number, out = new THREE.Matrix4()): THREE.Matrix4 {
  const rot = stateRot(state);
  // Centre local de la case maître (avant-gauche du bas), puis tourné.
  const [lx, lz] = rotateXZ(-f.w / 2 + 0.5, f.d / 2 - 0.5, rot);
  const pos = new THREE.Vector3(x + 0.5 - lx, y + furnitureBaseY(f, state), z + 0.5 - lz);
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (rot * Math.PI) / 2);
  return out.compose(pos, q, new THREE.Vector3(1, 1, 1));
}

export class FurnitureRenderer {
  readonly group = new THREE.Group();
  private readonly materials: BoxMaterials;
  private readonly geometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly passes: PassBuf[] = [0, 1, 2].map(() => ({ mesh: null, capacity: 0, count: 0 }));
  private readonly entries = new Map<number, Entry>();
  private readonly animating = new Set<Entry>();
  private layoutDirty = true;
  private seenRevision = -1;
  private readonly unsubscribe: Array<() => void> = [];
  // Temporaires (aucune allocation par image).
  private readonly m = new THREE.Matrix4();
  private readonly h = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly one = new THREE.Vector3(1, 1, 1);
  private readonly color = new THREE.Color();

  constructor(private readonly world: World, scene: THREE.Scene, private readonly atlas: TextureAtlas) {
    this.group.name = 'meubles';
    this.materials = createBoxMaterials(atlas);
    scene.add(this.group);
    this.unsubscribe.push(world.onChange((x, y, z, id) => this.onBlock(x, y, z, id)));
    this.unsubscribe.push(world.onStateChange((x, y, z) => this.onState(x, y, z)));
  }

  /** Nombre de meubles, d'instances (pavés) et d'appels de dessin (passes non vides). */
  get stats(): { furniture: number; instances: number; drawCalls: number } {
    let instances = 0;
    let drawCalls = 0;
    for (const p of this.passes) {
      instances += p.count;
      if (p.count > 0) drawCalls++;
    }
    return { furniture: this.entries.size, instances, drawCalls };
  }

  /** Vrai si un battant est en mouvement. */
  get busy(): boolean {
    return this.animating.size > 0;
  }

  /** À appeler à chaque image : reconstruction si besoin, animations, envoi au GPU. */
  update(dt: number): void {
    if (this.world.bulkRevision !== this.seenRevision) this.rebuildFromWorld();
    let full = false;
    if (this.layoutDirty) {
      this.relayout();
      full = true;
    }
    if (this.animating.size) {
      const step = dt / OPEN_SECONDS;
      for (const e of this.animating) {
        e.t = e.target > e.t ? Math.min(e.target, e.t + step) : Math.max(e.target, e.t - step);
        this.writeHinged(e, !full);
        if (e.t === e.target) this.animating.delete(e);
      }
      if (!full) for (const p of this.passes) if (p.mesh && p.count) p.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Relit tout le monde (chargement d'une sauvegarde, nouveau monde). */
  rebuildFromWorld(): void {
    this.seenRevision = this.world.bulkRevision;
    this.entries.clear();
    this.animating.clear();
    const { data, states, sizeX, sizeZ } = this.world;
    for (let i = 0; i < data.length; i++) {
      if (!isFurniture(data[i]) || statePart(states[i]) !== 0) continue;
      const x = i % sizeX;
      const z = Math.floor(i / sizeX) % sizeZ;
      const y = Math.floor(i / (sizeX * sizeZ));
      this.add(i, x, y, z);
    }
    this.layoutDirty = true;
  }

  dispose(): void {
    for (const u of this.unsubscribe.splice(0)) u();
    for (const p of this.passes) {
      p.mesh?.geometry.dispose();
      p.mesh?.dispose();
    }
    this.geometry.dispose();
    this.materials.dispose();
    this.group.removeFromParent();
  }

  // ---------- interne ----------

  private onBlock(x: number, y: number, z: number, id: BlockId): void {
    const key = this.world.index(x, y, z);
    if (isFurniture(id) && statePart(this.world.states[key]) === 0) {
      this.add(key, x, y, z);
      this.layoutDirty = true;
    } else if (this.entries.has(key)) {
      const e = this.entries.get(key)!;
      this.animating.delete(e);
      this.entries.delete(key);
      this.layoutDirty = true;
    }
  }

  private onState(x: number, y: number, z: number): void {
    const key = this.world.index(x, y, z);
    const e = this.entries.get(key);
    if (!e) return;
    e.target = stateOpen(this.world.states[key]) ? 1 : 0;
    if (e.t !== e.target) this.animating.add(e);
  }

  private add(key: number, x: number, y: number, z: number): void {
    const id = this.world.data[key] as BlockId;
    const def = furnitureDef(id);
    const state = this.world.states[key];
    const recipe = def ? furnitureRecipe(id, stateVariant(state), def.kind === 'crop' ? cropStage(state) : 0) : null;
    if (!def || !recipe) return;
    const open = stateOpen(state) ? 1 : 0;
    const prev = this.entries.get(key);
    if (prev) this.animating.delete(prev);
    this.entries.set(key, {
      key,
      def,
      recipe,
      el: furnitureMatrix(def, x, y, z, state),
      t: open,
      target: open,
      start: [0, 0, 0],
      count: [0, 0, 0],
    });
  }

  /** Recalcule toutes les instances (pose, casse, chargement). */
  private relayout(): void {
    this.layoutDirty = false;
    const counts = [0, 0, 0];
    for (const e of this.entries.values()) {
      e.count = [0, 0, 0];
      for (const b of e.recipe.boxes) e.count[b.pass]++;
      for (let p = 0; p < 3; p++) {
        e.start[p] = counts[p];
        counts[p] += e.count[p];
      }
    }
    for (let p = 0 as Pass; p < 3; p = (p + 1) as Pass) this.ensureCapacity(p, counts[p]);
    for (const e of this.entries.values()) {
      const next = [e.start[0], e.start[1], e.start[2]];
      e.recipe.boxes.forEach((b, i) => {
        const mesh = this.passes[b.pass].mesh!;
        const idx = next[b.pass]++;
        (mesh.geometry.getAttribute('aTile') as THREE.InstancedBufferAttribute).setX(idx, this.atlas.tileIndex(b.tile));
        mesh.setColorAt(idx, this.color.set(b.tint).multiplyScalar(b.glow));
        mesh.setMatrixAt(idx, this.boxMatrix(e, i));
      });
    }
    this.passes.forEach((p, pass) => {
      p.count = counts[pass];
      const mesh = p.mesh;
      if (!mesh) return;
      mesh.count = p.count;
      mesh.visible = p.count > 0;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.geometry.getAttribute('aTile').needsUpdate = true;
    });
  }

  /** Matrice monde du pavé `i` d'un meuble (avec la rotation de son gond, s'il en a un). */
  private boxMatrix(e: Entry, i: number): THREE.Matrix4 {
    const b = e.recipe.boxes[i];
    const local = e.recipe.locals[i];
    if (b.hinge < 0) return this.m.multiplyMatrices(e.el, local);
    const hinge = e.recipe.hinges[b.hinge];
    const t = e.t;
    const eased = t * t * (3 - 2 * t); // départ et arrivée doux
    hingeQuat(hinge.axis, hinge.angle * eased, this.q);
    this.h.compose(hinge.origin, this.q, this.one);
    return this.m.multiplyMatrices(e.el, this.h).multiply(local);
  }

  /** Réécrit seulement les pavés portés par un gond ; `ranged` = envoi partiel au GPU. */
  private writeHinged(e: Entry, ranged: boolean): void {
    const next = [e.start[0], e.start[1], e.start[2]];
    e.recipe.boxes.forEach((b, i) => {
      const idx = next[b.pass]++;
      if (b.hinge < 0) return;
      this.passes[b.pass].mesh!.setMatrixAt(idx, this.boxMatrix(e, i));
    });
    if (!ranged) return;
    for (let p = 0; p < 3; p++) {
      if (e.count[p]) this.passes[p].mesh!.instanceMatrix.addUpdateRange(e.start[p] * 16, e.count[p] * 16);
    }
  }

  /** Agrandit (puissance de 2) l'InstancedMesh d'une passe si besoin. */
  private ensureCapacity(pass: Pass, n: number): void {
    const p = this.passes[pass];
    if (n <= p.capacity && p.mesh) return;
    if (n === 0 && !p.mesh) return;
    let cap = Math.max(64, p.capacity);
    while (cap < n) cap *= 2;
    if (p.mesh) {
      this.group.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.dispose();
    }
    const g = this.geometry.clone();
    g.setAttribute('aTile', new THREE.InstancedBufferAttribute(new Float32Array(cap), 1));
    const mesh = new THREE.InstancedMesh(g, this.materials.list[pass], cap);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = pass; // verre en dernier
    mesh.name = PASS_NAMES[pass];
    mesh.count = 0;
    p.mesh = mesh;
    p.capacity = cap;
    this.group.add(mesh);
  }
}
