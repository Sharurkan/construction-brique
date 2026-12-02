/**
 * Démo du futur MODE MONSTRES (rien n'est intégré au jeu : src/ n'est que lu).
 *
 * Terrain construit avec le VRAI moteur (World + WorldRenderer + atlas Kenney réel), vraie porte
 * du jeu (FurnitureRenderer), vrai ciel en blocs, même brouillard / champ de vision que le jeu.
 * Monstres, mannequin de l'enfant, épée, étoiles et lave : pavés texturés avec les tuiles du jeu
 * (+ lava.png du Voxel Pack), dans UN SEUL InstancedMesh ré-émis à chaque image.
 *
 * Paramètres d'URL : ?p=A…H|all (minuscules acceptées) · ?view=eyes · ?pause · ?icons · ?sword=2
 */
import * as THREE from 'three';
import { WorldRenderer, createAtlasFromImages, type TextureAtlas } from '../src/engine';
import { ATLAS_TILE_SIZE, loadBlockTextures } from '../src/game/atlas';
import { createGameSky } from '../src/game/sky/sky';
import { FurnitureRenderer } from '../src/game/furniture/renderer';
import { BoxBatch } from '../src/game/monsters/box-batch';
import { MONSTERS, MONSTER_KINDS, SWORD_INFO, emitFlower, emitMonster, emitSword, makePose, type MonsterKind, type SwordVariant } from '../src/game/monsters/models';
import { DOOR, FLOOR, buildWorld, emitLava } from './monsters/scene';
import { SWING_SECONDS, Sim, swingCurve } from './monsters/sim';
import { play, setSoundEnabled, unlockAudio } from './monsters/sound';
import lavaUrl from './monsters/lava.png';
import swordIconUrl from './monsters/icon_sword.svg';

// Valeurs reprises de src/game/game.ts et src/player/player.ts (non exportées).
const FOG_NEAR = 32;
const FOG_FAR = 90;
const FOV = 70;
const EYE_HEIGHT = 1.55;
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
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 120);
// Épée tenue en main : petite scène dessinée par-dessus (profondeur effacée).
const handScene = new THREE.Scene();
const handCamera = new THREE.PerspectiveCamera(50, 1, 0.05, 10);

function resize(): void {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = handCamera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  handCamera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------- État ----------
type View = 'overview' | 'eyes';
type Proposal = MonsterKind | 'all';
let view: View = params.get('view') === 'eyes' ? 'eyes' : 'overview';
const pParam = (params.get('p') ?? '').trim();
let proposal: Proposal = pParam.toLowerCase() === 'all' ? 'all' : (MONSTER_KINDS.find((k) => k === pParam.toUpperCase()) ?? 'A');
let autoRotate = !params.has('pause');
let sword: SwordVariant = params.get('sword') === '2' ? 2 : 1;
let swordIcon: 'kenney' | 'blocks' = 'kenney';
let doorOpen = false;
let hidden = false;
const look = { overview: { yaw: 0.9, pitch: 0.62 }, eyes: { yaw: 0, pitch: -0.18 } };
let eyesManualUntil = 0;

let sim: Sim | null = null;
let batch: BoxBatch | null = null;
let hand: BoxBatch | null = null;
let world: ReturnType<typeof buildWorld> | null = null;

function roster(p: Proposal): { kind: MonsterKind; color: number }[] {
  if (p === 'all') return MONSTER_KINDS.map((kind) => ({ kind, color: kind === 'C' ? 1 : 0 }));
  return [0, 1, 2].map((color) => ({ kind: p, color }));
}

// ---------- Caméra ----------
const CENTER = new THREE.Vector3(15.5, FLOOR + 0.5, 14.5);
const camPos = new THREE.Vector3();
const camTarget = new THREE.Vector3();
let camInit = false;

function updateCamera(dt: number, now: number): void {
  const p = new THREE.Vector3();
  const t = new THREE.Vector3();
  if (view === 'overview') {
    const l = look.overview;
    if (autoRotate && !dragging) l.yaw += dt * 0.08;
    const r = 12.5;
    t.copy(CENTER);
    p.set(CENTER.x + Math.sin(l.yaw) * Math.cos(l.pitch) * r, CENTER.y + Math.sin(l.pitch) * r, CENTER.z + Math.cos(l.yaw) * Math.cos(l.pitch) * r);
  } else if (sim) {
    const k = sim.kid;
    const l = look.eyes;
    sim.autoFace = now > eyesManualUntil;
    if (sim.autoFace) l.yaw = k.yaw;
    else k.yaw = l.yaw;
    p.set(k.body.pos.x, k.body.pos.y + EYE_HEIGHT, k.body.pos.z);
    t.set(p.x + Math.sin(l.yaw) * Math.cos(l.pitch), p.y + Math.sin(l.pitch), p.z + Math.cos(l.yaw) * Math.cos(l.pitch));
  }
  if (!camInit || view === 'eyes') {
    camPos.copy(p);
    camTarget.copy(t);
    camInit = true;
  } else {
    const k = 1 - Math.exp(-dt * 6);
    camPos.lerp(p, k);
    camTarget.lerp(t, k);
  }
  camera.position.copy(camPos);
  camera.lookAt(camTarget);
}

// ---------- Glisser pour regarder ----------
const canvas = renderer.domElement;
let dragging = false;
let lastX = 0;
let lastY = 0;
canvas.addEventListener('pointerdown', (e) => {
  unlockAudio();
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  if (view === 'overview') {
    look.overview.yaw -= dx * 0.006;
    look.overview.pitch = Math.max(0.15, Math.min(1.3, look.overview.pitch + dy * 0.005));
  } else {
    look.eyes.yaw -= dx * 0.005;
    look.eyes.pitch = Math.max(-0.9, Math.min(0.9, look.eyes.pitch - dy * 0.005));
    eyesManualUntil = performance.now() + 4000;
  }
});
const endDrag = (): void => {
  dragging = false;
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    strike();
  }
});

// ---------- Boutons ----------
const $ = <T extends HTMLElement = HTMLButtonElement>(id: string): T => document.getElementById(id) as T;

function setProposal(p: Proposal): void {
  proposal = p;
  for (const b of document.querySelectorAll<HTMLButtonElement>('.prop')) b.classList.toggle('on', b.dataset.p === p);
  sim?.setRoster(roster(p));
  renderLegend();
}
for (const b of document.querySelectorAll<HTMLButtonElement>('.prop')) {
  b.addEventListener('click', () => {
    unlockAudio();
    setProposal(b.dataset.p as Proposal);
  });
}

function setView(v: View): void {
  view = v;
  camInit = false;
  if (v === 'eyes' && sim) look.eyes.yaw = sim.kid.yaw;
  for (const b of document.querySelectorAll<HTMLButtonElement>('.view')) b.classList.toggle('on', b.dataset.v === v);
}
for (const b of document.querySelectorAll<HTMLButtonElement>('.view')) b.addEventListener('click', () => setView(b.dataset.v as View));

const pauseBtn = $('pause');
function syncPause(): void {
  pauseBtn.textContent = autoRotate ? '⏸ Pause orbite' : '▶ Orbite';
}
pauseBtn.addEventListener('click', () => {
  autoRotate = !autoRotate;
  syncPause();
});

function setSword(v: SwordVariant): void {
  sword = v;
  if (sim) sim.sword = v;
  for (const b of document.querySelectorAll<HTMLButtonElement>('.sword')) b.classList.toggle('on', Number(b.dataset.s) === v);
  renderLegend();
}
for (const b of document.querySelectorAll<HTMLButtonElement>('.sword')) b.addEventListener('click', () => setSword(Number(b.dataset.s) as SwordVariant));

const doorBtn = $('door');
function setDoor(open: boolean): void {
  doorOpen = open;
  if (world) world.setFurnitureOpen(DOOR.x, DOOR.y, DOOR.z, open);
  doorBtn.textContent = open ? '🚪 Fermer la porte' : '🚪 Ouvrir la porte';
  doorBtn.classList.toggle('open', open);
}
doorBtn.addEventListener('click', () => {
  unlockAudio();
  setDoor(!doorOpen);
  play(doorOpen ? 'open' : 'close', 1, 0.6);
});

const hideBtn = $('hide');
hideBtn.addEventListener('click', () => {
  unlockAudio();
  hidden = !hidden;
  if (hidden) setDoor(false);
  sim?.hideInHouse(hidden);
  hideBtn.textContent = hidden ? '🌳 Ressortir' : '🏠 Se cacher dans la maison';
  hideBtn.classList.toggle('on', hidden);
});

$('lava').addEventListener('click', () => {
  unlockAudio();
  sim?.pushIntoLava();
});
$('kidlava').addEventListener('click', () => {
  unlockAudio();
  if (hidden) hideBtn.click();
  sim?.kidIntoLava();
});

let soundOn = true;
const soundBtn = $('sound');
soundBtn.addEventListener('click', () => {
  unlockAudio();
  soundOn = !soundOn;
  setSoundEnabled(soundOn);
  soundBtn.textContent = soundOn ? '🔊 Son' : '🔇 Son';
});

const iconsPanel = $<HTMLDivElement>('icons');
$('iconsBtn').addEventListener('click', () => iconsPanel.classList.toggle('show'));
$('iconsClose').addEventListener('click', () => iconsPanel.classList.remove('show'));

const strikeBtn = $('strike');
function strike(): void {
  unlockAudio();
  sim?.strike();
  strikeBtn.classList.add('is-pressed');
  setTimeout(() => strikeBtn.classList.remove('is-pressed'), 120);
}
strikeBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  strike();
});
function setSwordIcon(v: 'kenney' | 'blocks'): void {
  swordIcon = v;
  const img = strikeBtn.querySelector('img')!;
  img.src = v === 'kenney' ? swordIconUrl : (iconUrls.sword1 ?? swordIconUrl);
  strikeBtn.classList.toggle('blocks', v === 'blocks');
  for (const b of document.querySelectorAll<HTMLButtonElement>('.sicon')) b.classList.toggle('on', b.dataset.i === v);
}
for (const b of document.querySelectorAll<HTMLButtonElement>('.sicon')) b.addEventListener('click', () => setSwordIcon(b.dataset.i as 'kenney' | 'blocks'));

// ---------- Légende ----------
const legendEl = $<HTMLDivElement>('legend');
const fmt = (n: number): string => Math.round(n).toLocaleString('fr-FR');
let legendPaves = '';

function renderLegend(): void {
  if (!sim) return;
  const kinds: readonly MonsterKind[] = proposal === 'all' ? MONSTER_KINDS : [proposal];
  const count = sim.monsters.length;
  const costs = kinds.map((k) => sim!.pavesPerKind[k] ?? 0);
  legendPaves = costs.join('/');
  const totalPaves = proposal === 'all' ? costs.reduce((a, b) => a + b, 0) : costs[0] * count;
  let head: string;
  if (proposal === 'all') {
    head = `<b class="t">Tous</b><span>un monstre de chaque proposition (pavés) : ${kinds.map((k) => `<b>${k}</b> ${MONSTERS[k].name} ${sim!.pavesPerKind[k] ?? '…'}`).join(' · ')}</span>`;
  } else {
    const m = MONSTERS[proposal];
    head = `<b class="t">${proposal} · ${m.name}</b><span><b>${m.short}</b> — ${m.look}. Couleurs : ${m.colorNames.join(', ')}. ` +
      `<i>Tuiles :</i> ${m.tiles}.</span>`;
  }
  const per = proposal === 'all' ? '' : `${costs[0]} pavés = ${fmt(costs[0] * 12)} tri / monstre · `;
  const cost = `${per}${count} monstres = ${fmt(totalPaves * 12)} tri · <b>0 draw call en plus</b> (même InstancedMesh)`;
  const s = SWORD_INFO[sword];
  legendEl.innerHTML =
    `<div class="head">${head}<span class="cost">${cost}</span></div>` +
    `<div class="grid">` +
    `<div class="card"><div class="n">⚔️ ${s.name}</div>${s.look}. Coup : ${SWING_SECONDS} s, portée 2,4 blocs, cône ±60°, monstre projeté + étoiles. ~11 pavés.</div>` +
    `<div class="card"><div class="n">🌋 Lave</div>tuile Kenney <b>lava.png</b>, non éclairée, défile + pulse. Monstre → « pouf » d'étoiles, revient loin après 3 s. Enfant → rebondit, bras en l'air.</div>` +
    `<div class="card"><div class="n">🤚 Contact</div>l'enfant recule d'environ 1 bloc avec un petit saut et un « boing » (<i>jump</i>) ; le monstre rebondit en arrière et attend 2,4 s. Pas de vie, rien de perdu.</div>` +
    `<div class="card"><div class="n">🔊 Sons du jeu</div>jump (repoussé, rebond), click (coup), break_soft + select (touché), splash + select (pouf), open/close (porte).</div>` +
    `</div>`;
}

// ---------- Icônes (mini-rendus des modèles en pavés) ----------
const iconUrls: Partial<Record<'sword1' | 'sword2' | 'monster' | 'flower' | 'monsterB' | 'monsterD', string>> = {};

function renderIcons(atlas: TextureAtlas): void {
  const size = 256;
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1);
  r.setSize(size, size);
  r.setClearColor(0x000000, 0);
  const sc = new THREE.Scene();
  const b = new BoxBatch(atlas, 256, false);
  sc.add(b.mesh);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  const shot = (draw: () => void, pos: [number, number, number], target: [number, number, number]): string => {
    b.begin();
    draw();
    b.end(0.4);
    cam.position.set(...pos);
    cam.lookAt(...target);
    r.clear();
    r.render(sc, cam);
    return r.domElement.toDataURL('image/png');
  };
  const pose = makePose(0);
  pose.lookX = 0;
  pose.lookY = 0.3;
  iconUrls.sword1 = shot(() => {
    b.rotZ(-0.785);
    emitSword(b, 1);
  }, [0, 0, 2.7], [0.25, 0.25, 0]);
  iconUrls.sword2 = shot(() => {
    b.rotZ(-0.785);
    emitSword(b, 2);
  }, [0, 0, 3.5], [0.35, 0.35, 0]);
  iconUrls.monster = shot(() => {
    b.rotY(-0.35);
    emitMonster(b, 'A', pose);
  }, [0.2, 0.75, 2.6], [0, 0.36, 0]);
  iconUrls.monsterB = shot(() => {
    b.rotY(-0.35);
    emitMonster(b, 'B', makePose(0));
  }, [0.2, 1.0, 3.3], [0, 0.55, 0]);
  iconUrls.monsterD = shot(() => {
    b.rotY(-0.4);
    emitMonster(b, 'D', makePose(0));
  }, [0.2, 1.0, 3.4], [0, 0.55, 0]);
  iconUrls.flower = shot(() => {
    b.rotY(-0.3);
    emitFlower(b);
  }, [0, 0.75, 3.6], [0, 0.66, 0]);
  b.mesh.geometry.dispose();
  b.material.dispose();
  r.dispose();
  r.forceContextLoss();
  for (const img of document.querySelectorAll<HTMLImageElement>('img[data-icon]')) {
    const key = img.dataset.icon as keyof typeof iconUrls;
    if (key in iconUrls) img.src = iconUrls[key]!;
    else if (img.dataset.icon === 'kenney-sword') img.src = swordIconUrl;
  }
}

// ---------- Boucle ----------
const fpsEl = $<HTMLDivElement>('fps');
let frames = 0;
let fpsT = 0;
let last = performance.now();
let sky: ReturnType<typeof createGameSky> = null;
let furniture: FurnitureRenderer | null = null;
let clock = 0;
let legendTimer = 0;

function loop(): void {
  requestAnimationFrame(loop);
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  clock += dt;
  if (!sim || !batch || !hand) return;
  sim.update(dt);
  updateCamera(dt, now);
  furniture?.update(dt);

  batch.begin();
  emitLava(batch);
  sim.emit(batch, view === 'overview');
  batch.end(clock);

  // Épée en main (vue 1re personne) : repos qui respire + coup.
  hand.begin();
  const s = swingCurve(sim.kid.swingT);
  const idle = Math.sin(clock * 2) * 0.012;
  const bob = sim.kid.speed * Math.abs(Math.sin(sim.kid.walk)) * 0.03;
  hand.translate(0.56 - s * 0.36, -0.5 + idle - bob + s * 0.3, -1.3).rotY(-0.25 + s * 0.2).rotX(-0.32 - s * 0.35).rotZ(0.42 + s * 0.85).scale(0.4, 0.4, 0.4);
  emitSword(hand, sword);
  hand.end(clock);

  renderer.info.reset();
  renderer.info.autoReset = false;
  if (sky) {
    sky.update(dt);
    sky.render(renderer, camera);
  } else {
    renderer.clear();
  }
  renderer.render(scene, camera);
  const mainCalls = renderer.info.render.calls;
  // Épée en main : seulement en vue « yeux de l'enfant » (en vue d'ensemble, le mannequin la tient).
  if (view === 'eyes') {
    renderer.clearDepth();
    renderer.render(handScene, handCamera);
  }

  legendTimer -= dt;
  if (legendTimer <= 0) {
    legendTimer = 1;
    const kinds: readonly MonsterKind[] = proposal === 'all' ? MONSTER_KINDS : [proposal];
    if (kinds.map((k) => sim!.pavesPerKind[k] ?? 0).join('/') !== legendPaves) renderLegend();
  }
  frames++;
  fpsT += dt;
  if (fpsT >= 0.5) {
    const info = renderer.info.render;
    fpsEl.textContent = `${Math.round(frames / fpsT)} fps · image : ${info.calls} draw calls (${mainCalls} monde + ciel) · ${fmt(info.triangles)} tri · pavés dynamiques : ${batch.count} (1 draw call)`;
    frames = 0;
    fpsT = 0;
  }
}

async function loadTile(url: string): Promise<HTMLCanvasElement> {
  const img = await createImageBitmap(await (await fetch(url)).blob());
  const c = document.createElement('canvas');
  c.width = c.height = ATLAS_TILE_SIZE;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, ATLAS_TILE_SIZE, ATLAS_TILE_SIZE);
  return c;
}

async function main(): Promise<void> {
  const { atlas, tiles } = await loadBlockTextures();
  world = buildWorld();
  const wr = new WorldRenderer(world, scene, atlas);
  wr.rebuildAll();
  furniture = new FurnitureRenderer(world, scene, atlas);
  sky = params.has('nosky') ? null : createGameSky(tiles);

  // Atlas des pavés dynamiques = tuiles du jeu + lava.png (dans le jeu : une tuile de plus dans l'atlas).
  const lava = await loadTile(lavaUrl);
  const dynAtlas = tiles ? createAtlasFromImages({ ...Object.fromEntries(tiles), lava }, ATLAS_TILE_SIZE, 2) : atlas;
  batch = new BoxBatch(dynAtlas, 1500);
  batch.mesh.name = 'pavés-dynamiques';
  scene.add(batch.mesh);
  hand = new BoxBatch(dynAtlas, 64, false);
  handScene.add(hand.mesh);

  sim = new Sim(world);
  sim.sword = sword;
  setProposal(proposal);
  setView(view);
  setSword(sword);
  setDoor(false);
  syncPause();
  renderIcons(dynAtlas);
  setSwordIcon(swordIcon);
  if (params.has('icons')) iconsPanel.classList.add('show');
  $('loading').remove();
  loop();
  Object.assign(window, {
    sim, camera, renderer, world, look,
    setView, setProposal, setSword, strike,
    setLook: (v: View, yaw: number, pitch: number) => {
      look[v].yaw = yaw;
      look[v].pitch = pitch;
      camInit = false;
    },
  });
}

main().catch((err) => {
  console.error(err);
  const l = document.getElementById('loading');
  if (l) l.textContent = 'Erreur de chargement';
});
