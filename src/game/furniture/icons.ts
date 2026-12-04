/**
 * Vignettes de palette des meubles : mini-rendu Three hors écran (caméra orthographique de 3/4
 * face, comme les mini-cubes des blocs), avec les vraies recettes et l'atlas réel. Rendu une
 * seule fois au démarrage, dans une cible de rendu, puis converti en image (data URL).
 */
import * as THREE from 'three';
import { BlockId } from '../../core/types';
import { furnitureDef, type TextureAtlas } from '../../engine';
import { createBoxMaterials } from './shading';
import { furnitureRecipe } from './recipes';

/** Taille (px) des vignettes : 2× la case de palette (64 px CSS), comme les blocs. */
export const FURNITURE_ICON_SIZE = 128;

/** Direction de la caméra (vers le meuble) : 3/4 face, un peu plongeante. */
const VIEW_DIR = new THREE.Vector3(-0.75, -0.62, -1).normalize();

/**
 * Rend les vignettes des meubles `ids`. Renvoie une data URL par id (meubles inconnus ignorés).
 * Restaure la cible de rendu et la couleur de fond du renderer.
 */
export function renderFurnitureIcons(
  renderer: THREE.WebGLRenderer,
  atlas: TextureAtlas,
  ids: BlockId[],
  size = FURNITURE_ICON_SIZE,
): Map<BlockId, string> {
  const out = new Map<BlockId, string>();
  const mats = createBoxMaterials(atlas, true);
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true });
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 50);
  const pixels = new Uint8Array(size * size * 4);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const prevTarget = renderer.getRenderTarget();
  const prevClear = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  const prevAutoClear = renderer.autoClear;
  try {
    if (!ctx) return out;
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);
    for (const id of ids) {
      const f = furnitureDef(id);
      const recipe = furnitureRecipe(id, false, f?.kind === 'crop' ? 3 : 0); // culture : vignette mûre
      if (!f || !recipe) continue;
      const scene = new THREE.Scene();
      const meshes: THREE.InstancedMesh[] = [];
      const box = new THREE.Box3();
      for (let pass = 0; pass < 3; pass++) {
        const idx = recipe.boxes.map((b, i) => (b.pass === pass ? i : -1)).filter((i) => i >= 0);
        if (!idx.length) continue;
        const g = geo.clone();
        g.setAttribute('aTile', new THREE.InstancedBufferAttribute(new Float32Array(idx.map((i) => atlas.tileIndex(recipe.boxes[i].tile))), 1));
        const mesh = new THREE.InstancedMesh(g, mats.list[pass], idx.length);
        const c = new THREE.Color();
        idx.forEach((i, k) => {
          const b = recipe.boxes[i];
          // Battants fermés : simple décalage jusqu'au gond.
          const hinge = b.hinge >= 0 ? recipe.hinges[b.hinge].origin : new THREE.Vector3();
          mesh.setMatrixAt(k, new THREE.Matrix4().makeTranslation(hinge).multiply(recipe.locals[i]));
          mesh.setColorAt(k, c.set(b.tint).multiplyScalar(b.glow));
          box.expandByPoint(new THREE.Vector3(...b.min).add(hinge));
          box.expandByPoint(new THREE.Vector3(...b.max).add(hinge));
        });
        mesh.frustumCulled = false;
        mesh.renderOrder = pass;
        meshes.push(mesh);
        scene.add(mesh);
      }
      // Cadrage : on projette les 8 coins de la boîte dans le repère de la caméra.
      const center = box.getCenter(new THREE.Vector3());
      camera.position.copy(center).addScaledVector(VIEW_DIR, -10);
      camera.lookAt(center);
      camera.updateMatrixWorld();
      const inv = camera.matrixWorldInverse;
      let r = 0;
      for (let i = 0; i < 8; i++) {
        const p = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
          .applyMatrix4(inv);
        r = Math.max(r, Math.abs(p.x), Math.abs(p.y));
      }
      r *= 1.06; // petite marge
      camera.left = -r;
      camera.right = r;
      camera.top = r;
      camera.bottom = -r;
      camera.updateProjectionMatrix();

      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(rt, 0, 0, size, size, pixels);
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        const src = (size - 1 - y) * size * 4; // la cible est à l'envers (origine en bas)
        for (let x = 0; x < size * 4; x += 4) {
          const a = pixels[src + x + 3];
          const k = y * size * 4 + x;
          // Le verre est mélangé sur un fond transparent noir : on « dé-prémultiplie ».
          const inv255 = a > 0 && a < 255 ? 255 / a : 1;
          img.data[k] = Math.min(255, pixels[src + x] * inv255);
          img.data[k + 1] = Math.min(255, pixels[src + x + 1] * inv255);
          img.data[k + 2] = Math.min(255, pixels[src + x + 2] * inv255);
          img.data[k + 3] = a;
        }
      }
      ctx.putImageData(img, 0, 0);
      out.set(id, canvas.toDataURL());
      for (const mesh of meshes) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
    }
  } catch (err) {
    console.warn('[meubles] vignettes indisponibles', err);
  } finally {
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevClear, prevAlpha);
    renderer.autoClear = prevAutoClear;
    rt.dispose();
    geo.dispose();
    mats.dispose();
  }
  return out;
}
