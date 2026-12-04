/**
 * Assemblage du jeu : moteur voxel + joueur + entrées + HUD + sauvegarde + PWA + sons.
 * Chaque module est écrit et testé séparément ; ce fichier ne fait que les relier.
 */
import * as THREE from 'three';
import { BlockId, SAVE_VERSION, type GameActions, type RaycastHit, type SavedWorld } from '../core/types';
import {
  BLOCKS,
  FURNITURE_PALETTE,
  PALETTE,
  STATE_OPEN,
  World,
  WorldRenderer,
  createRaycastHit,
  findSpawn,
  furnitureCells,
  furnitureDef,
  furnitureSolid,
  generateWorld,
  loadSavedInto,
  shiftSaved,
  isOpenable,
  isCrop,
  CROPS,
  placesOnTop,
  leftNeighbor,
  rightNeighbor,
  rotFromYaw,
  stateOpen,
  stateRot,
  stateVariant,
  type FurnitureDef,
  type FurnitureRef,
} from '../engine';
import { FurnitureRenderer } from './furniture/renderer';
import { renderFurnitureIcons } from './furniture/icons';
import { InputManager } from '../controls/input';
import { Player } from '../player/player';
import { Hud } from '../ui/hud';
import { createSaveStore, hasPreviousSlot } from '../platform/save';
import { createAutosave } from '../platform/autosave';
import { registerPwa, requestFullscreenAndLandscape, requestPersistentStorage } from '../platform/pwa';
import { WebAudioSoundPlayer } from '../audio/sound';
import type { SoundName } from '../core/types';
import { loadBlockTextures } from './atlas';
import { renderBlockIcon } from './blockIcons';
import { applyUiAssets } from './uiAssets';
import { SOUNDS } from '../assets/manifest';
import { BlockHighlight } from './highlight';
import { BreakParticles } from './particles';
import { CreditsPanel, isStartScreenVisible, setStartScreenModeIcons, setStartScreenWearIcon, showNoWebGlScreen, showStartScreen } from './screens';
import type { Look } from './look/look';
import type { LookPanelHandle } from './look/panel';
import { renderLookPortrait } from './look/preview';
import { loadLook, saveLook } from './look/store';
import { CREDITS_TEXT } from './credits';
import { DebugOverlay } from './debug';
import { PixelRatioAdjuster } from './pixelRatio';
import { WorldMap } from './map/map';
import { AnimalSystem } from './animals/system';
import { ANIMALS, ANIMAL_IDS, ANIMAL_LABELS, animalKindOf, isAnimalId, validateAnimals } from './animals/kinds';
import { renderAnimalIcons } from './animals/icons';
import { CropGrower, isPlantable } from './farm/crops';
import { createGameSky } from './sky/sky';
import { UNDERWATER_COLOR, UnderwaterTint } from './underwater';
import { loadMode, saveMode, type GameMode } from './mode';
import { lavaBounce, lavaUnderFeet } from './monsters/logic';
import { MonsterSystem, type PlaySound } from './monsters/system';
import { renderModeIcons } from './monsters/icons';
import { PLAYER_WIDTH } from '../player/player';
import { createSeatPose, seatKind, seatPose } from '../player/seat';
import { SleepZs } from './sleepZs';
import { ThirdPersonView } from './thirdPerson';
import { BLUEPRINTS } from './blueprints/models';
import { BlueprintPlacer, UNDO_SECONDS } from './blueprints/placer';

const UNDERWATER_CLEAR = new THREE.Color(UNDERWATER_COLOR);
/** Délai minimal entre deux rebonds sur la lave (un seul son par rebond). */
const LAVA_BOUNCE_COOLDOWN = 0.3;

const SKY = 0x7ec8ff;
/** Portée de la main (blocs). */
const REACH = 6;
/**
 * Plafond du pixel ratio (perf tablette Mali-G52 / Adreno 610). Ajusté ensuite automatiquement
 * (PixelRatioAdjuster, plancher 0.75) ; `?pr=1` dans l'URL force une valeur fixe.
 */
const DEFAULT_MAX_PIXEL_RATIO = 1.25;
/**
 * Brouillard et distance de vue (monde 192 × 192) : au-delà de FOG_FAR, rien n'est visible, les
 * chunks n'y sont plus dessinés (WorldRenderer.viewDistance).
 */
const FOG_NEAR = 32;
const FOG_FAR = 90;
const CAMERA_FAR = 120;
/** Hauteur max des pieds au-dessus du haut du monde. */
const FLY_CEILING_MARGIN = 8;
/** Chunks remaillés par frame : normal / juste après une action du joueur (réponse immédiate). */
const REMESH_PER_FRAME = 2;
const REMESH_AFTER_ACTION = 8;
/** Après un changement de monde : beaucoup de chunks en attente → un peu plus par frame. */
const REMESH_BACKLOG = 4;
const REMESH_BACKLOG_THRESHOLD = 16;
/** Rayon (en chunks) remaillé tout de suite autour du joueur au chargement / nouveau monde. */
const REMESH_SYNC_RADIUS = 1;
/** Pas de dt plus grand que ça (onglet ralenti, gros à-coup). */
const MAX_FRAME_DT = 0.1;
const STEP_INTERVAL = 0.45;
/** Délai minimal entre deux « plouf » (on remonte / replonge souvent à la surface). */
const SPLASH_COOLDOWN_MS = 1000;
/** Vérification « le joueur a bougé » pour la sauvegarde. */
const MOVE_SAVE_INTERVAL = 5;
/** À cheval : vitesse de marche multipliée, yeux plus haut. */
const RIDE_SPEED = 2;
const RIDE_EYE_LIFT = 0.6;

function randomSeed(): number {
  return (Math.random() * 0x7fffffff) | 0;
}

export async function startGame(app: HTMLElement): Promise<void> {
  const params = new URLSearchParams(location.search);
  const debug = params.has('debug');
  const forcedPixelRatio = Number(params.get('pr')) > 0 ? Number(params.get('pr')) : null;

  // Mise à jour du jeu : appliquée seulement avant « jouer », sinon au prochain lancement.
  registerPwa({ canReloadNow: isStartScreenVisible });

  // Sons Kenney (manifeste) : téléchargés et décodés seulement après le premier geste.
  const sound = new WebAudioSoundPlayer(SOUNDS);
  // Icônes Kenney du HUD, images du joystick, police des crédits.
  applyUiAssets();

  // ---------- Premier geste utilisateur (une seule fois) ----------
  let gestured = false;
  const firstGesture = (): void => {
    if (gestured) return;
    gestured = true;
    sound.unlock();
    void requestFullscreenAndLandscape();
    void requestPersistentStorage();
  };
  // Filet de sécurité si le geste arrive ailleurs que sur le bouton « jouer ».
  // pointerup (pas pointerdown) : c'est lui qui active le geste utilisateur au toucher.
  window.addEventListener('pointerup', firstGesture, { capture: true, once: true });

  // ---------- Mode de jeu (calme / monstres), choisi sur l'écran d'accueil ----------
  // Mémorisé en localStorage, jamais dans la sauvegarde du monde. Appliqué à l'appui sur
  // « jouer » (applyMode est branché plus bas, une fois le jeu prêt).
  let mode: GameMode = loadMode();
  let playing = false;
  let applyMode = (): void => {};
  // Tenue du personnage : même principe (localStorage « cb-look »). Le panneau est branché plus
  // bas, une fois l'atlas chargé (avant, le bouton « tenue » ne fait rien).
  let look: Look = loadLook();
  let openWear = (): void => {};
  const startOptions = {
    mode,
    onModeChange: (m: GameMode): void => {
      mode = m;
      saveMode(m);
      sound.unlock();
      sound.play('select');
    },
    onWear: (): void => openWear(),
  };
  const startScreen = showStartScreen(
    document.body,
    () => {
      firstGesture();
      playing = true;
      applyMode();
    },
    startOptions,
  );

  // ---------- Three.js ----------
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  } catch (err) {
    // WebGL indisponible (pilote, navigateur trop ancien…) : écran simple, sans texte.
    console.error('[construction-brique] WebGL indisponible', err);
    window.removeEventListener('pointerup', firstGesture, { capture: true });
    startScreen.remove(); // l'écran de démarrage reste « affiché » pour la PWA : une mise à jour peut s'appliquer
    showNoWebGlScreen(document.body);
    return;
  }
  // Pixel ratio : forcé par ?pr=, sinon plafonné puis réglé selon le temps moyen d'image.
  const pixelRatioAdjuster = forcedPixelRatio
    ? null
    : new PixelRatioAdjuster({ initial: Math.min(window.devicePixelRatio || 1, DEFAULT_MAX_PIXEL_RATIO) });
  renderer.setPixelRatio(forcedPixelRatio ?? pixelRatioAdjuster?.value ?? 1);
  renderer.setClearColor(SKY);
  app.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, FOG_NEAR, FOG_FAR);
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, CAMERA_FAR);

  const resize = (): void => {
    const w = Math.max(1, app.clientWidth);
    const h = Math.max(1, app.clientHeight);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  resize();

  // ---------- Monde (sauvegarde ou nouvelle génération) ----------
  const [{ atlas, tiles }, store] = await Promise.all([loadBlockTextures(debug), createSaveStore()]);
  const saved = await store.load().catch(() => null);
  const world = new World();
  let seed = randomSeed();
  let restored: SavedWorld | null = null;
  /** Ancienne sauvegarde plus petite placée au centre : à réécrire à la nouvelle taille. */
  let migrated = false;
  if (saved) {
    // Une sauvegarde d'un monde plus petit (96 × 96) est replacée au centre du grand monde.
    const shift = loadSavedInto(world, saved);
    if (shift) {
      seed = saved.seed;
      restored = shiftSaved(saved, shift);
      migrated = shift.dx !== 0 || shift.dz !== 0;
    }
  }
  if (!restored) generateWorld(world, seed);

  const worldRenderer = new WorldRenderer(world, scene, atlas);
  // Rien n'est visible au-delà du brouillard : ces chunks ne sont pas dessinés.
  worldRenderer.viewDistance = FOG_FAR;
  // Meubles et portes : 3 InstancedMesh pour tous (relit le monde à chaque chargement).
  const furniture = new FurnitureRenderer(world, scene, atlas);
  // Vignettes 3D des boutons de mode (fleur, Gloup) : rendues une fois, tout est libéré aussitôt.
  if (tiles) setStartScreenModeIcons(renderModeIcons(renderer, atlas));
  // Portrait du personnage choisi (bouton « tenue ») : même principe, refait après chaque panneau.
  if (tiles) setStartScreenWearIcon(renderLookPortrait(renderer, atlas, look));

  // ---------- Ciel en blocs (décor, 1re passe de rendu : voir sky/sky.ts) ----------
  // `?nosky` : ciel uni d'avant (comparaison de perf).
  const sky = params.has('nosky') ? null : createGameSky(tiles);
  if (sky) {
    scene.background = null; // le fond est dessiné par la passe ciel
    renderer.autoClear = false;
  }

  // ---------- Joueur ----------
  const spawn = findSpawn(world);
  const player = new Player(spawn);
  player.setSpawn(spawn);
  /** Point d'apparition du monde courant (maison par défaut). */
  let spawnPoint = spawn;
  /** Maison : dernier lit où l'enfant s'est couché (null = point d'apparition). */
  let home: { x: number; y: number; z: number } | null = restored?.home ? { ...restored.home } : null;
  player.setBounds({ minX: 0, maxX: world.sizeX, minZ: 0, maxZ: world.sizeZ });
  // Plafond de vol : un peu au-dessus du monde (au-delà, on ne voit plus que le ciel).
  player.setVerticalBounds({ maxY: world.sizeY + FLY_CEILING_MARGIN });
  if (restored) {
    player.teleport(restored.player.position);
    player.state.yaw = restored.player.yaw;
    player.state.pitch = restored.player.pitch;
  }
  // Remaillage sans gel : chunks autour du joueur tout de suite, le reste au fil des frames.
  worldRenderer.rebuildAround(player.state.position, REMESH_SYNC_RADIUS);

  const inPalette = (id: number): boolean => PALETTE.includes(id as BlockId) || FURNITURE_PALETTE.includes(id as BlockId) || isAnimalId(id);
  /** Couleur d'une case de palette (bloc, meuble ou animal). */
  const paletteColor = (id: number): number => {
    const k = animalKindOf(id);
    return k ? ANIMALS[k].color : BLOCKS[id as BlockId].color;
  };
  // ---------- Animaux de la ferme (les deux modes) ----------
  const animals = new AnimalSystem(world, player, scene, atlas);
  animals.load(validateAnimals(restored?.animals));
  // Potager : les cultures poussent toutes seules.
  const crops = new CropGrower(world);
  animals.onBirth = (baby) => {
    hearts(baby.body.x, baby.body.y + 0.6, baby.body.z);
    fx('place', { blockId: BlockId.WoolWhite, rate: ANIMALS[baby.kind].pitch * 1.5, volume: 0.8 });
    autosave.markDirty();
  };
  let selected: BlockId = restored && inPalette(restored.selected) ? (restored.selected as BlockId) : PALETTE[0];

  const highlight = new BlockHighlight(scene);
  const particles = new BreakParticles(scene);
  /** Petits cœurs roses (animal nourri, naissance). */
  const hearts = (x: number, y: number, z: number): void => {
    particles.burst(Math.floor(x), Math.floor(y), Math.floor(z), 0xff6aa8);
  };

  // ---------- Sauvegarde ----------
  const currentState = (): SavedWorld => ({
    version: SAVE_VERSION,
    sizeX: world.sizeX,
    sizeY: world.sizeY,
    sizeZ: world.sizeZ,
    seed,
    // Copie partagée, recalculée seulement après un changement de bloc (sauvegarde fréquente).
    blocks: world.snapshot(),
    states: world.statesSnapshot(),
    player: {
      // Assis / couché : on sauvegarde l'endroit où l'on se relèverait (jamais dans le meuble).
      position: player.seat ? exitSpot() : { ...player.state.position },
      yaw: player.state.yaw,
      pitch: player.state.pitch,
    },
    selected,
    savedAt: Date.now(),
    ...(home ? { home: { ...home } } : {}),
    ...(animals.count ? { animals: animals.serialize() } : {}),
  });
  function exitSpot(): { x: number; y: number; z: number } {
    const out = { x: 0, y: 0, z: 0 };
    player.exitSpotInto(world, out);
    return out;
  }
  const autosave = createAutosave(store, currentState);
  world.onChange(() => autosave.markDirty());
  // Ouvrir / fermer change le tableau d'états : écriture complète (pas « joueur seul »).
  world.onStateChange(() => autosave.markDirty());
  // Monde tout juste généré (ou agrandi) : jamais écrit à cette taille, écriture complète.
  if (!restored || migrated) autosave.markDirty();

  // ---------- Sons ----------
  // Le HUD signale chaque appui (clic) ; si l'appui déclenche aussi un vrai son
  // (casser, poser, choisir un bloc…) dans la même tâche, le clic est remplacé par ce son.
  let clickPending = false;
  const sfx = (name: SoundName, blockId?: BlockId): void => {
    clickPending = false;
    sound.play(name, blockId === undefined ? undefined : { blockId });
  };
  const buttonClick = (): void => {
    clickPending = true;
    queueMicrotask(() => {
      if (clickPending) sound.play('click');
      clickPending = false;
    });
  };
  /** Sons du mode monstres et de la lave (hauteur / volume propres), qui remplacent le clic. */
  const fx: PlaySound = (name, opts) => {
    clickPending = false;
    sound.play(name, opts);
  };

  // ---------- Mode monstres (créé seulement en mode monstres) ----------
  let monsters: MonsterSystem | null = null;
  /** Un rebond (lave, poussée d'un monstre) vient d'avoir lieu : pas de 2e son de saut. */
  let quietJump = false;

  // ---------- Actions ----------
  let boostRemesh = false;
  // Objets réutilisés à chaque frame (pas d'allocation dans la boucle). Le résultat est
  // valable jusqu'au prochain appel de target().
  const lookRay = player.getLookRayInto({ origin: { x: 0, y: 0, z: 0 }, dir: { x: 0, y: 0, z: 0 } });
  const hitOut = createRaycastHit();
  const target = (): RaycastHit | null => {
    player.getLookRayInto(lookRay);
    // Couché : l'œil est dans la case du lit, qu'on traverse (on vise le plafond, les murs…).
    const seat = player.seat;
    return world.raycastInto(lookRay.origin, lookRay.dir, REACH, hitOut, seat?.lying ? seat.id : undefined);
  };

  let hud: Hud | null = null;
  const setFlyingUi = (): void => hud?.setFlying(player.flying);

  // ---------- Meubles : ouvrir / fermer, poser ----------
  const isDoor = (f: FurnitureDef): boolean => f.kind === 'door' || f.kind === 'doorGlass';
  const touchesPlayer = (ref: FurnitureRef): boolean =>
    furnitureCells(ref.def, ref.x, ref.y, ref.z, stateRot(ref.state)).some(([cx, cy, cz]) => player.wouldIntersectPlayer(cx, cy, cz));
  /**
   * Fermer sur le joueur est REFUSÉ (rien ne bouge) si le meuble deviendrait solide sur lui :
   * le plus simple et le plus sûr, il ne peut jamais être coincé dans une porte.
   */
  const canSetOpen = (ref: FurnitureRef, open: boolean): boolean =>
    open || !furnitureSolid(ref.def, ref.state & ~STATE_OPEN) || !touchesPlayer(ref);
  /** Porte double : l'autre battant (porte voisine en miroir, même orientation, même hauteur). */
  const doorPartner = (ref: FurnitureRef): FurnitureRef | null => {
    if (!isDoor(ref.def)) return null;
    const rot = stateRot(ref.state);
    const right = stateVariant(ref.state);
    const [nx, nz] = right ? leftNeighbor(ref.x, ref.z, rot) : rightNeighbor(ref.x, ref.z, rot);
    const p = world.furnitureAt(nx, ref.y, nz);
    if (!p || !isDoor(p.def) || p.y !== ref.y || stateRot(p.state) !== rot || stateVariant(p.state) === right) return null;
    return p;
  };
  const toggleFurniture = (x: number, y: number, z: number): void => {
    const ref = world.furnitureAt(x, y, z);
    if (!ref || !ref.def.openable) return;
    const open = !stateOpen(ref.state);
    if (!canSetOpen(ref, open)) return;
    world.setFurnitureOpen(ref.x, ref.y, ref.z, open);
    const partner = doorPartner(ref);
    if (partner && canSetOpen(partner, open)) world.setFurnitureOpen(partner.x, partner.y, partner.z, open);
    sfx(open ? 'open' : 'close');
  };
  // ---------- S'asseoir / se coucher (chaises, canapés, tabouret, lits) ----------
  const poseOut = createSeatPose();
  /**
   * POSER en visant un siège : s'y asseoir (ou s'y coucher). Sur le même meuble : se relever.
   * Refusé si un bloc plein est juste au-dessus de l'assise (la caméra y serait).
   */
  const useSeat = (x: number, y: number, z: number): boolean => {
    const ref = world.furnitureAt(x, y, z);
    if (!ref) return false;
    const kind = seatKind(ref.def);
    if (!kind) return false;
    const cur = player.seat;
    if (cur && cur.id === ref.def.id && cur.mx === ref.x && cur.my === ref.y && cur.mz === ref.z) {
      player.standUp(world);
      return true;
    }
    const pose = seatPose(ref.def, ref.x, ref.y, ref.z, stateRot(ref.state), [x, y, z], poseOut);
    if (!pose) return false;
    if (kind === 'sit' && world.isSolid(pose.cx, pose.cy + 1, pose.cz)) return false;
    const wasFlying = player.flying;
    player.sit(pose);
    if (pose.lying) {
      // Se coucher dans un lit en fait la « maison » (bouton maison de la carte).
      home = exitSpot();
      autosave.markDirty();
    }
    if (wasFlying) setFlyingUi();
    fx('place', { blockId: BlockId.WoolWhite, rate: pose.lying ? 0.7 : 0.85, volume: 0.6 });
    return true;
  };

  /** Pose du meuble choisi, case maître (x, y, z) ; l'avant fait face au joueur. */
  const placeFurniture = (x: number, y: number, z: number, normalY: number): boolean => {
    const f = furnitureDef(selected);
    if (!f) return false;
    const rot = rotFromYaw(player.state.yaw);
    let variant = false;
    if (f.kind === 'trapdoor') {
      // Contre un côté, ou au fond d'un trou : en haut de la case, au ras du plancher.
      const walled = [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => world.getBlock(x + dx, y, z + dz) !== BlockId.Air);
      variant = normalY !== 1 || walled;
    } else if (isDoor(f)) {
      // Une porte posée à droite d'une porte « gonds à gauche » s'ouvre en miroir : porte double.
      const [lx, lz] = leftNeighbor(x, z, rot);
      const n = world.furnitureAt(lx, y, lz);
      variant = !!n && isDoor(n.def) && n.y === y && stateRot(n.state) === rot && !stateVariant(n.state);
    }
    return world.placeFurniture(x, y, z, selected, rot, variant, (cx, cy, cz) => player.wouldIntersectPlayer(cx, cy, cz));
  };

  /**
   * Assis / couché (vue 3e personne, sans croix de visée) : CASSER et POSER relèvent l'enfant.
   * Le bouton maintenu ne casse / ne pose rien ensuite tant qu'il n'est pas relâché.
   */
  let standLatch = false;
  const standFromAction = (repeat: boolean | undefined): boolean => {
    if (!repeat) standLatch = false;
    else if (standLatch) return true;
    if (!player.seat) return false;
    if (!repeat) {
      player.standUp(world);
      standLatch = true;
    }
    return true;
  };
  /** FRAPPER : assis / couché (épée masquée), il relève l'enfant comme CASSER et POSER. */
  const strikeOrStand = (): void => {
    if (player.seat) player.standUp(world);
    else monsters?.strike();
  };


  // ---------- Plans (bâtiments tout faits) : fantôme, pose, annulation ----------
  let undoShown = false;
  const placer = new BlueprintPlacer({
    world,
    scene,
    kid: player,
    clearMonsters: (x0, y0, z0, x1, y1, z1) => {
      animals.clearBox(x0, y0, z0, x1, y1, z1);
      return monsters?.clearBox(x0, y0, z0, x1, y1, z1);
    },
    sound: (kind) => {
      if (kind === 'place') {
        // Son doux : le « nouveau monde » adouci, et un toc de bois.
        fx('newWorld', { volume: 0.45, rate: 1.15 });
        fx('place', { blockId: BlockId.Planks, rate: 0.8, volume: 0.7 });
      } else if (kind === 'undo') fx('break', { blockId: BlockId.Planks, rate: 0.8, volume: 0.6 });
      else if (kind === 'turn') fx('select', { rate: 1.1, volume: 0.7 });
      else fx('click', { rate: 0.6, volume: 0.6 });
    },
    onUi: ({ plan, undo }) => {
      hud?.setPlanSelected(plan);
      hud?.setPlanMode(plan !== null);
      if (undo !== undoShown) {
        undoShown = undo;
        hud?.setUndoVisible(undo, UNDO_SECONDS);
      }
    },
    onWorldEdited: () => (boostRemesh = true),
  });
  /** Vignettes des plans : rendues une seule fois, au premier affichage de l'onglet. */
  let planThumbsDone = false;
  const showPlanThumbs = (): void => {
    if (planThumbsDone || !hud) return;
    planThumbsDone = true;
    const h = hud;
    // Une vignette par image (pas d'à-coup : chaque plan est posé dans un petit monde puis rendu).
    const nextFrame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));
    void import('./blueprints/thumbs')
      .then(async ({ renderThumbnails }) => {
        for (let i = 0; i < BLUEPRINTS.length; i++) {
          await nextFrame();
          if (contextLost) { i--; continue; }
          const [cv] = renderThumbnails(renderer, atlas, [BLUEPRINTS[i]]);
          if (!cv) continue;
          h.setPlanThumb(i, cv);
          if (i === 0) h.setTabIcon('plans', cv);
        }
      })
      .catch((err: unknown) => console.warn('[plans] vignettes indisponibles', err));
  };

  const actions: GameActions = {
    breakBlock(repeat) {
      if (placer.active) return; // pose d'un plan en cours : CASSER est masqué
      if (standFromAction(repeat)) return;
      const hit = target();
      // Un animal visé (plus près que le bloc) : il repart en « pouf ».
      const ai = animals.pick(lookRay.origin, lookRay.dir, hit ? hit.distance : REACH);
      if (ai >= 0) {
        const a = animals.remove(ai)!;
        particles.burst(Math.floor(a.body.x), Math.floor(a.body.y + 0.3), Math.floor(a.body.z), ANIMALS[a.kind].color);
        fx('place', { blockId: BlockId.WoolWhite, rate: ANIMALS[a.kind].pitch * 1.2, volume: 0.7 });
        autosave.markDirty();
        return;
      }
      if (!hit) return;
      const [x, y, z] = hit.block;
      // Une case de meuble : tout le meuble est enlevé (voir World.setBlock).
      if (!world.setBlock(x, y, z, BlockId.Air)) return; // ex. socle indestructible
      particles.burst(x, y, z, BLOCKS[hit.id].color);
      sfx('break', hit.id);
      boostRemesh = true;
    },
    placeBlock(repeat) {
      if (placer.active) return; // pose d'un plan en cours : POSER est masqué
      if (standFromAction(repeat)) return;
      const hit = target();
      // Un animal visé (plus près que le bloc) : on le nourrit (cœurs ; il suit l'enfant).
      const fed = repeat ? -1 : animals.pick(lookRay.origin, lookRay.dir, hit ? hit.distance : REACH);
      if (fed >= 0 && animals.canRide(animals.animals[fed])) {
        // Cheval adulte : on monte dessus (le bouton « Descendre » apparaît).
        const h = animals.animals[fed];
        const p = player.state.position;
        if (player.fitsAt(world, h.body.x, h.body.y, h.body.z)) player.teleport({ x: h.body.x, y: h.body.y, z: h.body.z });
        player.state.yaw = h.yaw + Math.PI;
        animals.mount(fed);
        // Le cheval vient sous l'enfant s'il ne pouvait pas se mettre à sa place.
        h.body.x = p.x;
        h.body.y = p.y;
        h.body.z = p.z;
        fx('place', { blockId: BlockId.WoolWhite, rate: ANIMALS.horse.pitch, volume: 0.8 });
        syncRiding();
        return;
      }
      if (fed >= 0) {
        const a = animals.feed(fed)!;
        hearts(a.body.x, a.body.y + a.body.h, a.body.z);
        fx('place', { blockId: BlockId.WoolWhite, rate: ANIMALS[a.kind].pitch * 1.3, volume: 0.6 });
        return;
      }
      if (!hit) return;
      // Culture mûre visée : récolte (elle repart du semis).
      if (isCrop(hit.id) && crops.isRipe(hit.block[0], hit.block[1], hit.block[2])) {
        if (!repeat && crops.harvest(hit.block[0], hit.block[1], hit.block[2])) {
          particles.burst(hit.block[0], hit.block[1], hit.block[2], BLOCKS[hit.id].color);
          fx('break', { blockId: BlockId.Leaves, rate: 1.2, volume: 0.7 });
        }
        return;
      }
      // Viser une porte, une trappe, un portillon, une armoire, un coffre : POSER l'ouvre / le ferme
      // (une fois par appui : la répétition du bouton maintenu ne fait rien).
      if (isOpenable(hit.id) && !placesOnTop(hit.id, hit.normal[1])) {
        if (!repeat) toggleFurniture(hit.block[0], hit.block[1], hit.block[2]);
        return;
      }
      // Viser une chaise, un canapé, un tabouret, un lit : s'asseoir / se coucher (ou se relever).
      if (seatKind(furnitureDef(hit.id))) {
        if (!repeat) useSeat(hit.block[0], hit.block[1], hit.block[2]);
        return;
      }
      const x = hit.block[0] + hit.normal[0];
      const y = hit.block[1] + hit.normal[1];
      const z = hit.block[2] + hit.normal[2];
      if (!world.inBounds(x, y, z)) return;
      // Case libre : air, ou eau (on construit sous l'eau : le bloc remplace l'eau).
      const current = world.getBlock(x, y, z);
      if (current !== BlockId.Air && current !== BlockId.Water) return;
      const kind = animalKindOf(selected);
      if (kind) {
        // Animal : un par appui (pas de répétition), au milieu de la case visée.
        if (repeat || !animals.spawn(kind, x + 0.5, y, z + 0.5, player.state.yaw + Math.PI)) return;
        particles.burst(x, y, z, ANIMALS[kind].color);
        fx('place', { blockId: BlockId.WoolWhite, rate: ANIMALS[kind].pitch, volume: 0.8 });
        autosave.markDirty();
        return;
      }
      if (isCrop(selected)) {
        // Semis : seulement sur l'herbe ou la terre, qui devient de la terre labourée.
        const ground = world.getBlock(x, y - 1, z);
        if (!isPlantable(ground)) return;
        if (!world.placeFurniture(x, y, z, selected, 0)) return;
        if (ground === BlockId.Grass) world.setBlock(x, y - 1, z, BlockId.Dirt);
      } else if (furnitureDef(selected)) {
        // Meuble : toutes ses cases libres, dans le monde et hors du joueur, sinon rien.
        if (!placeFurniture(x, y, z, hit.normal[1])) return;
      } else {
        if (player.wouldIntersectPlayer(x, y, z)) return;
        if (!world.setBlock(x, y, z, selected)) return;
      }
      sfx('place', selected);
      boostRemesh = true;
    },
    selectBlock(id) {
      selected = id;
      sfx('select');
      autosave.markDirty('player');
    },
    newWorld() {
      // Copie du monde actuel dans l'emplacement « précédent » (restaurable depuis la zone
      // parents). Instantané pris AVANT la régénération ; écriture en tâche de fond, échec ignoré.
      if (hasPreviousSlot(store)) {
        const snapshot = currentState();
        void store
          .savePrevious(snapshot)
          .then(() => credits.setRestoreAvailable(true))
          .catch((err: unknown) => console.warn('[nouveau monde] copie du monde précédent impossible', err));
      }
      seed = randomSeed();
      placer.reset(); // plus rien à annuler dans l'ancien monde
      generateWorld(world, seed);
      animals.load([]);
      const s = findSpawn(world);
      player.setSpawn(s);
      spawnPoint = s;
      home = null;
      player.teleport(s);
      worldRenderer.rebuildAround(s, REMESH_SYNC_RADIUS);
      monsters?.reset();
      player.state.yaw = 0;
      player.state.pitch = 0;
      if (player.flying) {
        player.toggleFly();
        setFlyingUi();
      }
      autosave.markDirty();
      void autosave.flush();
      sfx('newWorld');
    },
    // Appelé par le bouton vol du HUD ; renvoie l'état réel, que le HUD affiche.
    toggleFly() {
      player.toggleFly();
      return player.flying;
    },
  };

  // ---------- Entrées ----------
  // Élément = conteneur #app (et non le canvas) : InputManager y ajoute le visuel du joystick,
  // qui ne s'afficherait pas comme enfant d'un <canvas>.
  const input = new InputManager(app, {
    onPrimary: () => actions.breakBlock(),
    onSecondary: () => actions.placeBlock(),
    onSlot: (i) => hud?.selectIndex(i),
    onScroll: (d) => hud?.selectRelative(d),
    onStrike: () => strikeOrStand(),
    onToggleFly: () => {
      player.toggleFly();
      setFlyingUi();
    },
  });

  // ---------- HUD, crédits ----------
  /** Remplace le monde en cours par une sauvegarde (blocs, graine, joueur, bloc choisi). */
  const applySaved = (saved: SavedWorld): boolean => {
    const shift = loadSavedInto(world, saved);
    if (!shift) return false;
    const s = shiftSaved(saved, shift);
    seed = s.seed;
    placer.reset();
    spawnPoint = findSpawn(world);
    player.setSpawn(spawnPoint);
    home = s.home ? { ...s.home } : null;
    animals.load(validateAnimals(s.animals));
    player.teleport(s.player.position);
    worldRenderer.rebuildAround(s.player.position, REMESH_SYNC_RADIUS);
    monsters?.reset();
    player.state.yaw = s.player.yaw;
    player.state.pitch = s.player.pitch;
    // Comme « nouveau monde » : on arrive dans le monde restauré à pied.
    if (player.flying) {
      player.toggleFly();
      setFlyingUi();
    }
    if (inPalette(s.selected)) {
      selected = s.selected as BlockId;
      hud?.select(selected, false);
    }
    return true;
  };

  // Restaurer = échanger courant ↔ précédent (un 2e appui annule la restauration).
  let restoring = false;
  const restorePrevious = async (): Promise<void> => {
    if (restoring || !hasPreviousSlot(store)) return;
    restoring = true;
    credits.setRestoreBusy(true);
    try {
      await autosave.flush(); // aucune écriture du monde actuel ne doit passer APRÈS l'échange
      const back = await store.swapWithPrevious(currentState());
      if (!back) return;
      if (!applySaved(back)) {
        // Monde précédent inutilisable : on remet les deux emplacements comme avant (sinon le
        // monde en cours, rangé dans « précédent », serait remplacé au prochain chargement).
        await store.swapWithPrevious(back).catch(() => null);
        return;
      }
      // Réécrit le monde restauré : écrase une éventuelle écriture lancée pendant l'échange.
      autosave.markDirty();
      void autosave.flush();
      sfx('newWorld');
    } catch (err) {
      console.warn('[restauration] échec', err);
    } finally {
      restoring = false;
      credits.setRestoreBusy(false);
    }
  };
  const refreshRestoreButton = (): void => {
    if (!hasPreviousSlot(store)) return;
    void store.hasPrevious().then((has) => credits.setRestoreAvailable(has), () => {});
  };

  const credits = new CreditsPanel(document.body, CREDITS_TEXT, {
    onRestorePrevious: () => void restorePrevious(),
    onHome: () => showHome(),
  });
  refreshRestoreButton();
  hud = new Hud(document.body, actions, PALETTE, paletteColor, {
    initialSelected: selected,
    furniturePalette: FURNITURE_PALETTE,
    animalPalette: [...ANIMAL_IDS, ...CROPS],
    animalLabels: ANIMAL_LABELS,
    initialSoundOn: sound.enabled,
    onJumpChange: (down) => input.setButton('jump', down),
    onDescendChange: (down) => input.setButton('descend', down),
    onCredits: () => {
      refreshRestoreButton();
      credits.show();
    },
    onSoundToggle: (on) => {
      sound.setEnabled(on);
      sound.unlock();
    },
    onButtonPress: buttonClick,
    onStrike: () => strikeOrStand(),
    plans: {
      labels: BLUEPRINTS.map((b) => b.name),
      onShow: showPlanThumbs,
      onSelect: (i) => {
        placer.select(i);
        if (i !== null) fx('select');
      },
      onTurn: () => placer.turn(),
      onConfirm: () => placer.confirm(),
      onCancel: () => placer.cancel(),
      onUndo: () => placer.undo(),
    },
  });
  // Vignettes de la palette (mini-cubes avec les vraies tuiles) ; le HUD les reprend aussi
  // sur la pastille du bouton POSER.
  if (tiles) {
    for (const id of PALETTE) {
      const icon = renderBlockIcon(id, tiles);
      if (icon) hud.setBlockIcon(id, icon);
    }
    const cube = renderBlockIcon(BlockId.Grass, tiles);
    if (cube) hud.setTabIcon('blocks', cube);
  }
  // Meubles : mini-rendus Three hors écran (une fois), avec les vraies recettes.
  const furnitureIcons = renderFurnitureIcons(renderer, atlas, [...FURNITURE_PALETTE, ...CROPS]);
  for (const [id, url] of furnitureIcons) hud.setBlockIcon(id, url);
  const chair = furnitureIcons.get(BlockId.ChairRed);
  if (chair) hud.setTabIcon('furniture', chair);
  const animalIcons = renderAnimalIcons(renderer, atlas);
  for (const [id, url] of animalIcons) hud.setBlockIcon(id as BlockId, url);
  const cowIcon = animalIcons.get(ANIMAL_IDS[0]);
  if (cowIcon) hud.setTabIcon('animals', cowIcon);

  // ---------- Cheval monté ----------
  const dismountBtn = document.createElement('button');
  dismountBtn.className = 'cb-dismount';
  dismountBtn.type = 'button';
  dismountBtn.textContent = '🐴 Descendre';
  dismountBtn.setAttribute('aria-label', 'Descendre du cheval');
  dismountBtn.hidden = true;
  dismountBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  dismountBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!animals.riding) return;
    animals.dismount();
    fx('select', { rate: 0.8, volume: 0.6 });
    syncRiding();
  });
  document.body.appendChild(dismountBtn);
  /** Accorde le joueur et le bouton à l'état « à cheval » (descend tout seul en vol ou assis). */
  function syncRiding(): void {
    if (animals.riding && (player.flying || player.seat)) animals.dismount();
    const riding = !!animals.riding;
    player.speedFactor = riding ? RIDE_SPEED : 1;
    player.eyeLift = riding ? RIDE_EYE_LIFT : 0;
    if (dismountBtn.hidden === riding) dismountBtn.hidden = !riding;
  }

  // ---------- Carte (petite carte, grande carte, aller à la maison / à un drapeau) ----------
  /** Point libre (pieds et tête hors des blocs pleins) en montant à partir de `t`. */
  const freeSpot = (t: { x: number; y: number; z: number }): { x: number; y: number; z: number } => {
    let y = Math.max(1, Math.floor(t.y));
    while (y < world.sizeY + 2 && (world.isSolid(t.x, y, t.z) || world.isSolid(t.x, y + 1, t.z))) y++;
    return { x: t.x, y, z: t.z };
  };
  const worldMap = new WorldMap(document.body, {
    world,
    player: () => ({ x: player.state.position.x, z: player.state.position.z, yaw: player.state.yaw }),
    home: () => home ?? spawnPoint,
    onTap: () => fx('click'),
    onOpen: () => hud?.releaseAllPresses(),
    onTeleport: (t) => {
      placer.cancel();
      player.teleport(freeSpot(t));
      fx('newWorld', { volume: 0.5, rate: 1.3 });
      autosave.markDirty('player');
    },
  });

  const debugOverlay = debug
    ? new DebugOverlay(document.body, renderer, worldRenderer.stats, () => {
        const p = player.state.position;
        const fs = furniture.stats;
        return `\npos        ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}${player.flying ? ' (vol)' : ''}\nseed       ${seed}\npr mode    ${forcedPixelRatio ? 'forcé (?pr)' : 'auto'}\nciel       ${sky ? `${sky.lastCalls} draw calls · ${sky.triangles} tri` : 'aucun'}\nmeubles : ${fs.instances} instances · ${fs.drawCalls} draw calls (${fs.furniture} meubles)\nmode       ${mode}${monsters ? ` · ${monsters.aliveCount} monstres · ${monsters.paves} pavés (1 draw call)` : ''}`;
      })
    : null;

  // ---------- Mode : application, retour à l'écran d'accueil ----------
  applyMode = (): void => {
    if (mode === 'monsters' && !monsters) {
      monsters = new MonsterSystem(scene, atlas, world, player, fx, { onKidPushed: () => (quietJump = true) });
    } else if (mode === 'calm' && monsters) {
      monsters.dispose();
      monsters = null;
    }
    hud?.setStrikeVisible(mode === 'monsters');
  };
  // « Jouer » déjà appuyé pendant le chargement : on applique le mode maintenant.
  if (playing) applyMode();
  /** Écran d'accueil rouvert en cours de partie (zone parents) : jeu en pause, choix du mode. */
  let homeVisible = false;
  const showHome = (): void => {
    if (homeVisible) return;
    homeVisible = true;
    hud?.releaseAllPresses();
    void autosave.flush();
    startOptions.mode = mode;
    showStartScreen(
      document.body,
      () => {
        homeVisible = false;
        last = performance.now();
        applyMode();
      },
      startOptions,
    );
  };

  // ---------- Boucle ----------
  let raf = 0;
  // Contexte WebGL perdu (GPU réinitialisé, appli en arrière-plan sur Android) : on empêche
  // l'abandon définitif (preventDefault) et on remaille tout quand il revient.
  let contextLost = false;
  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    worldRenderer.rebuildAll();
  });
  let last = performance.now();
  let stepTimer = 0;
  let wasOnGround = player.onGround;
  let wasInWater = player.inWater;
  let lastSplash = -Infinity;
  const underwater = new UnderwaterTint(scene);
  let moveSaveTimer = 0;
  const lastSavedPos = { x: player.state.position.x, y: player.state.position.y, z: player.state.position.z };
  let lavaCooldown = 0;
  const bounce = { x: 0, y: 0, z: 0 };
  let wasSeated = false;
  const sleepZs = new SleepZs(scene);
  // Vue 3e personne assis / couché (mannequin créé au premier siège seulement).
  const thirdPerson = new ThirdPersonView(scene, atlas, world, look);
  let reticleShown = true;
  const eyePos = { x: 0, y: 0, z: 0 };

  // ---------- Panneau « tenue » (écran d'accueil) ----------
  // Module chargé et panneau créé au premier appui ; tout est libéré à la fermeture.
  let wearPanel: LookPanelHandle | null = null;
  let wearLoading = false;
  const setLook = (l: Look): void => {
    look = l;
    saveLook(l);
    thirdPerson.setLook(l);
  };
  openWear = (): void => {
    if (wearPanel || wearLoading) return;
    wearLoading = true;
    sound.unlock();
    sound.play('select');
    import('./look/panel')
      .then(({ openLookPanel }) => {
        // L'écran d'accueil a pu disparaître pendant le chargement : on n'ouvre plus rien.
        if (!document.querySelector('.cb-start:not(.is-leaving)')) return;
        wearPanel = openLookPanel(document.body, {
          atlas,
          look,
          onChange: setLook,
          onTap: () => sound.play('select'),
          onClose: (l) => {
            wearPanel = null;
            setLook(l);
            last = performance.now();
            if (tiles) setStartScreenWearIcon(renderLookPortrait(renderer, atlas, l));
          },
        });
      })
      .catch((err: unknown) => console.warn('[tenue] panneau indisponible', err))
      .finally(() => (wearLoading = false));
  };

  const frame = (now: number): void => {
    raf = requestAnimationFrame(frame);
    // Panneau « tenue » ouvert (sur l'écran d'accueil, qui cache le monde) : le jeu ne dessine
    // rien, seul l'aperçu du panneau tourne.
    if (wearPanel) return;
    const frameMs = now - last;
    const dt = Math.min(Math.max(frameMs / 1000, 0), MAX_FRAME_DT);
    last = now;
    // Pas de mesure pendant un remaillage en cours (démarrage, nouveau monde) : coût passager.
    const pr = worldRenderer.stats.pending === 0 ? pixelRatioAdjuster?.sample(frameMs) : null;
    if (pr) renderer.setPixelRatio(pr);

    // Écran d'accueil rouvert en cours de partie : le monde est en pause derrière.
    if (!homeVisible) {
      // Assis / couché : glisser fait tourner la caméra 3e personne (le regard est consommé).
      thirdPerson.takeLook(player.seat, input.state.look);
      player.update(dt, input.state, world);
    }
    input.consumeLook();
    player.applyToCamera(camera);
    thirdPerson.update(homeVisible ? 0 : dt, player.seat, player.state.position, player.state.yaw, camera);
    if (reticleShown === thirdPerson.active) {
      reticleShown = !thirdPerson.active;
      hud?.setReticleVisible(reticleShown);
    }

    // Sons de pas et de saut.
    const p = player.state.position;
    const speed = Math.hypot(player.velocity.x, player.velocity.z);
    if (player.onGround && !player.flying && !player.inWater && speed > 0.5) {
      stepTimer += dt;
      if (stepTimer >= STEP_INTERVAL) {
        stepTimer = 0;
        sfx('step', world.getBlock(p.x, p.y - 0.05, p.z));
      }
    } else {
      stepTimer = STEP_INTERVAL * 0.6; // le premier pas arrive vite à la reprise
    }
    if (wasOnGround && !player.onGround && !player.flying && !player.inWater && !player.climbing && player.velocity.y > 0 && !quietJump) sfx('jump');
    quietJump = false;
    wasOnGround = player.onGround;
    // Eau : « plouf » à l'entrée (pas plus d'une fois par seconde), voile bleu tête sous l'eau.
    if (player.inWater && !wasInWater && now - lastSplash > SPLASH_COOLDOWN_MS) {
      lastSplash = now;
      sfx('splash');
    }
    wasInWater = player.inWater;
    // Lave (les deux modes) : debout dessus, l'enfant rebondit vers la terre ferme, sans dégât.
    lavaCooldown -= dt;
    if (!player.flying && !player.seat && player.onGround && lavaCooldown <= 0 && lavaUnderFeet(world, p.x, p.y, p.z, PLAYER_WIDTH / 2)) {
      lavaCooldown = LAVA_BOUNCE_COOLDOWN;
      lavaBounce(world, p.x, p.y, p.z, bounce);
      player.impulse(bounce.x, bounce.y, bounce.z);
      quietJump = true;
      fx('jump', { rate: 1.35, volume: 0.6 });
      fx('splash', { rate: 1.6, volume: 0.35 });
      particles.burst(Math.floor(p.x), Math.floor(p.y - 0.05), Math.floor(p.z), BLOCKS[BlockId.Lava].color);
    }
    underwater.update(player.headInWater && !player.flying);
    // Assis / couché : petit son doux en se relevant ; « Z » au-dessus de la tête couchée.
    const seat = player.seat;
    if (wasSeated && !seat) fx('select', { rate: 0.9, volume: 0.5 });
    wasSeated = !!seat;
    sleepZs.update(dt, !!seat?.lying && !homeVisible, player.getEyePositionInto(eyePos), seat ? seat.yaw : 0);

    // Sauvegarde si le joueur a bougé (toutes les ~5 s).
    moveSaveTimer += dt;
    if (moveSaveTimer >= MOVE_SAVE_INTERVAL) {
      moveSaveTimer = 0;
      if (Math.hypot(p.x - lastSavedPos.x, p.y - lastSavedPos.y, p.z - lastSavedPos.z) > 0.25) {
        lastSavedPos.x = p.x;
        lastSavedPos.y = p.y;
        lastSavedPos.z = p.z;
        autosave.markDirty('player'); // position seule : les blocs ne sont pas réécrits
      }
    }

    // Monstres (mode monstres seulement) : simulation puis pavés à dessiner.
    syncRiding();
    if (!homeVisible) {
      animals.update(dt);
      crops.update(dt);
    }
    animals.emit(camera);
    if (monsters) {
      if (!homeVisible) monsters.update(dt);
      monsters.emit(camera);
    }
    // Plans : le fantôme suit le regard (pas pendant l'écran d'accueil) ; ↶ expire après 8 s.
    if (!homeVisible) placer.update(now);
    worldMap.update(now);
    highlight.update(thirdPerson.active || placer.active ? null : target());
    particles.update(dt);
    furniture.update(dt);
    worldRenderer.update(
      boostRemesh
        ? REMESH_AFTER_ACTION
        : worldRenderer.stats.pending > REMESH_BACKLOG_THRESHOLD
          ? REMESH_BACKLOG
          : REMESH_PER_FRAME,
      p,
    );
    boostRemesh = false;
    worldRenderer.cull(camera.position);
    // Étincelles des blocs précieux : horloge du matériau gemme.
    worldRenderer.setTime(now / 1000);

    sky?.update(dt);
    if (!contextLost) {
      if (sky && underwater.isActive) {
        // Tête sous l'eau : pas de ciel, fond bleu uni (autoClear est coupé quand le ciel existe).
        renderer.setClearColor(UNDERWATER_CLEAR);
        renderer.clear();
      } else {
        sky?.render(renderer, camera);
      }
      renderer.render(scene, camera);
      // Épée en main : 1re personne seulement.
      if (!thirdPerson.active) monsters?.renderHand(renderer, camera);
    }
    debugOverlay?.frame();
  };

  const start = (): void => {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };
  const stop = (): void => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  if (!document.hidden) start();

  // Accès console (débogage, tests navigateur) : seulement avec ?debug ou en développement.
  if (debug || import.meta.env.DEV) Object.assign(window, {
    __game: { world, player, hud, input, actions, furniture, autosave, store, sound, renderer, worldRenderer, scene, camera, credits, worldMap, animals, crops, get home() { return home; }, get seed() { return seed; }, get selected() { return selected; },
      // Mode monstres (tests navigateur) : système courant (null en mode calme), mode, bascule.
      get monsters() { return monsters; },
      get mode() { return mode; },
      setMode(m: GameMode) { mode = m; saveMode(m); applyMode(); },
      // S'asseoir / se coucher (tests navigateur) : pose actuelle (null debout), siège en (x, y, z).
      get seat() { return player.seat; },
      // Vue 3e personne (assis / couché) : orbite, distance, transition.
      thirdPerson,
      sit(x: number, y: number, z: number) { return useSeat(x, y, z); },
      standUp() { player.standUp(world); },
      showHome,
      // Tenue du personnage (tests navigateur) : choix courant, panneau ouvert ou non.
      get look() { return look; },
      get wearPanel() { return wearPanel; },
      openWear() { openWear(); },
      // Plans (tests navigateur) : pose directe au coin (x, y, z) tourné de rot, annulation, état.
      blueprints: {
        placer,
        ids: BLUEPRINTS.map((b) => b.id),
        place(id: string, x: number, y: number, z: number, rot = 0) { return placer.placeAt(id, x, y, z, rot); },
        undo() { return placer.undo(); },
        select(id: string | null) {
          const i = id === null ? -1 : BLUEPRINTS.findIndex((b) => b.id === id);
          if (i >= 0) hud?.setTab('plans');
          placer.select(i >= 0 ? i : null);
        },
        turn() { placer.turn(); },
        confirm() { return placer.confirm(); },
        get aim() { return placer.currentAim; },
        get canUndo() { return placer.canUndo; },
      },
    },
  });
}
