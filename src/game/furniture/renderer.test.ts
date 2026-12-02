import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BlockId } from '../../core/types';
import { FURNITURE_PALETTE, World, type TextureAtlas } from '../../engine';
import { furnitureRecipe } from './recipes';
import { FurnitureRenderer, OPEN_SECONDS, furnitureMatrix } from './renderer';

const atlas: TextureAtlas = {
  texture: new THREE.Texture(),
  tileIndex: () => 1,
  tilesPerRow: 8,
  tileSize: 16,
  padding: 1,
  width: 144,
  height: 144,
};

function setup(): { world: World; scene: THREE.Scene; r: FurnitureRenderer } {
  const world = new World(32, 16, 32);
  const scene = new THREE.Scene();
  const r = new FurnitureRenderer(world, scene, atlas);
  return { world, scene, r };
}

const boxes = (id: BlockId): number => furnitureRecipe(id)!.boxes.length;

describe('FurnitureRenderer', () => {
  it('chaque meuble de la palette a une recette', () => {
    for (const id of FURNITURE_PALETTE) expect(boxes(id)).toBeGreaterThan(0);
    // Porte « gonds à droite » : recette miroir distincte, même nombre de pavés.
    expect(furnitureRecipe(BlockId.DoorWood, true)).not.toBe(furnitureRecipe(BlockId.DoorWood));
    expect(furnitureRecipe(BlockId.DoorWood, true)!.boxes.length).toBe(boxes(BlockId.DoorWood));
  });

  it('au plus 3 appels de dessin, une instance par pavé ; pose / casse mettent à jour', () => {
    const { world, r } = setup();
    r.update(0);
    expect(r.stats).toEqual({ furniture: 0, instances: 0, drawCalls: 0 });
    for (let i = 0; i < 10; i++) world.placeFurniture(1 + i * 2, 1, 5, BlockId.Bookshelf, 0);
    world.placeFurniture(3, 1, 10, BlockId.Plant, 0); // feuilles : passe découpe
    world.placeFurniture(6, 1, 10, BlockId.DoorGlass, 0); // vitres : passe verre
    r.update(0);
    const s = r.stats;
    expect(s.furniture).toBe(12);
    expect(s.instances).toBe(10 * boxes(BlockId.Bookshelf) + boxes(BlockId.Plant) + boxes(BlockId.DoorGlass));
    expect(s.drawCalls).toBe(3);
    world.setBlock(1, 2, 5, BlockId.Air); // haut d'une bibliothèque : tout le meuble part
    r.update(0);
    expect(r.stats.furniture).toBe(11);
  });

  it('reconstruit tout après un chargement ; l’état ouvert est repris sans animation', () => {
    const { world, r } = setup();
    world.placeFurniture(4, 1, 4, BlockId.Chest, 2);
    world.setFurnitureOpen(4, 1, 4, true);
    const blocks = world.serialize();
    const states = world.statesSnapshot().slice();
    world.clear();
    r.update(0);
    expect(r.stats.furniture).toBe(0);
    world.load(blocks, states);
    r.update(0);
    expect(r.stats.furniture).toBe(1);
    expect(r.busy).toBe(false);
  });

  it('ouverture : animation ~0,25 s, seules les matrices du battant changent', () => {
    const { world, scene, r } = setup();
    world.placeFurniture(4, 1, 4, BlockId.DoorWood, 0);
    r.update(0);
    const mesh = scene.getObjectByName('meubles-opaques') as THREE.InstancedMesh;
    const before = Array.from(mesh.instanceMatrix.array.slice(0, mesh.count * 16));
    world.setFurnitureOpen(4, 1, 4, true);
    expect(r.busy).toBe(true);
    r.update(OPEN_SECONDS / 2);
    expect(r.busy).toBe(true);
    r.update(OPEN_SECONDS);
    expect(r.busy).toBe(false);
    const after = Array.from(mesh.instanceMatrix.array.slice(0, mesh.count * 16));
    const recipe = furnitureRecipe(BlockId.DoorWood)!;
    recipe.boxes.forEach((b, i) => {
      const same = before.slice(i * 16, i * 16 + 16).every((v, k) => Math.abs(v - after[i * 16 + k]) < 1e-6);
      expect(same).toBe(b.hinge < 0); // linteau fixe, battant tourné
    });
  });

  it('matrice d’un meuble multi-cases : centre de l’emprise, selon l’orientation', () => {
    const { world } = setup();
    world.placeFurniture(5, 1, 5, BlockId.BedRed, 0);
    const bed = world.furnitureAt(5, 1, 5)!;
    const p = new THREE.Vector3().setFromMatrixPosition(furnitureMatrix(bed.def, 5, 1, 5, bed.state));
    expect([p.x, p.y, p.z]).toEqual([5.5, 1, 5]); // cases z = 4 et 5 → centre z = 5
    const p1 = new THREE.Vector3().setFromMatrixPosition(furnitureMatrix(bed.def, 5, 1, 5, 1));
    expect([p1.x, p1.z]).toEqual([5, 5.5]); // rot 1 : 2e case en x = 4
  });
});
