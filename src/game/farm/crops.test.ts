import { describe, expect, it } from 'vitest';
import { BlockId } from '../../core/types';
import { CROP_RIPE, cropStage } from '../../engine/furniture';
import { World } from '../../engine/world';
import { mulberry32 } from '../../engine/worldgen';
import { CROP_STAGE_SECONDS, CropGrower } from './crops';

describe('potager', () => {
  it('une culture pousse jusqu’à mûre en quelques minutes, puis repart du semis à la récolte', () => {
    const w = new World(16, 16, 16);
    w.setBlockRaw(4, 3, 4, BlockId.Dirt);
    const g = new CropGrower(w, mulberry32(2));
    expect(w.placeFurniture(4, 4, 4, BlockId.Wheat, 0)).toBe(true);
    g.update(0); // relecture
    expect(g.cells.size).toBe(1);
    expect(cropStage(w.getState(4, 4, 4))).toBe(0);
    expect(g.harvest(4, 4, 4)).toBe(false);
    for (let t = 0; t < CROP_STAGE_SECONDS * 12; t++) g.update(1);
    expect(cropStage(w.getState(4, 4, 4))).toBe(CROP_RIPE);
    expect(g.isRipe(4, 4, 4)).toBe(true);
    expect(g.harvest(4, 4, 4)).toBe(true);
    expect(cropStage(w.getState(4, 4, 4))).toBe(0);
    expect(w.getBlock(4, 4, 4)).toBe(BlockId.Wheat);
  });

  it('suivi des cases : casser une culture la retire ; traversable', () => {
    const w = new World(16, 16, 16);
    const g = new CropGrower(w);
    g.update(0);
    w.placeFurniture(2, 1, 2, BlockId.Carrot, 0);
    w.placeFurniture(3, 1, 2, BlockId.Flowers, 0);
    expect(g.cells.size).toBe(2);
    w.setBlock(2, 1, 2, BlockId.Air);
    expect(g.cells.size).toBe(1);
    expect(w.isSolid(3, 1, 2)).toBe(false);
  });
});
