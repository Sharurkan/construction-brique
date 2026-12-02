/**
 * Vignettes des deux boutons de mode de l'écran d'accueil : mini-rendus 3D des modèles en pavés
 * de la démo (fleur = mode calme, Gloup = mode monstres), avec l'atlas réel. Rendu UNE fois au
 * démarrage dans une cible hors écran puis converti en image ; tout est libéré aussitôt (rien ne
 * reste en mémoire GPU, en mode calme comme en mode monstres).
 */
import * as THREE from 'three';
import type { TextureAtlas } from '../../engine';
import { BoxBatch } from './box-batch';
import { emitFlower, emitMonster, makePose } from './models';

export const MODE_ICON_SIZE = 192;

export function renderModeIcons(
  renderer: THREE.WebGLRenderer,
  atlas: TextureAtlas,
  size = MODE_ICON_SIZE,
): { calm?: string; monsters?: string } {
  const out: { calm?: string; monsters?: string } = {};
  const batch = new BoxBatch(atlas, 128, false);
  const scene = new THREE.Scene();
  scene.add(batch.mesh);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true });
  // Sortie en sRGB (comme un rendu à l'écran) : sinon les couleurs sortent trop sombres.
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
  const shot = (draw: () => void, pos: [number, number, number], target: [number, number, number]): string | undefined => {
    if (!ctx) return undefined;
    batch.begin();
    draw();
    batch.end(0.4);
    camera.position.set(...pos);
    camera.lookAt(...target);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(rt, 0, 0, size, size, pixels);
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      const src = (size - 1 - y) * size * 4; // la cible est à l'envers (origine en bas)
      img.data.set(pixels.subarray(src, src + size * 4), y * size * 4);
    }
    ctx.putImageData(img, 0, 0);
    return canvas.toDataURL('image/png');
  };
  try {
    renderer.autoClear = false;
    renderer.setClearColor(0x000000, 0);
    // Cadrages des icônes proposées dans la démo (demos/monsters.html), fleur un peu plus près.
    out.calm = shot(() => {
      batch.rotY(-0.3);
      emitFlower(batch);
    }, [0, 0.8, 2.75], [0, 0.66, 0]);
    const pose = makePose(0);
    pose.lookX = 0;
    pose.lookY = 0.3;
    out.monsters = shot(() => {
      batch.rotY(-0.35);
      emitMonster(batch, 'A', pose);
    }, [0.2, 0.75, 2.6], [0, 0.36, 0]);
  } catch (err) {
    console.warn('[mode] vignettes indisponibles', err);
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
