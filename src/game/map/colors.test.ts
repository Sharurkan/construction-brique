import { describe, expect, it } from 'vitest';
import { BlockId } from '../../core/types';
import { BLOCKS } from '../../engine/blocks';
import { World } from '../../engine/world';
import { MAP_OUTSIDE, columnColor, columnFlags } from './colors';

describe('carte : couleurs et drapeaux', () => {
  it('colonne vide = fond ; sinon la couleur du bloc le plus haut, plus claire en hauteur', () => {
    const w = new World(16, 32, 16);
    expect(columnColor(w, 1, 1)).toBe(MAP_OUTSIDE);
    w.setBlockRaw(1, 5, 1, BlockId.Grass);
    w.setBlockRaw(2, 25, 2, BlockId.Grass);
    const low = columnColor(w, 1, 1);
    const high = columnColor(w, 2, 2);
    expect(low).not.toBe(BLOCKS[BlockId.Grass].color);
    expect(((high >> 8) & 255)).toBeGreaterThan((low >> 8) & 255);
  });

  it('un drapeau ne cache pas le sol ; il est listé une fois (case maître)', () => {
    const w = new World(16, 32, 16);
    w.setBlockRaw(3, 10, 3, BlockId.Stone);
    const ground = columnColor(w, 3, 3);
    expect(w.placeFurniture(3, 11, 3, BlockId.FlagBlue, 0)).toBe(true);
    expect(columnColor(w, 3, 3)).toBe(ground);
    expect(columnFlags(w, 3, 3)).toEqual([{ x: 3, y: 11, z: 3, id: BlockId.FlagBlue }]);
    w.setBlock(3, 12, 3, BlockId.Air); // casser le haut du mât enlève tout le drapeau
    expect(columnFlags(w, 3, 3)).toEqual([]);
  });

  it('eau : plus sombre quand elle est profonde', () => {
    const w = new World(16, 32, 16);
    w.setBlockRaw(1, 10, 1, BlockId.Water);
    for (let y = 6; y <= 10; y++) w.setBlockRaw(2, y, 2, BlockId.Water);
    expect(columnColor(w, 2, 2) & 255).toBeLessThan(columnColor(w, 1, 1) & 255);
  });
});
