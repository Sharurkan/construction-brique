import { describe, expect, it } from 'vitest';
import { BlockId, SAVE_VERSION, type SavedWorld } from '../core/types';
import { loadSavedInto, shiftSaved } from './resize';
import { World } from './world';
import { CORE_SIZE, generateWorld, pondLayout } from './worldgen';

const isTree = (id: number): boolean => id === BlockId.Log || id === BlockId.Leaves;

function savedOf(w: World, seed: number): SavedWorld {
  return {
    version: SAVE_VERSION,
    sizeX: w.sizeX,
    sizeY: w.sizeY,
    sizeZ: w.sizeZ,
    seed,
    blocks: w.serialize(),
    states: w.states.slice(),
    player: { position: { x: 50.5, y: 16, z: 40.5 }, yaw: 1, pitch: 0 },
    selected: BlockId.Brick,
    savedAt: 1,
  };
}

describe('grand monde : cœur identique à l’ancien monde 96 × 96', () => {
  for (const seed of [1, 7, 42, 2024]) {
    it(`terrain du cœur inchangé (hors arbres), seed ${seed}`, () => {
      const small = new World(CORE_SIZE, 48, CORE_SIZE);
      generateWorld(small, seed);
      const big = new World(192, 48, 192);
      const o = (192 - CORE_SIZE) / 2;
      generateWorld(big, seed, { noTrees: { x0: o, z0: o, x1: o + CORE_SIZE - 1, z1: o + CORE_SIZE - 1 } });
      let diff = 0;
      for (let y = 0; y < 48; y++) {
        for (let z = 0; z < CORE_SIZE; z++) {
          for (let x = 0; x < CORE_SIZE; x++) {
            const a = small.getBlock(x, y, z);
            const b = big.getBlock(x + o, y, z + o);
            if (isTree(a) || isTree(b)) continue;
            if (a !== b) diff++;
          }
        }
      }
      expect(diff).toBe(0);
    });
  }

  it('étangs : aucun dans un monde 96 × 96, plusieurs autour du cœur, avec de l’eau', () => {
    expect(pondLayout(96, 96, 5)).toEqual([]);
    const ponds = pondLayout(192, 192, 5);
    expect(ponds.length).toBeGreaterThanOrEqual(3);
    const w = new World(192, 48, 192);
    generateWorld(w, 5);
    for (const p of ponds) {
      expect(Math.max(Math.abs(p.x + 0.5 - 96), Math.abs(p.z + 0.5 - 96))).toBeGreaterThan(CORE_SIZE / 2 + 12);
      expect(w.getBlock(p.x, 11, p.z)).toBe(BlockId.Water);
    }
  });

  it('collines de l’extérieur : jamais trop près du plafond', () => {
    const w = new World(192, 48, 192);
    generateWorld(w, 99);
    for (let z = 0; z < 192; z++) {
      for (let x = 0; x < 192; x++) {
        let top = 47;
        while (top > 0 && w.getBlock(x, top, z) === BlockId.Air) top--;
        expect(top).toBeLessThan(48 - 3);
      }
    }
  });
});

describe('loadSavedInto', () => {
  it('même taille : chargement direct, sans décalage', () => {
    const a = new World(32, 16, 32);
    a.setBlock(3, 4, 5, BlockId.Brick);
    const b = new World(32, 16, 32);
    expect(loadSavedInto(b, savedOf(a, 1))).toEqual({ dx: 0, dz: 0 });
    expect(b.getBlock(3, 4, 5)).toBe(BlockId.Brick);
  });

  it('ancien monde 96 × 96 : recopié au centre (blocs, meubles), joueur décalé', () => {
    const old = new World(96, 48, 96);
    generateWorld(old, 3);
    old.setBlock(10, 30, 20, BlockId.Gold);
    old.setBlock(95, 30, 95, BlockId.Brick); // coin : doit survivre
    expect(old.placeFurniture(40, 30, 40, BlockId.BedRed, 1)).toBe(true);
    const saved = savedOf(old, 3);
    const big = new World(192, 48, 192);
    const shift = loadSavedInto(big, saved);
    expect(shift).toEqual({ dx: 48, dz: 48 });
    expect(big.getBlock(58, 30, 68)).toBe(BlockId.Gold);
    expect(big.getBlock(143, 30, 143)).toBe(BlockId.Brick);
    expect(big.furnitureAt(88, 30, 88)?.def.id).toBe(BlockId.BedRed);
    // Tout le cœur est l'ancien monde, à l'identique.
    for (let y = 0; y < 48; y++) for (let z = 0; z < 96; z++) for (let x = 0; x < 96; x++) {
      if (old.getBlock(x, y, z) !== big.getBlock(x + 48, y, z + 48)) throw new Error(`diff ${x},${y},${z}`);
    }
    // Dehors : un vrai terrain (bedrock au fond, du sol dessus).
    expect(big.getBlock(5, 0, 5)).toBe(BlockId.Bedrock);
    expect(big.getBlock(5, 5, 5)).not.toBe(BlockId.Air);
    const s = shiftSaved(saved, shift!);
    expect(s.player.position).toEqual({ x: 98.5, y: 16, z: 88.5 });
    expect(saved.player.position.x).toBe(50.5); // original intact
  });

  it('monde plus grand que le monde actuel : refusé, rien ne change', () => {
    const big = new World(64, 16, 64);
    const small = new World(32, 16, 32);
    small.setBlock(1, 1, 1, BlockId.Brick);
    expect(loadSavedInto(small, savedOf(big, 1))).toBeNull();
    expect(small.getBlock(1, 1, 1)).toBe(BlockId.Brick);
  });
});
