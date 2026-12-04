/**
 * Carte du monde : petite carte en haut à gauche (autour de l'enfant, nord en haut, flèche =
 * regard) ; un appui l'ouvre en GRAND (tout le monde). Sur la grande carte, toucher un drapeau
 * ou la maison y emmène l'enfant ; le bouton maison aussi.
 *
 * Les couleurs (une par colonne) sont tenues à jour colonne par colonne (World.onChange) et
 * entièrement après un changement en bloc (chargement, nouveau monde, plan posé).
 */
import { FLAGS } from '../../engine/furniture';
import { BLOCKS } from '../../engine/blocks';
import type { World } from '../../engine/world';
import { MAP_OUTSIDE, columnColor, columnFlags, type MapFlag } from './colors';

export interface MapTarget {
  x: number;
  y: number;
  z: number;
}

export interface WorldMapOptions {
  world: World;
  /** Position (pieds) et regard de l'enfant. */
  player: () => { x: number; z: number; yaw: number };
  /** Maison (pieds), toujours définie (point d'apparition par défaut). */
  home: () => MapTarget;
  /** Aller à un drapeau / à la maison (grande carte). */
  onTeleport: (t: MapTarget, kind: 'home' | 'flag') => void;
  onOpen?: () => void;
  onClose?: () => void;
  /** Son d'appui. */
  onTap?: () => void;
}

/** Blocs visibles de part et d'autre de l'enfant sur la petite carte. */
const MINI_RADIUS = 24;
/** Petite carte redessinée au plus à cette fréquence (Hz). */
const MINI_HZ = 12;

const HOUSE_SVG =
  '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M6 24 L24 8 L42 24 L36 24 L36 40 L12 40 L12 24 Z" fill="#fff" stroke="#1d2433" stroke-width="3" stroke-linejoin="round"/><rect x="20" y="28" width="8" height="12" fill="#ff9a1f"/></svg>';
const CLOSE_SVG =
  '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M12 12 L36 36 M36 12 L12 36" stroke="#fff" stroke-width="7" stroke-linecap="round"/></svg>';

const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

export class WorldMap {
  readonly element: HTMLButtonElement;
  private readonly opts: WorldMapOptions;
  private readonly world: World;
  /** Une case par colonne (sizeX × sizeZ), RGBA. */
  private readonly base: HTMLCanvasElement;
  private readonly baseCtx: CanvasRenderingContext2D;
  private readonly pixels: ImageData;
  private baseDirty = true;
  private seenRevision = -1;
  /** Drapeaux par colonne (clé x + sizeX * z). */
  private readonly flags = new Map<number, MapFlag[]>();
  private readonly mini: HTMLCanvasElement;
  private readonly miniCtx: CanvasRenderingContext2D;
  private lastMini = -Infinity;
  private lastKey = '';
  private overlay: HTMLDivElement | null = null;
  private hidden = false;
  private readonly unsubscribe: () => void;

  constructor(parent: HTMLElement, opts: WorldMapOptions) {
    this.opts = opts;
    this.world = opts.world;
    const { sizeX, sizeZ } = this.world;
    this.base = document.createElement('canvas');
    this.base.width = sizeX;
    this.base.height = sizeZ;
    this.baseCtx = this.base.getContext('2d')!;
    this.pixels = this.baseCtx.createImageData(sizeX, sizeZ);

    this.element = document.createElement('button');
    this.element.type = 'button';
    this.element.className = 'cb-map-mini';
    this.element.setAttribute('aria-label', 'Carte');
    this.mini = document.createElement('canvas');
    this.element.appendChild(this.mini);
    this.miniCtx = this.mini.getContext('2d')!;
    this.element.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.element.addEventListener('click', (e) => {
      e.stopPropagation();
      this.opts.onTap?.();
      this.open();
    });
    parent.appendChild(this.element);

    this.unsubscribe = this.world.onChange((x, _y, z) => {
      if (this.world.bulkRevision !== this.seenRevision) return; // reconstruction complète à venir
      this.updateColumn(x, z);
    });
  }

  get isOpen(): boolean {
    return this.overlay !== null;
  }

  /** Masque la petite carte (écran d'accueil…). */
  setHidden(hidden: boolean): void {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    this.element.hidden = hidden;
    if (hidden) this.close();
  }

  /** À appeler chaque frame : met à jour la petite carte (à fréquence réduite). */
  update(now: number): void {
    if (this.world.bulkRevision !== this.seenRevision) this.rebuild();
    if (this.hidden) return;
    const p = this.opts.player();
    const key = `${p.x.toFixed(1)},${p.z.toFixed(1)},${p.yaw.toFixed(2)}`;
    if (now - this.lastMini < 1000 / MINI_HZ || (key === this.lastKey && !this.baseDirty)) return;
    this.lastMini = now;
    this.lastKey = key;
    this.flushBase();
    this.drawMini(p);
    if (this.overlay) this.drawBig();
  }

  dispose(): void {
    this.unsubscribe();
    this.close();
    this.element.remove();
  }

  // ---------- Données ----------

  private rebuild(): void {
    this.seenRevision = this.world.bulkRevision;
    this.flags.clear();
    const { sizeX, sizeZ } = this.world;
    for (let z = 0; z < sizeZ; z++) for (let x = 0; x < sizeX; x++) this.updateColumn(x, z);
  }

  private updateColumn(x: number, z: number): void {
    const { sizeX } = this.world;
    const c = columnColor(this.world, x, z);
    const i = (x + sizeX * z) * 4;
    const d = this.pixels.data;
    d[i] = (c >> 16) & 255;
    d[i + 1] = (c >> 8) & 255;
    d[i + 2] = c & 255;
    d[i + 3] = 255;
    const key = x + sizeX * z;
    const f = columnFlags(this.world, x, z);
    if (f.length) this.flags.set(key, f);
    else this.flags.delete(key);
    this.baseDirty = true;
  }

  private flushBase(): void {
    if (!this.baseDirty) return;
    this.baseDirty = false;
    this.baseCtx.putImageData(this.pixels, 0, 0);
  }

  // ---------- Dessin ----------

  private fit(canvas: HTMLCanvasElement): { w: number; h: number; dpr: number } {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    return { w, h, dpr };
  }

  private drawMini(p: { x: number; z: number; yaw: number }): void {
    const { w, h, dpr } = this.fit(this.mini);
    const ctx = this.miniCtx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = css(MAP_OUTSIDE);
    ctx.fillRect(0, 0, w, h);
    const s = w / (MINI_RADIUS * 2); // pixels par bloc
    const x0 = p.x - MINI_RADIUS;
    const z0 = p.z - MINI_RADIUS;
    ctx.drawImage(this.base, -x0 * s, -z0 * s, this.world.sizeX * s, this.world.sizeZ * s);
    const toScreen = (x: number, z: number): [number, number] => [(x - x0) * s, (z - z0) * s];
    this.drawMarkers(ctx, toScreen, 0.8, w, h);
    drawArrow(ctx, w / 2, h / 2, p.yaw, 9);
  }

  private bigLayout: { ox: number; oy: number; s: number } | null = null;

  private drawBig(): void {
    const canvas = this.overlay?.querySelector('canvas');
    if (!canvas) return;
    const { w, h, dpr } = this.fit(canvas);
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, w, h);
    const { sizeX, sizeZ } = this.world;
    const s = Math.min(w / sizeX, h / sizeZ);
    const ox = (w - sizeX * s) / 2;
    const oy = (h - sizeZ * s) / 2;
    this.bigLayout = { ox, oy, s };
    ctx.drawImage(this.base, ox, oy, sizeX * s, sizeZ * s);
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(ox, oy, sizeX * s, sizeZ * s);
    const toScreen = (x: number, z: number): [number, number] => [ox + x * s, oy + z * s];
    this.drawMarkers(ctx, toScreen, 1.4, w, h);
    const p = this.opts.player();
    const [px, pz] = toScreen(p.x, p.z);
    drawArrow(ctx, px, pz, p.yaw, 14);
  }

  private drawMarkers(
    ctx: CanvasRenderingContext2D,
    toScreen: (x: number, z: number) => [number, number],
    size: number,
    w: number,
    h: number,
  ): void {
    const home = this.opts.home();
    const [hx, hz] = toScreen(home.x, home.z);
    if (hx > -20 && hz > -20 && hx < w + 20 && hz < h + 20) drawHouse(ctx, hx, hz, 11 * size);
    for (const list of this.flags.values()) {
      for (const f of list) {
        const [fx, fz] = toScreen(f.x + 0.5, f.z + 0.5);
        if (fx < -20 || fz < -20 || fx > w + 20 || fz > h + 20) continue;
        drawFlag(ctx, fx, fz, 10 * size, css(BLOCKS[f.id].color));
      }
    }
  }

  // ---------- Grande carte ----------

  open(): void {
    if (this.overlay || this.hidden) return;
    const o = document.createElement('div');
    o.className = 'cb-map-big';
    o.innerHTML =
      '<canvas></canvas>' +
      '<div class="cb-map-buttons">' +
      '<button type="button" class="cb-btn cb-map-home" aria-label="Retour à la maison">' + HOUSE_SVG + '</button>' +
      '<button type="button" class="cb-btn cb-map-close" aria-label="Fermer la carte">' + CLOSE_SVG + '</button>' +
      '</div>';
    const stop = (e: Event): void => e.stopPropagation();
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'wheel']) o.addEventListener(t, stop);
    o.querySelector('.cb-map-close')!.addEventListener('click', () => {
      this.opts.onTap?.();
      this.close();
    });
    o.querySelector('.cb-map-home')!.addEventListener('click', () => this.go(this.opts.home(), 'home'));
    o.querySelector('canvas')!.addEventListener('click', (e) => this.pick(e as MouseEvent));
    document.body.appendChild(o);
    this.overlay = o;
    this.opts.onOpen?.();
    this.flushBase();
    this.drawBig();
  }

  close(): void {
    if (!this.overlay) return;
    this.overlay.remove();
    this.overlay = null;
    this.bigLayout = null;
    this.opts.onClose?.();
  }

  /** Toucher la grande carte : le drapeau ou la maison le plus proche du doigt (≤ 28 px). */
  private pick(e: MouseEvent): void {
    const L = this.bigLayout;
    const canvas = this.overlay?.querySelector('canvas');
    if (!L || !canvas) return;
    const r = canvas.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    let best: { t: MapTarget; kind: 'home' | 'flag' } | null = null;
    let bestD = 28 * 28;
    const consider = (t: MapTarget, kind: 'home' | 'flag', x: number, z: number): void => {
      const dx = L.ox + x * L.s - mx;
      const dz = L.oy + z * L.s - my;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = { t, kind };
      }
    };
    const home = this.opts.home();
    consider(home, 'home', home.x, home.z);
    for (const list of this.flags.values()) {
      // Le plus haut drapeau de la colonne (on arrive à son pied).
      const f = list[list.length - 1];
      consider({ x: f.x + 0.5, y: f.y, z: f.z + 0.5 }, 'flag', f.x + 0.5, f.z + 0.5);
    }
    const chosen = best as { t: MapTarget; kind: 'home' | 'flag' } | null;
    if (chosen) this.go(chosen.t, chosen.kind);
  }

  private go(t: MapTarget, kind: 'home' | 'flag'): void {
    this.close();
    this.opts.onTeleport(t, kind);
  }
}

/** Couleurs des drapeaux, dans l'ordre de la palette (pour les tests / la légende). */
export const FLAG_COLORS = FLAGS.map((id) => BLOCKS[id].color);

function drawArrow(ctx: CanvasRenderingContext2D, x: number, y: number, yaw: number, r: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-yaw); // yaw 0 = regard vers −Z = haut de la carte
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r * 0.75, r * 0.8);
  ctx.lineTo(0, r * 0.4);
  ctx.lineTo(-r * 0.75, r * 0.8);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#1d2433';
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}

function drawFlag(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#1d2433';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - s * 1.6);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x, y - s * 1.6);
  ctx.lineTo(x + s * 1.2, y - s * 1.25);
  ctx.lineTo(x, y - s * 0.9);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}

function drawHouse(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#1d2433';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - s, y - s * 0.1);
  ctx.lineTo(x, y - s);
  ctx.lineTo(x + s, y - s * 0.1);
  ctx.lineTo(x + s * 0.7, y - s * 0.1);
  ctx.lineTo(x + s * 0.7, y + s * 0.7);
  ctx.lineTo(x - s * 0.7, y + s * 0.7);
  ctx.lineTo(x - s * 0.7, y - s * 0.1);
  ctx.closePath();
  ctx.fillStyle = '#ff9a1f';
  ctx.stroke();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x - s * 0.22, y + s * 0.15, s * 0.44, s * 0.55);
  ctx.restore();
}
