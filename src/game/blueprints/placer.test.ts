import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BlockId } from '../../core/types';
import { World } from '../../engine/world';
import { Player } from '../../player/player';
import { BLUEPRINTS } from './models';
import { BlueprintPlacer, UNDO_SECONDS } from './placer';

function setup(): { w: World; kid: Player; placer: BlueprintPlacer; ui: Array<{ plan: number | null; undo: boolean }>; sounds: string[]; cleared: number[][] } {
  const w = new World(96, 48, 96);
  for (let y = 0; y <= 7; y++) for (let z = 0; z < 96; z++) for (let x = 0; x < 96; x++) w.setBlockRaw(x, y, z, y === 7 ? BlockId.Grass : y === 0 ? BlockId.Bedrock : BlockId.Stone);
  const kid = new Player({ x: 48.5, y: 8, z: 60.5 });
  const ui: Array<{ plan: number | null; undo: boolean }> = [];
  const sounds: string[] = [];
  const cleared: number[][] = [];
  const placer = new BlueprintPlacer({
    world: w,
    scene: new THREE.Scene(),
    kid,
    clearMonsters: (...b) => cleared.push(b),
    sound: (k) => sounds.push(k),
    onUi: (s) => ui.push(s),
  });
  return { w, kid, placer, ui, sounds, cleared };
}

describe('BlueprintPlacer (onglet Plans)', () => {
  it('choisir, tourner, poser, annuler : le monde redevient identique', () => {
    const { w, placer, ui, sounds, cleared } = setup();
    const before = w.serialize();
    const hotel = BLUEPRINTS.findIndex((b) => b.id === 'hotel');
    placer.select(hotel);
    expect(ui.at(-1)).toEqual({ plan: hotel, undo: false });
    placer.turn();
    placer.turn();
    placer.update(0);
    expect(placer.currentAim?.valid).toBe(true);
    expect(placer.confirm(0)).toBe(true);
    expect(ui.at(-1)).toEqual({ plan: null, undo: true });
    expect(sounds).toContain('place');
    expect(cleared.length).toBe(1);
    expect(Array.from(w.serialize())).not.toEqual(Array.from(before));
    expect(placer.undo()).toBe(true);
    expect(Array.from(w.serialize())).toEqual(Array.from(before));
    expect(placer.undo()).toBe(false); // une seule annulation
    expect(ui.at(-1)).toEqual({ plan: null, undo: false });
  });

  it('↶ disparaît après 8 s ; nouveau monde : plus rien à annuler', () => {
    const { placer, ui } = setup();
    expect(placer.placeAt('maison', 40, 7, 30, 0, 1000)).toBe(true);
    placer.update(1000 + UNDO_SECONDS * 1000 - 1);
    expect(placer.canUndo).toBe(true);
    placer.update(1000 + UNDO_SECONDS * 1000);
    expect(placer.canUndo).toBe(false);
    expect(ui.at(-1)?.undo).toBe(false);
    placer.placeAt('igloo', 40, 7, 30, 1, 0);
    placer.reset();
    expect(placer.canUndo).toBe(false);
  });

  it('refus : sur l’enfant ou trop haut (rien ne change, son de refus)', () => {
    const { w, placer, sounds } = setup();
    const before = w.serialize();
    expect(placer.placeAt('chateau', 40, 7, 50, 0)).toBe(false); // l'enfant est dans la boîte
    expect(placer.placeAt('tour', 40, 40, 20, 0)).toBe(false); // dépasse le haut du monde
    expect(Array.from(w.serialize())).toEqual(Array.from(before));
    placer.select(0);
    // Enfant au bord, regard vers le bord : le fantôme est ramené sur lui → rouge.
    const kid = (placer as unknown as { deps: { kid: Player } }).deps.kid;
    kid.teleport({ x: 1.5, y: 8, z: 1.5 });
    kid.state.yaw = 0;
    expect(placer.confirm(0)).toBe(false);
    expect(sounds.at(-1)).toBe('refuse');
  });

  it('annuler pendant que l’enfant est dedans : jamais coincé dans un bloc', () => {
    const { w, kid, placer } = setup();
    // Colline à l'endroit du bâtiment : la pose l'enlève, l'annulation la remet.
    for (let y = 8; y <= 14; y++) for (let z = 30; z < 42; z++) for (let x = 40; x < 52; x++) w.setBlockRaw(x, y, z, BlockId.Dirt);
    expect(placer.placeAt('maison', 42, 7, 31, 0)).toBe(true);
    kid.teleport({ x: 46.5, y: 8, z: 35.5 }); // dans la maison
    expect(kid.isStuck(w)).toBe(false);
    placer.undo();
    expect(kid.isStuck(w)).toBe(false);
    expect(kid.state.position.y).toBe(15);
  });
});
