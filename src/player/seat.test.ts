import { describe, expect, it } from 'vitest';
import { BlockId } from '../core/types';
import { World } from '../engine/world';
import { FURNITURE, FURNITURE_PALETTE, furnitureDef, stateRot } from '../engine/furniture';
import { EYE_HEIGHT, Player, type PlayerInput } from './player';
import { createSeatPose, findExitSpot, LIE_PITCH, seatKind, seatPose, seatYaw, type SeatPose } from './seat';

/** Petit monde 16³, sol de pierre en y = 0 (on marche à y = 1). */
function room(): World {
  const w = new World(16, 16, 16);
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) w.setBlockRaw(x, 0, z, BlockId.Stone);
  return w;
}

function input(over: Partial<PlayerInput> = {}): PlayerInput {
  return { move: { x: 0, z: 0 }, look: { yaw: 0, pitch: 0 }, jump: false, ...over };
}

/** Pose sur le meuble posé en (x, y, z), visé en `hit` (défaut : la case maître). */
function poseOn(w: World, x: number, y: number, z: number, hit: [number, number, number] = [x, y, z]): SeatPose {
  const ref = w.furnitureAt(hit[0], hit[1], hit[2])!;
  return seatPose(ref.def, ref.x, ref.y, ref.z, stateRot(ref.state), hit)!;
}

/** Joueur assis sur le meuble posé en (x, y, z). */
function seatedPlayer(w: World, x: number, y: number, z: number): Player {
  const p = new Player({ x: 1.5, y: 1, z: 1.5 });
  p.setBounds({ minX: 0, maxX: 16, minZ: 0, maxZ: 16 });
  p.sit(poseOn(w, x, y, z));
  return p;
}

function fitsIn(w: World) {
  return {
    fits: (x: number, y: number, z: number) => {
      const p = new Player({ x, y, z });
      return !p.isStuck(w);
    },
    solid: (x: number, y: number, z: number) => w.isSolid(x, y, z),
  };
}

describe('sièges : quels meubles', () => {
  it('chaises, canapés et tabouret pour s’asseoir ; lits pour se coucher ; le reste non', () => {
    for (const id of [BlockId.ChairRed, BlockId.ChairYellow, BlockId.ChairGreen, BlockId.ChairBlue, BlockId.SofaRed, BlockId.SofaBlue, BlockId.Stool]) {
      expect(seatKind(furnitureDef(id))).toBe('sit');
    }
    for (const id of [BlockId.BedRed, BlockId.BedBlue]) expect(seatKind(furnitureDef(id))).toBe('lie');
    for (const id of [BlockId.Table, BlockId.Wardrobe, BlockId.DoorWood, BlockId.Rug, BlockId.Chest, BlockId.Fence]) {
      expect(seatKind(furnitureDef(id))).toBeNull();
    }
    expect(seatKind(furnitureDef(BlockId.Stone))).toBeNull();
  });

  it('tabouret : id 53, 1 case, solide comme une chaise, dans l’onglet Meubles', () => {
    expect(BlockId.Stool).toBe(53);
    const f = FURNITURE[BlockId.Stool]!;
    expect([f.w, f.d, f.h, f.solid]).toEqual([1, 1, 1, 'always']);
    expect(FURNITURE_PALETTE).toContain(BlockId.Stool);
  });
});

describe('sièges : orientation et position', () => {
  it('dos au dossier : le joueur regarde l’avant du meuble', () => {
    // yaw 0 = regarde −Z ; avant d'un meuble rot 0 = +Z.
    expect(Math.abs(seatYaw(0))).toBeCloseTo(Math.PI);
    expect(seatYaw(1)).toBeCloseTo(-Math.PI / 2); // avant +X
    expect(seatYaw(2)).toBeCloseTo(0); // avant −Z
    expect(seatYaw(3)).toBeCloseTo(Math.PI / 2); // avant −X
    for (let r = 0; r < 4; r++) {
      const y = seatYaw(r);
      // Direction du regard = avant du meuble tourné.
      const [fx, fz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][r];
      expect(-Math.sin(y)).toBeCloseTo(fx);
      expect(-Math.cos(y)).toBeCloseTo(fz);
    }
  });

  it('chaise : au centre de sa case, assis plus bas que debout', () => {
    const w = room();
    w.placeFurniture(5, 1, 5, BlockId.ChairRed, 1);
    const s = poseOn(w, 5, 1, 5);
    expect(s.lying).toBe(false);
    expect(Math.floor(s.x)).toBe(5);
    expect(Math.floor(s.z)).toBe(5);
    expect(s.y).toBe(1);
    expect(s.eye).toBeLessThan(EYE_HEIGHT);
    expect(s.eye).toBeGreaterThan(1); // l'œil reste au-dessus de la case de la chaise
    expect(s.pitch).toBe(0);
    expect(s.yaw).toBeCloseTo(seatYaw(1));
  });

  it('canapé : on s’assoit sur la place visée', () => {
    const w = room();
    w.placeFurniture(5, 1, 5, BlockId.SofaBlue, 0); // cases (5,5) et (6,5)
    expect(Math.floor(poseOn(w, 5, 1, 5, [6, 1, 5]).x)).toBe(6);
    expect(Math.floor(poseOn(w, 5, 1, 5, [5, 1, 5]).x)).toBe(5);
  });

  it('lit : couché sur la case de la tête (oreiller), regard vers le haut', () => {
    for (let r = 0; r < 4; r++) {
      const w2 = room();
      w2.placeFurniture(7, 1, 7, BlockId.BedRed, r);
      const ref = w2.furnitureAt(7, 1, 7)!;
      const s = seatPose(ref.def, 7, 1, 7, r, [7, 1, 7])!;
      expect(s.lying).toBe(true);
      expect(s.pitch).toBe(LIE_PITCH);
      expect(s.eye).toBeLessThan(1);
      // Case de la tête = case d'index 1 (celle qui n'est pas la case maître).
      expect([s.cx, s.cz]).not.toEqual([7, 7]);
      expect(w2.furnitureAt(s.cx, 1, s.cz)?.def.id).toBe(BlockId.BedRed);
      expect([Math.floor(s.x), Math.floor(s.z)]).toEqual([s.cx, s.cz]);
    }
  });

  it('pas un siège : null', () => {
    expect(seatPose(FURNITURE[BlockId.Table]!, 1, 1, 1, 0, null, createSeatPose())).toBeNull();
  });
});

describe('sièges : case de sortie', () => {
  it('devant la chaise si c’est libre', () => {
    const w = room();
    w.placeFurniture(5, 1, 5, BlockId.ChairRed, 0); // avant = +Z
    const out = { x: 0, y: 0, z: 0 };
    expect(findExitSpot(fitsIn(w), FURNITURE[BlockId.ChairRed]!, poseOn(w, 5, 1, 5), false, out)).toBe(true);
    expect(out).toEqual({ x: 5.5, y: 1, z: 6.5 });
  });

  it('devant bouché : à côté, jamais dans un bloc', () => {
    const w = room();
    w.placeFurniture(5, 1, 5, BlockId.ChairRed, 0);
    w.setBlock(5, 1, 6, BlockId.Stone); // devant
    w.setBlock(6, 1, 5, BlockId.Stone); // droite (+X pour rot 0)
    const out = { x: 0, y: 0, z: 0 };
    expect(findExitSpot(fitsIn(w), FURNITURE[BlockId.ChairRed]!, poseOn(w, 5, 1, 5), false, out)).toBe(true);
    expect(out).toEqual({ x: 4.5, y: 1, z: 5.5 }); // gauche
    expect(new Player(out).isStuck(w)).toBe(false);
  });

  it('préfère une case avec un sol à un trou', () => {
    const w = room();
    w.placeFurniture(5, 1, 5, BlockId.Stool, 0);
    w.setBlock(5, 0, 6, BlockId.Air); // trou devant
    const out = { x: 0, y: 0, z: 0 };
    findExitSpot(fitsIn(w), FURNITURE[BlockId.Stool]!, poseOn(w, 5, 1, 5), false, out);
    expect(out).toEqual({ x: 6.5, y: 1, z: 5.5 });
  });

  it('entouré de murs : au-dessus du meuble', () => {
    const w = room();
    w.placeFurniture(5, 1, 5, BlockId.Stool, 0);
    for (const [x, z] of [[4, 5], [6, 5], [5, 4], [5, 6]]) {
      w.setBlock(x, 1, z, BlockId.Stone);
      w.setBlock(x, 2, z, BlockId.Stone);
      w.setBlock(x, 3, z, BlockId.Stone);
    }
    const out = { x: 0, y: 0, z: 0 };
    expect(findExitSpot(fitsIn(w), FURNITURE[BlockId.Stool]!, poseOn(w, 5, 1, 5), false, out)).toBe(true);
    expect(out).toEqual({ x: 5.5, y: 2, z: 5.5 });
  });

  it('lit : sortie à côté de la case de la tête, hors du lit', () => {
    const w = room();
    w.placeFurniture(5, 1, 5, BlockId.BedBlue, 0); // maître (5,5), tête (5,4)
    const s = poseOn(w, 5, 1, 5);
    const out = { x: 0, y: 0, z: 0 };
    findExitSpot(fitsIn(w), FURNITURE[BlockId.BedBlue]!, s, false, out);
    expect(w.getBlock(out.x, out.y, out.z)).toBe(BlockId.Air);
    expect(new Player(out).isStuck(w)).toBe(false);
  });
});

describe('Player assis / couché', () => {
  it('assis : pas de gravité ni d’anti-blocage, œil abaissé (après la transition)', () => {
    const w = room();
    w.placeFurniture(5, 1, 5, BlockId.ChairBlue, 2);
    const p = seatedPlayer(w, 5, 1, 5);
    for (let i = 0; i < 60; i++) p.update(1 / 60, input(), w);
    expect(p.seat).not.toBeNull();
    expect(p.state.position.y).toBe(1);
    expect(p.getEyePosition().y).toBeCloseTo(1 + p.seat!.eye);
    expect(p.state.yaw).toBeCloseTo(seatYaw(2));
  });

  it('transition douce : la caméra ne saute pas d’un coup', () => {
    const w = room();
    w.placeFurniture(5, 1, 5, BlockId.ChairBlue, 0);
    const p = new Player({ x: 5.5, y: 1, z: 7.5 });
    const before = p.getEyePosition();
    p.sit(poseOn(w, 5, 1, 5));
    expect(p.getEyePosition()).toEqual(before);
    for (let i = 0; i < 6; i++) p.update(1 / 60, input(), w);
    const mid = p.getEyePosition();
    expect(mid.z).toBeLessThan(before.z);
    expect(mid.z).toBeGreaterThan(5.6);
    for (let i = 0; i < 20; i++) p.update(1 / 60, input(), w);
    expect(p.getEyePosition().z).toBeCloseTo(p.seat!.z);
  });

  it('on regarde autour en étant assis', () => {
    const w = room();
    w.placeFurniture(5, 1, 5, BlockId.Stool, 0);
    const p = seatedPlayer(w, 5, 1, 5);
    for (let i = 0; i < 30; i++) p.update(1 / 60, input(), w);
    const y0 = p.state.yaw;
    p.update(1 / 60, input({ look: { yaw: 0.3, pitch: 0 } }), w);
    expect(p.seat).not.toBeNull();
    expect(p.state.yaw).toBeCloseTo(y0 + 0.3);
  });

  it('bouger le joystick : se relève à côté', () => {
    const w = room();
    w.placeFurniture(5, 1, 5, BlockId.ChairRed, 0);
    const p = seatedPlayer(w, 5, 1, 5);
    p.update(1 / 60, input({ move: { x: 0, z: 1 } }), w);
    expect(p.seat).toBeNull();
    expect(p.isStuck(w)).toBe(false);
  });

  it('SAUTER : se relève sans sauter en plus tant qu’on le tient', () => {
    const w = room();
    w.placeFurniture(5, 1, 5, BlockId.SofaRed, 0);
    const p = seatedPlayer(w, 5, 1, 5);
    for (let i = 0; i < 30; i++) p.update(1 / 60, input({ jump: true }), w);
    expect(p.seat).toBeNull();
    expect(p.state.position.y).toBeCloseTo(1, 3);
    expect(p.onGround).toBe(true);
    expect(p.isStuck(w)).toBe(false);
  });

  it('standUp : à côté, jamais coincé, et la gravité reprend', () => {
    const w = room();
    w.placeFurniture(5, 1, 5, BlockId.BedRed, 1);
    const p = seatedPlayer(w, 5, 1, 5);
    p.standUp(w);
    expect(p.seat).toBeNull();
    expect(p.isStuck(w)).toBe(false);
    for (let i = 0; i < 30; i++) p.update(1 / 60, input(), w);
    expect(p.onGround).toBe(true);
    expect(p.getEyePosition().y - p.state.position.y).toBeCloseTo(EYE_HEIGHT);
  });

  it('le meuble disparaît : on se relève sur place', () => {
    const w = room();
    w.placeFurniture(5, 1, 5, BlockId.ChairGreen, 0);
    const p = seatedPlayer(w, 5, 1, 5);
    w.setBlock(5, 1, 5, BlockId.Air);
    p.update(1 / 60, input(), w);
    expect(p.seat).toBeNull();
    expect(Math.floor(p.state.position.x)).toBe(5);
    expect(Math.floor(p.state.position.z)).toBe(5);
    expect(p.isStuck(w)).toBe(false);
  });

  it('poussé (monstre, lave) : se relève puis l’élan s’applique', () => {
    const w = room();
    w.placeFurniture(5, 1, 5, BlockId.ChairRed, 0);
    const p = seatedPlayer(w, 5, 1, 5);
    p.impulse(3, 4, 0);
    expect(p.seat).not.toBeNull(); // traité au prochain update
    p.update(1 / 60, input(), w);
    expect(p.seat).toBeNull();
    expect(p.push.x).toBeGreaterThan(0);
    expect(p.velocity.y).toBeGreaterThan(0);
  });

  it('mode vol : se relève d’abord', () => {
    const w = room();
    w.placeFurniture(5, 1, 5, BlockId.Stool, 0);
    const p = seatedPlayer(w, 5, 1, 5);
    expect(p.toggleFly()).toBe(true);
    p.update(1 / 60, input(), w);
    expect(p.seat).toBeNull();
    expect(p.flying).toBe(true);
    expect(p.isStuck(w)).toBe(false);
  });

  it('téléporté (nouveau monde) : debout', () => {
    const w = room();
    w.placeFurniture(5, 1, 5, BlockId.Stool, 0);
    const p = seatedPlayer(w, 5, 1, 5);
    p.teleport({ x: 2.5, y: 1, z: 2.5 });
    expect(p.seat).toBeNull();
    expect(p.getEyePosition().y).toBeCloseTo(1 + EYE_HEIGHT);
  });

  it('sauvegarde : la position de sortie n’est jamais dans le meuble', () => {
    const w = room();
    w.placeFurniture(5, 1, 5, BlockId.ChairRed, 0);
    const p = seatedPlayer(w, 5, 1, 5);
    const out = { x: 0, y: 0, z: 0 };
    expect(p.exitSpotInto(w, out)).toBe(true);
    expect(new Player(out).isStuck(w)).toBe(false);
    // Même une position sauvegardée DANS le meuble ne coince pas : l'anti-blocage remonte.
    const q = new Player({ x: 5.5, y: 1, z: 5.5 });
    q.update(1 / 60, input(), w);
    expect(q.isStuck(w)).toBe(false);
  });
});
