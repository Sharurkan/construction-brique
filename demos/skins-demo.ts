/**
 * Démo PERSONNALISATION DU PERSONNAGE (rien n'est intégré au jeu : src/ n'est que lu).
 *
 * Le mannequin de l'enfant (mêmes proportions et mêmes poses que le jeu) habillé d'une tenue au
 * choix, couleurs par zone, cheveux, peau, moustache, lunettes. Aperçu sur un socle qui tourne
 * (glisser pour le tourner), poses debout / marche / assis / couché. Tout l'aperçu (socle, siège,
 * lit, personnage) = UN SEUL InstancedMesh (BoxBatch du jeu, tuiles de l'atlas réel).
 * Le choix est mémorisé en localStorage (clé « cb-look »).
 *
 * Paramètres d'URL : ?outfit=overalls|knight|astronaut|pirate|wizard|explorer|robot|classic
 *   · ?pose=stand|walk|sit|lie · ?stache=small|round|handlebar|gaulish · ?glasses=round|sun
 *   · ?tab=hair|skin|stache|glasses|0..3 · ?home (maquette écran d'accueil) · ?info · ?pause
 *   · ?gallery (toutes les tenues côte à côte) · ?close (gros plan visage) · ?spin=<rad> (angle de départ) · ?reset (ignore le choix mémorisé)
 */
import * as THREE from 'three';
import type { TextureAtlas } from '../src/engine';
import { loadBlockTextures } from '../src/game/atlas';
import { BoxBatch } from '../src/game/monsters/box-batch';
import { emitFlower, emitMonster, makePose } from '../src/game/monsters/models';
import {
  GLASSES, HAIR_COLORS, OUTFITS, OUTFIT_BY_ID, PALETTE, SKIN_TONES, STACHES,
  defaultLook, emitLookLying, emitLookSitting, emitLookStanding, lookColors, parseLook,
  type GlassesId, type Look, type OutfitId, type StacheId,
} from './skins/look';
import {
  DICE_ICON, HOME_ICON, PLAY_ICON, POSES, css, glassesIcon, hairIcon, poseIcon, skinIcon, stacheIcon, zoneIcon, type PoseId,
} from './skins/icons';

const STORE = 'cb-look';
const params = new URLSearchParams(location.search);
const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

// ---------- État ----------
function loadLook(): Look {
  if (params.has('reset')) return defaultLook();
  try {
    return parseLook(JSON.parse(localStorage.getItem(STORE) ?? 'null'));
  } catch {
    return defaultLook();
  }
}
const look = loadLook();
const qOutfit = params.get('outfit');
if (qOutfit && qOutfit in OUTFIT_BY_ID) look.outfit = qOutfit as OutfitId;
if (STACHES.includes(params.get('stache') as StacheId)) look.stache = params.get('stache') as StacheId;
if (GLASSES.includes(params.get('glasses') as GlassesId)) look.glasses = params.get('glasses') as GlassesId;

function saveLook(): void {
  try {
    localStorage.setItem(STORE, JSON.stringify(look));
  } catch {
    /* stockage indisponible : tant pis */
  }
}

type Tab = 0 | 1 | 2 | 3 | 'hair' | 'skin' | 'stache' | 'glasses';
const qTab = params.get('tab');
let tab: Tab = qTab === 'hair' || qTab === 'skin' || qTab === 'stache' || qTab === 'glasses' ? qTab : (['0', '1', '2', '3'].includes(qTab ?? '') ? (Number(qTab) as Tab) : 0);
let pose: PoseId = POSES.includes(params.get('pose') as PoseId) ? (params.get('pose') as PoseId) : 'stand';
const autoSpin = !params.has('pause');
/** ?gallery : toutes les tenues côte à côte, panneau masqué (planche de vérification). */
const gallery = params.has('gallery');
/** ?close : cadrage serré sur les visages (vérifier moustaches et lunettes). */
const close = params.has('close');
if (gallery) document.body.classList.add('gallery');

// ---------- Aperçu 3D ----------
const stage = $<HTMLDivElement>('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0);
stage.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);

function resize(): void {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);

let batch: BoxBatch | null = null;
let spin = Number(params.get('spin') ?? -0.5) || 0;
let dragging = false;
let lastX = 0;
let lastDrag = -10;
let cheerT = 0;
let walkPhase = 0;

const canvas = renderer.domElement;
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

/** Socle (octogone d'herbe), siège ou lit selon la pose, puis le personnage. */
function emitScene(b: BoxBatch, l: Look, p: PoseId, t: number, cheer: number, socle = true): void {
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
    emitLookSitting(b, l, seatH, t);
    b.pop();
  } else if (p === 'lie') {
    const top = 0.36;
    b.push().translate(0, 0, -0.65);
    b.box(-0.42, 0, -0.42, 0.42, top - 0.1, 1.72, 'planks');
    b.box(-0.4, top - 0.1, -0.4, 0.4, top, 1.7, 'wool_white', 0xf6f4ee);
    b.box(-0.39, top, 0.45, 0.39, top + 0.05, 1.7, 'wool_white', 0x7fb6ea);
    b.box(-0.3, top, -0.38, 0.3, top + 0.07, -0.02, 'wool_white', 0xffffff);
    b.translate(0, top + 0.2, 0);
    emitLookLying(b, l, t);
    b.pop();
  } else {
    const walk = p === 'walk';
    emitLookStanding(b, l, { walk: walkPhase, speed: walk ? 1 : 0, cheer }, t);
  }
}

let lastT = 0;
function frame(now: number): void {
  requestAnimationFrame(frame);
  const t = now / 1000;
  const dt = lastT ? Math.min(0.05, t - lastT) : 0.016;
  lastT = t;
  if (!batch) return;
  if (autoSpin && !dragging && t - lastDrag > 2) spin += dt * 0.45;
  if (pose === 'walk') walkPhase += dt * 7;
  cheerT = Math.max(0, cheerT - dt);
  // Petit « youpi » (bras en l'air) quand on vient de choisir quelque chose.
  const cheer = cheerT > 0 && (pose === 'stand' || pose === 'walk') ? Math.sin((cheerT / 0.7) * Math.PI) : 0;
  batch.begin();
  if (gallery) {
    // Planche de vérification : toutes les tenues côte à côte (même pose, même angle).
    OUTFITS.forEach((o, i) => {
      batch!.push().translate((i - (OUTFITS.length - 1) / 2) * 1.0, 0, 0).rotY(spin);
      emitScene(batch!, { ...look, outfit: o.id }, pose, t, 0, false);
      batch!.pop();
    });
  } else {
    batch.push().rotY(spin);
    emitScene(batch, look, pose, t, cheer);
    batch.pop();
  }
  batch.end(t);
  // Caméra : un peu plus haute et plus loin pour le lit ; recule si l'aperçu est étroit.
  const lie = pose === 'lie';
  const ty = close ? 1.55 : lie ? 0.55 : pose === 'sit' ? 0.85 : 1.0;
  const d = close ? (gallery ? 6 : 2.5) : gallery ? 8.6 * Math.max(1, 1.9 / camera.aspect) : (lie ? 5.6 : 4.9) * Math.max(1, 0.95 / camera.aspect);
  camera.position.set(0, ty + d * (lie ? 0.42 : 0.2), d);
  camera.lookAt(0, ty, 0);
  renderer.render(scene, camera);
}

// ---------- Mini-rendus (vignettes des tenues, icônes de l'accueil) ----------
let thumbs: { r: THREE.WebGLRenderer; sc: THREE.Scene; cam: THREE.PerspectiveCamera; b: BoxBatch } | null = null;

function shot(draw: (b: BoxBatch) => void, pos: [number, number, number], target: [number, number, number]): string {
  if (!thumbs) return '';
  const { r, sc, cam, b } = thumbs;
  b.begin();
  draw(b);
  b.end(0.4);
  cam.position.set(...pos);
  cam.lookAt(...target);
  r.clear();
  r.render(sc, cam);
  return r.domElement.toDataURL('image/png');
}

function setupThumbs(atlas: TextureAtlas): void {
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1);
  r.setSize(160, 160);
  r.setClearColor(0x000000, 0);
  const sc = new THREE.Scene();
  const b = new BoxBatch(atlas, 400, false);
  sc.add(b.mesh);
  thumbs = { r, sc, cam: new THREE.PerspectiveCamera(30, 1, 0.1, 50), b };
}

const STILL = { walk: 0, speed: 0, cheer: 0 };
function outfitShot(id: OutfitId): string {
  const l: Look = { ...look, outfit: id };
  return shot((b) => {
    b.rotY(0.45);
    emitLookStanding(b, l, STILL, 0.4);
  }, [0, 1.2, 3.9], [0, 1.02, 0]);
}

// ---------- Comptage des pavés ----------
let counter: BoxBatch | null = null;
function countBoxes(draw: (b: BoxBatch) => void): number {
  if (!counter) return 0;
  counter.begin();
  draw(counter);
  return counter.count;
}

function renderInfo(): void {
  const info = $<HTMLDivElement>('info');
  const bare: Look = { ...look, stache: 'none', glasses: 'none' };
  const rows = OUTFITS.map((o) => {
    const l: Look = { ...bare, outfit: o.id, colors: {} };
    const n = countBoxes((b) => emitLookStanding(b, l, STILL, 0));
    return `<tr class="${o.id === look.outfit ? 'on' : ''}"><td>${o.name}</td><td class="n">${n}</td></tr>`;
  }).join('');
  const cur = countBoxes((b) => emitLookStanding(b, look, STILL, 0));
  const sit = countBoxes((b) => emitLookSitting(b, look, 0.46, 0));
  const scene = countBoxes((b) => emitScene(b, look, pose, 0, 0));
  const stache = Object.fromEntries(STACHES.map((s) => [s, countBoxes((b) => emitLookStanding(b, { ...bare, outfit: look.outfit, stache: s }, STILL, 0))]));
  const base = stache.none;
  const glasses = GLASSES.map((g) => countBoxes((b) => emitLookStanding(b, { ...bare, outfit: look.outfit, glasses: g }, STILL, 0)) - base);
  info.innerHTML =
    `<b>Pavés par tenue</b> (debout, sans moustache ni lunettes)<table>${rows}</table>` +
    `<div>Choix actuel : <b>${cur}</b> debout, <b>${sit}</b> assis · scène affichée : ${scene} pavés, 1 InstancedMesh, 1 appel de dessin</div>` +
    `<div>Moustache : +${stache.small - base} / +${stache.round - base} / +${stache.handlebar - base} / +${stache.gaulish - base} · ` +
    `lunettes : +${glasses[1]} / +${glasses[2]}</div>` +
    `<div class="note">Le jeu réserve 40 pavés au mannequin (src/game/thirdPerson.ts) : à porter à ~96 si on intègre.</div>`;
}

// ---------- Interface ----------
function pick(cls: string, checked: boolean, label: string, html: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `pick ${cls}`;
  b.setAttribute('role', 'radio');
  b.setAttribute('aria-checked', String(checked));
  b.setAttribute('aria-label', label);
  b.innerHTML = html;
  b.addEventListener('click', onClick);
  return b;
}

function changed(cheer = true): void {
  saveLook();
  if (cheer) cheerT = 0.7;
  renderAll();
}

function renderOutfits(): void {
  const row = $<HTMLDivElement>('outfits');
  row.replaceChildren(
    ...OUTFITS.map((o) =>
      pick('outfit', o.id === look.outfit, o.name, `<img alt="" src="${outfitShot(o.id)}" />`, () => {
        look.outfit = o.id;
        changed();
      }),
    ),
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
  $('tabs').replaceChildren(
    ...items.map(([id, label, html]) =>
      pick('tab', id === tab, label, html, () => {
        tab = id;
        renderAll();
      }),
    ),
  );
}

function dot(hex: number, checked: boolean, label: string, onClick: () => void): HTMLButtonElement {
  const b = pick('dot', checked, label, '', onClick);
  b.style.setProperty('--c', css(hex));
  return b;
}

function renderOpts(): void {
  const opts = $<HTMLDivElement>('opts');
  let items: HTMLButtonElement[] = [];
  if (typeof tab === 'number') {
    const zone = tab;
    const colors = lookColors(look);
    items = PALETTE.map((s) =>
      dot(s.hex, colors[zone] === s.hex, s.name, () => {
        const c = lookColors(look);
        c[zone] = s.hex;
        look.colors[look.outfit] = c;
        changed();
      }),
    );
  } else if (tab === 'hair') {
    items = HAIR_COLORS.map((s) => pick('face', look.hair === s.hex, s.name, hairIcon(s.hex, look.skin), () => {
      look.hair = s.hex;
      changed();
    }));
  } else if (tab === 'skin') {
    items = SKIN_TONES.map((s) => pick('face', look.skin === s.hex, s.name, skinIcon(s.hex), () => {
      look.skin = s.hex;
      changed();
    }));
  } else if (tab === 'stache') {
    items = STACHES.map((s) => pick('face', look.stache === s, s, stacheIcon(s, look.hair, look.skin), () => {
      look.stache = s;
      changed();
    }));
  } else {
    items = GLASSES.map((g) => pick('face', look.glasses === g, g, glassesIcon(g, look.hair, look.skin), () => {
      look.glasses = g;
      changed();
    }));
  }
  opts.replaceChildren(...items);
}

function renderPoses(): void {
  $('poses').replaceChildren(
    ...POSES.map((p) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'round';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(p === pose));
      b.setAttribute('aria-label', p);
      b.innerHTML = poseIcon(p);
      b.addEventListener('click', () => {
        pose = p;
        renderPoses();
        renderInfo();
      });
      return b;
    }),
  );
}

function renderAll(): void {
  renderOutfits();
  renderTabs();
  renderOpts();
  renderInfo();
  const wear = $('wear').querySelector('img');
  // Bouton « tenue » de l'accueil : portrait (tête et épaules), plus lisible qu'en pied à cette taille.
  if (wear && thumbs) wear.src = shot((b) => {
    b.rotY(0.35);
    emitLookStanding(b, look, STILL, 0.4);
  }, [0, 1.5, 2.3], [0, 1.45, 0]);
}

const rand = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
$('dice').innerHTML = DICE_ICON;
$('dice').addEventListener('click', () => {
  const o = rand(OUTFITS.filter((x) => x.id !== 'classic' && x.id !== look.outfit));
  look.outfit = o.id;
  // Couleurs au hasard, mais toutes différentes (sinon la tenue devient un aplat).
  const pal = [...PALETTE].sort(() => Math.random() - 0.5);
  look.colors[o.id] = o.zones.map((_, i) => pal[i].hex);
  look.hair = rand(HAIR_COLORS).hex;
  look.stache = Math.random() < 0.5 ? 'none' : rand(STACHES);
  look.glasses = Math.random() < 0.6 ? 'none' : rand(GLASSES);
  changed();
});

$('infoBtn').addEventListener('click', () => $('info').classList.toggle('show'));
if (params.has('info')) $('info').classList.add('show');

// Maquette de l'écran d'accueil.
const home = $<HTMLDivElement>('home');
$('homeBtn').innerHTML = HOME_ICON;
$('homeBtn').addEventListener('click', () => home.classList.add('show'));
$('wear').addEventListener('click', () => home.classList.remove('show'));
home.querySelector<HTMLButtonElement>('.play')!.innerHTML = PLAY_ICON;
for (const m of home.querySelectorAll<HTMLButtonElement>('.modes .mode')) {
  m.addEventListener('click', () => {
    for (const o of home.querySelectorAll('.modes .mode')) o.setAttribute('aria-checked', String(o === m));
  });
}
if (params.has('home')) home.classList.add('show');

// ---------- Démarrage ----------
async function start(): Promise<void> {
  const { atlas } = await loadBlockTextures();
  batch = new BoxBatch(atlas, 400, false);
  scene.add(batch.mesh);
  counter = new BoxBatch(atlas, 400, false);
  setupThumbs(atlas);
  const p = makePose(0);
  p.lookY = 0.3;
  const icons: Record<string, string> = {
    flower: shot((b) => emitFlower(b), [0, 0.75, 3.1], [0, 0.62, 0]),
    monster: shot((b) => emitMonster(b, 'A', p), [0.9, 0.75, 2.6], [0, 0.42, 0]),
  };
  for (const img of home.querySelectorAll<HTMLImageElement>('img[data-icon]')) img.src = icons[img.dataset.icon ?? ''] ?? '';
  renderPoses();
  renderAll();
  resize();
  $('loading').remove();
  requestAnimationFrame(frame);
}
void start();
