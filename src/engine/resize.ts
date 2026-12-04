import type { SavedWorld } from '../core/types';
import type { World } from './world';
import { generateWorld } from './worldgen';

/**
 * Charge une sauvegarde dans `world`, même si elle vient d'un monde PLUS PETIT (le monde est
 * passé de 96 × 96 à 192 × 192) : rien n'est perdu.
 *
 * - Même taille : chargement direct.
 * - Plus petite sur chaque axe : un monde neuf de même graine est généré, puis l'ancien est
 *   recopié tel quel au centre (en X / Z, à partir de y = 0). Le bruit du terrain étant ancré
 *   sur le centre (voir CORE_SIZE dans worldgen.ts), le terrain neuf prolonge l'ancien sans
 *   marche au raccord ; aucun arbre neuf n'est planté contre l'ancien monde.
 * - Plus grande sur un axe : refus (null), le monde n'est pas touché.
 *
 * Renvoie le décalage appliqué (à ajouter à la position du joueur), ou null si refus / erreur.
 */
export function loadSavedInto(world: World, saved: SavedWorld): { dx: number; dz: number } | null {
  const { sizeX, sizeY, sizeZ } = saved;
  if (sizeX > world.sizeX || sizeY > world.sizeY || sizeZ > world.sizeZ) return null;
  if (saved.blocks.length !== sizeX * sizeY * sizeZ || saved.states.length !== saved.blocks.length) return null;
  if (sizeX === world.sizeX && sizeY === world.sizeY && sizeZ === world.sizeZ) {
    try {
      world.load(saved.blocks, saved.states);
    } catch {
      return null;
    }
    return { dx: 0, dz: 0 };
  }
  const dx = Math.floor((world.sizeX - sizeX) / 2);
  const dz = Math.floor((world.sizeZ - sizeZ) / 2);
  generateWorld(world, saved.seed, { noTrees: { x0: dx, z0: dz, x1: dx + sizeX - 1, z1: dz + sizeZ - 1 } });
  const blocks = world.data.slice();
  const states = world.states.slice();
  for (let y = 0; y < sizeY; y++) {
    for (let z = 0; z < sizeZ; z++) {
      const src = sizeX * (z + sizeZ * y);
      const dst = dx + world.sizeX * (z + dz + world.sizeZ * y);
      blocks.set(saved.blocks.subarray(src, src + sizeX), dst);
      states.set(saved.states.subarray(src, src + sizeX), dst);
    }
  }
  try {
    world.load(blocks, states);
  } catch {
    return null;
  }
  return { dx, dz };
}

/** Copie de `saved` dont la position du joueur est décalée de `shift` (monde replacé au centre). */
export function shiftSaved(saved: SavedWorld, shift: { dx: number; dz: number }): SavedWorld {
  if (shift.dx === 0 && shift.dz === 0) return saved;
  const p = saved.player.position;
  const h = saved.home;
  return {
    ...saved,
    player: { ...saved.player, position: { x: p.x + shift.dx, y: p.y, z: p.z + shift.dz } },
    ...(h ? { home: { x: h.x + shift.dx, y: h.y, z: h.z + shift.dz } } : {}),
    ...(saved.animals ? { animals: saved.animals.map(([k, x, y, z, yaw]) => [k, x + shift.dx, y, z + shift.dz, yaw] as [number, number, number, number, number]) } : {}),
  };
}
