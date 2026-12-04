import { describe, expect, it } from 'vitest';
import { BlockId } from '../../core/types';
import { World } from '../../engine/world';
import { FURNITURE, stateRot, stateVariant, type Rot } from '../../engine/furniture';
import { Builder, MAX_SX, MAX_SY, MAX_SZ, blockCount, box, decodeBlueprint, encodeBlueprint, rotateCell } from './format';
import { BLUEPRINTS } from './models';
import { fitPlacement, stampBlueprint, undoStamp } from './stamp';
import { validateBlueprint } from './validate';

/** Monde plat : pierre jusqu'à y = 6, herbe à y = 7. */
function flatWorld(): World {
  const w = new World(96, 48, 96);
  for (let y = 0; y <= 7; y++) for (let z = 0; z < 96; z++) for (let x = 0; x < 96; x++) w.setBlockRaw(x, y, z, y === 7 ? BlockId.Grass : y === 0 ? BlockId.Bedrock : BlockId.Stone);
  return w;
}

describe('plans (bâtiments tout faits)', () => {
  it('au moins 8 modèles, ids uniques', () => {
    expect(BLUEPRINTS.length).toBeGreaterThanOrEqual(8);
    expect(new Set(BLUEPRINTS.map((b) => b.id)).size).toBe(BLUEPRINTS.length);
  });

  for (const bp of BLUEPRINTS) {
    describe(bp.name, () => {
      it('dans les limites, avec des portes, des pièces et des blocs', () => {
        expect(bp.sx).toBeLessThanOrEqual(MAX_SX);
        expect(bp.sy).toBeLessThanOrEqual(MAX_SY);
        expect(bp.sz).toBeLessThanOrEqual(MAX_SZ);
        if (!bp.outdoor) expect(bp.furniture.some((f) => f.id === BlockId.DoorWood || f.id === BlockId.DoorGlass)).toBe(true);
        expect(bp.rooms.length).toBeGreaterThan(0);
        expect(blockCount(bp).blocks).toBeGreaterThan(50);
      });

      it('valide : portes sur 2 cases, pièces vides (≥ 3 de haut), tout accessible depuis l’entrée', () => {
        const r = validateBlueprint(bp);
        expect(r.errors).toEqual([]);
      });

      it('étages : desservis par un escalier ou une échelle', () => {
        const upper = bp.rooms.some((r) => r.boxes.some((b) => b.y0 > 1));
        if (upper) expect(bp.stairs.length + bp.furniture.filter((f) => f.id === BlockId.Ladder).length).toBeGreaterThan(0);
      });

      it('forme compacte JSON : aller-retour identique', () => {
        const data = encodeBlueprint(bp);
        const json = JSON.stringify(data);
        const back = decodeBlueprint(JSON.parse(json));
        expect(Array.from(back.blocks)).toEqual(Array.from(bp.blocks));
        expect(back.furniture).toEqual(bp.furniture.map((f) => ({ ...f, variant: f.variant ? true : undefined })));
        expect(back.rooms).toEqual(bp.rooms);
        expect(json.length).toBeLessThan(16_000);
      });

      it('pose dans le monde (4 orientations), puis annulation exacte', () => {
        const w = flatWorld();
        const before = w.serialize();
        const beforeStates = w.states.slice();
        for (const rot of [0, 1, 2, 3] as Rot[]) {
          const p = fitPlacement(w, bp, rot, 48, 48);
          expect(p.ok).toBe(true);
          expect(p.oy).toBe(7);
          const rec = stampBlueprint(w, bp, p, 'flatten')!;
          expect(rec).not.toBeNull();
          // Chaque bloc du plan est à sa place (tourné), chaque porte aussi.
          for (let ly = 1; ly < bp.sy; ly++) {
            for (let lz = 0; lz < bp.sz; lz++) {
              for (let lx = 0; lx < bp.sx; lx++) {
                const id = bp.blocks[lx + bp.sx * (lz + bp.sz * ly)];
                const [rx, rz] = rotateCell(bp, lx, lz, rot);
                const got = w.getBlock(p.ox + rx, p.oy + ly, p.oz + rz);
                if (FURNITURE[got]) continue;
                expect(got).toBe(id);
              }
            }
          }
          for (const f of bp.furniture) {
            const [rx, rz] = rotateCell(bp, f.x, f.z, rot);
            const ref = w.furnitureAt(p.ox + rx, p.oy + f.y, p.oz + rz);
            expect(ref?.def.id).toBe(f.id);
            expect(stateRot(ref!.state)).toBe((f.rot + rot) & 3);
            expect(stateVariant(ref!.state)).toBe(!!f.variant);
          }
          undoStamp(w, rec);
          expect(Array.from(w.serialize()).every((v, i) => v === before[i])).toBe(true);
          expect(w.states.every((v, i) => v === beforeStates[i])).toBe(true);
        }
      });
    });
  }

  it('la validation repère les plans cassés', () => {
    // Cabane à étage SANS escalier, un bloc dans la pièce du bas, une porte sans mur à côté.
    const b = new Builder(9, 10, 9);
    b.fill(0, 0, 0, 8, 0, 8, BlockId.Stone);
    b.walls(0, 0, 8, 8, 1, 8, BlockId.Brick);
    b.fill(1, 4, 1, 7, 4, 7, BlockId.Planks).fill(0, 9, 0, 8, 9, 8, BlockId.Planks);
    b.door(4, 1, 8, 0).set(3, 1, 8, BlockId.Air);
    b.set(2, 1, 2, BlockId.Stone);
    b.room('Bas', box(1, 1, 1, 7, 3, 7)).room('Haut', box(1, 5, 1, 7, 7, 7));
    const errors = validateBlueprint(b.setEntrance(4, 9).build('casse', 'Cassé', '?')).errors.join('\n');
    expect(errors).toMatch(/bloc Stone dans la pièce/);
    expect(errors).toMatch(/pas de mur sur le côté/);
    expect(errors).toMatch(/étages sans escalier/);
    expect(errors).toMatch(/Haut : 0\/\d+ cases atteintes/);
  });

  it('près du bord : décalé pour rester dans le monde', () => {
    const w = flatWorld();
    const bp = BLUEPRINTS.find((b) => b.id === 'chateau')!;
    const p = fitPlacement(w, bp, 0, 2, 95);
    expect(p.ok).toBe(true);
    expect(p.adjusted).toBe(true);
    expect(p.ox).toBe(0);
    expect(p.oz + p.sz).toBe(96);
  });

  it('trop haut : pose refusée', () => {
    const w = flatWorld();
    for (let y = 8; y < 40; y++) for (let z = 40; z < 60; z++) for (let x = 40; x < 60; x++) w.setBlockRaw(x, y, z, BlockId.Stone);
    const bp = BLUEPRINTS.find((b) => b.id === 'hotel')!;
    const p = fitPlacement(w, bp, 0, 50, 50);
    expect(p.ok).toBe(false);
    expect(stampBlueprint(w, bp, p)).toBeNull();
  });

  it('annuler rend aussi les meubles écrasés (porte ouverte comprise)', () => {
    const w = flatWorld();
    w.placeFurniture(48, 8, 48, BlockId.DoorWood, 1);
    w.setFurnitureOpen(48, 8, 48, true);
    w.placeFurniture(50, 8, 47, BlockId.BedRed, 0);
    const before = w.serialize();
    const states = w.states.slice();
    const bp = BLUEPRINTS[0];
    const rec = stampBlueprint(w, bp, fitPlacement(w, bp, 0, 48, 48))!;
    expect(w.furnitureAt(50, 8, 47)?.def.id).not.toBe(BlockId.BedRed);
    undoStamp(w, rec);
    expect(Array.from(w.serialize())).toEqual(Array.from(before));
    expect(Array.from(w.states)).toEqual(Array.from(states));
  });

  it('mode « air seulement » : ne casse rien', () => {
    const w = flatWorld();
    for (let y = 8; y <= 10; y++) w.setBlockRaw(48, y, 48, BlockId.Diamond);
    const bp = BLUEPRINTS[0];
    stampBlueprint(w, bp, fitPlacement(w, bp, 0, 48, 48), 'airOnly');
    for (let y = 8; y <= 10; y++) expect(w.getBlock(48, y, 48)).toBe(BlockId.Diamond);
  });
});
