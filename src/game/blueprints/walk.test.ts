/**
 * Les escaliers marchent VRAIMENT : on pose le plan dans un monde, on ouvre ses portes, et le vrai
 * joueur du jeu (player/player.ts, auto-saut des marches d'un bloc) suit un chemin jusqu'en haut.
 */
import { describe, expect, it } from 'vitest';
import { BlockId } from '../../core/types';
import { World } from '../../engine/world';
import { Player } from '../../player/player';
import { blueprintById } from './models';
import { fitPlacement, stampBlueprint } from './stamp';

function setup(id: string): { w: World; ox: number; oy: number; oz: number } {
  const w = new World(64, 48, 64);
  for (let y = 0; y <= 7; y++) for (let z = 0; z < 64; z++) for (let x = 0; x < 64; x++) w.setBlockRaw(x, y, z, y === 7 ? BlockId.Grass : BlockId.Stone);
  const bp = blueprintById(id)!;
  const p = fitPlacement(w, bp, 0, 32, 30);
  stampBlueprint(w, bp, p);
  for (const f of bp.furniture) if (f.id !== BlockId.Fence) w.setFurnitureOpen(p.ox + f.x, p.oy + f.y, p.oz + f.z, true);
  return { w, ox: p.ox, oy: p.oy, oz: p.oz };
}

/**
 * Marche de point en point (coordonnées locales) ; renvoie la hauteur locale des pieds à l'arrivée.
 * Un point [x, z, s] : on avance vers lui pendant s secondes, même bloqué (grimper une échelle).
 */
function walk(id: string, path: Array<[number, number] | [number, number, number]>): number {
  const { w, ox, oy, oz } = setup(id);
  const [sx, sz] = path[0];
  const player = new Player({ x: ox + sx, y: oy + 1, z: oz + sz });
  const input = { move: { x: 0, z: 0 }, look: { yaw: 0, pitch: 0 }, jump: false };
  const dt = 1 / 60;
  for (const [tx, tz, hold] of path.slice(1)) {
    let t = 0;
    for (;;) {
      const pos = player.state.position;
      const dx = ox + tx - pos.x;
      const dz = oz + tz - pos.z;
      if (hold !== undefined ? t >= hold : Math.hypot(dx, dz) < 0.25) {
        if (hold !== undefined) t = 0;
        break;
      }
      if (hold !== undefined) {
        t += dt;
        input.look.yaw = Math.atan2(-dx, -dz) - player.state.yaw;
        input.move.z = 1;
        player.update(dt, input, w);
        continue;
      }
      if ((t += dt) > 6) throw new Error(`${id} : bloqué avant (${tx}, ${tz}), pieds en ${pos.x.toFixed(2)} ${(pos.y - oy).toFixed(2)} ${pos.z.toFixed(2)}`);
      // Regard vers le point (yaw 0 = −Z), on avance.
      input.look.yaw = Math.atan2(-dx, -dz) - player.state.yaw;
      input.move.z = Math.min(1, Math.hypot(dx, dz) * 2 + 0.3);
      player.update(dt, input, w);
    }
  }
  for (let i = 0; i < 30; i++) player.update(dt, { move: { x: 0, z: 0 }, look: { yaw: 0, pitch: 0 }, jump: false }, w);
  return Math.round(player.state.position.y - oy);
}

describe('escaliers des plans, avec le vrai joueur', () => {
  it('hôtel : du hall au 3e étage', () => {
    const path: Array<[number, number]> = [[8, 13.5], [8, 8.5], [5.5, 4.5], [1.5, 1.5]];
    for (let f = 0; f < 3; f++) {
      if (f % 2 === 0) path.push([1.5, 1.5], [2.5, 1.5], [3.5, 1.5], [4.5, 1.5], [5.5, 1.5], [5.5, 2.5]);
      else path.push([5.5, 2.5], [4.5, 2.5], [3.5, 2.5], [2.5, 2.5], [1.5, 2.5], [1.5, 1.5]);
    }
    expect(walk('hotel', path)).toBe(13);
  });

  it('tour moderne : jusqu’au dernier étage', () => {
    const path: Array<[number, number]> = [[6, 12.5], [6, 8.5], [2.5, 2.5]];
    for (let f = 0; f < 3; f++) {
      if (f % 2 === 0) path.push([2.5, 2.5], [3.5, 2.5], [4.5, 2.5], [5.5, 2.5], [6.5, 2.5], [6.5, 3.5]);
      else path.push([6.5, 3.5], [5.5, 3.5], [4.5, 3.5], [3.5, 3.5], [2.5, 3.5], [2.5, 2.5]);
    }
    expect(walk('tour', path)).toBe(13);
  });

  it('phare : colimaçon jusqu’à la lanterne', () => {
    const c = 6;
    const ring: Array<[number, number]> = [
      [c, c + 2], [c + 1, c + 2], [c + 2, c + 2], [c + 2, c + 1], [c + 2, c], [c + 2, c - 1], [c + 2, c - 2], [c + 1, c - 2],
      [c, c - 2], [c - 1, c - 2], [c - 2, c - 2], [c - 2, c - 1], [c - 2, c], [c - 2, c + 1],
    ];
    const path: Array<[number, number]> = [[c + 0.5, 13.5], [c + 0.5, c + 4.5], ...ring.map(([x, z]): [number, number] => [x + 0.5, z + 0.5])];
    expect(walk('phare', path)).toBe(14);
  });

  it('cabane : échelle contre le tronc jusque dans la cabane', () => {
    const path: Array<[number, number] | [number, number, number]> = [[7.5, 14.5], [6.5, 9.5], [6.5, 8.6], [6.5, 7.5, 3.5], [8.5, 9]];
    expect(walk('cabane', path)).toBe(8);
  });

  it('tour de guet : échelle intérieure jusqu’à la vigie', () => {
    const path: Array<[number, number] | [number, number, number]> = [[3.5, 8.5], [3.5, 3.5], [3.5, 2.6], [3.5, 1.5, 5], [3.5, 4.5]];
    expect(walk('guet', path)).toBe(11);
  });

  it('pont : on monte la rampe et on traverse la rivière', () => {
    const path: Array<[number, number]> = [[3.5, 19.5], [3.5, 9.5]];
    expect(walk('pont', path)).toBe(4);
    expect(walk('pont', [[3.5, 19.5], [3.5, 1.5]])).toBe(1);
  });

  it('bateau : du ponton à la cabine puis sur le pont', () => {
    const path: Array<[number, number]> = [[4.5, 18.5], [4.5, 13.5], [4.5, 10.5], [4.5, 7.5], [3.5, 3.5]];
    expect(walk('bateau', path)).toBe(1);
  });

  it('château : de la porte au chemin de ronde', () => {
    const path: Array<[number, number]> = [[12, 24.5], [12, 19.5], [6.5, 4.5], [6.5, 3.5], [7.5, 3.5], [8.5, 3.5], [9.5, 3.5], [10.5, 3.5], [11.5, 3.5], [12.5, 3.5], [12.5, 1.5], [15.5, 1.5]];
    expect(walk('chateau', path)).toBe(7);
  });

  it('école : du hall à l’étage', () => {
    const path: Array<[number, number]> = [[4, 11.5], [4, 6.5], [1.5, 1.5], [2.5, 1.5], [3.5, 1.5], [4.5, 1.5], [5.5, 1.5], [6.5, 3.5]];
    expect(walk('ecole', path)).toBe(5);
  });
});
