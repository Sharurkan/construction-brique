/**
 * Aperçus du personnage : scène de l'aperçu qui tourne (socle d'herbe, siège ou lit selon la pose)
 * et mini-rendus hors écran (vignettes des tenues, portrait du bouton « tenue » de l'accueil).
 */
import * as THREE from 'three';
import type { TextureAtlas } from '../../engine';
import { BoxBatch } from '../monsters/box-batch';
import type { PoseId } from './icons';
import { dress, emitLookLying, emitLookSitting, emitLookStanding, type DressedLook, type Look, type OutfitId } from './look';

/** Pavés d'une scène d'aperçu (socle + lit + personnage le plus lourd) : large marge. */
export const PREVIEW_CAPACITY = 200;

const STILL = { walk: 0, speed: 0, cheer: 0 };

/** Socle (octogone d'herbe), siège ou lit selon la pose, puis le personnage. */
export function emitLookScene(b: BoxBatch, d: DressedLook, p: PoseId, t: number, cheer: number, walkPhase: number, socle = true): void {
  const R = 0.95;
  if (socle) for (const a of [0, Math.PI / 6, Math.PI / 3]) {
    b.push().rotY(a);
    b.box(-R, -0.32, -R, R, -0.06, R, 'dirt');
    b.box(-R, -0.06, -R, R, 0, R, 'grass_top');
    b.pop();
  }
  if (p === 'sit') {
    const seatH = 0.46;
    b.push().translate(0, 0, -0.1);
    b.box(-0.3, 0, -0.28, 0.3, seatH - 0.06, 0.26, 'planks');
    b.box(-0.32, seatH - 0.06, -0.3, 0.32, seatH, 0.28, 'wool_white', 0xff7ab8);
    b.translate(0, 0, -0.02);
    emitLookSitting(b, d, seatH, t);
    b.pop();
  } else if (p === 'lie') {
    const top = 0.36;
    b.push().translate(0, 0, -0.65);
    b.box(-0.42, 0, -0.42, 0.42, top - 0.1, 1.72, 'planks');
    b.box(-0.4, top - 0.1, -0.4, 0.4, top, 1.7, 'wool_white', 0xf6f4ee);
    b.box(-0.39, top, 0.45, 0.39, top + 0.05, 1.7, 'wool_white', 0x7fb6ea);
    b.box(-0.3, top, -0.38, 0.3, top + 0.07, -0.02, 'wool_white', 0xffffff);
    b.translate(0, top + 0.2, 0);
    emitLookLying(b, d, t);
    b.pop();
  } else {
    emitLookStanding(b, d, { walk: walkPhase, speed: p === 'walk' ? 1 : 0, cheer }, t);
  }
}

/**
 * Mini-rendus hors écran avec un renderer existant : cible de rendu + lecture des pixels → image
 * PNG (data URL). Garde l'état du renderer intact. dispose() libère tout (GPU compris).
 */
export class LookShots {
  private readonly batch: BoxBatch;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  private readonly rt: THREE.WebGLRenderTarget;
  private readonly pixels: Uint8Array;
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D | null;

  constructor(private readonly renderer: THREE.WebGLRenderer, atlas: TextureAtlas, private readonly size = 160) {
    this.batch = new BoxBatch(atlas, PREVIEW_CAPACITY, false);
    this.scene.add(this.batch.mesh);
    this.rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true });
    // Sortie en sRGB (comme un rendu à l'écran) : sinon les couleurs sortent trop sombres.
    this.rt.texture.colorSpace = THREE.SRGBColorSpace;
    this.pixels = new Uint8Array(size * size * 4);
    this.canvas.width = size;
    this.canvas.height = size;
    this.ctx = this.canvas.getContext('2d');
  }

  shot(draw: (b: BoxBatch) => void, pos: readonly [number, number, number], target: readonly [number, number, number]): string | undefined {
    const { renderer, size, ctx } = this;
    if (!ctx) return undefined;
    const b = this.batch;
    b.begin();
    draw(b);
    b.end(0.4);
    this.camera.position.set(pos[0], pos[1], pos[2]);
    this.camera.lookAt(target[0], target[1], target[2]);
    const prevTarget = renderer.getRenderTarget();
    const prevClear = renderer.getClearColor(new THREE.Color());
    const prevAlpha = renderer.getClearAlpha();
    const prevAutoClear = renderer.autoClear;
    try {
      renderer.autoClear = false;
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(this.rt);
      renderer.clear();
      renderer.render(this.scene, this.camera);
      renderer.readRenderTargetPixels(this.rt, 0, 0, size, size, this.pixels);
    } finally {
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(prevClear, prevAlpha);
      renderer.autoClear = prevAutoClear;
    }
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      const src = (size - 1 - y) * size * 4; // la cible est à l'envers (origine en bas)
      img.data.set(this.pixels.subarray(src, src + size * 4), y * size * 4);
    }
    ctx.putImageData(img, 0, 0);
    return this.canvas.toDataURL('image/png');
  }

  /** Vignette d'une tenue (en pied, de trois quarts). */
  outfit(look: Look, id: OutfitId): string | undefined {
    const d = dress({ ...look, outfit: id });
    return this.shot((b) => {
      b.rotY(0.45);
      emitLookStanding(b, d, STILL, 0.4);
    }, [0, 1.2, 3.9], [0, 1.02, 0]);
  }

  /** Portrait (tête et épaules) : plus lisible qu'en pied sur le bouton « tenue » de l'accueil. */
  portrait(look: Look): string | undefined {
    const d = dress(look);
    return this.shot((b) => {
      b.rotY(0.35);
      emitLookStanding(b, d, STILL, 0.4);
    }, [0, 1.5, 2.3], [0, 1.45, 0]);
  }

  dispose(): void {
    this.rt.dispose();
    this.batch.mesh.geometry.dispose();
    this.batch.material.dispose();
    this.batch.mesh.dispose();
  }
}

/** Portrait rendu une fois avec le renderer du jeu ; tout est libéré aussitôt. */
export function renderLookPortrait(renderer: THREE.WebGLRenderer, atlas: TextureAtlas, look: Look, size = 192): string | undefined {
  let shots: LookShots | null = null;
  try {
    shots = new LookShots(renderer, atlas, size);
    return shots.portrait(look);
  } catch (err) {
    console.warn('[tenue] portrait indisponible', err);
    return undefined;
  } finally {
    shots?.dispose();
  }
}
