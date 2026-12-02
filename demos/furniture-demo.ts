/**
 * Démo comparative des MEUBLES et des PORTES (rien n'est intégré au jeu).
 *
 * La pièce est construite avec le VRAI moteur (World + WorldRenderer + atlas Kenney réel), avec
 * le même éclairage que le jeu (aucune lumière : ombrage par face cuit), le même brouillard,
 * le même champ de vision (70°) et le vrai ciel en blocs. Deux styles de meubles basculables :
 *   A. « Blocs »  : pavés texturés avec les tuiles du jeu (demos/furniture/blocks-style.ts) ;
 *   B. « Kenney » : modèles glTF des packs Kenney CC0 (demos/furniture/kenney-style.ts).
 * Paramètres d'URL : ?style=b · ?view=child|door · ?open · ?pause · ?nonames
 */
import * as THREE from 'three';
import { WorldRenderer } from '../src/engine';
import { loadBlockTextures } from '../src/game/atlas';
import { createGameSky } from '../src/game/sky/sky';
import { buildBlocksStyle, type FurnitureStyle } from './furniture/blocks-style';
import { buildKenneyStyle } from './furniture/kenney-style';
import {
  FLOOR, KIND_LABEL, MAIN_DOOR, PLACEMENTS, ROOM, buildRoomWorld, placementBox, stepOpenables, type Kind, type Openable,
} from './furniture/layout';

// Valeurs reprises de src/game/game.ts et src/player/player.ts (non exportées).
const FOG_NEAR = 32;
const FOG_FAR = 90;
const CAMERA_FAR = 120;
const FOV = 70;
const EYE_HEIGHT = 1.6;
const SKY = 0x7ec8ff;

const params = new URLSearchParams(location.search);

// ---------- Three.js ----------
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
renderer.setClearColor(SKY);
renderer.autoClear = false;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(SKY, FOG_NEAR, FOG_FAR);
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, CAMERA_FAR);

function resize(): void {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  applyViewOffset();
}

/** Vue d'ensemble : la légende couvre le bas de l'écran, on remonte le centre de l'image. */
let offsetOn = false;
function applyViewOffset(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (offsetOn) camera.setViewOffset(w, h, 0, Math.round(h * 0.13), w, h);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------- Caméra : orbite lente / hauteur d'enfant / porte de près ----------
type View = 'overview' | 'child' | 'door';
const CENTER = new THREE.Vector3((ROOM.x0 + ROOM.x1 + 1) / 2, FLOOR, (ROOM.z0 + ROOM.z1 + 1) / 2);
const EYE_Y = FLOOR + EYE_HEIGHT;
const CHILD_POS = new THREE.Vector3(16.5, EYE_Y, 16.2);
const DOOR_POS = new THREE.Vector3(MAIN_DOOR.x + 0.5, EYE_Y, MAIN_DOOR.z - 3.1);

let view: View = (params.get('view') as View) || 'overview';
let autoRotate = !params.has('pause');
const look = { overview: { yaw: 0.5, pitch: 0.72 }, child: { yaw: 2.6, pitch: -0.12 }, door: { yaw: 0, pitch: -0.12 } };
const camPos = new THREE.Vector3();
const camTarget = new THREE.Vector3();
let camInit = false;

function desired(outPos: THREE.Vector3, outTarget: THREE.Vector3): void {
  const l = look[view];
  if (view === 'overview') {
    const r = 16.5;
    outTarget.copy(CENTER).setY(FLOOR + 0.5);
    outPos.set(
      CENTER.x + Math.sin(l.yaw) * Math.cos(l.pitch) * r,
      FLOOR + 0.5 + Math.sin(l.pitch) * r,
      CENTER.z + Math.cos(l.yaw) * Math.cos(l.pitch) * r,
    );
  } else {
    outPos.copy(view === 'child' ? CHILD_POS : DOOR_POS);
    // yaw = 0 → regarde +Z (vers la porte d'entrée).
    outTarget.set(
      outPos.x + Math.sin(l.yaw) * Math.cos(l.pitch),
      outPos.y + Math.sin(l.pitch),
      outPos.z + Math.cos(l.yaw) * Math.cos(l.pitch),
    );
  }
}

function updateCamera(dt: number): void {
  if (autoRotate && !dragging && view !== 'door') look[view].yaw += dt * (view === 'overview' ? 0.09 : 0.12);
  const p = new THREE.Vector3();
  const t = new THREE.Vector3();
  desired(p, t);
  if (!camInit) {
    camPos.copy(p);
    camTarget.copy(t);
    camInit = true;
  }
  const k = 1 - Math.exp(-dt * 7); // transition douce entre les vues
  camPos.lerp(p, k);
  camTarget.lerp(t, k);
  camera.position.copy(camPos);
  camera.lookAt(camTarget);
  if (offsetOn !== (view === 'overview')) {
    offsetOn = view === 'overview';
    applyViewOffset();
  }
}

// ---------- Glisser pour regarder, toucher pour ouvrir ----------
const canvas = renderer.domElement;
let dragging = false;
let downX = 0;
let downY = 0;
let lastX = 0;
let lastY = 0;
let moved = 0;
canvas.addEventListener('pointerdown', (e) => {
  dragging = true;
  downX = lastX = e.clientX;
  downY = lastY = e.clientY;
  moved = 0;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  moved = Math.max(moved, Math.hypot(e.clientX - downX, e.clientY - downY));
  const l = look[view];
  if (view === 'overview') {
    l.yaw -= dx * 0.006;
    l.pitch = Math.max(0.12, Math.min(1.35, l.pitch + dy * 0.005));
  } else {
    l.yaw -= dx * 0.005;
    l.pitch = Math.max(-1.0, Math.min(1.0, l.pitch - dy * 0.005));
  }
  lastX = e.clientX;
  lastY = e.clientY;
});
canvas.addEventListener('pointerup', (e) => {
  dragging = false;
  if (moved < 8) pick(e.clientX, e.clientY);
});
canvas.addEventListener('pointercancel', () => {
  dragging = false;
});

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function pick(x: number, y: number): void {
  if (!style) return;
  ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  let best: Openable | null = null;
  let bestD = Infinity;
  const hit = new THREE.Vector3();
  for (const o of style.openables) {
    if (raycaster.ray.intersectBox(o.box, hit)) {
      const d = hit.distanceTo(raycaster.ray.origin);
      if (d < bestD) {
        bestD = d;
        best = o;
      }
    }
  }
  if (best) best.target = best.target > 0.5 ? 0 : 1;
}

// ---------- Styles ----------
let style: FurnitureStyle | null = null;
let styleKey: 'a' | 'b' = params.get('style') === 'b' ? 'b' : 'a';
const styles: Partial<Record<'a' | 'b', FurnitureStyle>> = {};
let kenneyPromise: Promise<FurnitureStyle> | null = null;

function setStyle(key: 'a' | 'b'): void {
  const next = styles[key];
  if (!next) return;
  // Reprend l'état ouvert/fermé de l'autre style, case par case.
  if (style && style !== next) {
    for (const o of next.openables) {
      const prev = style.openables.find((p) => p.placement === o.placement);
      if (prev) {
        o.t = prev.t;
        o.target = prev.target;
        o.apply(o.t * o.t * (3 - 2 * o.t));
      }
    }
    scene.remove(style.group);
  }
  style = next;
  styleKey = key;
  scene.add(next.group);
  next.commit();
  for (const b of document.querySelectorAll<HTMLButtonElement>('.style')) b.classList.toggle('on', b.dataset.s === key);
  renderLegend();
  syncDoorsButton();
  const u = new URL(location.href);
  u.searchParams.set('style', key);
  history.replaceState(null, '', u);
}

// ---------- Boutons ----------
const doorsBtn = document.getElementById('doors') as HTMLButtonElement;
function doorsOpen(): boolean {
  return !!style && style.openables.some((o) => o.isDoor && o.target > 0.5);
}
function syncDoorsButton(): void {
  const open = doorsOpen();
  doorsBtn.textContent = open ? '🚪 Fermer les portes' : '🚪 Ouvrir les portes';
  doorsBtn.classList.toggle('open', open);
}
doorsBtn.addEventListener('click', () => {
  if (!style) return;
  const target = doorsOpen() ? 0 : 1;
  for (const o of style.openables) if (o.isDoor) o.target = target;
  syncDoorsButton();
});

const pauseBtn = document.getElementById('pause') as HTMLButtonElement;
function syncPause(): void {
  pauseBtn.textContent = autoRotate ? '⏸ Pause' : '▶ Tourner';
}
pauseBtn.addEventListener('click', () => {
  autoRotate = !autoRotate;
  syncPause();
});
syncPause();

function setView(v: View): void {
  view = v;
  for (const b of document.querySelectorAll<HTMLButtonElement>('.view')) b.classList.toggle('on', b.dataset.v === v);
}
for (const b of document.querySelectorAll<HTMLButtonElement>('.view')) b.addEventListener('click', () => setView(b.dataset.v as View));
setView(view);

let showNames = !params.has('nonames');
const namesBtn = document.getElementById('names') as HTMLButtonElement;
namesBtn.classList.toggle('on', showNames);
namesBtn.addEventListener('click', () => {
  showNames = !showNames;
  namesBtn.classList.toggle('on', showNames);
});

for (const b of document.querySelectorAll<HTMLButtonElement>('.style')) {
  b.addEventListener('click', async () => {
    const key = b.dataset.s as 'a' | 'b';
    if (key === 'b' && !styles.b && kenneyPromise) {
      b.disabled = true;
      await kenneyPromise.catch(() => null);
      b.disabled = false;
    }
    setStyle(key);
  });
}

// ---------- Étiquettes (noms au-dessus des meubles) ----------
const labelsEl = document.getElementById('labels')!;
const labels: { el: HTMLElement; p: THREE.Vector3; kind: Kind }[] = [];
const seenKinds = new Set<string>();
for (const p of PLACEMENTS) {
  if (p.kind === 'fence') continue;
  // Une étiquette par type (et par couleur) suffit.
  const key = p.kind + (p.kind === 'chair' ? '' : (p.color ?? ''));
  if (seenKinds.has(key)) continue;
  seenKinds.add(key);
  const box = placementBox(p);
  const c = box.getCenter(new THREE.Vector3());
  const top = p.kind === 'rug' ? FLOOR + 0.3 : p.kind === 'trapdoor' ? FLOOR + 0.4 : box.max.y + 0.15;
  const el = document.createElement('div');
  const isDoor = ['door', 'doorGlass', 'doubleDoor', 'trapdoor', 'gate'].includes(p.kind);
  el.className = 'lab' + (isDoor ? ' door' : '');
  const span = document.createElement('span');
  span.textContent = KIND_LABEL[p.kind];
  el.appendChild(span);
  labelsEl.appendChild(el);
  labels.push({ el, p: new THREE.Vector3(c.x, top, c.z), kind: p.kind });
}
const tmp = new THREE.Vector3();
function updateLabels(): void {
  const on = showNames && view === 'overview';
  for (const l of labels) {
    tmp.copy(l.p).project(camera);
    const behind = tmp.z > 1;
    const hidden = !on || behind || (l.kind === 'trapdoor' && styleKey === 'b');
    l.el.style.display = hidden ? 'none' : 'block';
    if (hidden) continue;
    const x = (tmp.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-tmp.y * 0.5 + 0.5) * window.innerHeight;
    l.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }
}

// ---------- Légende ----------
interface CardInfo { kind: Kind; a: string; b: string }
const CARDS: CardInfo[] = [
  { kind: 'bed', a: 'laine teintée + planches', b: 'bedSingle.glb (recoloré)' },
  { kind: 'wardrobe', a: 'planches + rondin, 2 battants', b: 'bookcaseClosedDoors.glb' },
  { kind: 'table', a: 'planches + rondins', b: 'tableRound.glb (étirée en hauteur)' },
  { kind: 'chair', a: 'planches + coussin laine', b: 'chairCushion.glb (recoloré)' },
  { kind: 'bookshelf', a: 'planches + livres en laine', b: 'bookcaseOpen.glb + books.glb' },
  { kind: 'sofa', a: 'laine teintée', b: 'loungeSofa.glb (recoloré)' },
  { kind: 'lamp', a: 'rondin + laine jaune', b: 'lampRoundFloor.glb' },
  { kind: 'chest', a: 'planches + trésor (or…)', b: 'chest.glb · Survival Kit' },
  { kind: 'plant', a: 'sable teinté + feuilles', b: 'pottedPlant.glb' },
  { kind: 'rug', a: 'laine (3 couleurs)', b: 'rugRectangle.glb' },
  { kind: 'door', a: 'planches + poignée or', b: 'doorway.glb' },
  { kind: 'doorGlass', a: 'planches peintes + verre', b: 'doorwayFront.glb' },
  { kind: 'doubleDoor', a: '2 battants peints', b: '2 × doorway.glb (miroir)' },
  { kind: 'trapdoor', a: 'planches, gond au sol', b: 'aucun modèle CC0 Kenney' },
  { kind: 'gate', a: 'planches + poteaux rondin', b: 'fence-gate.glb · Fantasy Town' },
  { kind: 'fence', a: 'rondins + planches', b: 'fence.glb · Fantasy Town' },
];

const legendEl = document.getElementById('legend')!;
const fmt = (n: number): string => Math.round(n).toLocaleString('fr-FR');

function renderLegend(): void {
  if (!style) return;
  const s = style.stats;
  const isA = styleKey === 'a';
  const head = isA
    ? `<b class="t">A · Blocs</b><span>Pavés texturés avec les tuiles <b>Kenney Voxel Pack (CC0)</b> déjà dans le jeu (atlas réel) — aucun fichier ajouté, formes construites en code.</span>`
    : `<b class="t">B · Kenney</b><span>Modèles 3D <b>CC0</b> : Kenney <b>Furniture Kit 2.0</b> (+ coffre <i>Survival Kit</i>, barrière <i>Fantasy Town Kit</i>) — 15 fichiers .glb + 2 textures, 242 Ko.</span>`;
  const cost = isA
    ? `${fmt(s.triangles)} tri · ${s.drawCalls} draw calls · ${s.pieces} pavés · 1 géométrie`
    : `${fmt(s.triangles)} tri · ${s.drawCalls} draw calls · ${s.pieces} modèles · ${s.uniqueGeometries} géométries uniques`;
  const cards = CARDS.map((c) => {
    const missing = !isA && c.kind === 'trapdoor';
    const v = s.perKind[c.kind];
    const costTxt = missing ? '—' : isA ? `${v ?? 0} pavés · ${(v ?? 0) * 12} tri` : `${fmt(v ?? 0)} tri`;
    return `<div class="card${missing ? ' missing' : ''}"><div class="n">${KIND_LABEL[c.kind]}</div>` +
      `<div class="src">${isA ? c.a : c.b}</div><span class="c">${costTxt}</span></div>`;
  }).join('');
  legendEl.innerHTML = `<div class="head">${head}<span class="cost" id="cost">${cost}</span></div><div class="grid">${cards}</div>`;
}

// ---------- Boucle ----------
const fpsEl = document.getElementById('fps')!;
let frames = 0;
let fpsT = 0;
let last = performance.now();
let sky: ReturnType<typeof createGameSky> = null;
let worldRenderer: WorldRenderer | null = null;

function loop(): void {
  requestAnimationFrame(loop);
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  updateCamera(dt);
  if (style && stepOpenables(style.openables, dt)) {
    style.commit();
    syncDoorsButton();
  }
  renderer.info.reset();
  renderer.info.autoReset = false;
  if (sky) {
    sky.update(dt);
    sky.render(renderer, camera);
  } else {
    renderer.clear();
  }
  renderer.render(scene, camera);
  updateLabels();
  frames++;
  fpsT += dt;
  if (fpsT >= 0.5) {
    const info = renderer.info.render;
    fpsEl.textContent = `${Math.round(frames / fpsT)} fps · image entière : ${info.calls} draw calls · ${fmt(info.triangles)} tri`;
    frames = 0;
    fpsT = 0;
  }
}

async function main(): Promise<void> {
  const { atlas, tiles } = await loadBlockTextures();
  const world = buildRoomWorld();
  worldRenderer = new WorldRenderer(world, scene, atlas);
  worldRenderer.rebuildAll();
  sky = params.has('nosky') ? null : createGameSky(tiles);

  styles.a = buildBlocksStyle(atlas);
  kenneyPromise = buildKenneyStyle().then((s) => {
    styles.b = s;
    return s;
  });
  kenneyPromise.catch((err) => console.error('[meubles] style B indisponible', err));
  if (styleKey === 'b') await kenneyPromise;
  setStyle(styleKey);
  if (params.has('open')) {
    for (const o of style!.openables) {
      o.target = 1;
    }
  }
  document.getElementById('loading')!.remove();
  loop();
  Object.assign(window, {
    scene, camera, renderer, styles, world, worldRenderer, CHILD_POS,
    getStyle: () => style,
    setStyle, setView,
    toggleAll: (v: number) => style?.openables.forEach((o) => (o.target = v)),
    setLook: (v: View, yaw: number, pitch: number) => { look[v].yaw = yaw; look[v].pitch = pitch; camInit = false; },
  });
}

main().catch((err) => {
  console.error(err);
  const l = document.getElementById('loading');
  if (l) l.textContent = 'Erreur de chargement';
});
