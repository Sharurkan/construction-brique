/**
 * Les modèles de PLANS, décrits en code : chaque fonction pose des blocs du jeu avec le Builder
 * (coordonnées locales, entrée côté +Z, y = 0 = fondation au ras du sol).
 *
 * Règles communes (vérifiées par blueprints.test.ts) :
 *   - intérieur VIDE (aucun meuble, aucun bloc dans les pièces sauf les marches) ;
 *   - hauteur sous plafond ≥ 3 blocs (le joueur fait 1,7) ;
 *   - chaque étage accessible par des marches d'UN bloc (auto-saut), trémie au-dessus ;
 *   - vraies portes du jeu (DoorWood / DoorGlass), 2 cases de haut, dans une ouverture d'1 case.
 */
import { BlockId as B } from '../../core/types';
import { Builder, box, type Blueprint } from './format';

// ---------- Maisonnette ----------
function house(): Blueprint {
  const b = new Builder(9, 9, 10);
  b.fill(1, 0, 1, 7, 0, 7, B.Cobblestone).fill(2, 0, 2, 6, 0, 6, B.Planks);
  b.walls(1, 1, 7, 7, 1, 3, B.Planks, B.Log);
  b.fill(1, 4, 1, 7, 4, 1, B.Planks).fill(1, 4, 7, 7, 4, 7, B.Planks);
  // Pignons (x = 1 et x = 7) sous le toit.
  for (let y = 4; y <= 7; y++) for (let z = y - 3; z <= 11 - y; z++) b.set(1, y, z, B.Planks).set(7, y, z, B.Planks);
  // Toit en pente de briques, débord d'une case tout autour.
  for (let y = 4; y <= 8; y++) b.fill(0, y, y - 4, 8, y, y - 4, B.Brick).fill(0, y, 12 - y, 8, y, 12 - y, B.Brick);
  // Fenêtres, volets jaunes, porte et seuil.
  b.fill(1, 2, 3, 1, 2, 5, B.Glass).fill(7, 2, 3, 7, 2, 5, B.Glass).fill(3, 2, 1, 5, 2, 1, B.Glass);
  b.set(2, 2, 7, B.Glass).set(6, 2, 7, B.Glass).set(1, 5, 4, B.Glass).set(7, 5, 4, B.Glass);
  b.door(4, 1, 7, 0).set(4, 0, 8, B.Cobblestone).set(4, 0, 9, B.Cobblestone);
  b.set(2, 1, 8, B.WoolRed).set(6, 1, 8, B.WoolYellow);
  b.room('Pièce', box(2, 1, 2, 6, 3, 6));
  return b.setEntrance(4, 10).setCuts(4).build('maison', 'Maisonnette', '🏠');
}

// ---------- Chalet en rondins ----------
function chalet(): Blueprint {
  const b = new Builder(11, 11, 11);
  b.fill(1, 0, 1, 9, 0, 7, B.Cobblestone).fill(2, 0, 2, 8, 0, 6, B.Planks).fill(1, 0, 8, 9, 0, 9, B.Planks);
  b.walls(1, 1, 9, 7, 1, 5, B.Log);
  for (let y = 6; y <= 9; y++) for (let x = y - 4; x <= 14 - y; x++) b.set(x, y, 1, B.Log).set(x, y, 7, B.Log);
  // Toit vert à deux pentes (faîte selon Z), il couvre aussi le porche.
  for (let y = 5; y <= 10; y++) b.fill(y - 5, y, 0, y - 5, y, 10, B.WoolGreen).fill(15 - y, y, 0, 15 - y, y, 10, B.WoolGreen);
  // Cheminée de pierre derrière.
  b.fill(7, 0, 0, 7, 10, 0, B.Cobblestone);
  // Porche : poteaux et barrières.
  b.fill(1, 1, 9, 1, 5, 9, B.Log).fill(9, 1, 9, 9, 5, 9, B.Log);
  for (const [x, z] of [[2, 9], [3, 9], [7, 9], [8, 9], [1, 8], [9, 8]]) b.fence(x, 1, z);
  // Fenêtres et porte.
  b.fill(1, 2, 3, 1, 3, 5, B.Glass).fill(9, 2, 3, 9, 3, 5, B.Glass).fill(4, 2, 1, 6, 3, 1, B.Glass);
  b.fill(3, 2, 7, 3, 3, 7, B.Glass).fill(7, 2, 7, 7, 3, 7, B.Glass).set(5, 7, 7, B.Glass);
  b.door(5, 1, 7, 0);
  b.room('Pièce', box(2, 1, 2, 8, 4, 6));
  return b.setEntrance(5, 11).setCuts(5).build('chalet', 'Chalet', '🪵');
}

// ---------- Château fort ----------
function castle(): Blueprint {
  const S = 24;
  const b = new Builder(S, 14, S);
  const m = (v: number): number => S - 1 - v;
  b.fill(0, 0, 0, S - 1, 0, S - 1, B.Grass);
  // Remparts (épaisseur 3, chemin de ronde à y = 7, créneaux côté extérieur).
  const curtain = (x0: number, z0: number, x1: number, z1: number): void => {
    b.fill(x0, 0, z0, x1, 0, z1, B.Cobblestone).fill(x0, 1, z0, x1, 6, z1, B.Cobblestone);
  };
  curtain(5, 0, 18, 2);
  curtain(5, 21, 18, 23);
  curtain(0, 5, 2, 18);
  curtain(21, 5, 23, 18);
  for (let i = 5; i <= 18; i += 2) b.set(i, 7, 0, B.Cobblestone).set(i, 7, 23, B.Cobblestone).set(0, 7, i, B.Cobblestone).set(23, 7, i, B.Cobblestone);
  // Chemin pavé de la porte à la cour.
  b.fill(11, 0, 4, 12, 0, 20, B.Cobblestone);
  // Tours d'angle 5 × 5 : salle du bas (porte sur la cour), salle du haut (portes sur les remparts).
  const flags = [B.WoolRed, B.WoolBlue, B.WoolBlue, B.WoolRed];
  let n = 0;
  for (const mx of [false, true]) {
    for (const mz of [false, true]) {
      const X = (v: number): number => (mx ? m(v) : v);
      const Z = (v: number): number => (mz ? m(v) : v);
      const x0 = Math.min(X(0), X(4));
      const z0 = Math.min(Z(0), Z(4));
      b.fill(x0, 0, z0, x0 + 4, 0, z0 + 4, B.Stone).fill(x0 + 1, 0, z0 + 1, x0 + 3, 0, z0 + 3, B.Planks);
      b.walls(x0, z0, x0 + 4, z0 + 4, 1, 10, B.Stone);
      b.fill(x0 + 1, 6, z0 + 1, x0 + 3, 6, z0 + 3, B.Planks);
      b.fill(x0, 10, z0, x0 + 4, 10, z0 + 4, B.Stone);
      for (let i = 0; i <= 4; i += 2) {
        b.set(x0 + i, 11, z0, B.Stone).set(x0 + i, 11, z0 + 4, B.Stone).set(x0, 11, z0 + i, B.Stone).set(x0 + 4, 11, z0 + i, B.Stone);
      }
      // Meurtrières (verre) sur les faces extérieures.
      for (const y of [3, 8]) b.set(X(0), y, Z(2), B.Glass).set(X(2), y, Z(0), B.Glass);
      // Drapeau.
      b.fill(x0 + 2, 11, z0 + 2, x0 + 2, 13, z0 + 2, B.Log);
      b.fill(X(3), 12, Z(2), X(4), 13, Z(2), flags[n++]);
      // Portes (orientation miroir : +X ↔ −X, +Z ↔ −Z).
      const rx = mx ? 3 : 1;
      const rz = mz ? 2 : 0;
      b.door(X(4), 1, Z(3), rx as 1 | 3);
      b.door(X(4), 7, Z(2), rx as 1 | 3);
      b.door(X(2), 7, Z(4), rz as 0 | 2);
      const ix = Math.min(X(1), X(3));
      const iz = Math.min(Z(1), Z(3));
      const name = `Tour ${mz ? 'sud' : 'nord'}-${mx ? 'est' : 'ouest'}`;
      b.room(`${name} (bas)`, box(ix, 1, iz, ix + 2, 5, iz + 2));
      b.room(`${name} (haut)`, box(ix, 7, iz, ix + 2, 9, iz + 2));
    }
  }
  // Escaliers de la cour vers le chemin de ronde (nord et est).
  b.flight(7, 3, 1, 0, 1, 6, B.Cobblestone);
  b.flight(20, 7, 0, 1, 1, 6, B.Cobblestone);
  // Grande porte double dans le rempart sud, passage voûté de 3 de haut.
  b.clear(11, 1, 21, 12, 3, 23).fill(11, 3, 23, 12, 3, 23, B.Cobblestone);
  b.fill(10, 3, 23, 10, 5, 23, B.WoolRed).fill(13, 3, 23, 13, 5, 23, B.WoolRed);
  b.doubleDoor(11, 1, 23, 0);
  return b.setEntrance(11, 24).setFloors(2).setCuts(6, 10).build('chateau', 'Château', '🏰');
}

// ---------- Escalier en zigzag (hôtel, tour) ----------
/**
 * Volées de 3 marches le long du mur du fond, alternativement sur les rangées zA (vers +X) et
 * zB (vers −X) : étage f → f + 1. Étages de 4 (dalle tous les 4 blocs, 3 d'air).
 */
function zigzag(b: Builder, xa: number, zA: number, zB: number, floors: number, id: B): void {
  for (let f = 0; f < floors - 1; f++) {
    const F = 1 + 4 * f;
    if (f % 2 === 0) b.flight(xa, zA, 1, 0, F, 3, id);
    else b.flight(xa + 2, zB, -1, 0, F, 3, id);
  }
}

// ---------- Hôtel ----------
function hotel(): Blueprint {
  const b = new Builder(16, 19, 13);
  const floors = 4;
  b.fill(0, 0, 0, 15, 0, 10, B.Stone).fill(1, 0, 1, 14, 0, 9, B.WoolRed);
  b.walls(0, 0, 15, 10, 1, 16, B.WoolWhite, B.Stone);
  for (const y of [4, 8, 12]) {
    b.fill(1, y, 1, 14, y, 9, B.Planks);
    b.walls(0, 0, 15, 10, y, y, B.WoolRed, B.Stone);
  }
  b.fill(0, 16, 0, 15, 16, 10, B.Stone);
  b.walls(0, 0, 15, 10, 17, 17, B.WoolWhite, B.Stone);
  // Étoiles dorées sur le toit.
  for (const x of [5, 7, 8, 10]) b.set(x, 18, 10, B.Gold);
  // Accueil : grande vitrine, porte double vitrée, auvent rayé.
  b.fill(1, 1, 10, 14, 3, 10, B.Glass);
  b.doubleDoor(7, 1, 10, 0, B.DoorGlass);
  for (let x = 5; x <= 10; x++) b.set(x, 4, 11, x % 2 ? B.WoolRed : B.WoolWhite);
  b.fill(1, 1, 0, 14, 3, 0, B.Glass);
  b.fill(6, 0, 11, 9, 0, 12, B.Cobblestone);
  // Grandes fenêtres aux étages.
  for (let f = 1; f < floors; f++) {
    const s = 1 + 4 * f;
    for (let x = 2; x <= 13; x++) if (x % 3 !== 1) b.fill(x, s, 0, x, s + 1, 0, B.Glass).fill(x, s, 10, x, s + 1, 10, B.Glass);
    for (let z = 2; z <= 8; z++) if (z % 3 !== 1) b.fill(0, s, z, 0, s + 1, z, B.Glass).fill(15, s, z, 15, s + 1, z, B.Glass);
  }
  b.fill(0, 2, 3, 0, 2, 7, B.Glass).fill(15, 2, 3, 15, 2, 7, B.Glass);
  zigzag(b, 2, 1, 2, floors, B.Planks);
  b.room('Accueil', box(1, 1, 1, 14, 3, 9));
  for (let f = 1; f < floors; f++) b.room(`Étage ${f}`, box(1, 1 + 4 * f, 1, 14, 3 + 4 * f, 9));
  return b.setEntrance(7, 13).setFloors(floors).setCuts(4, 8, 12, 16).build('hotel', 'Hôtel', '🏨');
}

// ---------- Tour moderne ----------
function tower(): Blueprint {
  const b = new Builder(12, 20, 12);
  const floors = 4;
  b.fill(0, 0, 0, 11, 0, 11, B.Stone).fill(2, 0, 2, 9, 0, 9, B.WoolWhite);
  b.walls(1, 1, 10, 10, 1, 16, B.Glass, B.Stone);
  // Montants verticaux de pierre (rythme de la façade).
  for (let y = 1; y <= 16; y++) {
    for (const v of [4, 7]) b.set(v, y, 1, B.Stone).set(v, y, 10, B.Stone).set(1, y, v, B.Stone).set(10, y, v, B.Stone);
  }
  for (const y of [4, 8, 12]) b.fill(2, y, 2, 9, y, 9, B.WoolWhite).walls(1, 1, 10, 10, y, y, B.Stone);
  b.fill(1, 16, 1, 10, 16, 10, B.Stone).walls(1, 1, 10, 10, 17, 17, B.Stone);
  // Héliport : un grand H jaune sur le toit, antenne à feu rouge.
  b.fill(4, 16, 3, 4, 16, 8, B.WoolYellow).fill(7, 16, 3, 7, 16, 8, B.WoolYellow).fill(5, 16, 5, 6, 16, 6, B.WoolYellow);
  b.fill(9, 17, 2, 9, 18, 2, B.Stone).set(9, 19, 2, B.WoolRed);
  b.doubleDoor(5, 1, 10, 0, B.DoorGlass);
  zigzag(b, 3, 2, 3, floors, B.Stone);
  b.room('Hall', box(2, 1, 2, 9, 3, 9));
  for (let f = 1; f < floors; f++) b.room(`Étage ${f}`, box(2, 1 + 4 * f, 2, 9, 3 + 4 * f, 9));
  return b.setEntrance(5, 12).setFloors(floors).setCuts(4, 8, 12, 16).build('tour', 'Tour moderne', '🏢');
}

// ---------- Ferme : grange rouge et enclos ----------
function farm(): Blueprint {
  const b = new Builder(24, 11, 14);
  b.fill(12, 0, 0, 23, 0, 13, B.Grass);
  b.fill(0, 0, 0, 11, 0, 12, B.Cobblestone).fill(1, 0, 1, 10, 0, 11, B.Planks);
  b.walls(0, 0, 11, 12, 1, 4, B.WoolRed, B.WoolWhite);
  for (let y = 5; y <= 9; y++) for (let x = y - 4; x <= 15 - y; x++) b.set(x, y, 0, B.WoolRed).set(x, y, 12, B.WoolRed);
  for (let y = 5; y <= 10; y++) b.fill(y - 5, y, 0, y - 5, y, 12, B.Planks).fill(16 - y, y, 0, 16 - y, y, 12, B.Planks);
  // Grande porte double encadrée de blanc, lucarne du grenier.
  b.fill(4, 1, 12, 4, 3, 12, B.WoolWhite).fill(7, 1, 12, 7, 3, 12, B.WoolWhite).fill(5, 3, 12, 6, 3, 12, B.WoolWhite);
  b.doubleDoor(5, 1, 12, 0);
  b.fill(5, 7, 12, 6, 7, 12, B.Glass).fill(5, 7, 0, 6, 7, 0, B.Glass);
  for (const z of [3, 6, 9]) b.fill(0, 2, z, 0, 3, z, B.Glass).fill(11, 2, z, 11, 3, z, B.Glass);
  b.fill(5, 0, 13, 6, 0, 13, B.Cobblestone);
  // Enclos : barrières et portillon, mare et bottes de foin.
  for (let x = 13; x <= 23; x++) {
    for (let z = 2; z <= 12; z++) {
      if (x !== 13 && x !== 23 && z !== 2 && z !== 12) continue;
      if (x === 18 && z === 12) b.fence(x, 1, z, B.Gate, 0);
      else b.fence(x, 1, z);
    }
  }
  b.fill(18, 0, 4, 22, 0, 7, B.Cobblestone).fill(19, 0, 5, 21, 0, 6, B.Water);
  b.set(15, 1, 4, B.WoolYellow).set(15, 1, 5, B.WoolYellow).set(16, 1, 4, B.WoolYellow).set(15, 2, 4, B.WoolYellow);
  b.room('Grange', box(1, 1, 1, 10, 4, 11));
  return b.setEntrance(5, 14).setCuts(5).build('ferme', 'Ferme', '🐄');
}

// ---------- Phare ----------
function lighthouse(): Blueprint {
  const N = 13;
  const c = 6;
  const b = new Builder(N, 20, N);
  const d2 = (x: number, z: number): number => (x - c) ** 2 + (z - c) ** 2;
  const inDisc = (x: number, z: number, r2: number): boolean => d2(x, z) <= r2;
  const edge = (x: number, z: number, r2: number): boolean =>
    inDisc(x, z, r2) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => !inDisc(x + dx, z + dz, r2));
  const TOWER = 4.5 ** 2;
  const DECK = 6.5 ** 2;
  const inner = (x: number, z: number): boolean => Math.abs(x - c) <= 2 && Math.abs(z - c) <= 2;
  b.each(0, 0, 0, N - 1, 0, N - 1, (x, y, z) => { if (inDisc(x, z, DECK)) b.set(x, y, z, B.Cobblestone); });
  // Tour rayée rouge / blanc (bandes de 2), pilier central.
  b.each(0, 1, 0, N - 1, 12, N - 1, (x, y, z) => {
    if (!inDisc(x, z, TOWER)) return;
    if (!inner(x, z)) b.set(x, y, z, Math.floor((y - 1) / 2) % 2 ? B.WoolWhite : B.WoolRed);
    else if (Math.abs(x - c) <= 1 && Math.abs(z - c) <= 1) b.set(x, y, z, B.Stone);
  });
  // Hublots.
  for (const y of [5, 9]) b.fill(c + 3, y, c, c + 4, y, c, B.Glass).fill(c - 4, y, c, c - 3, y, c, B.Glass).fill(c, y, c - 4, c, y, c - 3, B.Glass);
  // Galerie (y = 13) avec barrières, lanterne vitrée, toit rouge et feu doré.
  b.each(0, 13, 0, N - 1, 13, N - 1, (x, y, z) => { if (inDisc(x, z, DECK)) b.set(x, y, z, B.Stone); });
  b.each(0, 14, 0, N - 1, 14, N - 1, (x, y, z) => { if (edge(x, z, DECK)) b.fence(x, y, z); });
  b.each(0, 14, 0, N - 1, 16, N - 1, (x, y, z) => { if (edge(x, z, TOWER)) b.set(x, y, z, B.Glass); });
  b.each(0, 17, 0, N - 1, 17, N - 1, (x, y, z) => { if (inDisc(x, z, TOWER)) b.set(x, y, z, B.WoolRed); });
  b.fill(c - 1, 17, c - 1, c + 1, 17, c + 1, B.Gold);
  b.each(0, 18, 0, N - 1, 18, N - 1, (x, y, z) => { if (inDisc(x, z, 2.5 ** 2)) b.set(x, y, z, B.WoolRed); });
  b.set(c, 19, c, B.Gold);
  // Escalier en colimaçon autour du pilier (12 marches pleines), trémie dans la galerie.
  const ring: Array<[number, number]> = [
    [c, c + 2], [c + 1, c + 2], [c + 2, c + 2], [c + 2, c + 1], [c + 2, c], [c + 2, c - 1], [c + 2, c - 2], [c + 1, c - 2],
    [c, c - 2], [c - 1, c - 2], [c - 2, c - 2], [c - 2, c - 1], [c - 2, c], [c - 2, c + 1], [c - 2, c + 2], [c - 1, c + 2],
  ];
  for (let k = 1; k <= 12; k++) {
    const [x, z] = ring[k];
    for (let y = 1; y <= k; y++) b.step(x, y, z, B.Planks);
    if (k >= 10) b.set(x, 13, z, B.Air);
  }
  b.stairwell(13, ring.slice(10, 13), [ring[13]]);
  // Porte d'en bas (mur de 2 d'épaisseur : petit passage) et porte vitrée de la galerie.
  b.clear(c, 1, c + 3, c, 2, c + 3);
  b.door(c, 1, c + 4, 0);
  b.door(c, 14, c + 4, 0, B.DoorGlass);
  b.room('Entrée', box(c - 2, 1, c + 2, c, 3, c + 2), box(c - 2, 1, c + 1, c - 2, 3, c + 1));
  b.room('Lanterne', box(c - 2, 14, c - 2, c + 2, 16, c + 2));
  return b.setEntrance(c, N).setFloors(2).setCuts(7, 13, 17).build('phare', 'Phare', '🗼');
}

// ---------- École ----------
function school(): Blueprint {
  const b = new Builder(17, 13, 12);
  b.fill(0, 0, 0, 16, 0, 9, B.Stone).fill(1, 0, 1, 15, 0, 8, B.Planks);
  b.walls(0, 0, 16, 9, 1, 7, B.Brick, B.Stone);
  b.fill(1, 4, 1, 15, 4, 8, B.Planks).walls(0, 0, 16, 9, 4, 4, B.WoolWhite);
  b.fill(0, 8, 0, 16, 8, 9, B.WoolBlue);
  // Fronton blanc avec horloge dorée.
  for (let y = 9; y <= 12; y++) b.fill(y - 4, y, 9, 20 - y, y, 9, B.WoolWhite);
  b.set(8, 10, 9, B.Gold);
  // Cloison entre le hall et la classe, avec une porte.
  b.fill(8, 1, 1, 8, 3, 8, B.Brick);
  b.door(8, 1, 5, 1);
  // Porte d'entrée double encadrée de jaune.
  b.fill(2, 1, 9, 2, 3, 9, B.WoolYellow).fill(5, 1, 9, 5, 3, 9, B.WoolYellow).fill(3, 3, 9, 4, 3, 9, B.WoolYellow);
  b.doubleDoor(3, 1, 9, 0);
  b.fill(3, 0, 10, 4, 0, 11, B.Cobblestone);
  // Fenêtres.
  for (const x of [10, 11, 13, 14]) b.fill(x, 2, 9, x, 3, 9, B.Glass).fill(x, 2, 0, x, 3, 0, B.Glass);
  b.fill(6, 2, 9, 6, 3, 9, B.Glass).fill(0, 2, 3, 0, 3, 6, B.Glass).fill(16, 2, 3, 16, 3, 6, B.Glass);
  for (const x of [2, 3, 5, 6, 10, 11, 13, 14]) b.fill(x, 5, 9, x, 6, 9, B.Glass).fill(x, 5, 0, x, 6, 0, B.Glass);
  b.fill(0, 5, 3, 0, 6, 6, B.Glass).fill(16, 5, 3, 16, 6, 6, B.Glass);
  b.flight(2, 1, 1, 0, 1, 3, B.Planks);
  b.room('Hall', box(1, 1, 1, 7, 3, 8));
  b.room('Classe', box(9, 1, 1, 15, 3, 8));
  b.room('Étage', box(1, 5, 1, 15, 7, 8));
  return b.setEntrance(3, 12).setFloors(2).setCuts(4, 8).build('ecole', 'École', '🏫');
}

// ---------- Igloo ----------
function igloo(): Blueprint {
  const b = new Builder(11, 6, 12);
  const C = 5.5;
  const inside = (x: number, y: number, z: number, r: number, rv: number): boolean =>
    ((x + 0.5 - C) / r) ** 2 + ((y + 0.5 - 1) / rv) ** 2 + ((z + 0.5 - C) / r) ** 2 <= 1;
  b.each(0, 0, 0, 10, 0, 10, (x, y, z) => { if (((x + 0.5 - C) / 5.2) ** 2 + ((z + 0.5 - C) / 5.2) ** 2 <= 1) b.set(x, y, z, B.WoolWhite); });
  b.each(0, 1, 0, 10, 5, 10, (x, y, z) => {
    if (inside(x, y, z, 5.2, 4.9) && !inside(x, y, z, 3.9, 3.7)) b.set(x, y, z, B.WoolWhite);
  });
  // Tunnel d'entrée et porte.
  b.fill(4, 0, 9, 6, 0, 11, B.WoolWhite).fill(4, 1, 9, 4, 3, 11, B.WoolWhite).fill(6, 1, 9, 6, 3, 11, B.WoolWhite).fill(5, 3, 9, 5, 3, 11, B.WoolWhite);
  b.clear(5, 1, 9, 5, 2, 10);
  b.door(5, 1, 11, 0);
  // Fenêtres de glace.
  b.set(1, 2, 5, B.Glass).set(9, 2, 5, B.Glass).set(5, 2, 1, B.Glass);
  b.room('Igloo', box(4, 1, 4, 6, 3, 6));
  return b.setEntrance(5, 12).setCuts(3).build('igloo', 'Igloo', '⛄');
}

// ---------- Pyramide ----------
function pyramid(): Blueprint {
  const b = new Builder(23, 12, 24);
  b.fill(0, 0, 0, 22, 0, 22, B.Sand).fill(10, 0, 23, 12, 0, 23, B.Sand);
  for (let y = 1; y <= 11; y++) b.fill(y, y, y, 22 - y, y, 22 - y, y === 11 ? B.Gold : B.Sand);
  // Salle du trésor (sol d'or) et couloir.
  b.clear(8, 1, 8, 14, 4, 14).fill(8, 0, 8, 14, 0, 14, B.Gold);
  b.clear(11, 1, 15, 11, 3, 20);
  // Portail et porte.
  b.set(10, 2, 21, B.Sand).set(12, 2, 21, B.Sand).fill(10, 3, 21, 12, 3, 21, B.Sand);
  b.door(11, 1, 21, 0);
  b.room('Salle du trésor', box(8, 1, 8, 14, 4, 14));
  return b.setEntrance(11, 24).setCuts(5).build('pyramide', 'Pyramide', '🔺');
}

// ---------- Cabane dans un arbre ----------
function treehouse(): Blueprint {
  const N = 14;
  const b = new Builder(N, 18, N);
  b.fill(2, 0, 2, 11, 0, 11, B.Grass);
  // Plateforme, cabane, toit orange.
  b.fill(1, 7, 1, 12, 7, 12, B.Planks);
  b.walls(3, 3, 10, 10, 8, 10, B.Planks, B.Log);
  b.fill(2, 11, 2, 11, 11, 11, B.WoolOrange);
  b.fill(3, 9, 5, 3, 9, 8, B.Glass).fill(10, 9, 5, 10, 9, 8, B.Glass).fill(5, 9, 3, 8, 9, 3, B.Glass).set(5, 9, 10, B.Glass);
  b.door(8, 8, 10, 0);
  const railing = new Set<number>();
  for (let i = 1; i <= 12; i++) {
    for (const [x, z] of [[i, 1], [i, 12], [1, i], [12, i]]) {
      if (railing.has(x * 100 + z)) continue;
      railing.add(x * 100 + z);
      b.fence(x, 8, z);
    }
  }
  // Feuillage (au-dessus du toit).
  b.each(0, 12, 0, N - 1, 16, N - 1, (x, y, z) => {
    if (((x + 0.5 - 7) / 6.2) ** 2 + ((y + 0.5 - 12.5) / 4.2) ** 2 + ((z + 0.5 - 7) / 6.2) ** 2 <= 1) b.set(x, y, z, B.Leaves);
  });
  // Tronc 2 × 2 qui traverse la cabane.
  b.fill(6, 1, 6, 7, 15, 7, B.Log);
  // Échelle contre le tronc, du sol jusqu'à travers le plancher : on arrive DANS la cabane.
  b.ladder(6, 1, 7, 8, 0);
  b.room('Cabane', box(4, 8, 4, 9, 10, 5), box(4, 8, 8, 9, 10, 9), box(4, 8, 6, 5, 10, 7), box(8, 8, 6, 9, 10, 7));
  return b.setEntrance(7, N).setFloors(2).setCuts(11).build('cabane', 'Cabane dans l’arbre', '🌳');
}

// ---------- Tour de guet (échelle intérieure jusqu'à la vigie) ----------
function watchtower(): Blueprint {
  const b = new Builder(7, 17, 9);
  b.fill(1, 0, 1, 5, 0, 5, B.Cobblestone).fill(3, 0, 6, 3, 0, 8, B.Cobblestone);
  b.walls(1, 1, 5, 5, 1, 9, B.Cobblestone, B.Log);
  b.set(1, 5, 3, B.Glass).set(5, 5, 3, B.Glass).set(1, 8, 3, B.Glass).set(5, 8, 3, B.Glass);
  b.door(3, 1, 5, 0);
  // Vigie : plancher en débord, parapet, poteaux d'angle et toit rouge en pointe.
  b.fill(0, 10, 0, 6, 10, 6, B.Planks);
  b.walls(0, 0, 6, 6, 11, 11, B.Planks, B.Log);
  for (const [x, z] of [[0, 0], [6, 0], [0, 6], [6, 6]]) b.fill(x, 11, z, x, 13, z, B.Log);
  b.fill(0, 14, 0, 6, 14, 6, B.WoolRed).fill(1, 15, 1, 5, 15, 5, B.WoolRed).fill(2, 16, 2, 4, 16, 4, B.WoolRed);
  // Échelle contre le mur du fond, du sol à travers le plancher de la vigie.
  b.ladder(3, 1, 10, 2, 0);
  b.room('Bas de la tour', box(2, 1, 2, 4, 3, 4));
  b.room('Vigie', box(1, 11, 1, 5, 13, 5));
  return b.setEntrance(3, 8).setFloors(2).setCuts(6, 12).build('guet', 'Tour de guet', '🗼');
}

// ---------- Pont (sur une petite rivière) ----------
function bridge(): Blueprint {
  const b = new Builder(7, 8, 20);
  b.fill(0, 0, 0, 6, 0, 19, B.Grass);
  // Rivière (un bloc d'eau) et ses berges de sable.
  b.fill(0, 0, 7, 6, 0, 12, B.Water).fill(0, 0, 6, 6, 0, 6, B.Sand).fill(0, 0, 13, 6, 0, 13, B.Sand);
  // Piles de pierre sur les berges, tablier en planches à 3 blocs au-dessus de l'eau.
  b.fill(1, 1, 6, 5, 2, 6, B.Cobblestone).fill(1, 1, 13, 5, 2, 13, B.Cobblestone);
  b.fill(1, 3, 6, 5, 3, 13, B.Planks);
  // Rampes en marches d'un bloc des deux côtés.
  for (let x = 2; x <= 4; x++) {
    b.step(x, 1, 4, B.Planks).step(x, 1, 5, B.Planks).step(x, 2, 5, B.Planks);
    b.step(x, 1, 15, B.Planks).step(x, 1, 14, B.Planks).step(x, 2, 14, B.Planks);
  }
  // Garde-corps et lanternes dorées aux quatre coins.
  for (let z = 7; z <= 12; z++) b.fence(1, 4, z).fence(5, 4, z);
  for (const [x, z] of [[1, 6], [5, 6], [1, 13], [5, 13]]) b.fill(x, 4, z, x, 5, z, B.Log).set(x, 6, z, B.Gold);
  b.room('Pont', box(2, 4, 6, 4, 6, 13));
  return b.setEntrance(3, 19).setOutdoor().setCuts(5).build('pont', 'Pont', '🌉');
}

// ---------- Bateau (dans son bassin, avec un ponton) ----------
function boat(): Blueprint {
  const b = new Builder(9, 12, 19);
  b.fill(0, 0, 0, 8, 0, 18, B.Water);
  // Coque : fond et bordages (bande bleue), proue pointue.
  b.fill(1, 0, 2, 7, 0, 13, B.Planks);
  b.walls(1, 2, 7, 13, 1, 1, B.Planks).walls(1, 2, 7, 13, 2, 2, B.WoolBlue);
  b.fill(3, 0, 1, 5, 2, 1, B.Planks).fill(4, 0, 0, 4, 3, 0, B.Log);
  // Passerelle à l'arrière et ponton jusqu'au bord du bassin.
  b.clear(4, 1, 13, 4, 2, 13);
  b.fill(3, 0, 14, 5, 0, 18, B.Planks);
  // Cabine à l'arrière (porte côté ponton, porte côté pont), toit rouge.
  b.walls(1, 9, 7, 12, 1, 4, B.Planks, B.Log);
  b.fill(1, 5, 9, 7, 5, 12, B.WoolRed);
  b.fill(1, 2, 10, 1, 3, 11, B.Glass).fill(7, 2, 10, 7, 3, 11, B.Glass);
  b.door(4, 1, 12, 0).door(4, 1, 9, 2);
  // Mât et voile.
  b.fill(2, 4, 5, 6, 8, 5, B.WoolWhite);
  b.fill(4, 1, 5, 4, 10, 5, B.Log).set(5, 10, 5, B.WoolRed);
  b.room('Pont du bateau', box(2, 1, 3, 6, 3, 4), box(2, 1, 6, 6, 3, 8), box(2, 1, 5, 3, 3, 5), box(5, 1, 5, 6, 3, 5));
  b.room('Cabine', box(2, 1, 10, 6, 3, 11));
  return b.setEntrance(4, 18).setCuts(3, 6).build('bateau', 'Bateau', '⛵');
}

/** Tous les plans, dans l'ordre de la palette. */
export const BLUEPRINTS: Blueprint[] = [
  house(), chalet(), farm(), school(), hotel(), tower(), lighthouse(), castle(), igloo(), pyramid(), treehouse(),
  watchtower(), bridge(), boat(),
];

export function blueprintById(id: string): Blueprint | undefined {
  return BLUEPRINTS.find((b) => b.id === id);
}
