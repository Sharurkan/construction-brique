/**
 * Logique PURE du mode monstres et de la lave (aucun Three.js, aucun DOM : testée sous Node).
 *
 * Repère du jeu : X = est, Y = haut, Z = sud. Le regard du joueur (yaw) pointe vers
 * (−sin yaw, −cos yaw). Les fonctions qui renvoient un vecteur écrivent dans un objet `out`
 * fourni par l'appelant : aucune allocation, elles peuvent tourner à chaque image.
 */
import { BlockId } from '../../core/types';
import { BLOCKS } from '../../engine/blocks';
import { isFurniture } from '../../engine/furniture';

/** Vue minimale du monde utilisée ici (World la satisfait). */
export interface BlockWorld {
  readonly sizeX: number;
  readonly sizeY: number;
  readonly sizeZ: number;
  getBlock(x: number, y: number, z: number): number;
  isSolid(x: number, y: number, z: number): boolean;
  isWater?(x: number, y: number, z: number): boolean;
}

export interface XZ {
  x: number;
  z: number;
}

export interface XYZ {
  x: number;
  y: number;
  z: number;
}

/** Même gravité que le joueur (player.ts). */
export const GRAVITY = 18;

// ---------- Épée ----------
/** Portée du coup (blocs, horizontale, du centre de l'enfant au centre du monstre). */
export const SWORD_RANGE = 2.4;
/** Demi-angle du cône du coup (±60°). */
export const SWORD_CONE = (60 * Math.PI) / 180;
const COS_SWORD_CONE = Math.cos(SWORD_CONE);
/** Écart de hauteur max entre les pieds de l'enfant et ceux du monstre touché. */
export const SWORD_MAX_DY = 1.6;

/**
 * Le monstre (pieds en mx, my, mz) est-il dans le cône de l'épée de l'enfant (pieds en kx, ky,
 * kz, regard `yaw`) ? Portée SWORD_RANGE, ±SWORD_CONE autour du regard, sur le plan horizontal.
 */
export function inSwordCone(kx: number, ky: number, kz: number, yaw: number, mx: number, my: number, mz: number): boolean {
  if (Math.abs(my - ky) > SWORD_MAX_DY) return false;
  const dx = mx - kx;
  const dz = mz - kz;
  const d = Math.hypot(dx, dz);
  if (d > SWORD_RANGE) return false;
  if (d < 0.01) return true; // collé à l'enfant : touché
  return (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d >= COS_SWORD_CONE;
}

// ---------- Poussée de l'enfant par un monstre ----------
/** Élan horizontal (blocs / s) et saut (blocs / s) de la poussée : ≈ 1 bloc de recul. */
export const PUSH_SPEED = 2.4;
export const PUSH_VY = 4.5;
/** Attente du monstre après avoir repoussé l'enfant (s). */
export const CONTACT_COOLDOWN = 2.4;
/** Directions essayées, en radians autour de la direction « monstre → enfant ». */
const PUSH_ANGLES: readonly number[] = [0, 0.6, -0.6, 1.2, -1.2, 1.6, -1.6];
/** Distance (blocs) de la case sondée dans la direction de la poussée. */
const PUSH_PROBE = 0.9;

/**
 * Direction de la poussée de l'enfant (pieds en x, y, z), à partir de la direction souhaitée
 * (dx, dz) : la première direction (tout droit, puis de plus en plus de biais) dont la case
 * d'arrivée est libre aux pieds ET à la tête, et dont le sol n'est pas de la lave. Écrit la
 * direction unitaire dans `out` et renvoie true ; false si tout est bouché (l'appelant fait
 * alors un simple petit saut sur place : jamais de poussée contre un mur).
 */
export function choosePushDir(w: BlockWorld, x: number, y: number, z: number, dx: number, dz: number, out: XZ): boolean {
  let l = Math.hypot(dx, dz);
  if (l < 1e-6) {
    dx = 0;
    dz = 1;
    l = 1;
  }
  dx /= l;
  dz /= l;
  const fy = Math.floor(y + 0.05);
  for (let i = 0; i < PUSH_ANGLES.length; i++) {
    const c = Math.cos(PUSH_ANGLES[i]);
    const s = Math.sin(PUSH_ANGLES[i]);
    const rx = dx * c - dz * s;
    const rz = dx * s + dz * c;
    const px = x + rx * PUSH_PROBE;
    const pz = z + rz * PUSH_PROBE;
    if (w.isSolid(px, fy, pz) || w.isSolid(px, fy + 1, pz)) continue;
    if (w.getBlock(px, fy - 1, pz) === BlockId.Lava) continue;
    out.x = rx;
    out.z = rz;
    return true;
  }
  return false;
}

// ---------- Lave ----------
/** Vitesse verticale du rebond sur la lave (≈ 1,6 bloc de haut). */
export const LAVA_BOUNCE_VY = 7.5;
const LAVA_BOUNCE_MIN_SPEED = 1.8;
const LAVA_BOUNCE_MAX_SPEED = 5.5;

/**
 * L'enfant (ou un monstre) dont les pieds sont en (x, y, z) et la demi-largeur `halfW` se
 * tient-il SUR la lave ? Oui si la case sous le centre est de la lave, ou si toutes les cases
 * solides sous son empreinte sont de la lave (il n'a pas d'autre appui).
 */
export function lavaUnderFeet(w: BlockWorld, x: number, y: number, z: number, halfW: number): boolean {
  const by = Math.floor(y - 0.05);
  if (w.getBlock(x, by, z) === BlockId.Lava) return true;
  const e = halfW - 0.01;
  let lava = false;
  for (let i = 0; i < 4; i++) {
    const cx = x + (i & 1 ? e : -e);
    const cz = z + (i & 2 ? e : -e);
    if (w.getBlock(cx, by, cz) === BlockId.Lava) lava = true;
    else if (w.isSolid(cx, by, cz)) return false; // un autre appui solide
  }
  return lava;
}

/** Une case où l'on peut se tenir debout après un rebond : sol solide (pas de lave), 2 cases libres. */
function standable(w: BlockWorld, cx: number, gy: number, cz: number): boolean {
  return (
    w.isSolid(cx, gy, cz) &&
    w.getBlock(cx, gy, cz) !== BlockId.Lava &&
    !w.isSolid(cx, gy + 1, cz) &&
    !w.isSolid(cx, gy + 2, cz)
  );
}

/**
 * Terre ferme la plus proche autour de (x, y, z), dans un rayon de `maxR` cases : un sol
 * solide qui n'est pas de la lave, au même niveau, une marche plus haut ou plus bas, avec la
 * place pour l'enfant. Écrit la direction unitaire dans `out` (et la distance dans `out.d`) ;
 * false si rien n'est trouvé.
 */
export function findLavaEscape(w: BlockWorld, x: number, y: number, z: number, out: XZ & { d: number }, maxR = 4): boolean {
  const fx = Math.floor(x);
  const fz = Math.floor(z);
  const gy = Math.floor(y - 0.05); // bloc sous les pieds
  for (let r = 1; r <= maxR; r++) {
    let best = Infinity;
    let bx = 0;
    let bz = 0;
    for (let ix = fx - r; ix <= fx + r; ix++) {
      for (let iz = fz - r; iz <= fz + r; iz++) {
        if (Math.max(Math.abs(ix - fx), Math.abs(iz - fz)) !== r) continue; // anneau seulement
        if (!standable(w, ix, gy, iz) && !standable(w, ix, gy + 1, iz) && !standable(w, ix, gy - 1, iz)) continue;
        const ddx = ix + 0.5 - x;
        const ddz = iz + 0.5 - z;
        const d = ddx * ddx + ddz * ddz;
        if (d < best) {
          best = d;
          bx = ddx;
          bz = ddz;
        }
      }
    }
    if (best < Infinity) {
      const d = Math.sqrt(best);
      out.x = bx / d;
      out.z = bz / d;
      out.d = d;
      return true;
    }
  }
  return false;
}

const escape = { x: 0, z: 0, d: 0 };

/**
 * Rebond de l'enfant sur la lave : petit saut vers le haut (LAVA_BOUNCE_VY) et élan vers la
 * terre ferme la plus proche, calculé pour y arriver à peu près à la fin du saut. Sans terre
 * ferme à portée : saut sur place (l'enfant se dirige lui-même en l'air). Écrit la vitesse dans
 * `out` (x, z = élan horizontal ; y = vitesse verticale).
 */
export function lavaBounce(w: BlockWorld, x: number, y: number, z: number, out: XYZ): void {
  out.y = LAVA_BOUNCE_VY;
  if (!findLavaEscape(w, x, y, z, escape)) {
    out.x = 0;
    out.z = 0;
    return;
  }
  const flight = (2 * LAVA_BOUNCE_VY) / GRAVITY;
  const speed = Math.min(LAVA_BOUNCE_MAX_SPEED, Math.max(LAVA_BOUNCE_MIN_SPEED, escape.d / flight));
  out.x = escape.x * speed;
  out.z = escape.z * speed;
}

// ---------- Apparition des monstres ----------
/** Distance d'apparition (blocs) : assez loin pour ne pas surgir sous les yeux de l'enfant. */
export const SPAWN_MIN_DIST = 14;
export const SPAWN_MAX_DIST = 26;
/** Demi-angle du champ de vue évité (le jeu a ~70° de champ vertical, plus en horizontal). */
const COS_VIEW = Math.cos((60 * Math.PI) / 180);

/** Bloc sur lequel un monstre peut apparaître : sol plein, ni lave, ni eau, ni feuillage, ni meuble. */
export function isSpawnGround(id: number): boolean {
  if (id === BlockId.Air || id === BlockId.Water || id === BlockId.Lava || id === BlockId.Leaves) return false;
  if (isFurniture(id)) return false;
  return BLOCKS[id as BlockId]?.solid === true;
}

/**
 * Sol « naturel » (terrain) : seul endroit où un monstre apparaît. Un toit, un plancher, un
 * rempart ou une cour pavée sont construits : un monstre n'apparaît jamais dans ou sur une maison
 * (il peut seulement y entrer en marchant, par une porte ouverte ou un trou).
 */
export function isNaturalGround(id: number): boolean {
  return id === BlockId.Grass || id === BlockId.Dirt || id === BlockId.Sand;
}

/**
 * Surface (en cases) qu'il faut pouvoir parcourir à pied pour être « dehors ». Plus grande que la
 * cour du château (≈ 16 × 16) avec ses tours, bien plus petite qu'une prairie.
 */
export const OUTDOOR_AREA = 450;

/**
 * La case (cx, fy, cz) (pieds) est-elle « dehors » ? Parcours en largeur à hauteur des pieds
 * (marches de ±1 permises) par les cases où un corps de 2 blocs passe (portes fermées et murs
 * bloquent, porte ouverte et trou laissent passer) : dehors si au moins OUTDOOR_AREA cases sont
 * atteignables. Une pièce ou une cour fermée n'y arrive pas.
 */
export function isOutdoors(w: BlockWorld, cx: number, fy: number, cz: number): boolean {
  const sx = w.sizeX;
  const sz = w.sizeZ;
  const seen = new Set<number>();
  const qx: number[] = [cx];
  const qy: number[] = [fy];
  const qz: number[] = [cz];
  seen.add(cx + sx * cz);
  const free = (x: number, y: number, z: number): boolean =>
    !w.isSolid(x, y, z) && !w.isSolid(x, y + 1, z) && w.getBlock(x, y, z) !== BlockId.Lava;
  for (let i = 0; i < qx.length; i++) {
    if (qx.length >= OUTDOOR_AREA) return true;
    const x = qx[i];
    const y = qy[i];
    const z = qz[i];
    for (let d = 0; d < 4; d++) {
      const nx = x + (d === 0 ? 1 : d === 1 ? -1 : 0);
      const nz = z + (d === 2 ? 1 : d === 3 ? -1 : 0);
      if (nx < 0 || nz < 0 || nx >= sx || nz >= sz) continue;
      const k = nx + sx * nz;
      if (seen.has(k)) continue;
      let ny = -1;
      if (free(nx, y, nz)) ny = y;
      else if (free(nx, y + 1, nz) && !w.isSolid(x, y + 2, z)) ny = y + 1; // marche montante
      if (ny < 0) continue;
      while (ny > 1 && !w.isSolid(nx, ny - 1, nz) && ny > y - 1) ny--; // marche descendante (1 max)
      seen.add(k);
      qx.push(nx);
      qy.push(ny);
      qz.push(nz);
    }
  }
  return qx.length >= OUTDOOR_AREA;
}

/**
 * Cherche une case d'apparition pour un monstre (rayon `r`, hauteur `h`) à SPAWN_MIN_DIST –
 * SPAWN_MAX_DIST blocs de l'enfant (px, pz), sur la surface (premier bloc non vide en partant du
 * haut : jamais dans une grotte ni sous un arbre), sur un sol qui convient, avec la place
 * libre pour le corps. Les deux premiers tiers des essais évitent le champ de vue (regard
 * `yaw`). Écrit les pieds dans `out` ; false si rien n'est trouvé (on réessaiera plus tard).
 */
export function findMonsterSpawn(
  w: BlockWorld,
  px: number,
  pz: number,
  yaw: number,
  rand: () => number,
  out: XYZ,
  r = 0.45,
  h = 1.3,
  tries = 24,
): boolean {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  for (let t = 0; t < tries; t++) {
    const a = rand() * Math.PI * 2;
    const dist = SPAWN_MIN_DIST + rand() * (SPAWN_MAX_DIST - SPAWN_MIN_DIST);
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    if (t < (tries * 2) / 3 && dx * fx + dz * fz > COS_VIEW) continue; // devant l'enfant
    const cx = Math.floor(px + dx * dist);
    const cz = Math.floor(pz + dz * dist);
    if (cx < 1 || cz < 1 || cx >= w.sizeX - 1 || cz >= w.sizeZ - 1) continue;
    let y = w.sizeY - 1;
    while (y >= 0 && w.getBlock(cx, y, cz) === BlockId.Air) y--;
    if (y < 0 || !isSpawnGround(w.getBlock(cx, y, cz))) continue;
    if (!isNaturalGround(w.getBlock(cx, y, cz))) continue; // jamais sur un toit, un rempart, un plancher
    const x = cx + 0.5;
    const z = cz + 0.5;
    if (overlapsSolid(w, x, y + 1, z, r, h)) continue;
    if (!isOutdoors(w, cx, y + 1, cz)) continue; // jamais dans une cour fermée ou une pièce sans toit
    out.x = x;
    out.y = y + 1;
    out.z = z;
    return true;
  }
  return false;
}

// ---------- Corps des monstres (boîte AABB contre le monde) ----------
export interface Body {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Demi-largeur et hauteur. */
  r: number;
  h: number;
  onGround: boolean;
  /** Bloqué horizontalement pendant le dernier déplacement. */
  hitWall: boolean;
}

export function makeBody(r = 0.4, h = 1): Body {
  return { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r, h, onGround: false, hitWall: false };
}

/** Une boîte (pieds en x, y, z) chevauche-t-elle un bloc solide (murs, portes fermées, meubles) ? */
export function overlapsSolid(w: BlockWorld, x: number, y: number, z: number, r: number, h: number): boolean {
  const e = 1e-3;
  const x1 = Math.floor(x + r - e);
  const y1 = Math.floor(y + h - e);
  const z1 = Math.floor(z + r - e);
  for (let ix = Math.floor(x - r + e); ix <= x1; ix++) {
    for (let iy = Math.floor(y); iy <= y1; iy++) {
      for (let iz = Math.floor(z - r + e); iz <= z1; iz++) {
        if (w.isSolid(ix, iy, iz)) return true;
      }
    }
  }
  return false;
}

/**
 * Monstre dans la lave ? Debout SUR la lave (voir lavaUnderFeet), contre de la lave à hauteur
 * du corps (par le côté, même en marchant), ou — s'il a été projeté (`knocked`, coup d'épée) —
 * en passant juste au-dessus d'une mare. Marcher à côté d'une lave au ras du sol ne brûle pas.
 */
export function monsterInLava(w: BlockWorld, b: Body, knocked: boolean): boolean {
  if (b.onGround && lavaUnderFeet(w, b.x, b.y, b.z, b.r)) return true;
  if (touchesLavaSide(w, b)) return true;
  return knocked && lavaBelow(w, b, KNOCK_LAVA_REACH);
}

/**
 * Hauteur max au-dessus de la lave à laquelle un monstre projeté y tombe quand même : sans ça,
 * le coup d'épée (≈ 5 blocs de vol) le fait passer par-dessus une petite mare.
 */
export const KNOCK_LAVA_REACH = 1.2;

/** De la lave sous le centre du monstre, à moins de `maxDrop` blocs sous ses pieds (rien de solide entre). */
export function lavaBelow(w: BlockWorld, b: Body, maxDrop: number): boolean {
  const top = Math.floor(b.y - 0.05);
  const bottom = Math.floor(b.y - 0.05 - maxDrop);
  for (let cy = top; cy >= bottom; cy--) {
    if (w.getBlock(b.x, cy, b.z) === BlockId.Lava) return true;
    if (w.isSolid(b.x, cy, b.z)) return false;
  }
  return false;
}

/**
 * Marge latérale du contact avec la lave : moveBody refuse un pas qui entrerait dans un bloc
 * sans coller le monstre au mur, il peut donc s'arrêter jusqu'à un pas (≈ 0,25 bloc) avant.
 */
const LAVA_SIDE_MARGIN = 0.3;

/** La boîte (élargie de LAVA_SIDE_MARGIN sur les côtés) touche-t-elle de la lave au niveau du corps ? */
export function touchesLavaSide(w: BlockWorld, b: Body): boolean {
  const e = LAVA_SIDE_MARGIN;
  const x1 = Math.floor(b.x + b.r + e);
  const y1 = Math.floor(b.y + b.h - 0.05);
  const z1 = Math.floor(b.z + b.r + e);
  for (let ix = Math.floor(b.x - b.r - e); ix <= x1; ix++) {
    for (let iy = Math.floor(b.y + 0.05); iy <= y1; iy++) {
      for (let iz = Math.floor(b.z - b.r - e); iz <= z1; iz++) {
        if (w.getBlock(ix, iy, iz) === BlockId.Lava) return true;
      }
    }
  }
  return false;
}

/** Déplacement axe par axe avec gravité `gravity` : on ne traverse jamais un bloc solide. */
export function moveBody(w: BlockWorld, b: Body, dt: number, gravity = GRAVITY): void {
  b.hitWall = false;
  const nx = b.x + b.vx * dt;
  if (!overlapsSolid(w, nx, b.y, b.z, b.r, b.h)) b.x = nx;
  else {
    b.hitWall = true;
    b.vx = 0;
  }
  const nz = b.z + b.vz * dt;
  if (!overlapsSolid(w, b.x, b.y, nz, b.r, b.h)) b.z = nz;
  else {
    b.hitWall = true;
    b.vz = 0;
  }
  b.vy = Math.max(-30, b.vy - gravity * dt);
  const ny = b.y + b.vy * dt;
  if (!overlapsSolid(w, b.x, ny, b.z, b.r, b.h)) {
    b.y = ny;
    b.onGround = false;
  } else {
    if (b.vy < 0) {
      b.y = Math.floor(ny) + 1;
      b.onGround = true;
    }
    b.vy = 0;
  }
}

/** Peut monter d'UN bloc dans la direction (dx, dz) : case pleine aux pieds, libre au-dessus. */
export function canStepUp(w: BlockWorld, b: Body, dx: number, dz: number): boolean {
  const ax = b.x + dx * (b.r + 0.3);
  const az = b.z + dz * (b.r + 0.3);
  const fy = Math.floor(b.y + 0.01);
  if (!w.isSolid(ax, fy, az)) return false;
  if (w.getBlock(ax, fy, az) === BlockId.Lava) return false; // jamais exprès sur la lave
  const top = fy + Math.ceil(b.h);
  for (let y = fy + 1; y <= top; y++) if (w.isSolid(ax, y, az)) return false;
  return true;
}

/**
 * Danger dans la direction (dx, dz) pour un monstre qui marche : lave devant (au sol ou en
 * marche), eau aux pieds, ou trou de 3 blocs ou plus. Les monstres ne s'y jettent jamais exprès.
 */
export function hazardAhead(w: BlockWorld, b: Body, dx: number, dz: number): boolean {
  const ax = b.x + dx * 0.9;
  const az = b.z + dz * 0.9;
  const fy = Math.floor(b.y + 0.01);
  const here = w.getBlock(ax, fy, az);
  if (here === BlockId.Lava || here === BlockId.Water) return true;
  if (w.getBlock(ax, fy - 1, az) === BlockId.Lava) return true;
  if (w.isWater?.(ax, fy - 1, az) && !w.isSolid(ax, fy, az)) return true; // eau juste sous le pas
  if (!w.isSolid(ax, fy, az) && !w.isSolid(ax, fy - 1, az) && !w.isSolid(ax, fy - 2, az) && !w.isSolid(ax, fy - 3, az)) return true;
  return false;
}

/** Rotation la plus courte de `from` vers `to`, limitée à `maxStep` (radians). */
export function turnToward(from: number, to: number, maxStep: number): number {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return from + Math.max(-maxStep, Math.min(maxStep, d));
}
