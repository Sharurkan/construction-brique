import { describe, expect, it } from 'vitest';
import { BlockId } from '../core/types';
import { Player } from '../player/player';
import { BLOCKS, BLOCK_COUNT, PALETTE } from './blocks';
import {
  FURNITURE,
  FURNITURE_PALETTE,
  STATE_OPEN,
  furnitureCells,
  isFurniture,
  isOpenable,
  placesOnTop,
  makeState,
  partOffset,
  rotFromYaw,
  stateOpen,
  statePart,
  stateRot,
  stateVariant,
} from './furniture';
import { meshChunk, type TileLookup } from './mesher';
import { World } from './world';

const lookup: TileLookup = { tileIndex: () => 1 };

/** Petit monde 16³ avec un sol de pierre en y = 0. */
function room(): World {
  const w = new World(16, 16, 16);
  for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) w.setBlockRaw(x, 0, z, BlockId.Stone);
  return w;
}

describe('meubles : définitions', () => {
  it('ids 32 à 51, 53 (tabouret), 54 (échelle), 55 à 58 (drapeaux) et 59 à 61 (potager), jamais dans la palette des blocs', () => {
    const ids = Object.keys(FURNITURE).map(Number).sort((a, b) => a - b);
    expect(ids[0]).toBe(32);
    expect(ids[ids.length - 1]).toBe(61); // fleurs (la lave, 52, n'est pas un meuble)
    expect(ids.length).toBe(29);
    expect(BLOCK_COUNT).toBe(62);
    expect([BlockId.Wheat, BlockId.Carrot, BlockId.Flowers]).toEqual([59, 60, 61]);
    expect([BlockId.Stool, BlockId.Ladder, BlockId.FlagRed, BlockId.FlagGreen]).toEqual([53, 54, 55, 58]);
    for (const id of ids) {
      expect(BLOCKS[id as BlockId].transparent).toBe(true); // ne cachent pas les faces voisines
      expect(PALETTE).not.toContain(id);
      // Cultures : dans l'onglet « Ferme » (avec les animaux), pas dans celui des meubles.
      if (FURNITURE[id as BlockId]!.kind === 'crop') expect(FURNITURE_PALETTE).not.toContain(id);
      else expect(FURNITURE_PALETTE).toContain(id);
    }
    expect(new Set(FURNITURE_PALETTE).size).toBe(FURNITURE_PALETTE.length);
    expect(isFurniture(BlockId.Water)).toBe(false);
    for (const id of [BlockId.DoorWood, BlockId.DoorGlass, BlockId.Trapdoor, BlockId.Gate, BlockId.Wardrobe, BlockId.Chest]) {
      expect(isOpenable(id)).toBe(true);
    }
    expect(isOpenable(BlockId.Table)).toBe(false);
  });

  it('octet d’état : orientation, ouvert, case, variante', () => {
    const s = makeState(3, 5, true, true);
    expect(stateRot(s)).toBe(3);
    expect(statePart(s)).toBe(5);
    expect(stateOpen(s)).toBe(true);
    expect(stateVariant(s)).toBe(true);
    expect(s & 0x80).toBe(0);
  });

  it('orientation : l’avant du meuble fait face au joueur', () => {
    expect(rotFromYaw(0)).toBe(0); // regarde −Z → avant vers +Z
    expect(rotFromYaw(Math.PI / 2)).toBe(1); // regarde −X → avant vers +X
    expect(rotFromYaw(Math.PI)).toBe(2);
    expect(rotFromYaw(-Math.PI)).toBe(2);
    expect(rotFromYaw(-Math.PI / 2)).toBe(3);
    expect(rotFromYaw(0.7)).toBe(0);
    expect(rotFromYaw(0.9)).toBe(1);
  });

  it('cases : un lit s’étend en s’éloignant du joueur, un canapé vers sa droite', () => {
    const bed = FURNITURE[BlockId.BedRed]!;
    expect(partOffset(bed, 1, 0)).toEqual([0, 0, -1]); // joueur au sud (regarde −Z)
    expect(partOffset(bed, 1, 1)).toEqual([-1, 0, 0]); // joueur à l'est (regarde −X)
    expect(partOffset(bed, 1, 2)).toEqual([0, 0, 1]);
    expect(partOffset(bed, 1, 3)).toEqual([1, 0, 0]);
    const sofa = FURNITURE[BlockId.SofaBlue]!;
    expect(partOffset(sofa, 1, 0)).toEqual([1, 0, 0]); // droite du joueur qui regarde −Z = +X
    const wardrobe = FURNITURE[BlockId.Wardrobe]!;
    expect(furnitureCells(wardrobe, 4, 1, 4, 2)).toEqual([[4, 1, 4], [4, 2, 4]]);
    expect(furnitureCells(FURNITURE[BlockId.Rug]!, 4, 1, 4, 0)).toEqual([[4, 1, 4], [5, 1, 4], [4, 1, 3], [5, 1, 3]]);
  });
});

describe('meubles : poser par-dessus', () => {
  it('dessus d’un coffre, d’une armoire, d’une porte, d’un portillon : on pose ; sinon on ouvre', () => {
    for (const id of [BlockId.Chest, BlockId.Wardrobe, BlockId.DoorWood, BlockId.DoorGlass, BlockId.Gate]) {
      expect(placesOnTop(id, 1)).toBe(true);
      expect(placesOnTop(id, 0)).toBe(false);
      expect(placesOnTop(id, -1)).toBe(false);
    }
  });
  it('trappe, sièges, lits, blocs normaux : jamais', () => {
    for (const id of [BlockId.Trapdoor, BlockId.ChairRed, BlockId.Stool, BlockId.SofaRed, BlockId.BedRed, BlockId.Stone]) {
      expect(placesOnTop(id, 1)).toBe(false);
    }
  });
});

describe('meubles dans le monde', () => {
  it('pose : toutes les cases, case maître retrouvée depuis n’importe quelle case', () => {
    const w = room();
    expect(w.placeFurniture(5, 1, 5, BlockId.Wardrobe, 1)).toBe(true);
    expect(w.getBlock(5, 1, 5)).toBe(BlockId.Wardrobe);
    expect(w.getBlock(5, 2, 5)).toBe(BlockId.Wardrobe);
    const ref = w.furnitureAt(5, 2, 5)!;
    expect([ref.x, ref.y, ref.z]).toEqual([5, 1, 5]);
    expect(stateRot(ref.state)).toBe(1);
  });

  it('pose refusée : case occupée, hors limites, ou dans le joueur', () => {
    const w = room();
    w.setBlock(5, 2, 5, BlockId.Stone);
    expect(w.placeFurniture(5, 1, 5, BlockId.Wardrobe, 0)).toBe(false); // haut occupé
    expect(w.getBlock(5, 1, 5)).toBe(BlockId.Air); // rien posé à moitié
    expect(w.placeFurniture(15, 1, 5, BlockId.SofaRed, 0)).toBe(false); // déborde en x = 16
    expect(w.placeFurniture(5, 15, 5, BlockId.DoorWood, 0)).toBe(false); // déborde en y = 16
    const p = new Player({ x: 8.5, y: 1, z: 7.5 });
    // Lit posé en (8, 1, 8) vers −Z : 2e case en (8, 1, 7), là où est le joueur.
    expect(w.placeFurniture(8, 1, 8, BlockId.BedRed, 0, false, (x, y, z) => p.wouldIntersectPlayer(x, y, z))).toBe(false);
    expect(w.getBlock(8, 1, 8)).toBe(BlockId.Air);
    // Eau : remplacée, comme pour un bloc.
    w.setBlock(3, 1, 3, BlockId.Water);
    expect(w.placeFurniture(3, 1, 3, BlockId.Chest, 0)).toBe(true);
  });

  it('casser une case quelconque enlève tout le meuble', () => {
    const w = room();
    const changes: number[] = [];
    w.placeFurniture(5, 1, 5, BlockId.SofaRed, 0);
    w.onChange((_x, _y, _z, id) => changes.push(id));
    expect(w.setBlock(6, 1, 5, BlockId.Air)).toBe(true); // case de droite
    expect(w.getBlock(5, 1, 5)).toBe(BlockId.Air);
    expect(w.getBlock(6, 1, 5)).toBe(BlockId.Air);
    expect(changes).toEqual([BlockId.Air, BlockId.Air]);
    w.placeFurniture(5, 1, 5, BlockId.BedBlue, 2);
    expect(w.removeFurniture(5, 1, 6)?.def.id).toBe(BlockId.BedBlue);
    expect(w.getBlock(5, 1, 5)).toBe(BlockId.Air);
    expect(w.getState(5, 1, 6)).toBe(0);
  });

  it('collision selon l’état : porte, tapis, trappe, portillon, coffre', () => {
    const w = room();
    w.placeFurniture(2, 1, 2, BlockId.DoorWood, 0);
    expect(w.isSolid(2, 1, 2)).toBe(true);
    expect(w.isSolid(2, 2, 2)).toBe(true);
    expect(w.setFurnitureOpen(2, 2, 2, true)).toBe(true); // ouverte depuis la case du haut
    expect(w.isSolid(2, 1, 2)).toBe(false);
    expect(w.isSolid(2, 2, 2)).toBe(false);
    expect(w.setFurnitureOpen(2, 1, 2, true)).toBe(false); // déjà ouverte
    w.placeFurniture(6, 1, 6, BlockId.Rug, 0);
    expect(w.isSolid(6, 1, 6)).toBe(false);
    expect(w.isSolid(7, 1, 5)).toBe(false);
    // Trappe au sol : jamais solide ; en haut de la case (au ras d'un plancher) : solide fermée.
    w.placeFurniture(10, 1, 10, BlockId.Trapdoor, 0, false);
    expect(w.isSolid(10, 1, 10)).toBe(false);
    w.placeFurniture(11, 1, 10, BlockId.Trapdoor, 0, true);
    expect(w.isSolid(11, 1, 10)).toBe(true);
    w.setFurnitureOpen(11, 1, 10, true);
    expect(w.isSolid(11, 1, 10)).toBe(false);
    w.placeFurniture(12, 1, 10, BlockId.Gate, 0);
    expect(w.isSolid(12, 1, 10)).toBe(true);
    w.setFurnitureOpen(12, 1, 10, true);
    expect(w.isSolid(12, 1, 10)).toBe(false);
    w.placeFurniture(13, 1, 10, BlockId.Chest, 0);
    w.setFurnitureOpen(13, 1, 10, true);
    expect(w.isSolid(13, 1, 10)).toBe(true); // un coffre ouvert reste un meuble
    expect(w.setFurnitureOpen(4, 1, 4, true)).toBe(false); // pas de meuble
    w.placeFurniture(4, 1, 4, BlockId.Table, 0);
    expect(w.setFurnitureOpen(4, 1, 4, true)).toBe(false); // une table ne s'ouvre pas
  });

  it('ouverture notifiée pour la case maître ; états copiés par statesSnapshot', () => {
    const w = room();
    w.placeFurniture(3, 1, 3, BlockId.Wardrobe, 2);
    const seen: number[][] = [];
    w.onStateChange((x, y, z) => seen.push([x, y, z]));
    const before = w.statesSnapshot();
    w.setFurnitureOpen(3, 2, 3, true);
    expect(seen).toEqual([[3, 1, 3]]);
    const after = w.statesSnapshot();
    expect(after).not.toBe(before);
    expect(stateOpen(after[w.index(3, 2, 3)])).toBe(true);
    expect(stateOpen(before[w.index(3, 2, 3)])).toBe(false);
  });

  it('chargement : orientation et ouverture conservées, demi-meubles enlevés, v1 sans états', () => {
    const w = room();
    w.placeFurniture(5, 1, 5, BlockId.BedRed, 3);
    w.placeFurniture(8, 1, 8, BlockId.DoorGlass, 1, true);
    w.setFurnitureOpen(8, 1, 8, true);
    const blocks = w.serialize();
    const states = w.statesSnapshot().slice();
    const w2 = new World(16, 16, 16);
    w2.load(blocks, states);
    const bed = w2.furnitureAt(6, 1, 5)!;
    expect([bed.x, stateRot(bed.state)]).toEqual([5, 3]);
    const door = w2.furnitureAt(8, 2, 8)!;
    expect(stateOpen(door.state)).toBe(true);
    expect(stateVariant(door.state)).toBe(true);
    expect(w2.isSolid(8, 1, 8)).toBe(false);
    // Case partie sans sa case maître (sauvegarde abîmée) : enlevée.
    const broken = blocks.slice();
    broken[w.index(5, 1, 5)] = BlockId.Air;
    const w3 = new World(16, 16, 16);
    w3.load(broken, states);
    expect(w3.getBlock(6, 1, 5)).toBe(BlockId.Air);
    expect(w3.getBlock(8, 1, 8)).toBe(BlockId.DoorGlass);
    // Sans états (sauvegarde v1) : bloc normal → état 0 ; un meuble multi-cases incohérent disparaît.
    const w4 = new World(16, 16, 16);
    w4.load(blocks);
    expect(w4.getBlock(5, 1, 5)).toBe(BlockId.Air);
    expect(w4.states.every((s) => s === 0)).toBe(true);
    expect(w4.bulkRevision).toBe(1);
  });

  it('les blocs normaux gardent un état 0 ; setBlock sur une case libre remet l’état à 0', () => {
    const w = room();
    w.placeFurniture(2, 1, 2, BlockId.Chest, 2);
    w.setBlock(2, 1, 2, BlockId.Air);
    w.setBlock(2, 1, 2, BlockId.Stone);
    expect(w.getState(2, 1, 2)).toBe(0);
    expect(w.getState(2, 1, 2) & STATE_OPEN).toBe(0);
  });
});

describe('meubles et maillage', () => {
  it('jamais maillés, et ne cachent pas la face du bloc voisin', () => {
    const w = new World(16, 16, 16);
    w.setBlock(5, 5, 5, BlockId.Stone);
    const alone = meshChunk(w, 0, 0, 0, lookup).opaque.quadCount;
    w.placeFurniture(6, 5, 5, BlockId.Bookshelf, 0); // collé à la face +X de la pierre
    const m = meshChunk(w, 0, 0, 0, lookup);
    expect(m.opaque.quadCount).toBe(alone); // la face +X de la pierre est toujours là
    expect(m.transparent.quadCount).toBe(0);
    const empty = new World(16, 16, 16);
    empty.placeFurniture(2, 2, 2, BlockId.Table, 0);
    const e = meshChunk(empty, 0, 0, 0, lookup);
    expect(e.opaque.quadCount + e.transparent.quadCount + e.gem.quadCount + e.water.quadCount).toBe(0);
  });

  it('le viseur touche un meuble (case pleine pour le raycast)', () => {
    const w = room();
    w.placeFurniture(5, 1, 5, BlockId.Rug, 0);
    const hit = w.raycast({ x: 5.5, y: 3, z: 5.5 }, { x: 0, y: -1, z: 0 }, 6);
    expect(hit?.id).toBe(BlockId.Rug);
    expect(hit?.block).toEqual([5, 1, 5]);
  });
});

describe('meubles et joueur', () => {
  const input = { move: { x: 0, z: 1 }, look: { yaw: 0, pitch: 0 }, jump: false };
  const run = (p: Player, w: World, s: number, inp = input): void => {
    for (let i = 0; i < Math.round(s * 60); i++) p.update(1 / 60, inp, w);
  };
  /** Mur est-ouest en z = 6 (2 de haut) avec une porte en (8, 1..2, 6). */
  function wallWithDoor(open: boolean): World {
    const w = room();
    for (let x = 0; x < 16; x++) for (let y = 1; y <= 3; y++) if (x !== 8 || y === 3) w.setBlock(x, y, 6, BlockId.Brick);
    w.placeFurniture(8, 1, 6, BlockId.DoorWood, 0);
    if (open) w.setFurnitureOpen(8, 1, 6, true);
    return w;
  }

  it('traverse une porte ouverte', () => {
    const w = wallWithDoor(true);
    const p = new Player({ x: 8.5, y: 1, z: 9.5 });
    run(p, w, 2); // avance vers −Z
    expect(p.state.position.z).toBeLessThan(5);
  });

  it('bloqué par une porte fermée (on ne passe pas par-dessus : 2 de haut)', () => {
    const w = wallWithDoor(false);
    const p = new Player({ x: 8.5, y: 1, z: 9.5 });
    run(p, w, 2);
    expect(p.state.position.z).toBeGreaterThan(7);
    expect(p.isStuck(w)).toBe(false);
  });

  it('un meuble posé sur le joueur le pousse vers le haut, comme un bloc', () => {
    const w = room();
    const p = new Player({ x: 4.5, y: 1, z: 4.5 });
    w.placeFurniture(4, 1, 4, BlockId.Wardrobe, 0);
    run(p, w, 0.1, { ...input, move: { x: 0, z: 0 } });
    expect(p.isStuck(w)).toBe(false);
    expect(p.state.position.y).toBeCloseTo(3, 2);
  });

  it('un tapis et une porte ouverte ne bloquent jamais', () => {
    const w = room();
    const p = new Player({ x: 4.5, y: 1, z: 4.5 });
    w.placeFurniture(4, 1, 4, BlockId.Rug, 0);
    run(p, w, 0.1, { ...input, move: { x: 0, z: 0 } });
    expect(p.state.position.y).toBeCloseTo(1, 2); // pas poussé : on marche sur le tapis
    expect(p.isStuck(w)).toBe(false);
  });
});
