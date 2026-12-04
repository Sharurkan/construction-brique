/**
 * Vignettes de l'onglet « Animaux » : mini-rendus 3D des modèles en pavés (une fois, au
 * démarrage), convertis en images ; tout est libéré aussitôt.
 */
import * as THREE from 'three';
import type { TextureAtlas } from '../../engine';
import { BoxBatch } from '../monsters/box-batch';
import { ANIMAL_BASE, ANIMAL_KINDS } from './kinds';
import { emitAnimal } from './models';

export function renderAnimalIcons(renderer: THREE.WebGLRenderer, atlas: TextureAtlas, size = 128): Map<number, string> {
  const out = new Map<number, string>();
  const batch = new BoxBatch(atlas, 64, false);
  const scene = new THREE.Scene();
  scene.add(batch.mesh);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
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
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);
    ANIMAL_KINDS.forEach((kind, i) => {
      if (!ctx) return;
      batch.begin();
      batch.rotY(0.7);
      emitAnimal(batch, kind, { walk: 0, speed: 0, graze: 0, blink: false });
      batch.end(0);
      const small = kind === 'chicken' || kind === 'cat';
      const mid = kind === 'dog';
      const big = kind === 'horse';
      const d = small ? 1.9 : mid ? 2.3 : big ? 5 : 3.6;
      const cy = small ? 0.38 : mid ? 0.45 : big ? 0.95 : 0.65;
      camera.position.set(d * 0.35, cy + d * 0.3, d);
      camera.lookAt(0, cy, 0);
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(rt, 0, 0, size, size, pixels);
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        const src = (size - 1 - y) * size * 4;
        img.data.set(pixels.subarray(src, src + size * 4), y * size * 4);
      }
      ctx.putImageData(img, 0, 0);
      out.set(ANIMAL_BASE + i, canvas.toDataURL('image/png'));
    });
  } catch (err) {
    console.warn('[animaux] vignettes indisponibles', err);
  } finally {
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevClear, prevAlpha);
    renderer.autoClear = prevAutoClear;
    rt.dispose();
    batch.mesh.geometry.dispose();
    batch.material.dispose();
    batch.mesh.dispose();
  }
  return out;
}
