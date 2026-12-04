/**
 * Couleurs de la carte vue du dessus (logique pure, testable sous Node) : pour chaque colonne,
 * le bloc le plus haut, éclairci avec l'altitude ; l'eau est assombrie avec la profondeur.
 * Les drapeaux (cases maîtres) sont listés à part, pour être dessinés en icônes.
 */
import { BlockId } from '../../core/types';
import { BLOCKS } from '../../engine/blocks';
import { isFlag } from '../../engine/furniture';
import { statePart } from '../../engine/furniture';
import type { World } from '../../engine/world';

/** Couleur « hors du monde » (fond de la carte), ciel clair. */
export const MAP_OUTSIDE = 0x9fd6ff;

export interface MapFlag {
  x: number;
  y: number;
  z: number;
  id: BlockId;
}

/** Couleur 0xRRGGBB de la colonne (x, z), vue du dessus. */
export function columnColor(world: World, x: number, z: number): number {
  const { sizeX, sizeY, sizeZ, data } = world;
  const layer = sizeX * sizeZ;
  const col = x + sizeX * z;
  let y = sizeY - 1;
  // Drapeaux : traversés (ils ont leur icône), comme l'air.
  while (y >= 0 && (data[col + layer * y] === BlockId.Air || isFlag(data[col + layer * y]))) y--;
  if (y < 0) return MAP_OUTSIDE;
  const id = data[col + layer * y] as BlockId;
  let c = BLOCKS[id].color;
  if (id === BlockId.Water) {
    let d = 0;
    while (y - d - 1 >= 0 && data[col + layer * (y - d - 1)] === BlockId.Water) d++;
    return shade(c, 1.05 - Math.min(d, 4) * 0.08);
  }
  // Relief : plus haut = plus clair (le sol est vers y = 12…26).
  return shade(c, 0.72 + Math.max(0, Math.min(1, (y - 6) / 24)) * 0.45);
}

export function shade(c: number, k: number): number {
  const r = Math.min(255, Math.round(((c >> 16) & 255) * k));
  const g = Math.min(255, Math.round(((c >> 8) & 255) * k));
  const b = Math.min(255, Math.round((c & 255) * k));
  return (r << 16) | (g << 8) | b;
}

/** Drapeaux (case maître) de la colonne (x, z), du bas vers le haut. */
export function columnFlags(world: World, x: number, z: number, out: MapFlag[] = []): MapFlag[] {
  const { sizeX, sizeY, sizeZ, data, states } = world;
  const layer = sizeX * sizeZ;
  const col = x + sizeX * z;
  for (let y = 0; y < sizeY; y++) {
    const i = col + layer * y;
    if (isFlag(data[i]) && statePart(states[i]) === 0) out.push({ x, y, z, id: data[i] as BlockId });
  }
  return out;
}
