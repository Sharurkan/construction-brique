/**
 * Miniatures des plans, rendues UNE fois avec le vrai moteur : chaque plan est posé dans un petit
 * monde (pastille d'herbe), rendu de 3/4 dans une cible hors écran, puis copié dans un canvas.
 * Tout (monde, maillages, meubles) est libéré aussitôt.
 */
import * as THREE from 'three';
import { BlockId } from '../../src/core/types';
import { WorldRenderer, World, type TextureAtlas } from '../../src/engine';
import { FurnitureRenderer } from '../../src/game/furniture/renderer';
import type { Blueprint } from './format';
import { stampBlueprint } from './stamp';

export const THUMB_SIZE = 128;

export function renderThumbnails(renderer: THREE.WebGLRenderer, atlas: TextureAtlas, plans: Blueprint[]): HTMLCanvasElement[] {
  const target = new THREE.WebGLRenderTarget(THUMB_SIZE, THUMB_SIZE);
  target.texture.colorSpace = THREE.SRGBColorSpace;
  const pixels = new Uint8Array(THUMB_SIZE * THUMB_SIZE * 4);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 300);
  const out: HTMLCanvasElement[] = [];
  const prevTarget = renderer.getRenderTarget();
  const prevClear = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  renderer.setClearColor(0x000000, 0);
  for (const bp of plans) {
    const world = new World(32, 32, 32);
    const ox = Math.floor((32 - bp.sx) / 2);
    const oz = Math.floor((32 - bp.sz) / 2);
    // Pastille d'herbe sous le plan (1 case de marge).
    for (let z = oz - 1; z <= oz + bp.sz; z++) for (let x = ox - 1; x <= ox + bp.sx; x++) {
      world.setBlockRaw(x, 0, z, BlockId.Dirt);
      world.setBlockRaw(x, 1, z, BlockId.Grass);
    }
    stampBlueprint(world, bp, { ox, oy: 1, oz, rot: 0, sx: bp.sx, sz: bp.sz, ok: true, adjusted: false }, 'flatten');
    const scene = new THREE.Scene();
    const wr = new WorldRenderer(world, scene, atlas);
    wr.rebuildAll();
    const fr = new FurnitureRenderer(world, scene, atlas);
    fr.update(0);
    // Vue de 3/4 avant-droite, cadrée sur la boîte.
    const c = new THREE.Vector3(ox + bp.sx / 2, 1 + bp.sy * 0.45, oz + bp.sz / 2);
    const r = Math.hypot(bp.sx, bp.sy, bp.sz) * 0.5 + 1;
    const dist = r / Math.sin(THREE.MathUtils.degToRad(15)) * 0.98;
    const dir = new THREE.Vector3(0.62, 0.55, 1).normalize();
    camera.position.copy(c).addScaledVector(dir, dist);
    camera.lookAt(c);
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, THUMB_SIZE, THUMB_SIZE, pixels);
    const cv = document.createElement('canvas');
    cv.width = cv.height = THUMB_SIZE;
    const ctx = cv.getContext('2d')!;
    const img = ctx.createImageData(THUMB_SIZE, THUMB_SIZE);
    // La cible est à l'envers (origine en bas).
    for (let y = 0; y < THUMB_SIZE; y++) {
      img.data.set(pixels.subarray((THUMB_SIZE - 1 - y) * THUMB_SIZE * 4, (THUMB_SIZE - y) * THUMB_SIZE * 4), y * THUMB_SIZE * 4);
    }
    ctx.putImageData(img, 0, 0);
    out.push(cv);
    fr.dispose();
    wr.dispose();
  }
  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevClear, prevAlpha);
  target.dispose();
  return out;
}
