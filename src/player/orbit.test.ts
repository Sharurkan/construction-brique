import { describe, expect, it } from 'vitest';
import { BlockId } from '../core/types';
import { furnitureDef } from '../engine/furniture';
import {
  KID_LIE_HEAD_HEIGHT,
  KID_SEAT_HEIGHT,
  ORBIT_DISTANCE,
  ORBIT_MIN_DISTANCE,
  ORBIT_PITCH_MAX,
  ORBIT_PITCH_MIN,
  applyOrbitLook,
  boxBlocked,
  freeOrbitDistance,
  kidSeatPose,
  orbitDefaults,
  orbitOffsetInto,
  orbitPositionInto,
  orbitTarget,
  smoothOrbitDistance,
  type CellBlocked,
} from './orbit';
import { seatPose } from './seat';

const v = () => ({ x: 0, y: 0, z: 0 });
const none: CellBlocked = () => false;

describe('kidSeatPose', () => {
  it('assis sur chaise, canapé, tabouret (hauteur de l\'assise), couché sur le lit', () => {
    expect(kidSeatPose(furnitureDef(BlockId.ChairRed))).toEqual({ lying: false, height: KID_SEAT_HEIGHT.chair });
    expect(kidSeatPose(furnitureDef(BlockId.SofaBlue))).toEqual({ lying: false, height: KID_SEAT_HEIGHT.sofa });
    expect(kidSeatPose(furnitureDef(BlockId.Stool))).toEqual({ lying: false, height: KID_SEAT_HEIGHT.stool });
    expect(kidSeatPose(furnitureDef(BlockId.BedRed))).toEqual({ lying: true, height: KID_LIE_HEAD_HEIGHT });
  });

  it('rien pour un meuble qui n\'est pas un siège', () => {
    expect(kidSeatPose(furnitureDef(BlockId.Stone))).toBeNull();
    expect(kidSeatPose(undefined)).toBeNull();
  });

  it('les hanches sont sur l\'assise (entre 0,4 et 0,7 bloc)', () => {
    for (const h of Object.values(KID_SEAT_HEIGHT)) {
      expect(h).toBeGreaterThan(0.4);
      expect(h).toBeLessThan(0.7);
    }
  });
});

describe('orbite', () => {
  it('assis : la caméra part DEVANT l\'enfant, de 3/4, un peu au-dessus (on voit le visage)', () => {
    for (let rot = 0; rot < 4; rot++) {
      const seat = seatPose(furnitureDef(BlockId.ChairRed)!, 10, 5, 10, rot, null)!;
      const o = orbitDefaults(seat, { yaw: 0, pitch: 0 });
      const off = orbitOffsetInto(o.yaw, o.pitch, v());
      // Avant de l'enfant : (−sin yaw, −cos yaw).
      const fx = -Math.sin(seat.yaw), fz = -Math.cos(seat.yaw);
      const front = (off.x * fx + off.z * fz) / Math.hypot(off.x, off.z);
      expect(front).toBeGreaterThan(0.7); // devant…
      expect(front).toBeLessThan(0.95); // …mais de côté (3/4)
      expect(off.y).toBeGreaterThan(0.2);
      expect(off.y).toBeLessThan(0.5);
    }
  });

  it('couché : vue plus en hauteur, cible au milieu du corps (vers les pieds)', () => {
    const bed = seatPose(furnitureDef(BlockId.BedBlue)!, 10, 5, 10, 0, null)!;
    const chair = seatPose(furnitureDef(BlockId.ChairRed)!, 10, 5, 10, 0, null)!;
    expect(orbitDefaults(bed, { yaw: 0, pitch: 0 }).pitch).toBeGreaterThan(orbitDefaults(chair, { yaw: 0, pitch: 0 }).pitch + 0.4);
    const t = orbitTarget(bed, v());
    // rot 0 : avant = +Z, l'enfant regarde vers les pieds du lit.
    expect(t.z).toBeGreaterThan(bed.z + 0.3);
    expect(t.x).toBeCloseTo(bed.x);
    expect(t.y).toBeGreaterThan(bed.y + 0.5);
    expect(t.y).toBeLessThan(bed.y + 1);
  });

  it('position = cible + direction × distance (direction unitaire)', () => {
    const off = orbitOffsetInto(1.1, 0.4, v());
    expect(Math.hypot(off.x, off.y, off.z)).toBeCloseTo(1);
    const p = orbitPositionInto({ x: 1, y: 2, z: 3 }, 1.1, 0.4, 3.5, v());
    expect(Math.hypot(p.x - 1, p.y - 2, p.z - 3)).toBeCloseTo(3.5);
    // yaw 0, pitch 0 : caméra côté +Z (elle regarde vers −Z, comme le joueur à yaw 0).
    const q = orbitPositionInto({ x: 0, y: 0, z: 0 }, 0, 0, 2, v());
    expect(q.z).toBeCloseTo(2);
    expect(q.x).toBeCloseTo(0);
  });

  it('glisser : yaw libre (bouclé), pitch borné', () => {
    const o = { yaw: 3, pitch: 0.5 };
    applyOrbitLook(o, 0.5, 0);
    expect(o.yaw).toBeCloseTo(3.5 - Math.PI * 2);
    applyOrbitLook(o, 0, -10); // regarder très bas = caméra très haut
    expect(o.pitch).toBe(ORBIT_PITCH_MAX);
    applyOrbitLook(o, 0, 10);
    expect(o.pitch).toBe(ORBIT_PITCH_MIN);
    applyOrbitLook(o, NaN, NaN);
    expect(Number.isFinite(o.yaw)).toBe(true);
  });
});

describe('anti-murs', () => {
  const target = { x: 10.5, y: 6.05, z: 10.5 };

  it('rien autour : distance pleine', () => {
    expect(freeOrbitDistance(none, target, 0, 0.3, ORBIT_DISTANCE)).toBe(ORBIT_DISTANCE);
  });

  it('un mur derrière la caméra la rapproche, sans jamais entrer dans le bloc', () => {
    // Mur plein en z = 12 (la caméra est côté +Z à yaw 0).
    const wall: CellBlocked = (_x, _y, z) => z === 12;
    const d = freeOrbitDistance(wall, target, 0, 0, ORBIT_DISTANCE);
    expect(d).toBeLessThan(1.5);
    expect(d).toBeGreaterThanOrEqual(ORBIT_MIN_DISTANCE);
    const p = orbitPositionInto(target, 0, 0, d, v());
    expect(p.z).toBeLessThan(12);
    expect(boxBlocked(wall, p.x, p.y, p.z, 0.05)).toBe(false);
  });

  it('un plafond bas rapproche une caméra en hauteur', () => {
    const ceiling: CellBlocked = (_x, y) => y === 8;
    const d = freeOrbitDistance(ceiling, target, 0.5, 1.0, ORBIT_DISTANCE);
    const p = orbitPositionInto(target, 0.5, 1.0, d, v());
    expect(p.y).toBeLessThan(8);
    expect(d).toBeLessThan(ORBIT_DISTANCE);
  });

  it('coin étroit : distance minimale si ce point est libre', () => {
    // Mur à 0,7 bloc : le cube de la caméra le touche avant 0,6, mais le point à 0,6 est libre.
    const wall: CellBlocked = (_x, _y, z) => z === 11;
    const d = freeOrbitDistance(wall, { x: 10.5, y: 6.5, z: 10.3 }, 0, 0, ORBIT_DISTANCE);
    expect(d).toBe(ORBIT_MIN_DISTANCE);
  });

  it('jamais dans un bloc, même si le minimum l\'est : on reste plus près', () => {
    const wall: CellBlocked = (_x, _y, z) => z === 10 + 1; // face à 0,2 de la cible
    const t = { x: 10.5, y: 6.5, z: 10.8 };
    const d = freeOrbitDistance(wall, t, 0, 0, ORBIT_DISTANCE);
    expect(d).toBeLessThan(0.2);
    const p = orbitPositionInto(t, 0, 0, d, v());
    expect(wall(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z))).toBe(false);
  });

  it('la cible elle-même n\'est jamais gênée par un bloc voisin effleuré', () => {
    // Bloc juste à côté de la tête, hors de la trajectoire.
    const side: CellBlocked = (x, y, z) => x === 11 && y === 6 && z === 10;
    expect(freeOrbitDistance(side, { x: 10.6, y: 6.5, z: 10.5 }, Math.PI, 0.3, ORBIT_DISTANCE)).toBe(ORBIT_DISTANCE);
  });

  it('lissage : se rapproche tout de suite, recule doucement', () => {
    expect(smoothOrbitDistance(3, 1, 0.016)).toBe(1);
    const back = smoothOrbitDistance(1, 3, 0.016);
    expect(back).toBeGreaterThan(1);
    expect(back).toBeLessThan(1.5);
    expect(smoothOrbitDistance(1, 3, 10)).toBe(3);
  });
});
