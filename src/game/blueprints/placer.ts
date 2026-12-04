/**
 * PLANS dans le jeu : choix d'un plan, fantôme qui suit le regard, ⟳ / ✔ / ✖, pose « aplanir »,
 * ↶ annuler (8 s, la dernière pose seulement) et filets de sécurité (enfant, monstres).
 * Le HUD n'est qu'une vue : le jeu le synchronise via `onUi`.
 */
import type * as THREE from 'three';
import type { Rot } from '../../engine/furniture';
import type { World } from '../../engine/world';
import { rotatedSize, type Blueprint } from './format';
import { Ghost } from './ghost';
import { BLUEPRINTS } from './models';
import {
  aimBlueprint,
  checkPlacement,
  entranceSpot,
  freeSpotAbove,
  kidFits,
  placeBlueprint,
  touchedBox,
  undoBlueprint,
  type Aim,
  type Feet,
} from './pose';
import type { Placement, UndoRecord } from './stamp';

/** Durée pendant laquelle ↶ reste proposé après une pose. */
export const UNDO_SECONDS = 8;

export interface PlacerKid {
  readonly state: { position: Feet; yaw: number };
  readonly seat: unknown;
  standUp(world: World): void;
  teleport(p: Feet): void;
  isStuck(world: World): boolean;
}

export interface PlacerDeps {
  world: World;
  scene: THREE.Scene;
  kid: PlacerKid;
  /** Monstres présents (mode monstres) : pouf dans l'emprise. */
  clearMonsters?: (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => void;
  /** Sons : pose réussie, refus, quart de tour, annulation. */
  sound: (kind: 'place' | 'refuse' | 'turn' | 'undo') => void;
  /** État à afficher : plan choisi (index) ou null, annulation possible. */
  onUi: (ui: { plan: number | null; undo: boolean }) => void;
  /** Après une pose / annulation (remaillage plus rapide pendant quelques images). */
  onWorldEdited?: () => void;
}

export class BlueprintPlacer {
  private ghost: Ghost | null = null;
  private plan: number | null = null;
  private userRot = 0;
  private aim: Aim | null = null;
  private last: { rec: UndoRecord; until: number; bp: Blueprint; p: Placement } | null = null;

  constructor(private readonly deps: PlacerDeps) {}

  /** Plans proposés, dans l'ordre de la palette. */
  get plans(): readonly Blueprint[] {
    return BLUEPRINTS;
  }

  /** Index du plan en cours de pose (fantôme affiché), ou null. */
  get current(): number | null {
    return this.plan;
  }

  get active(): boolean {
    return this.plan !== null;
  }

  /** Dernière visée (fantôme) : placement et validité. */
  get currentAim(): Aim | null {
    return this.aim;
  }

  get canUndo(): boolean {
    return this.last !== null;
  }

  /** Choisit un plan (fantôme), ou range le fantôme (null). */
  select(index: number | null): void {
    const next = index !== null && index >= 0 && index < BLUEPRINTS.length ? index : null;
    this.plan = next;
    this.userRot = 0;
    this.aim = null;
    if (next === null && this.ghost) this.ghost.visible = false;
    this.sync();
  }

  /** ⟳ un quart de tour. */
  turn(): void {
    if (this.plan === null) return;
    this.userRot = (this.userRot + 1) & 3;
    this.deps.sound('turn');
  }

  /** ✖ range le fantôme. */
  cancel(): void {
    this.select(null);
  }

  /** ✔ pose le plan à l'endroit du fantôme (si vert). */
  confirm(now = performance.now()): boolean {
    if (this.plan === null) return false;
    this.update(now);
    const aim = this.aim;
    if (!aim || !aim.valid) {
      this.deps.sound('refuse');
      return false;
    }
    const ok = this.stamp(BLUEPRINTS[this.plan], aim.placement, now);
    if (ok) this.select(null);
    return ok;
  }

  /**
   * Pose directe (tests navigateur) : coin (ox, oy, oz) de la boîte tournée de `rot`. Mêmes
   * refus que le fantôme (sur l'enfant, hors du monde, trop haut).
   */
  placeAt(id: string, ox: number, oy: number, oz: number, rot: number, now = performance.now()): boolean {
    const bp = BLUEPRINTS.find((b) => b.id === id);
    if (!bp) return false;
    const r = (rot & 3) as Rot;
    const { sx, sz } = rotatedSize(bp, r);
    const p: Placement = { ox, oy, oz, rot: r, sx, sz, ok: true, adjusted: false };
    const check = checkPlacement(this.deps.world, bp, p, this.deps.kid.state.position);
    if (!check.valid) return false;
    return this.stamp(bp, p, now);
  }

  /** ↶ annule la dernière pose (une seule fois). */
  undo(): boolean {
    const last = this.last;
    if (!last) return false;
    const { world, kid } = this.deps;
    this.last = null;
    undoBlueprint(world, last.rec);
    const b = last.rec.box;
    this.deps.clearMonsters?.(b.x0, b.y0, b.z0, b.x1, b.y1, b.z1);
    // L'enfant était peut-être entré : s'il est maintenant dans un bloc (colline revenue), on le
    // remonte au premier endroit libre au-dessus de lui.
    this.rescueKid(() => {
      const f = kid.state.position;
      return freeSpotAbove(world, f.x, f.y, f.z);
    });
    this.deps.sound('undo');
    this.deps.onWorldEdited?.();
    this.sync();
    return true;
  }

  /** Monde remplacé (nouveau monde, restauration) : plus rien à annuler, fantôme rangé. */
  reset(): void {
    this.last = null;
    this.select(null);
  }

  /** À chaque image : le fantôme suit le regard ; ↶ disparaît après UNDO_SECONDS. */
  update(now = performance.now()): void {
    if (this.last && now >= this.last.until) {
      this.last = null;
      this.sync();
    }
    if (this.plan === null) return;
    const bp = BLUEPRINTS[this.plan];
    const kid = this.deps.kid.state;
    this.aim = aimBlueprint(this.deps.world, bp, this.userRot, kid.position, kid.yaw);
    const p = this.aim.placement;
    if (!this.ghost) this.ghost = new Ghost(this.deps.scene);
    this.ghost.setPlan(bp, p.rot);
    this.ghost.place(p.ox, p.oy, p.oz, this.aim.valid);
    this.ghost.visible = true;
  }

  dispose(): void {
    this.ghost?.dispose();
    this.ghost = null;
  }

  // ---------- interne ----------

  private stamp(bp: Blueprint, p: Placement, now: number): boolean {
    const { world, kid } = this.deps;
    // Assis / couché : on se relève d'abord (le siège peut être dans l'emprise).
    if (kid.seat) kid.standUp(world);
    const rec = placeBlueprint(world, bp, p);
    if (!rec) {
      this.deps.sound('refuse');
      return false;
    }
    const b = touchedBox(bp, p);
    this.deps.clearMonsters?.(b.x0, b.y0, b.z0, b.x1, b.y1, b.z1);
    // Ne devrait pas arriver (pose refusée sur l'enfant) : s'il est dans un bloc, à l'entrée.
    this.rescueKid(() => entranceSpot(world, bp, p));
    this.last = { rec, until: now + UNDO_SECONDS * 1000, bp, p };
    this.deps.sound('place');
    this.deps.onWorldEdited?.();
    this.sync();
    return true;
  }

  private rescueKid(spot: () => Feet | null): void {
    const { world, kid } = this.deps;
    const f = kid.state.position;
    if (kidFits(world, f.x, f.y, f.z) && !kid.isStuck(world)) return;
    const s = spot();
    if (s) kid.teleport(s);
  }

  private sync(): void {
    this.deps.onUi({ plan: this.plan, undo: this.last !== null });
  }
}
