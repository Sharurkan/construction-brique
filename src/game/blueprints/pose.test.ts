import { describe, expect, it } from 'vitest';
import { BlockId } from '../../core/types';
import { World } from '../../engine/world';
import { blueprintById, BLUEPRINTS } from './models';
import { aimBlueprint, aimRot, entranceSpot, kidFits, placeBlueprint, undoBlueprint } from './pose';
import { rotateCell } from './format';

/** Monde plat : socle y = 0, pierre, herbe à y = 7. */
function flatWorld(): World {
  const w = new World(96, 48, 96);
  for (let y = 0; y <= 7; y++) for (let z = 0; z < 96; z++) for (let x = 0; x < 96; x++) w.setBlockRaw(x, y, z, y === 7 ? BlockId.Grass : y === 0 ? BlockId.Bedrock : BlockId.Stone);
  return w;
}

const feet = { x: 48.5, y: 8, z: 48.5 };

describe('pose d’un plan dans le jeu', () => {
  it('fantôme devant l’enfant, entrée tournée vers lui, jamais sur lui', () => {
    const w = flatWorld();
    for (const bp of BLUEPRINTS) {
      for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.3]) {
        const a = aimBlueprint(w, bp, 0, feet, yaw);
        expect(a.valid, `${bp.id} yaw ${yaw}`).toBe(true);
        expect(a.placement.oy).toBe(7);
        // L'entrée est entre l'enfant et le bâtiment : plus proche de l'enfant que le centre.
        const p = a.placement;
        const [ex, ez] = rotateCell(bp, bp.entrance.x, bp.entrance.z, p.rot);
        const cx = p.ox + p.sx / 2;
        const cz = p.oz + p.sz / 2;
        const dEntrance = Math.hypot(p.ox + ex + 0.5 - feet.x, p.oz + ez + 0.5 - feet.z);
        expect(dEntrance, `${bp.id} yaw ${yaw}`).toBeLessThan(Math.hypot(cx - feet.x, cz - feet.z));
      }
    }
  });

  it('quart de tour : la rotation suit le bouton', () => {
    expect(aimRot(0, 0)).toBe(0);
    expect(aimRot(0, 1)).toBe(1);
    expect(aimRot(Math.PI / 2, 3)).toBe(0);
  });

  it('refusée sur l’enfant, trop haut ; décalée au bord du monde', () => {
    const w = flatWorld();
    const castle = blueprintById('chateau')!;
    // Enfant collé au bord, regard vers le bord : le château est ramené dans le monde… sur lui.
    const edge = aimBlueprint(w, castle, 0, { x: 2.5, y: 8, z: 1.5 }, 0);
    expect(edge.placement.adjusted).toBe(true);
    expect(edge.placement.oz).toBe(0);
    expect(edge.valid).toBe(false);
    expect(edge.refusal).toBe('kid');
    // Montagne : la tour dépasserait le haut du monde.
    for (let y = 8; y < 40; y++) for (let z = 20; z < 50; z++) for (let x = 30; x < 70; x++) w.setBlockRaw(x, y, z, BlockId.Stone);
    const high = aimBlueprint(w, blueprintById('tour')!, 0, { x: 50.5, y: 40, z: 49.5 }, 0);
    expect(high.valid).toBe(false);
    expect(high.refusal).toBe('high');
  });

  it('pose et annulation exactes, socle intact, refuge à l’entrée libre', () => {
    const w = flatWorld();
    // Un creux et une colline dans l'emprise, une porte ouverte.
    for (let y = 3; y <= 7; y++) w.setBlockRaw(46, y, 40, BlockId.Air);
    for (let y = 8; y <= 12; y++) w.setBlockRaw(50, y, 38, BlockId.Dirt);
    w.placeFurniture(44, 8, 36, BlockId.DoorWood, 1);
    w.setFurnitureOpen(44, 8, 36, true);
    const before = w.serialize();
    const states = w.states.slice();
    for (const id of ['hotel', 'chateau']) {
      const bp = blueprintById(id)!;
      const a = aimBlueprint(w, bp, 0, feet, 0);
      expect(a.valid).toBe(true);
      const rec = placeBlueprint(w, bp, a.placement)!;
      expect(rec.changed).toBeGreaterThan(100);
      for (let z = 0; z < 96; z++) for (let x = 0; x < 96; x++) expect(w.getBlock(x, 0, z)).toBe(BlockId.Bedrock);
      const spot = entranceSpot(w, bp, a.placement)!;
      expect(spot).not.toBeNull();
      expect(kidFits(w, spot.x, spot.y, spot.z)).toBe(true);
      expect(spot.y).toBe(8);
      undoBlueprint(w, rec);
      expect(Array.from(w.serialize())).toEqual(Array.from(before));
      expect(Array.from(w.states)).toEqual(Array.from(states));
    }
  });
});
