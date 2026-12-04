/**
 * FANTÔME d'un plan : aperçu translucide de la pose (un cube coloré par bloc VISIBLE du plan, en un
 * seul InstancedMesh, + le contour de la boîte). Vert = on peut poser, rouge = refusé.
 * Recalculé seulement quand le plan ou l'orientation change ; déplacé ensuite par sa position.
 */
import * as THREE from 'three';
import { BlockId } from '../../core/types';
import { BLOCKS } from '../../engine/blocks';
import { FURNITURE, type Rot } from '../../engine/furniture';
import { rotateCell, rotatedSize, type Blueprint } from './format';

const OK_COLOR = new THREE.Color(0x7dff8a);
const BAD_COLOR = new THREE.Color(0xff5a4a);
const WHITE = new THREE.Color(0xffffff);

export class Ghost {
  readonly group = new THREE.Group();
  private mesh: THREE.InstancedMesh | null = null;
  private edges: THREE.LineSegments | null = null;
  private readonly material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5, depthWrite: false });
  private readonly lineMaterial = new THREE.LineBasicMaterial({ color: OK_COLOR, transparent: true, opacity: 0.9 });
  private readonly cube = new THREE.BoxGeometry(1, 1, 1);
  private key = '';

  constructor(scene: THREE.Scene) {
    this.group.name = 'fantome';
    this.group.renderOrder = 10;
    scene.add(this.group);
  }

  /** Construit (si besoin) le fantôme du plan `bp` tourné de `rot`. */
  setPlan(bp: Blueprint | null, rot: Rot): void {
    const key = bp ? `${bp.id}:${rot}` : '';
    if (key === this.key) return;
    this.key = key;
    this.clear();
    if (!bp) return;
    const cells: Array<[number, number, number, number]> = [];
    const at = (x: number, y: number, z: number): number =>
      x < 0 || y < 0 || z < 0 || x >= bp.sx || y >= bp.sy || z >= bp.sz ? 0 : bp.blocks[x + bp.sx * (z + bp.sz * y)];
    const opaque = (id: number): boolean => id !== BlockId.Air && !BLOCKS[id as BlockId].transparent;
    for (let y = 0; y < bp.sy; y++) {
      for (let z = 0; z < bp.sz; z++) {
        for (let x = 0; x < bp.sx; x++) {
          const id = at(x, y, z);
          if (id === BlockId.Air) continue;
          // Seulement les blocs qu'on voit (au moins une face sur de l'air / du transparent).
          const visible = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([dx, dy, dz]) => !opaque(at(x + dx, y + dy, z + dz)));
          if (visible) cells.push([x, y, z, BLOCKS[id as BlockId].color]);
        }
      }
    }
    for (const f of bp.furniture) {
      const h = FURNITURE[f.id]?.h ?? 1;
      for (let j = 0; j < h; j++) cells.push([f.x, f.y + j, f.z, BLOCKS[f.id].color]);
    }
    const mesh = new THREE.InstancedMesh(this.cube, this.material, cells.length);
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    cells.forEach(([x, y, z, color], i) => {
      const [rx, rz] = rotateCell(bp, x, z, rot);
      m.makeTranslation(rx + 0.5, y + 0.5, rz + 0.5);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.setHex(color));
    });
    mesh.renderOrder = 10;
    mesh.frustumCulled = false;
    this.mesh = mesh;
    const { sx, sz } = rotatedSize(bp, rot);
    const boxGeo = new THREE.BoxGeometry(sx, bp.sy, sz);
    boxGeo.translate(sx / 2, bp.sy / 2, sz / 2);
    this.edges = new THREE.LineSegments(new THREE.EdgesGeometry(boxGeo), this.lineMaterial);
    boxGeo.dispose();
    this.group.add(mesh, this.edges);
  }

  /** Position du coin de la boîte (case monde) et validité. */
  place(ox: number, oy: number, oz: number, ok: boolean): void {
    this.group.position.set(ox, oy, oz);
    this.material.color.copy(ok ? OK_COLOR : BAD_COLOR).lerp(WHITE, ok ? 0.75 : 0.25);
    this.lineMaterial.color.copy(ok ? OK_COLOR : BAD_COLOR);
  }

  set visible(v: boolean) {
    this.group.visible = v;
  }

  get visible(): boolean {
    return this.group.visible;
  }

  /** Retire le fantôme de la scène et libère tout. */
  dispose(): void {
    this.clear();
    this.key = '';
    this.group.removeFromParent();
    this.material.dispose();
    this.lineMaterial.dispose();
    this.cube.dispose();
  }

  private clear(): void {
    if (this.mesh) {
      this.group.remove(this.mesh);
      this.mesh.dispose();
      this.mesh = null;
    }
    if (this.edges) {
      this.group.remove(this.edges);
      this.edges.geometry.dispose();
      this.edges = null;
    }
  }
}
