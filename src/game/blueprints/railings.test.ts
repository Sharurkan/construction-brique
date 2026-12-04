/**
 * Rambardes : à l'étage, on ne peut pas tomber dans une trémie d'escalier en marchant (seule
 * l'arrivée de l'escalier y donne accès) ; les plans restent accessibles (voir blueprints.test.ts).
 */
import { describe, expect, it } from 'vitest';
import { BlockId } from '../../core/types';
import { BLOCKS } from '../../engine/blocks';
import { BLUEPRINTS } from './models';

describe('rambardes autour des trémies', () => {
  for (const bp of BLUEPRINTS) {
    it(`${bp.name} : trémies bordées de barrières, de murs ou de marches`, () => {
      const at = (x: number, y: number, z: number): BlockId =>
        x >= 0 && y >= 0 && z >= 0 && x < bp.sx && y < bp.sy && z < bp.sz ? (bp.blocks[x + bp.sx * (z + bp.sz * y)] as BlockId) : BlockId.Air;
      const fence = new Set(bp.furniture.filter((f) => f.id === BlockId.Fence).map((f) => `${f.x},${f.y},${f.z}`));
      for (const w of bp.wells) {
        const open = new Set([...w.cells, ...w.landing].map(([x, z]) => `${x},${z}`));
        for (const [hx, hz] of w.cells) {
          if (at(hx, w.y, hz) !== BlockId.Air) continue;
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const x = hx + dx;
            const z = hz + dz;
            const y = w.y + 1;
            if (open.has(`${x},${z}`)) continue;
            // Case de plancher libre au bord du trou = on pourrait y tomber : interdit.
            const walkable =
              BLOCKS[at(x, w.y, z)].solid && !BLOCKS[at(x, y, z)].solid && !BLOCKS[at(x, y + 1, z)].solid && !fence.has(`${x},${y},${z}`);
            expect(walkable, `${bp.id} : case (${x},${y},${z}) au bord de la trémie y=${w.y}`).toBe(false);
          }
        }
      }
    });
  }

  it('les plans à étages ont des barrières d’escalier', () => {
    for (const id of ['hotel', 'tour', 'ecole', 'phare', 'cabane']) {
      const bp = BLUEPRINTS.find((b) => b.id === id)!;
      expect(bp.wells.length, id).toBeGreaterThan(0);
      const railings = bp.furniture.filter((f) => f.id === BlockId.Fence && bp.wells.some((w) => f.y === w.y + 1));
      expect(railings.length, id).toBeGreaterThan(0);
    }
  });
});
