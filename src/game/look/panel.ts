/**
 * Panneau « tenue » (ouvert depuis l'écran d'accueil) : aperçu du personnage qui tourne (glisser
 * pour le tourner), poses debout / marche / assis / couché, dé « au hasard », grosses vignettes des
 * tenues, zones de couleur, cheveux, peau, moustache, lunettes. Grosse coche verte pour fermer.
 *
 * Créé À LA DEMANDE (module chargé au premier appui) et entièrement libéré à la fermeture : DOM,
 * boucle d'animation, renderer de l'aperçu (contexte WebGL rendu), pavés, cible de rendu des
 * vignettes. Rien ne reste en mémoire pendant la partie.
 */
import './panel.css';
import * as THREE from 'three';
import { NO_LOOK_ATTR } from '../../controls/input';
import type { TextureAtlas } from '../../engine';
import { BoxBatch } from '../monsters/box-batch';
import {
  CHECK_ICON, DICE_ICON, POSES, css, glassesIcon, hairIcon, poseIcon, skinIcon, stacheIcon, zoneIcon, type PoseId,
} from './icons';
import {
  GLASSES, HAIR_COLORS, OUTFITS, OUTFIT_BY_ID, PALETTE, SKIN_TONES, STACHES,
  dress, lookColors, type DressedLook, type GlassesId, type Look, type StacheId,
} from './look';
import { LookShots, PREVIEW_CAPACITY, emitLookScene } from './preview';

export interface LookPanelOptions {
  atlas: TextureAtlas;
  /** Choix actuel (copié : le panneau ne modifie jamais l'objet reçu). */
  look: Look;
  /** Appelé à chaque changement (le jeu le mémorise et met à jour le portrait). */
  onChange: (look: Look) => void;
  /** Appelé une fois, à la fermeture, avec le choix final. */
  onClose: (look: Look) => void;
  /** Petit son à chaque appui. */
  onTap?: () => void;
}

export interface LookPanelHandle {
  close(): void;
}

const STACHE_LABELS: Record<StacheId, string> = {
  none: 'Pas de moustache', small: 'Petite moustache', round: 'Grosse moustache ronde', handlebar: 'Moustache en guidon', gaulish: 'Moustache gauloise',
};
const GLASSES_LABELS: Record<GlassesId, string> = { none: 'Pas de lunettes', round: 'Lunettes rondes', sun: 'Lunettes de soleil' };
const POSE_LABELS: Record<PoseId, string> = { stand: 'Debout', walk: 'Marche', sit: 'Assis', lie: 'Couché' };

type Tab = 0 | 1 | 2 | 3 | 'hair' | 'skin' | 'stache' | 'glasses';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
}

export function openLookPanel(parent: HTMLElement, opts: LookPanelOptions): LookPanelHandle {
  const look: Look = { ...opts.look, colors: { ...opts.look.colors } };
  let dressed: DressedLook = dress(look);
  let tab: Tab = 0;
  let pose: PoseId = 'stand';

  // ---------- DOM ----------
  const root = el('div', 'cb-look');
  root.setAttribute(NO_LOOK_ATTR, '');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Tenue du personnage');
  const stage = el('div', 'cb-look-stage');
  const ok = el('button', 'cb-look-round cb-look-ok');
  ok.type = 'button';
  ok.setAttribute('aria-label', "C'est bon");
  ok.innerHTML = CHECK_ICON;
  const dice = el('button', 'cb-look-round cb-look-dice');
  dice.type = 'button';
  dice.setAttribute('aria-label', 'Au hasard');
  dice.innerHTML = DICE_ICON;
  const poses = el('div', 'cb-look-poses');
  poses.setAttribute('role', 'radiogroup');
  poses.setAttribute('aria-label', 'Pose');
  stage.append(ok, dice, poses);
  const panel = el('div', 'cb-look-panel');
  const outfits = el('div', 'cb-look-row');
  outfits.setAttribute('role', 'radiogroup');
  outfits.setAttribute('aria-label', 'Tenue');
  const tabs = el('div', 'cb-look-row');
  tabs.setAttribute('role', 'radiogroup');
  tabs.setAttribute('aria-label', 'Que changer');
  const options = el('div', 'cb-look-row cb-look-opts');
  options.setAttribute('role', 'radiogroup');
  panel.append(outfits, el('div', 'cb-look-sep'), tabs, options);
  root.append(stage, panel);
  root.addEventListener('pointerdown', (e) => e.stopPropagation());
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  parent.appendChild(root);

  // ---------- Aperçu 3D (renderer propre au panneau, libéré à la fermeture) ----------
  // Texture de l'atlas CLONÉE (même image) : ce renderer la libère sans toucher à celle du jeu.
  const texture = (opts.atlas.texture as THREE.Texture).clone();
  const atlas: TextureAtlas = { ...opts.atlas, texture };
  let renderer: THREE.WebGLRenderer | null = null;
  let batch: BoxBatch | null = null;
  let shots: LookShots | null = null;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    stage.prepend(renderer.domElement);
    batch = new BoxBatch(atlas, PREVIEW_CAPACITY, false);
    scene.add(batch.mesh);
    shots = new LookShots(renderer, atlas, 160);
  } catch (err) {
    // Pas d'aperçu (WebGL refusé) : le panneau marche quand même, avec des icônes.
    console.warn('[tenue] aperçu indisponible', err);
  }

  const resize = (): void => {
    if (!renderer) return;
    const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(stage);

  let spin = -0.5;
  let dragging = false;
  let lastX = 0;
  let lastDrag = -10;
  let cheerT = 0;
  let walkPhase = 0;
  const canvas = renderer?.domElement;
  if (canvas) {
    canvas.addEventListener('pointerdown', (e) => {
      dragging = true;
      lastX = e.clientX;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      spin += (e.clientX - lastX) * 0.012;
      lastX = e.clientX;
      lastDrag = performance.now() / 1000;
    });
    const endDrag = (): void => {
      dragging = false;
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
  }

  let raf = 0;
  let lastT = 0;
  const frame = (now: number): void => {
    raf = requestAnimationFrame(frame);
    if (!renderer || !batch) return;
    const t = now / 1000;
    const dt = lastT ? Math.min(0.05, t - lastT) : 0.016;
    lastT = t;
    if (!dragging && t - lastDrag > 2) spin += dt * 0.45;
    if (pose === 'walk') walkPhase += dt * 7;
    cheerT = Math.max(0, cheerT - dt);
    // Petit « youpi » (bras en l'air) quand on vient de choisir quelque chose.
    const cheer = cheerT > 0 && (pose === 'stand' || pose === 'walk') ? Math.sin((cheerT / 0.7) * Math.PI) : 0;
    batch.begin();
    batch.push().rotY(spin);
    emitLookScene(batch, dressed, pose, t, cheer, walkPhase);
    batch.pop();
    batch.end(t);
    // Caméra : un peu plus haute et plus loin pour le lit ; recule si l'aperçu est étroit.
    const lie = pose === 'lie';
    const ty = lie ? 0.55 : pose === 'sit' ? 0.85 : 1.0;
    const d = (lie ? 5.6 : 4.9) * Math.max(1, 0.95 / camera.aspect);
    camera.position.set(0, ty + d * (lie ? 0.42 : 0.2), d);
    camera.lookAt(0, ty, 0);
    renderer.render(scene, camera);
  };

  // ---------- Interface ----------
  const tap = (): void => opts.onTap?.();

  function pick(cls: string, checked: boolean, label: string, html: string, onClick: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `cb-look-pick ${cls}`;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(checked));
    b.setAttribute('aria-label', label);
    b.innerHTML = html;
    b.addEventListener('click', () => {
      tap();
      onClick();
    });
    return b;
  }

  function changed(cheer = true): void {
    dressed = dress(look);
    if (cheer) cheerT = 0.7;
    opts.onChange({ ...look, colors: { ...look.colors } });
    renderAll();
  }

  function renderOutfits(): void {
    outfits.replaceChildren(
      ...OUTFITS.map((o) => {
        const url = shots?.outfit(look, o.id);
        const html = url ? `<img alt="" draggable="false" src="${url}" />` : zoneIcon('shirt', lookColors(look, o.id)[1]);
        return pick('cb-look-outfit', o.id === look.outfit, o.name, html, () => {
          look.outfit = o.id;
          changed();
        });
      }),
    );
  }

  function renderTabs(): void {
    const o = OUTFIT_BY_ID[look.outfit];
    const colors = lookColors(look);
    const items: [Tab, string, string][] = o.zones.map((z, i) => [i as Tab, z.label, zoneIcon(z.icon, colors[i])]);
    items.push(['hair', 'Cheveux', hairIcon(look.hair, look.skin)]);
    items.push(['skin', 'Peau', skinIcon(look.skin)]);
    items.push(['stache', 'Moustache', stacheIcon(look.stache === 'none' ? 'handlebar' : look.stache, look.hair, look.skin)]);
    items.push(['glasses', 'Lunettes', glassesIcon(look.glasses === 'none' ? 'round' : look.glasses, look.hair, look.skin)]);
    tabs.replaceChildren(
      ...items.map(([id, label, html]) =>
        pick('cb-look-tab', id === tab, label, html, () => {
          tab = id;
          renderAll();
        }),
      ),
    );
  }

  function dot(hex: number, checked: boolean, label: string, onClick: () => void): HTMLButtonElement {
    const b = pick('cb-look-dot', checked, label, '', onClick);
    b.style.setProperty('--c', css(hex));
    return b;
  }

  function renderOpts(): void {
    let items: HTMLButtonElement[];
    if (typeof tab === 'number') {
      const zone = tab;
      const colors = lookColors(look);
      options.setAttribute('aria-label', OUTFIT_BY_ID[look.outfit].zones[zone].label);
      items = PALETTE.map((s) =>
        dot(s.hex, colors[zone] === s.hex, s.name, () => {
          const c = lookColors(look);
          c[zone] = s.hex;
          look.colors[look.outfit] = c;
          changed();
        }),
      );
    } else if (tab === 'hair') {
      options.setAttribute('aria-label', 'Cheveux');
      items = HAIR_COLORS.map((s) => pick('cb-look-face', look.hair === s.hex, s.name, hairIcon(s.hex, look.skin), () => {
        look.hair = s.hex;
        changed();
      }));
    } else if (tab === 'skin') {
      options.setAttribute('aria-label', 'Peau');
      items = SKIN_TONES.map((s) => pick('cb-look-face', look.skin === s.hex, s.name, skinIcon(s.hex), () => {
        look.skin = s.hex;
        changed();
      }));
    } else if (tab === 'stache') {
      options.setAttribute('aria-label', 'Moustache');
      items = STACHES.map((s) => pick('cb-look-face', look.stache === s, STACHE_LABELS[s], stacheIcon(s, look.hair, look.skin), () => {
        look.stache = s;
        changed();
      }));
    } else {
      options.setAttribute('aria-label', 'Lunettes');
      items = GLASSES.map((g) => pick('cb-look-face', look.glasses === g, GLASSES_LABELS[g], glassesIcon(g, look.hair, look.skin), () => {
        look.glasses = g;
        changed();
      }));
    }
    options.replaceChildren(...items);
  }

  function renderPoses(): void {
    poses.replaceChildren(
      ...POSES.map((p) => {
        const b = el('button', 'cb-look-round');
        b.type = 'button';
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(p === pose));
        b.setAttribute('aria-label', POSE_LABELS[p]);
        b.innerHTML = poseIcon(p);
        b.addEventListener('click', () => {
          tap();
          pose = p;
          renderPoses();
        });
        return b;
      }),
    );
  }

  function renderAll(): void {
    renderOutfits();
    renderTabs();
    renderOpts();
  }

  const rand = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
  dice.addEventListener('click', () => {
    tap();
    const o = rand(OUTFITS.filter((x) => x.id !== 'classic' && x.id !== look.outfit));
    look.outfit = o.id;
    // Couleurs au hasard, mais toutes différentes (sinon la tenue devient un aplat).
    const pal = [...PALETTE].sort(() => Math.random() - 0.5);
    look.colors[o.id] = o.zones.map((_, i) => pal[i].hex);
    look.hair = rand(HAIR_COLORS).hex;
    look.stache = Math.random() < 0.5 ? 'none' : rand(STACHES);
    look.glasses = Math.random() < 0.6 ? 'none' : rand(GLASSES);
    if (typeof tab === 'number') tab = 0;
    changed();
  });

  // ---------- Fermeture : tout est libéré ----------
  let closed = false;
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') close();
  };
  function close(): void {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(raf);
    observer.disconnect();
    window.removeEventListener('keydown', onKey);
    root.remove();
    shots?.dispose();
    if (batch) {
      batch.mesh.geometry.dispose();
      batch.material.dispose();
      batch.mesh.dispose();
    }
    texture.dispose();
    if (renderer) {
      renderer.dispose();
      renderer.forceContextLoss();
    }
    shots = null;
    batch = null;
    renderer = null;
    opts.onClose({ ...look, colors: { ...look.colors } });
  }
  ok.addEventListener('click', () => {
    tap();
    close();
  });
  window.addEventListener('keydown', onKey);

  renderPoses();
  renderAll();
  resize();
  raf = requestAnimationFrame(frame);
  ok.focus({ preventScroll: true });
  return { close };
}
