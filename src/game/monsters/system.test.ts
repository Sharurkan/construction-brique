import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BlockId } from '../../core/types';
import type { TextureAtlas } from '../../engine/atlas';
import { World } from '../../engine/world';
import { overlapsSolid } from './logic';
import { MonsterSystem, swingCurve, type MonsterKid } from './system';

const atlas: TextureAtlas = {
  texture: new THREE.Texture(),
  tilesPerRow: 4,
  tileSize: 16,
  padding: 2,
  width: 80,
  height: 80,
  tileIndex: () => 0,
};

function world(): World {
  const w = new World(64, 16, 64);
  for (let x = 0; x < 64; x++) for (let z = 0; z < 64; z++) {
    w.setBlock(x, 0, z, BlockId.Stone);
    w.setBlock(x, 1, z, BlockId.Grass);
  }
  return w;
}

function kid(x = 32.5, z = 32.5): MonsterKid & { impulses: number[][] } {
  const impulses: number[][] = [];
  return {
    state: { position: { x, y: 2, z }, yaw: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    onGround: true,
    flying: false,
    impulses,
    impulse(vx, vy, vz) {
      impulses.push([vx, vy, vz]);
    },
  };
}

function rng(seed = 5): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s / 4294967296;
  };
}

function run(sys: MonsterSystem, seconds: number, dt = 1 / 30): void {
  for (let t = 0; t < seconds; t += dt) sys.update(dt);
}

describe('MonsterSystem', () => {
  it('apparition échelonnée, 6 au plus, jamais dans un bloc, et rien de cassé', () => {
    const w = world();
    for (let z = 0; z < 64; z++) for (let y = 2; y < 5; y++) w.setBlock(20, y, z, BlockId.Brick);
    const before = w.snapshot().slice();
    const k = kid();
    const sys = new MonsterSystem(new THREE.Scene(), atlas, w, k, () => {}, { rand: rng() });
    expect(sys.aliveCount).toBe(0);
    run(sys, 2);
    expect(sys.aliveCount).toBeGreaterThan(0);
    expect(sys.aliveCount).toBeLessThan(6);
    run(sys, 20);
    expect(sys.aliveCount).toBeLessThanOrEqual(6);
    for (const m of sys.monsters) {
      if (!m.alive) continue;
      const b = m.body;
      expect(overlapsSolid(w, b.x, b.y, b.z, b.r, b.h)).toBe(false);
    }
    expect(w.snapshot()).toEqual(before);
    sys.dispose();
  });

  it('un monstre au contact repousse l\'enfant (petit saut), puis attend', () => {
    const w = world();
    const k = kid();
    const sounds: string[] = [];
    const sys = new MonsterSystem(new THREE.Scene(), atlas, w, k, (n) => sounds.push(n), { rand: rng(), max: 1 });
    const m = sys.debugSpawn(32.5, 2, 33.1, 'B')!;
    m.cooldown = 0;
    run(sys, 0.2);
    expect(k.impulses.length).toBe(1);
    const [vx, vy, vz] = k.impulses[0];
    expect(vy).toBeGreaterThan(0);
    expect(vz).toBeLessThan(0); // repoussé à l'opposé du monstre (vers −Z)
    expect(Math.abs(vx)).toBeLessThan(0.5);
    expect(sounds).toContain('jump');
    run(sys, 1.5); // en attente : pas de 2e poussée
    expect(k.impulses.length).toBe(1);
    sys.dispose();
  });

  it('l\'épée projette le monstre devant (cône), pas celui de derrière', () => {
    const w = world();
    const k = kid(); // regarde vers −Z
    const sys = new MonsterSystem(new THREE.Scene(), atlas, w, k, () => {}, { rand: rng(), max: 2 });
    const front = sys.debugSpawn(32.5, 2, 30.8, 'F')!;
    const back = sys.debugSpawn(32.5, 2, 34.2, 'E')!;
    run(sys, 0.1);
    const z0 = front.body.z;
    expect(sys.strike()).toBe(true);
    expect(sys.strike()).toBe(false); // coup déjà en cours
    run(sys, 0.3);
    expect(sys.stats.hits).toBe(1);
    expect(front.body.z).toBeLessThan(z0 - 0.5);
    expect(front.pose.dizzy).toBeGreaterThan(0);
    expect(back.pose.dizzy).toBe(0);
    sys.dispose();
  });

  it('monstre sur la lave : « pouf », puis réapparition loin', () => {
    const w = world();
    w.setBlock(10, 1, 10, BlockId.Lava);
    const k = kid();
    const sys = new MonsterSystem(new THREE.Scene(), atlas, w, k, () => {}, { rand: rng(), max: 1 });
    const m = sys.debugSpawn(10.5, 3, 10.5, 'C')!;
    run(sys, 0.5);
    expect(m.alive).toBe(false);
    expect(sys.stats.poufs).toBe(1);
    run(sys, 8);
    expect(m.alive).toBe(true);
    expect(Math.hypot(m.body.x - 32.5, m.body.z - 32.5)).toBeGreaterThan(10);
    sys.dispose();
  });

  it('les monstres ne marchent pas exprès dans la lave', () => {
    const w = world();
    // Mur de lave entre le monstre et l'enfant (au sol).
    for (let x = 20; x < 45; x++) w.setBlock(x, 1, 30, BlockId.Lava);
    const k = kid(32.5, 27.5);
    const sys = new MonsterSystem(new THREE.Scene(), atlas, w, k, () => {}, { rand: rng(), max: 1 });
    const m = sys.debugSpawn(32.5, 2, 33.5, 'F')!;
    run(sys, 8);
    expect(sys.stats.poufs).toBe(0);
    expect(m.alive).toBe(true);
    sys.dispose();
  });

  it('coup d\'épée vers la lave : pouf pour les 8 monstres, mare au ras du sol ou lave posée en hauteur', () => {
    for (const kind of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const) {
      for (const raised of [false, true]) {
        const w = world();
        w.setBlock(32, raised ? 2 : 1, 28, BlockId.Lava); // un seul bloc de lave, 2 blocs devant le monstre
        const k = kid(); // regarde vers −Z
        const sys = new MonsterSystem(new THREE.Scene(), atlas, w, k, () => {}, { rand: rng(), max: 1 });
        const m = sys.debugSpawn(32.5, 2, 30.8, kind)!;
        m.cooldown = 5;
        run(sys, 0.1);
        sys.strike();
        run(sys, 3);
        expect(sys.stats.poufs, `${kind} ${raised ? 'en hauteur' : 'au ras du sol'}`).toBe(1);
        sys.dispose();
      }
    }
  });

  it('bâtiment posé : les monstres dans la boîte font pouf, les autres restent', () => {
    const w = world();
    const sys = new MonsterSystem(new THREE.Scene(), atlas, w, kid(5.5, 5.5), () => {}, { rand: rng(), max: 2 });
    const inside = sys.debugSpawn(40.5, 2, 40.5)!;
    const outside = sys.debugSpawn(50.5, 2, 50.5)!;
    expect(sys.clearBox(36, 1, 36, 44, 12, 44)).toBe(1);
    expect(inside.alive).toBe(false);
    expect(outside.alive).toBe(true);
    expect(sys.stats.poufs).toBe(1);
    sys.dispose();
  });

  it('courbe du coup : repos à 0, sommet à 40 %', () => {
    expect(swingCurve(-1)).toBe(0);
    expect(swingCurve(0.4)).toBeCloseTo(1);
    expect(swingCurve(1)).toBeCloseTo(0);
  });
});
