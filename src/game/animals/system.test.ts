import { describe, expect, it } from 'vitest';
import { BlockId } from '../../core/types';
import { World } from '../../engine/world';
import { mulberry32 } from '../../engine/worldgen';
import { ANIMAL_IDS, MAX_ANIMALS, animalKindOf, isAnimalId, validateAnimals } from './kinds';
import { AnimalSystem, rayBox } from './system';

/** Herbe à y = 4 (on marche à y = 5), 32 × 32. */
function field(): World {
  const w = new World(32, 16, 32);
  for (let y = 0; y <= 4; y++) for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) w.setBlockRaw(x, y, z, y === 4 ? BlockId.Grass : BlockId.Dirt);
  return w;
}
const kidAt = (x: number, y: number, z: number) => ({ state: { position: { x, y, z } } });

describe('animaux : numéros de palette', () => {
  it('numéros virtuels hors des blocs, une sorte par numéro', () => {
    expect(ANIMAL_IDS).toEqual([200, 201, 202, 203, 204, 205, 206]);
    expect(isAnimalId(199)).toBe(false);
    expect(animalKindOf(200)).toBe('cow');
    expect(animalKindOf(203)).toBe('pig');
    expect(animalKindOf(204)).toBe('dog');
    expect(animalKindOf(205)).toBe('cat');
    expect(animalKindOf(206)).toBe('horse');
    expect(isAnimalId(207)).toBe(false);
  });
  it('validation de la sauvegarde : entrées invalides ignorées', () => {
    expect(validateAnimals(null)).toEqual([]);
    expect(validateAnimals([[0, 1, 2, 3, 0], [9, 1, 2, 3, 0], [1, 'x', 2, 3, 0], [2, 1, 2, 3]])).toEqual([[0, 1, 2, 3, 0]]);
  });
});

describe('animaux : simulation', () => {
  it('apparaît, se promène sans traverser le sol ni sortir du monde', () => {
    const w = field();
    const s = new AnimalSystem(w, kidAt(2, 5, 2), undefined, undefined, mulberry32(1));
    s.wildEnabled = false;
    for (const k of ['cow', 'chicken', 'sheep', 'pig'] as const) expect(s.spawn(k, 16, 5, 16)).toBe(true);
    for (let i = 0; i < 60 * 30; i++) s.update(1 / 60);
    for (const a of s.animals) {
      expect(a.body.y).toBeCloseTo(5, 1);
      expect(a.body.x).toBeGreaterThan(0);
      expect(a.body.x).toBeLessThan(32);
    }
    // Ils ont bougé.
    expect(s.animals.some((a) => Math.hypot(a.body.x - 16, a.body.z - 16) > 1)).toBe(true);
  });

  it('un enclos de barrières les garde (jamais de saut par-dessus)', () => {
    const w = field();
    for (let i = 10; i <= 20; i++) {
      for (const [x, z] of [[i, 10], [i, 20], [10, i], [20, i]]) w.placeFurniture(x, 5, z, BlockId.Fence, 0);
    }
    const s = new AnimalSystem(w, kidAt(2, 5, 2), undefined, undefined, mulberry32(7));
    s.wildEnabled = false;
    for (let i = 0; i < 8; i++) s.spawn((['cow', 'chicken', 'sheep', 'pig'] as const)[i % 4], 13 + (i % 4) * 1.5, 5, 13 + Math.floor(i / 4) * 3);
    for (let i = 0; i < 60 * 90; i++) s.update(1 / 60);
    for (const a of s.animals) {
      expect(a.body.x).toBeGreaterThan(10);
      expect(a.body.x).toBeLessThan(21);
      expect(a.body.z).toBeGreaterThan(10);
      expect(a.body.z).toBeLessThan(21);
      expect(a.body.y).toBeCloseTo(5, 1);
    }
  });

  it('ne va jamais dans l’eau exprès', () => {
    const w = field();
    for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) if (Math.hypot(x - 16, z - 16) > 4) w.setBlockRaw(x, 4, z, BlockId.Water);
    const s = new AnimalSystem(w, kidAt(30, 5, 30), undefined, undefined, mulberry32(3));
    s.wildEnabled = false;
    s.spawn('sheep', 16.5, 5, 16.5);
    for (let i = 0; i < 60 * 60; i++) s.update(1 / 60);
    const b = s.animals[0].body;
    expect(Math.hypot(b.x - 16.5, b.z - 16.5)).toBeLessThan(5);
  });

  it('plafond MAX_ANIMALS ; viser un animal ; retirer', () => {
    const w = field();
    const s = new AnimalSystem(w, kidAt(2, 5, 2));
    s.wildEnabled = false;
    for (let i = 0; i < MAX_ANIMALS + 5; i++) s.spawn('chicken', 2 + (i % 20) * 1.2, 5, 4 + Math.floor(i / 20) * 2);
    expect(s.count).toBe(MAX_ANIMALS);
    const i = s.pick({ x: 2, y: 5.3, z: 0 }, { x: 0, y: 0, z: 1 }, 10);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(s.remove(i)?.kind).toBe('chicken');
    expect(s.count).toBe(MAX_ANIMALS - 1);
    expect(rayBox({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, 2, -1, -1, 3, 1, 1)).toBeCloseTo(2);
    expect(rayBox({ x: 0, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, 2, -1, -1, 3, 1, 1)).toBe(-1);
  });

  it('sauvegarde aller-retour ; pose d’un plan : animaux poussés hors de la boîte', () => {
    const w = field();
    const s = new AnimalSystem(w, kidAt(2, 5, 2));
    s.wildEnabled = false;
    s.spawn('cow', 15.5, 5, 15.5, 1);
    s.spawn('pig', 25.5, 5, 25.5, 2);
    const saved = s.serialize();
    const t = new AnimalSystem(w, kidAt(2, 5, 2));
    t.wildEnabled = false;
    t.load(saved);
    expect(t.serialize()).toEqual(saved);
    expect(t.clearBox(12, 5, 12, 18, 10, 18)).toBe(1);
    const cow = t.animals[0].body;
    expect(cow.x < 12 || cow.x > 19 || cow.z < 12 || cow.z > 19).toBe(true);
    expect(cow.y).toBe(5);
  });
});

describe('animaux : nourrir, petits, sauvages', () => {
  it('nourri, il suit l’enfant ; deux nourris côte à côte ont un petit qui grandit', () => {
    const w = field();
    const s = new AnimalSystem(w, kidAt(16, 5, 16), undefined, undefined, mulberry32(5));
    s.wildEnabled = false;
    s.spawn('pig', 10.5, 5, 16.5);
    s.spawn('pig', 22.5, 5, 16.5);
    let births = 0;
    s.onBirth = () => births++;
    s.feed(0);
    s.feed(1);
    for (let i = 0; i < 60 * 8; i++) s.update(1 / 60);
    expect(births).toBe(1);
    expect(s.count).toBe(3);
    const baby = s.animals[2];
    expect(s.isBaby(baby)).toBe(true);
    expect(s.scaleOf(baby)).toBeCloseTo(0.5, 1);
    // Sauvegarde : l'âge du petit est gardé.
    expect(s.serialize()[2].length).toBe(6);
    // Les parents attendent avant un nouveau petit.
    s.feed(0);
    expect(s.animals[0].love).toBe(0);
    for (let i = 0; i < 60 * 250; i += 10) s.update(10 / 60);
    expect(s.isBaby(baby)).toBe(false);
    expect(s.serialize()[2].length).toBe(5);
  });

  it('sauvages : apparaissent sur l’herbe, jamais sauvegardés, plafond de 4', () => {
    const w = new World(96, 16, 96);
    for (let y = 0; y <= 4; y++) for (let z = 0; z < 96; z++) for (let x = 0; x < 96; x++) w.setBlockRaw(x, y, z, y === 4 ? BlockId.Grass : BlockId.Dirt);
    const s = new AnimalSystem(w, kidAt(48, 5, 48), undefined, undefined, mulberry32(9));
    for (let i = 0; i < 60 * 60; i++) s.update(1 / 60);
    const wild = s.animals.filter((a) => a.wild);
    expect(wild.length).toBeGreaterThan(0);
    expect(wild.length).toBeLessThanOrEqual(4);
    expect(s.count).toBe(0);
    expect(s.serialize()).toEqual([]);
  });
});

describe('animaux de compagnie', () => {
  it('le chien suit l\'enfant et s\'assoit à côté de lui', () => {
    const w = field();
    const kid = { state: { position: { x: 4, y: 5, z: 4 }, yaw: 0 }, flying: false };
    const s = new AnimalSystem(w, kid, undefined, undefined, mulberry32(3));
    s.wildEnabled = false;
    s.spawn('dog', 12, 5, 12);
    for (let i = 0; i < 60 * 8; i++) s.update(1 / 60);
    const d = s.animals[0];
    expect(Math.hypot(d.body.x - 4, d.body.z - 4)).toBeLessThan(2.6);
    // L'enfant part : le chien le suit.
    kid.state.position.x = 24;
    kid.state.position.z = 20;
    for (let i = 0; i < 60 * 10; i++) s.update(1 / 60);
    expect(Math.hypot(d.body.x - 24, d.body.z - 20)).toBeLessThan(2.6);
    expect(d.pose.graze).toBeGreaterThan(0.5); // assis
  });

  it('le chat rejoint l\'enfant téléporté loin, mais pas pendant le vol', () => {
    const w = new World(96, 16, 96);
    for (let y = 0; y <= 4; y++) for (let z = 0; z < 96; z++) for (let x = 0; x < 96; x++) w.setBlockRaw(x, y, z, y === 4 ? BlockId.Grass : BlockId.Dirt);
    const kid = { state: { position: { x: 8, y: 5, z: 8 }, yaw: 0 }, flying: true };
    const s = new AnimalSystem(w, kid, undefined, undefined, mulberry32(5));
    s.wildEnabled = false;
    s.spawn('cat', 10, 5, 10);
    kid.state.position.x = 80;
    kid.state.position.z = 80;
    for (let i = 0; i < 30; i++) s.update(1 / 60);
    expect(s.animals[0].body.x).toBeLessThan(20); // en vol : il attend
    kid.flying = false;
    s.update(1 / 60);
    const c = s.animals[0];
    expect(Math.hypot(c.body.x - 80, c.body.z - 80)).toBeLessThan(2.5);
    expect(c.body.y).toBe(5);
  });

  it('sauvegarde : chien, chat et cheval gardent leur sorte', () => {
    const w = field();
    const s = new AnimalSystem(w, kidAt(2, 5, 2), undefined, undefined, mulberry32(1));
    s.spawn('dog', 10, 5, 10, 0);
    s.spawn('cat', 14, 5, 10, 0);
    s.spawn('horse', 20, 5, 20, 0);
    const saved = s.serialize();
    expect(saved.map((a) => a[0])).toEqual([4, 5, 6]);
    s.load(validateAnimals(saved));
    expect(s.animals.map((a) => a.kind)).toEqual(['dog', 'cat', 'horse']);
  });
});

describe('cheval', () => {
  it('on monte sur un cheval adulte : il suit l\'enfant, tourné comme lui, et n\'est plus visé', () => {
    const w = field();
    const kid = { state: { position: { x: 10, y: 5, z: 10 }, yaw: 0.5 }, velocity: { x: 0, z: 0 } };
    const s = new AnimalSystem(w, kid, undefined, undefined, mulberry32(2));
    s.wildEnabled = false;
    s.spawn('horse', 10, 5, 10, 0);
    s.spawn('horse', 14, 5, 10, 0, 0); // poulain
    expect(s.canRide(s.animals[1])).toBe(false);
    expect(s.mount(1)).toBeNull();
    expect(s.mount(0)).toBe(s.animals[0]);
    kid.state.position.x = 18;
    kid.velocity.x = 8;
    s.update(1 / 60);
    const h = s.animals[0];
    expect(h.body.x).toBe(18);
    expect(h.yaw).toBeCloseTo(0.5 + Math.PI);
    expect(h.pose.speed).toBe(1);
    // Le rayon part de l'intérieur du cheval monté : il ne le touche pas.
    expect(s.pick({ x: 18, y: 6.6, z: 10 }, { x: 0, y: -1, z: 0 }, 5)).toBe(-1);
    expect(s.serialize()[0][1]).toBe(18);
    s.dismount();
    expect(s.riding).toBeNull();
    s.mount(0);
    s.remove(0);
    expect(s.riding).toBeNull();
  });
});
