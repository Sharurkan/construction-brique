/**
 * Démo des PLANS : bâtiments tout faits, vides à l'intérieur, en vrais blocs et vraies portes du
 * jeu, rendus avec le VRAI moteur (World + WorldRenderer + FurnitureRenderer + atlas Kenney réel
 * + ciel en blocs). Rien n'est intégré au jeu (src/ n'est pas modifié).
 *
 * Vues : « Tous » (terrain d'exposition), « Modèle » (orbite autour d'un plan, coupe par étage),
 * « Entrer » (première personne, vraie physique du joueur), « Poser » (maquette de l'onglet Plans :
 * fantôme, tourner, poser, annuler, dans un vrai monde généré).
 * Paramètres d'URL : ?view=all|model|fp|pose · &plan=<id> · &cut=<n> (1 = plus haut) · &pause · &nosky
 *   · &ghost=<id> (vue pose : plan déjà choisi) · &rot=<0-3>
 */
import * as THREE from 'three';
import { BlockId } from '../src/core/types';
import {
  FURNITURE_PALETTE, PALETTE, World, WorldRenderer, findSpawn, generateWorld, leftNeighbor, rightNeighbor, rotFromYaw,
  stateOpen, stateRot, stateVariant, type FurnitureRef, type Rot, type TextureAtlas,
} from '../src/engine';
import { loadBlockTextures } from '../src/game/atlas';
import { renderBlockIcon } from '../src/game/blockIcons';
import { createGameSky } from '../src/game/sky/sky';
import { FurnitureRenderer } from '../src/game/furniture/renderer';
import { renderFurnitureIcons } from '../src/game/furniture/icons';
import { InputManager } from '../src/controls/input';
import { Player } from '../src/player/player';
import { blockCount, encodeBlueprint, type Blueprint } from '../src/game/blueprints/format';
import { Ghost } from '../src/game/blueprints/ghost';
import { BLUEPRINTS } from '../src/game/blueprints/models';
import { buildModelWorld, buildShowcase, setCut, type Showcase } from './blueprints/showcase';
import { fitPlacement, stampBlueprint, undoStamp, type Placement, type StampMode, type UndoRecord } from '../src/game/blueprints/stamp';
import { renderThumbnails } from '../src/game/blueprints/thumbs';
import { validateBlueprint } from '../src/game/blueprints/validate';

const SKY = 0x7ec8ff;
const FOV = 70;
const UNDO_SECONDS = 8;
const params = new URLSearchParams(location.search);

// ---------- Three.js ----------
const stage = document.getElementById('stage')!;
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
renderer.setClearColor(SKY);
renderer.autoClear = false;
stage.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 420);
function resize(): void {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------- État ----------
type View = 'all' | 'model' | 'fp' | 'pose';
let view: View = 'model';
let sel = 0;
/** Index dans bp.cutLevels (du plus haut au plus bas : 0 = toit enlevé) ou null. */
let cut: number | null = null;
let autoRotate = !params.has('pause');

let atlas: TextureAtlas;
let show: Showcase;
let showWR: WorldRenderer;
let showFR: FurnitureRenderer;
/** Monde d'un seul modèle (vues Modèle et Entrer). */
let model: { world: World; placement: Placement; wr: WorldRenderer; fr: FurnitureRenderer } | null = null;
let poseWorld: World | null = null;
let poseWR: WorldRenderer | null = null;
let poseFR: FurnitureRenderer | null = null;
let sky: ReturnType<typeof createGameSky> = null;
let thumbs: string[] = [];
const ghost = new Ghost(scene);
ghost.visible = false;
const player = new Player();
let input: InputManager | null = null;

const activeWorld = (): World => (view === 'pose' && poseWorld ? poseWorld : view === 'all' || !model ? show.world : model.world);

/** (Re)construit le monde du modèle choisi ; l'ancien est libéré. */
function buildModel(): void {
  if (model) {
    model.fr.dispose();
    model.wr.dispose();
  }
  const bp = BLUEPRINTS[sel];
  const m = buildModelWorld(bp);
  const wr = new WorldRenderer(m.world, scene, atlas);
  wr.rebuildAll();
  model = { ...m, wr, fr: new FurnitureRenderer(m.world, scene, atlas) };
  syncWorldVisibility();
}

function syncWorldVisibility(): void {
  showWR.group.visible = showFR.group.visible = view === 'all';
  if (model) model.wr.group.visible = model.fr.group.visible = view === 'model' || view === 'fp';
  if (poseWR && poseFR) poseWR.group.visible = poseFR.group.visible = view === 'pose';
}

// ---------- Caméra orbite ----------
const orbit = { yaw: 0.6, pitch: 0.5, radius: 30 };
const orbitTarget = new THREE.Vector3();
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
let camSnap = true;

function defaultOrbit(): void {
  if (view === 'all') {
    orbitTarget.set(show.world.sizeX / 2, 10, show.world.sizeZ / 2);
    orbit.radius = Math.max(show.world.sizeX, show.world.sizeZ) * 0.95;
    orbit.pitch = 0.62;
    orbit.yaw = 0.35;
  } else {
    const bp = BLUEPRINTS[sel];
    const p = model!.placement;
    orbitTarget.set(p.ox + bp.sx / 2, p.oy + Math.min(bp.sy * 0.4, 7), p.oz + bp.sz / 2);
    orbit.radius = Math.max(bp.sx, bp.sz, bp.sy) * 1.15 + 6;
    orbit.pitch = cut !== null ? 0.95 : 0.42;
  }
}

function updateOrbitCamera(dt: number): void {
  if (autoRotate && !dragging) orbit.yaw += dt * (view === 'all' ? 0.05 : 0.14);
  const p = new THREE.Vector3(
    orbitTarget.x + Math.sin(orbit.yaw) * Math.cos(orbit.pitch) * orbit.radius,
    orbitTarget.y + Math.sin(orbit.pitch) * orbit.radius,
    orbitTarget.z + Math.cos(orbit.yaw) * Math.cos(orbit.pitch) * orbit.radius,
  );
  if (camSnap) {
    camPos.copy(p);
    camLook.copy(orbitTarget);
    camSnap = false;
  }
  const k = 1 - Math.exp(-dt * 6);
  camPos.lerp(p, k);
  camLook.lerp(orbitTarget, k);
  camera.position.copy(camPos);
  camera.lookAt(camLook);
}

// Glisser : tourner ; molette / pincer : zoom ; toucher un bâtiment (vue Tous) : le choisir.
const canvas = renderer.domElement;
let dragging = false;
const pointers = new Map<number, { x: number; y: number }>();
let downAt = { x: 0, y: 0 };
let moved = 0;
let pinch = 0;
canvas.addEventListener('pointerdown', (e) => {
  if (view === 'fp' || view === 'pose') return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  canvas.setPointerCapture(e.pointerId);
  dragging = true;
  downAt = { x: e.clientX, y: e.clientY };
  moved = 0;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinch = Math.hypot(a.x - b.x, a.y - b.y);
  }
});
canvas.addEventListener('pointermove', (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev || view === 'fp' || view === 'pose') return;
  const cur = { x: e.clientX, y: e.clientY };
  pointers.set(e.pointerId, cur);
  moved = Math.max(moved, Math.hypot(cur.x - downAt.x, cur.y - downAt.y));
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch > 0) orbit.radius = THREE.MathUtils.clamp(orbit.radius * (pinch / d), 8, 220);
    pinch = d;
    return;
  }
  orbit.yaw -= (cur.x - prev.x) * 0.006;
  orbit.pitch = THREE.MathUtils.clamp(orbit.pitch + (cur.y - prev.y) * 0.005, 0.05, 1.45);
});
const endPointer = (e: PointerEvent): void => {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (pointers.size === 0) {
    dragging = false;
    if (moved < 8 && e.type === 'pointerup') pickModel(e.clientX, e.clientY);
  }
  pinch = 0;
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (e) => {
  if (view === 'fp' || view === 'pose') return;
  e.preventDefault();
  orbit.radius = THREE.MathUtils.clamp(orbit.radius * Math.pow(1.1, Math.sign(e.deltaY)), 8, 220);
}, { passive: false });

const raycaster = new THREE.Raycaster();
function pickModel(x: number, y: number): void {
  if (view !== 'all') return;
  raycaster.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camera);
  let best = -1;
  let bestD = Infinity;
  const hit = new THREE.Vector3();
  BLUEPRINTS.forEach((bp, i) => {
    const p = show.placements[i];
    const box = new THREE.Box3(new THREE.Vector3(p.ox, p.oy, p.oz), new THREE.Vector3(p.ox + p.sx, p.oy + bp.sy, p.oz + p.sz));
    if (raycaster.ray.intersectBox(box, hit)) {
      const d = hit.distanceTo(raycaster.ray.origin);
      if (d < bestD) [best, bestD] = [i, d];
    }
  });
  if (best >= 0) {
    select(best);
    setView('model');
  }
}

// ---------- Portes (première personne) ----------
const isDoor = (r: FurnitureRef): boolean => r.def.kind === 'door' || r.def.kind === 'doorGlass';
function doorPartner(w: World, ref: FurnitureRef): FurnitureRef | null {
  if (!isDoor(ref)) return null;
  const rot = stateRot(ref.state);
  const right = stateVariant(ref.state);
  const [nx, nz] = right ? leftNeighbor(ref.x, ref.z, rot) : rightNeighbor(ref.x, ref.z, rot);
  const p = w.furnitureAt(nx, ref.y, nz);
  if (!p || !isDoor(p) || p.y !== ref.y || stateRot(p.state) !== rot || stateVariant(p.state) === right) return null;
  return p;
}
function toggleAimedDoor(): void {
  const w = activeWorld();
  const ray = player.getLookRay();
  const hit = w.raycast(ray.origin, ray.dir, 6);
  if (!hit) return;
  const ref = w.furnitureAt(...hit.block);
  if (!ref || !ref.def.openable) return;
  const open = !stateOpen(ref.state);
  w.setFurnitureOpen(ref.x, ref.y, ref.z, open);
  const partner = doorPartner(w, ref);
  if (partner) w.setFurnitureOpen(partner.x, partner.y, partner.z, open);
}

// ---------- Contrôles première personne ----------
function startInput(): void {
  if (input) return;
  input = new InputManager(stage, {
    onPrimary: toggleAimedDoor,
    onSecondary: () => (view === 'pose' && pose.plan !== null ? putPlan() : toggleAimedDoor()),
    onStrike: toggleAimedDoor,
  });
}
function stopInput(): void {
  input?.dispose();
  input = null;
}
function enterWorld(w: World, at: { x: number; y: number; z: number }, yaw: number): void {
  player.setBounds({ minX: 0, maxX: w.sizeX, minZ: 0, maxZ: w.sizeZ });
  player.setVerticalBounds({ maxY: w.sizeY + 4 });
  player.setSpawn(at);
  player.teleport(at);
  player.state.yaw = yaw;
  player.state.pitch = -0.08;
}

// ---------- Maquette de pose ----------
const pose = {
  plan: null as number | null,
  userRot: 0,
  mode: 'flatten' as StampMode,
  undo: null as { rec: UndoRecord; until: number } | null,
  tab: 'plans' as 'blocks' | 'furniture' | 'plans',
  current: null as Placement | null,
  valid: false,
  /** Démo seulement : caméra relevée derrière l'enfant pour bien voir le fantôme. */
  overhead: params.has('overhead'),
};
const poseMsg = document.getElementById('posemsg')!;

function ensurePoseWorld(): void {
  if (poseWorld) return;
  poseWorld = new World();
  generateWorld(poseWorld, 20261204);
  poseWR = new WorldRenderer(poseWorld, scene, atlas);
  poseFR = new FurnitureRenderer(poseWorld, scene, atlas);
  poseWR.rebuildAll();
  enterWorld(poseWorld, findSpawn(poseWorld), 0);
  player.state.pitch = -0.3;
}

function overlapsPlayer(bp: Blueprint, p: Placement): boolean {
  const s = player.state.position;
  return s.x + 0.3 > p.ox && s.x - 0.3 < p.ox + p.sx && s.z + 0.3 > p.oz && s.z - 0.3 < p.oz + p.sz && s.y + 1.7 > p.oy && s.y < p.oy + bp.sy;
}

function updateGhost(): void {
  if (view !== 'pose' || pose.plan === null || !poseWorld) {
    ghost.visible = false;
    return;
  }
  const bp = BLUEPRINTS[pose.plan];
  const yaw = player.state.yaw;
  const rot = ((rotFromYaw(yaw) + pose.userRot) & 3) as Rot;
  const depth = pose.userRot & 1 ? bp.sx : bp.sz;
  const pos = player.state.position;
  const dist = depth / 2 + 3 + Math.max(bp.sx, bp.sz) * 0.25;
  const p = fitPlacement(poseWorld, bp, rot, pos.x - Math.sin(yaw) * dist, pos.z - Math.cos(yaw) * dist);
  const onKid = p.ok && overlapsPlayer(bp, p);
  pose.current = p;
  pose.valid = p.ok && !onKid;
  ghost.setPlan(bp, rot);
  ghost.place(p.ox, p.oy, p.oz, pose.valid);
  ghost.visible = true;
  poseMsg.textContent = !p.ok ? `✋ ${p.reason}` : onKid ? '✋ Trop près de toi : recule un peu' : p.adjusted ? '↔ Décalé pour rester dans le monde' : '✔ On peut poser ici';
  poseMsg.style.color = pose.valid ? '#2f9e44' : '#d9480f';
}

function putPlan(): void {
  if (pose.plan === null || !pose.current || !pose.valid || !poseWorld) return;
  const rec = stampBlueprint(poseWorld, BLUEPRINTS[pose.plan], pose.current, pose.mode);
  if (!rec) return;
  pose.undo = { rec, until: performance.now() + UNDO_SECONDS * 1000 };
  selectPosePlan(null);
}

function undoLast(): void {
  if (!pose.undo || !poseWorld) return;
  undoStamp(poseWorld, pose.undo.rec);
  pose.undo = null;
  syncPoseUi();
}

function selectPosePlan(i: number | null): void {
  pose.plan = pose.plan === i ? null : i;
  pose.userRot = 0;
  syncPoseUi();
}

const itemsEl = document.getElementById('items')!;
let blockIcons: string[] = [];
let furnIcons: string[] = [];
function renderPalette(): void {
  itemsEl.innerHTML = '';
  if (pose.tab === 'plans') {
    BLUEPRINTS.forEach((bp, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'item' + (pose.plan === i ? ' on' : '');
      b.title = bp.name;
      b.innerHTML = `<img alt="" src="${thumbs[i]}">`;
      b.addEventListener('click', () => selectPosePlan(i));
      itemsEl.appendChild(b);
    });
  } else {
    // Onglets existants (maquette) : simples vignettes, non actives ici.
    for (const src of pose.tab === 'blocks' ? blockIcons : furnIcons) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'item mute';
      b.innerHTML = `<img alt="" src="${src}">`;
      itemsEl.appendChild(b);
    }
  }
  for (const t of document.querySelectorAll<HTMLButtonElement>('.tab')) t.classList.toggle('on', t.dataset.tab === pose.tab);
}

function syncPoseUi(): void {
  renderPalette();
  document.getElementById('ghostbtns')!.classList.toggle('hidden', pose.plan === null);
  poseMsg.classList.toggle('hidden', pose.plan === null);
  document.getElementById('undo')!.classList.toggle('hidden', !pose.undo);
  document.getElementById('mflat')!.classList.toggle('on', pose.mode === 'flatten');
  document.getElementById('mair')!.classList.toggle('on', pose.mode === 'airOnly');
  document.getElementById('modetxt')!.innerHTML = pose.mode === 'flatten'
    ? '<b>Aplanir</b> : le bâtiment prend toute sa place. Collines, arbres et blocs dans son emprise sont enlevés (l’intérieur reste vide, les portes s’ouvrent) ; les creux sous la fondation sont bouchés en terre (6 blocs max). Rien ne change autour. Prévisible pour un enfant, et sans risque grâce à ↶.'
    : '<b>Air seulement</b> : ne casse rien, remplit seulement l’air et l’eau. Mais une colline ou un arbre peut rester <i>dans</i> la maison ou boucher la porte, et la maison peut flotter au-dessus d’un creux : déroutant à 5 ans.';
}

for (const t of document.querySelectorAll<HTMLButtonElement>('.tab')) {
  t.addEventListener('click', () => {
    pose.tab = t.dataset.tab as typeof pose.tab;
    if (pose.tab !== 'plans') pose.plan = null;
    syncPoseUi();
  });
}
const overheadBtn = document.getElementById('overhead')!;
overheadBtn.addEventListener('click', () => { pose.overhead = !pose.overhead; overheadBtn.classList.toggle('on', pose.overhead); });
document.getElementById('grot')!.addEventListener('click', () => { pose.userRot = (pose.userRot + 1) & 3; });
document.getElementById('gput')!.addEventListener('click', putPlan);
document.getElementById('gcancel')!.addEventListener('click', () => selectPosePlan(null));
document.getElementById('undo')!.addEventListener('click', undoLast);
document.getElementById('mflat')!.addEventListener('click', () => { pose.mode = 'flatten'; syncPoseUi(); });
document.getElementById('mair')!.addEventListener('click', () => { pose.mode = 'airOnly'; syncPoseUi(); });
window.addEventListener('keydown', (e) => {
  if (view !== 'pose') return;
  if (e.code === 'KeyR') pose.userRot = (pose.userRot + 1) & 3;
  else if (e.code === 'Enter') putPlan();
  else if (e.code === 'Backspace') undoLast();
});

// ---------- Vues ----------
const helpEl = document.getElementById('help')!;
const HELP: Record<View, string> = {
  all: 'Glisser : tourner · molette / pincer : zoom · toucher un bâtiment pour le voir de près',
  model: 'Glisser : tourner autour · ✂ Coupe : enlève le toit, puis chaque étage · 🚶 Entrer : visiter à pied',
  fp: 'ZQSD / flèches (ou joystick) : marcher · souris (clic pour la capturer) ou glisser : regarder · Espace / ⤒ : sauter · clic, E ou 🚪 : ouvrir la porte visée',
  pose: 'Onglet 🏠 Plans → choisir un plan · marcher (ZQSD) et regarder : le fantôme suit · R / ⟳ tourner · Entrée / ✔ poser · Retour arrière / ↶ annuler',
};

function setView(v: View): void {
  if (v === view && v !== 'model') return;
  const prev = view;
  view = v;
  if (prev === 'pose' && v !== 'pose') selectPosePlan(null);
  // Une coupe n'a de sens qu'en vue Modèle : on remet le bâtiment pour les autres vues.
  if (v !== 'model' && cut !== null) applyCut(null);
  if (v === 'fp' || v === 'pose') {
    startInput();
    if (v === 'fp') {
      const bp = BLUEPRINTS[sel];
      const p = model!.placement;
      enterWorld(model!.world, { x: p.ox + bp.entrance.x + 0.5, y: p.oy + 1, z: p.oz + Math.min(bp.entrance.z, bp.sz + 1) + 0.5 }, 0);
    } else {
      ensurePoseWorld();
      syncPoseUi();
    }
  } else {
    stopInput();
    defaultOrbit();
    camSnap = camSnap || prev === 'fp' || prev === 'pose';
  }
  const posing = v === 'pose';
  syncWorldVisibility();
  scene.fog = v === 'fp' || v === 'pose' ? new THREE.Fog(SKY, 32, 90) : new THREE.Fog(SKY, 90, 330);
  document.getElementById('fpui')!.classList.toggle('hidden', v !== 'fp' && v !== 'pose');
  document.getElementById('fpbtns')!.classList.toggle('hidden', v !== 'fp');
  document.getElementById('poseui')!.classList.toggle('hidden', !posing);
  overheadBtn.classList.toggle('hidden', !posing);
  overheadBtn.classList.toggle('on', pose.overhead);
  document.getElementById('info')!.classList.toggle('hidden', posing);
  document.getElementById('plans')!.classList.toggle('hidden', posing);
  for (const b of document.querySelectorAll<HTMLButtonElement>('.view')) b.classList.toggle('on', b.dataset.v === v);
  syncCutButton();
  helpEl.textContent = HELP[v];
}

function select(i: number): void {
  if (i !== sel) cut = null;
  const changed = i !== sel || !model;
  sel = i;
  if (changed) buildModel();
  for (const [k, b] of planButtons.entries()) b.classList.toggle('on', k === i);
  renderInfo();
  if (view === 'model') defaultOrbit();
  if (view === 'fp') setView('model');
}

/** Coupe du modèle choisi : index dans les niveaux (0 = le plus haut), null = entier. */
function applyCut(c: number | null): void {
  const bp = BLUEPRINTS[sel];
  const levels = bp.cutLevels.slice().sort((a, b) => b - a);
  cut = c === null || c >= levels.length ? null : c;
  setCut(model!.world, bp, model!.placement, cut === null ? null : levels[cut]);
  if (view === 'model') orbit.pitch = cut !== null ? 0.95 : 0.42;
  syncCutButton();
}

const cutBtn = document.getElementById('cut') as HTMLButtonElement;
function syncCutButton(): void {
  const bp = BLUEPRINTS[sel];
  cutBtn.disabled = view !== 'model';
  const n = bp.cutLevels.length;
  cutBtn.textContent = cut === null ? '✂ Coupe' : cut === 0 ? `✂ Toit enlevé${n > 1 ? ` (1/${n})` : ''}` : `✂ Étage ${n - cut} (${cut + 1}/${n})`;
  cutBtn.classList.toggle('on', cut !== null);
}
cutBtn.addEventListener('click', () => applyCut(cut === null ? 0 : cut + 1));

for (const b of document.querySelectorAll<HTMLButtonElement>('.view')) b.addEventListener('click', () => setView(b.dataset.v as View));
const pauseBtn = document.getElementById('pause') as HTMLButtonElement;
const syncPause = (): void => { pauseBtn.textContent = autoRotate ? '⏸' : '▶'; };
pauseBtn.addEventListener('click', () => { autoRotate = !autoRotate; syncPause(); });
syncPause();
document.getElementById('bdoor')!.addEventListener('click', toggleAimedDoor);
document.getElementById('bquit')!.addEventListener('click', () => setView('model'));
const jumpBtn = document.getElementById('bjump')!;
jumpBtn.addEventListener('pointerdown', () => input?.setButton('jump', true));
for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) jumpBtn.addEventListener(ev, () => input?.setButton('jump', false));

// ---------- Boutons-vignettes et panneau d'info ----------
const planButtons: HTMLButtonElement[] = [];
const infoEl = document.getElementById('info')!;
const reports = BLUEPRINTS.map((bp) => validateBlueprint(bp));
const jsonSizes = BLUEPRINTS.map((bp) => JSON.stringify(encodeBlueprint(bp)).length);

function renderPlanButtons(): void {
  const el = document.getElementById('plans')!;
  BLUEPRINTS.forEach((bp, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'plan';
    b.title = bp.name;
    b.innerHTML = `<img alt="" src="${thumbs[i]}"><span>${bp.name}</span>`;
    b.addEventListener('click', () => {
      select(i);
      if (view !== 'fp' && view !== 'model') setView('model');
    });
    el.appendChild(b);
    planButtons.push(b);
  });
}

function renderInfo(): void {
  const bp = BLUEPRINTS[sel];
  const c = blockCount(bp);
  const r = reports[sel];
  const doors = bp.furniture.filter((f) => f.id === BlockId.DoorWood || f.id === BlockId.DoorGlass).length;
  const fences = bp.furniture.length - doors;
  const ok = r.errors.length === 0;
  infoEl.innerHTML = `<h2>${bp.emoji} ${bp.name}</h2>
    <div class="big">${bp.sx} × ${bp.sz} au sol · ${bp.sy} de haut</div>
    <div><b>${c.blocks.toLocaleString('fr-FR')}</b> blocs · <b>${doors}</b> porte${doors > 1 ? 's' : ''}${fences ? ` · ${fences} barrière${fences > 1 ? 's' : ''}` : ''}</div>
    <div>${bp.floors} niveau${bp.floors > 1 ? 'x' : ''} · ${bp.stairs.length ? `${bp.stairs.length} blocs de marches` : 'de plain-pied'}</div>
    <div class="${ok ? 'ok' : 'bad'}">${ok ? '✔ Vérifié : vide, accessible, portes OK' : '✖ ' + r.errors.length + ' problème(s)'}</div>
    <ul>${r.rooms.map((x) => `<li>${x.name} <span class="muted">(${x.floor} cases de sol)</span></li>`).join('')}</ul>
    <div class="muted">Plan compact : ${(jsonSizes[sel] / 1024).toFixed(1)} Ko en JSON</div>`;
}

// ---------- Étiquettes (vue Tous) ----------
const labelsEl = document.getElementById('labels')!;
const labels = BLUEPRINTS.map((bp) => {
  const el = document.createElement('div');
  el.className = 'lab';
  el.innerHTML = `<span>${bp.name}</span>`;
  labelsEl.appendChild(el);
  return el;
});
const tmp = new THREE.Vector3();
function updateLabels(): void {
  BLUEPRINTS.forEach((bp, i) => {
    const el = labels[i];
    if (view !== 'all') {
      el.style.display = 'none';
      return;
    }
    const p = show.placements[i];
    tmp.set(p.ox + p.sx / 2, p.oy + bp.sy + 1, p.oz + p.sz / 2).project(camera);
    if (tmp.z > 1) {
      el.style.display = 'none';
      return;
    }
    el.style.display = 'block';
    el.style.transform = `translate(${((tmp.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px, ${((-tmp.y * 0.5 + 0.5) * innerHeight).toFixed(1)}px)`;
  });
}

// ---------- Boucle ----------
const fpsEl = document.getElementById('fps')!;
const undoEl = document.getElementById('undo') as HTMLButtonElement;
let frames = 0;
let fpsT = 0;
let last = performance.now();

function loop(): void {
  requestAnimationFrame(loop);
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const w = activeWorld();
  if (view === 'fp' || view === 'pose') {
    if (input) {
      player.update(dt, input.state, w);
      input.consumeLook();
    }
    player.applyToCamera(camera);
    if (view === 'pose' && pose.overhead) {
      const yaw = player.state.yaw;
      const e = player.getEyePosition();
      camera.position.set(e.x + Math.sin(yaw) * 9, e.y + 9, e.z + Math.cos(yaw) * 9);
      camera.lookAt(e.x - Math.sin(yaw) * 10, e.y - 2, e.z - Math.cos(yaw) * 10);
    }
  } else {
    updateOrbitCamera(dt);
  }
  updateGhost();
  if (pose.undo) {
    const left = (pose.undo.until - now) / 1000;
    if (left <= 0) {
      pose.undo = null;
      syncPoseUi();
    } else undoEl.style.setProperty('--p', `${(left / UNDO_SECONDS) * 100}%`);
  }
  const wr = view === 'pose' && poseWR ? poseWR : view === 'all' || !model ? showWR : model.wr;
  wr.update(8, camera.position);
  wr.setTime(now / 1000);
  (view === 'pose' && poseFR ? poseFR : view === 'all' || !model ? showFR : model.fr).update(dt);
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
    fpsEl.textContent = `${Math.round(frames / fpsT)} fps · ${info.calls} draw calls · ${Math.round(info.triangles).toLocaleString('fr-FR')} tri`;
    frames = 0;
    fpsT = 0;
  }
}

async function main(): Promise<void> {
  const tex = await loadBlockTextures();
  atlas = tex.atlas;
  thumbs = renderThumbnails(renderer, atlas, BLUEPRINTS).map((c) => c.toDataURL());
  if (tex.tiles) {
    const tiles = tex.tiles;
    blockIcons = PALETTE.slice(0, 14).map((id) => renderBlockIcon(id, tiles)?.toDataURL() ?? '').filter(Boolean);
  }
  const fi = renderFurnitureIcons(renderer, atlas, FURNITURE_PALETTE.slice(0, 14));
  furnIcons = [...fi.values()];
  (document.querySelector('.tab[data-tab="plans"]') as HTMLElement).innerHTML = `<img alt="" src="${thumbs[0]}">`;

  show = buildShowcase(BLUEPRINTS);
  showWR = new WorldRenderer(show.world, scene, atlas);
  showWR.rebuildAll();
  showFR = new FurnitureRenderer(show.world, scene, atlas);
  sky = params.has('nosky') ? null : createGameSky(tex.tiles);
  renderer.info.autoReset = true;

  renderPlanButtons();
  const want = BLUEPRINTS.findIndex((b) => b.id === params.get('plan'));
  select(want >= 0 ? want : 0);
  const v = (params.get('view') as View) || 'model';
  view = 'model';
  setView(['all', 'model', 'fp', 'pose'].includes(v) ? v : 'model');
  if ((view as View) === 'model' && params.has('cut')) applyCut(Math.max(0, Number(params.get('cut')) - 1));
  if ((view as View) === 'pose' && params.has('ghost')) {
    const g = BLUEPRINTS.findIndex((b) => b.id === params.get('ghost'));
    if (g >= 0) selectPosePlan(g);
    pose.userRot = Number(params.get('rot') ?? 0) & 3;
  }
  document.getElementById('loading')!.remove();
  loop();
  Object.assign(window, {
    scene, camera, renderer, player, show, BLUEPRINTS, setView, select, applyCut,
    model: () => model, pose, putPlan, undoLast, selectPosePlan,
    poseWorld: () => poseWorld,
    setOrbit: (yaw: number, pitch: number, radius?: number) => { orbit.yaw = yaw; orbit.pitch = pitch; if (radius) orbit.radius = radius; camSnap = true; },
    setLook: (yaw: number, pitch: number) => { player.state.yaw = yaw; player.state.pitch = pitch; },
    teleport: (x: number, y: number, z: number) => player.teleport({ x, y, z }),
    toggleAimedDoor,
  });
}

main().catch((err) => {
  console.error(err);
  const l = document.getElementById('loading');
  if (l) l.textContent = 'Erreur de chargement';
});
