import { describe, expect, it } from 'vitest';
import { BlockId } from '../../core/types';
import { World } from '../../engine/world';
import {
  LAVA_BOUNCE_VY,
  SPAWN_MAX_DIST,
  SPAWN_MIN_DIST,
  SWORD_RANGE,
  canStepUp,
  choosePushDir,
  findLavaEscape,
  findMonsterSpawn,
  hazardAhead,
  inSwordCone,
  isSpawnGround,
  isNaturalGround,
  isOutdoors,
  lavaBounce,
  lavaUnderFeet,
  makeBody,
  moveBody,
  overlapsSolid,
  monsterInLava,
  touchesLavaSide,
} from './logic';

/** Petit monde 32 × 16 × 32 : sol d'herbe en y = 2 (on marche à y = 3). */
function flatWorld(): World {
  const w = new World(32, 16, 32);
  for (let x = 0; x < 32; x++) for (let z = 0; z < 32; z++) {
    w.setBlock(x, 0, z, BlockId.Stone);
    w.setBlock(x, 1, z, BlockId.Dirt);
    w.setBlock(x, 2, z, BlockId.Grass);
  }
  return w;
}

/** Générateur pseudo-aléatoire déterministe. */
function rng(seed = 1): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s / 4294967296;
  };
}

describe('épée : cône du coup', () => {
  // yaw = 0 : l'enfant regarde vers −Z.
  it('touche devant, à portée, dans ±60°', () => {
    expect(inSwordCone(0, 0, 0, 0, 0, 0, -2)).toBe(true);
    expect(inSwordCone(0, 0, 0, 0, 1, 0, -1.5)).toBe(true); // ≈ 34° de côté
    expect(inSwordCone(0, 0, 0, 0, 0, 0.5, -0.05)).toBe(true); // collé à l'enfant
  });

  it('rate derrière, sur le côté (> 60°), trop loin ou trop haut', () => {
    expect(inSwordCone(0, 0, 0, 0, 0, 0, 2)).toBe(false); // derrière
    expect(inSwordCone(0, 0, 0, 0, 2, 0, -0.5)).toBe(false); // ≈ 76° : hors du cône
    expect(inSwordCone(0, 0, 0, 0, 0, 0, -(SWORD_RANGE + 0.1))).toBe(false);
    expect(inSwordCone(0, 0, 0, 0, 0, 2, -1)).toBe(false); // sur un toit
  });

  it('suit le regard (yaw = π/2 : vers −X)', () => {
    expect(inSwordCone(5, 3, 5, Math.PI / 2, 3.5, 3, 5)).toBe(true);
    expect(inSwordCone(5, 3, 5, Math.PI / 2, 6.5, 3, 5)).toBe(false);
  });
});

describe('poussée de l\'enfant', () => {
  const out = { x: 0, z: 0 };

  it('tout droit quand la voie est libre', () => {
    const w = flatWorld();
    expect(choosePushDir(w, 10.5, 3, 10.5, 2, 0, out)).toBe(true);
    expect(out.x).toBeCloseTo(1);
    expect(out.z).toBeCloseTo(0);
  });

  it('de biais quand un mur est derrière, jamais dans le mur', () => {
    const w = flatWorld();
    w.setBlock(11, 3, 10, BlockId.Stone);
    w.setBlock(11, 4, 10, BlockId.Stone);
    expect(choosePushDir(w, 10.5, 3, 10.5, 1, 0, out)).toBe(true);
    expect(Math.abs(out.z)).toBeGreaterThan(0.3);
    expect(w.isSolid(10.5 + out.x * 0.9, 3, 10.5 + out.z * 0.9)).toBe(false);
  });

  it('jamais vers la lave ; tout bouché = false (petit saut sur place)', () => {
    const w = flatWorld();
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if (dx || dz) w.setBlock(10 + dx, 2, 10 + dz, BlockId.Lava);
    }
    expect(choosePushDir(w, 10.5, 3, 10.5, 1, 0, out)).toBe(false);
    const box = flatWorld();
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if (dx || dz) for (let y = 3; y <= 4; y++) box.setBlock(10 + dx, y, 10 + dz, BlockId.Brick);
    }
    expect(choosePushDir(box, 10.5, 3, 10.5, 0, 1, out)).toBe(false);
  });

  it('bord du monde : murs invisibles respectés', () => {
    const w = flatWorld();
    expect(choosePushDir(w, 0.4, 3, 10.5, -1, 0, out)).toBe(true);
    expect(0.4 + out.x * 0.9).toBeGreaterThanOrEqual(0); // jamais vers l'extérieur du monde
  });
});

describe('lave : rebond de l\'enfant', () => {
  it('détecte la lave sous les pieds (centre, ou seul appui)', () => {
    const w = flatWorld();
    w.setBlock(10, 2, 10, BlockId.Lava);
    expect(lavaUnderFeet(w, 10.5, 3, 10.5, 0.3)).toBe(true);
    // À cheval herbe / lave, centre sur l'herbe : pas de rebond.
    expect(lavaUnderFeet(w, 9.8, 3, 10.5, 0.3)).toBe(false);
    expect(lavaUnderFeet(w, 5.5, 3, 5.5, 0.3)).toBe(false);
  });

  it('rebondit vers la terre ferme la plus proche, petit saut vers le haut', () => {
    const w = flatWorld();
    for (let x = 10; x <= 12; x++) w.setBlock(x, 2, 10, BlockId.Lava); // bande de lave est-ouest
    const v = { x: 0, y: 0, z: 0 };
    lavaBounce(w, 10.5, 3, 10.5, v);
    expect(v.y).toBe(LAVA_BOUNCE_VY);
    expect(Math.hypot(v.x, v.z)).toBeGreaterThan(1);
    // La case visée n'est pas de la lave.
    const e = { x: 0, z: 0, d: 0 };
    expect(findLavaEscape(w, 10.5, 3, 10.5, e)).toBe(true);
    expect(w.getBlock(10.5 + e.x * e.d, 2, 10.5 + e.z * e.d)).not.toBe(BlockId.Lava);
    expect(e.d).toBeLessThan(1.5);
  });

  it('grande mare : vise le bord ; aucune terre à portée : saut sur place', () => {
    const w = flatWorld();
    for (let x = 4; x <= 20; x++) for (let z = 4; z <= 20; z++) w.setBlock(x, 2, z, BlockId.Lava);
    const e = { x: 0, z: 0, d: 0 };
    expect(findLavaEscape(w, 5.5, 3, 12.5, e)).toBe(true);
    expect(e.x).toBeLessThan(-0.9); // vers l'ouest, le bord le plus proche
    const v = { x: 9, y: 0, z: 9 };
    lavaBounce(w, 12.5, 3, 12.5, v);
    expect(v).toEqual({ x: 0, y: LAVA_BOUNCE_VY, z: 0 });
  });

  it('monstre dans la lave : debout dessus, contre par le côté, ou projeté juste au-dessus', () => {
    const w = flatWorld();
    w.setBlock(10, 2, 10, BlockId.Lava);
    const b = makeBody(0.4, 1);
    b.x = 10.5; b.y = 3; b.z = 10.5; b.onGround = true;
    expect(monsterInLava(w, b, false)).toBe(true);
    b.x = 9.45; // à côté, l'empreinte déborde à peine sur la lave
    expect(monsterInLava(w, b, false)).toBe(false);
    b.x = 5.5;
    expect(monsterInLava(w, b, true)).toBe(false);
    // Mur de lave à hauteur du corps : brûle par le côté, même en marchant (arrêté un peu avant).
    w.setBlock(10, 3, 12, BlockId.Lava);
    b.x = 9.45; b.z = 12.5;
    expect(touchesLavaSide(w, b)).toBe(true);
    expect(monsterInLava(w, b, false)).toBe(true);
    b.x = 9.2; // à 0,4 du mur : pas de contact
    expect(monsterInLava(w, b, false)).toBe(false);
    // Projeté au-dessus d'une mare au ras du sol : il y tombe ; en marchant à côté, non.
    const w2 = flatWorld();
    w2.setBlock(10, 2, 10, BlockId.Lava);
    const c = makeBody(0.4, 1);
    c.x = 10.5; c.y = 3.8; c.z = 10.5; c.onGround = false;
    expect(monsterInLava(w2, c, true)).toBe(true);
    expect(monsterInLava(w2, c, false)).toBe(false);
    c.y = 4.5; // trop haut
    expect(monsterInLava(w2, c, true)).toBe(false);
  });
});

describe('apparition des monstres', () => {
  it('jamais dans un bloc, sur un sol qui convient, loin de l\'enfant', () => {
    const w = flatWorld();
    // Quelques obstacles : murs, eau, lave, arbre.
    for (let z = 0; z < 32; z++) for (let y = 3; y < 6; y++) w.setBlock(24, y, z, BlockId.Brick);
    for (let x = 0; x < 6; x++) for (let z = 0; z < 32; z++) w.setBlock(x, 2, z, BlockId.Water);
    w.setBlock(28, 2, 28, BlockId.Lava);
    const out = { x: 0, y: 0, z: 0 };
    const r = rng(7);
    let found = 0;
    for (let i = 0; i < 200; i++) {
      if (!findMonsterSpawn(w, 16, 16, r() * 6.28, r, out, 0.45, 1.3)) continue;
      found++;
      expect(overlapsSolid(w, out.x, out.y, out.z, 0.45, 1.3)).toBe(false);
      expect(isSpawnGround(w.getBlock(out.x, out.y - 1, out.z))).toBe(true);
      const d = Math.hypot(out.x - 16, out.z - 16);
      expect(d).toBeGreaterThan(SPAWN_MIN_DIST - 1);
      expect(d).toBeLessThan(SPAWN_MAX_DIST + 1);
    }
    expect(found).toBeGreaterThan(20);
  });

  it('évite le champ de vue quand c\'est possible', () => {
    const w = new World(96, 16, 96);
    for (let x = 0; x < 96; x++) for (let z = 0; z < 96; z++) w.setBlock(x, 0, z, BlockId.Grass);
    const out = { x: 0, y: 0, z: 0 };
    const r = rng(3);
    for (let i = 0; i < 100; i++) {
      expect(findMonsterSpawn(w, 48, 48, 0, r, out)).toBe(true);
      // Regard vers −Z : le monstre n'apparaît pas droit devant.
      const dx = out.x - 48;
      const dz = out.z - 48;
      expect(-dz / Math.hypot(dx, dz)).toBeLessThan(Math.cos((60 * Math.PI) / 180) + 0.1);
    }
  });

  it('sol interdit : eau, lave, feuilles, meubles, air', () => {
    expect(isSpawnGround(BlockId.Grass)).toBe(true);
    expect(isSpawnGround(BlockId.Water)).toBe(false);
    expect(isSpawnGround(BlockId.Lava)).toBe(false);
    expect(isSpawnGround(BlockId.Leaves)).toBe(false);
    expect(isSpawnGround(BlockId.Table)).toBe(false);
    expect(isSpawnGround(BlockId.Air)).toBe(false);
  });

  it('jamais dans un bâtiment : ni sur un toit, ni dans une cour fermée ; porte ouverte = dehors', () => {
    const w = new World(64, 16, 64);
    for (let x = 0; x < 64; x++) for (let z = 0; z < 64; z++) {
      w.setBlock(x, 0, z, BlockId.Stone);
      w.setBlock(x, 1, z, BlockId.Grass);
    }
    // Cour fermée 16 × 16 (murs de briques de 3 de haut, sans toit), herbe dedans.
    for (let i = 20; i <= 37; i++) for (let y = 2; y <= 4; y++) {
      w.setBlock(i, y, 20, BlockId.Brick);
      w.setBlock(i, y, 37, BlockId.Brick);
      w.setBlock(20, y, i, BlockId.Brick);
      w.setBlock(37, y, i, BlockId.Brick);
    }
    expect(isOutdoors(w, 28, 2, 28)).toBe(false);
    expect(isOutdoors(w, 5, 2, 5)).toBe(true);
    // Un trou dans le mur : la cour communique avec dehors.
    w.setBlock(28, 2, 20, BlockId.Air);
    w.setBlock(28, 3, 20, BlockId.Air);
    expect(isOutdoors(w, 28, 2, 28)).toBe(true);
    // Toit en planches : jamais un sol d'apparition.
    expect(isNaturalGround(BlockId.Planks)).toBe(false);
    expect(isNaturalGround(BlockId.Brick)).toBe(false);
    expect(isNaturalGround(BlockId.Grass)).toBe(true);
    // Apparitions : jamais dans la cour refermée, jamais sur les murs.
    w.setBlock(28, 2, 20, BlockId.Brick);
    w.setBlock(28, 3, 20, BlockId.Brick);
    const out = { x: 0, y: 0, z: 0 };
    const r = rng(11);
    for (let i = 0; i < 300; i++) {
      if (!findMonsterSpawn(w, 28.5, 28.5, r() * 6.28, r, out)) continue;
      const inside = out.x > 20 && out.x < 37 && out.z > 20 && out.z < 37;
      expect(inside).toBe(false);
      expect(out.y).toBe(2);
    }
  });

  it('monde plein : aucune case (false, sans planter)', () => {
    const w = new World(32, 16, 32);
    for (let x = 0; x < 32; x++) for (let z = 0; z < 32; z++) for (let y = 0; y < 16; y++) w.setBlock(x, y, z, BlockId.Water);
    expect(findMonsterSpawn(w, 16, 16, 0, rng(1), { x: 0, y: 0, z: 0 })).toBe(false);
  });
});

describe('corps des monstres', () => {
  it('s\'arrête contre un mur et une porte fermée, ne casse rien', () => {
    const w = flatWorld();
    for (let y = 3; y < 6; y++) w.setBlock(12, y, 10, BlockId.Brick);
    const before = w.snapshot().slice();
    const b = makeBody(0.4, 1.2);
    b.x = 10.5; b.y = 3; b.z = 10.5;
    for (let i = 0; i < 120; i++) {
      b.vx = 2;
      moveBody(w, b, 1 / 60);
    }
    expect(b.x).toBeLessThanOrEqual(12 - 0.4 + 1e-6);
    expect(b.onGround).toBe(true);
    expect(w.snapshot()).toEqual(before);
  });

  it('marche d\'un bloc : peut monter ; mur de deux : non ; jamais sur la lave', () => {
    const w = flatWorld();
    w.setBlock(11, 3, 10, BlockId.Dirt);
    const b = makeBody(0.4, 1);
    b.x = 10.5; b.y = 3; b.z = 10.5;
    expect(canStepUp(w, b, 1, 0)).toBe(true);
    w.setBlock(11, 4, 10, BlockId.Dirt);
    expect(canStepUp(w, b, 1, 0)).toBe(false);
    w.setBlock(11, 4, 10, BlockId.Air);
    w.setBlock(11, 3, 10, BlockId.Lava);
    expect(canStepUp(w, b, 1, 0)).toBe(false);
  });

  it('danger devant : lave, eau, falaise', () => {
    const w = flatWorld();
    const b = makeBody(0.4, 1);
    b.x = 10.5; b.y = 3; b.z = 10.5;
    expect(hazardAhead(w, b, 1, 0)).toBe(false);
    w.setBlock(11, 2, 10, BlockId.Lava);
    expect(hazardAhead(w, b, 1, 0)).toBe(true);
    w.setBlock(11, 2, 10, BlockId.Water);
    expect(hazardAhead(w, b, 1, 0)).toBe(true);
    for (let y = 0; y <= 2; y++) w.setBlock(11, y, 10, BlockId.Air);
    expect(hazardAhead(w, b, 1, 0)).toBe(true); // trou de 3
  });
});
