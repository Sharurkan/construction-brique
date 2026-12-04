import { describe, expect, it } from 'vitest';
import { HAIR_COLORS, OUTFITS, PALETTE, SKIN_TONES, defaultLook, dress, lookColors, parseLook } from './look';
import { LOOK_STORAGE_KEY, loadLook, saveLook } from './store';

function memory(init: Record<string, string> = {}): Storage {
  const m = new Map<string, string>(Object.entries(init));
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

const broken = {
  getItem(): string | null { throw new Error('SecurityError'); },
  setItem(): void { throw new Error('QuotaExceededError'); },
};

describe('tenue du personnage (localStorage « cb-look »)', () => {
  it('nouveau joueur : salopette aux couleurs par défaut, sans moustache ni lunettes', () => {
    const l = loadLook(memory());
    expect(l).toEqual(defaultLook());
    expect(l.outfit).toBe('overalls');
    expect(l.stache).toBe('none');
    expect(l.glasses).toBe('none');
    expect(lookColors(l)).toEqual([0xff9a1f, 0xf6f4ee, 0x7fb6ea, 0xff4f5a]);
    expect(loadLook(null)).toEqual(defaultLook());
  });

  it('mémorise puis relit un choix complet', () => {
    const s = memory();
    const l = { ...defaultLook(), outfit: 'pirate' as const, hair: HAIR_COLORS[4].hex, skin: SKIN_TONES[5].hex, stache: 'gaulish' as const, glasses: 'sun' as const };
    l.colors.pirate = [PALETTE[0].hex, PALETTE[1].hex, PALETTE[2].hex, PALETTE[3].hex];
    l.colors.knight = [PALETTE[7].hex, PALETTE[8].hex, PALETTE[9].hex, PALETTE[10].hex];
    expect(saveLook(l, s)).toBe(true);
    expect(s.getItem(LOOK_STORAGE_KEY)).not.toBeNull();
    expect(loadLook(s)).toEqual(l);
  });

  it('stockage indisponible : valeur par défaut, aucune exception', () => {
    expect(loadLook(broken)).toEqual(defaultLook());
    expect(saveLook(defaultLook(), broken)).toBe(false);
    expect(saveLook(defaultLook(), null)).toBe(false);
  });

  it('JSON corrompu ou de mauvais type : valeur par défaut', () => {
    for (const raw of ['{', 'null', '42', '"pirate"', '[]', 'true']) {
      expect(loadLook(memory({ [LOOK_STORAGE_KEY]: raw }))).toEqual(defaultLook());
    }
  });

  it('valeurs inconnues ignorées une à une (repli sur le défaut)', () => {
    const l = parseLook({
      outfit: 'toString', hair: 0x123456, skin: -1, stache: 'énorme', glasses: 42,
      colors: { constructor: [1, 2, 3, 4], knight: 'rouge', pirate: [PALETTE[0].hex, 0x123456, 'x', 1.5, PALETTE[1].hex] },
    });
    const d = defaultLook();
    expect(l.outfit).toBe(d.outfit);
    expect(l.hair).toBe(d.hair);
    expect(l.skin).toBe(d.skin);
    expect(l.stache).toBe('none');
    expect(l.glasses).toBe('none');
    expect(Object.keys(l.colors)).toEqual(['pirate']);
    // Zone par zone : couleur hors palette → couleur d'origine de la zone ; 4 zones au plus.
    const pirate = OUTFITS.find((o) => o.id === 'pirate')!;
    expect(l.colors.pirate).toEqual([PALETTE[0].hex, pirate.zones[1].def, pirate.zones[2].def, pirate.zones[3].def]);
  });

  it('couleur d\'origine d\'une zone acceptée même hors palette (tenue classique)', () => {
    const classic = OUTFITS.find((o) => o.id === 'classic')!;
    const defs = classic.zones.map((z) => z.def);
    expect(parseLook({ outfit: 'classic', colors: { classic: defs } }).colors.classic).toEqual(defs);
  });

  it('toutes les tenues ont 4 zones et s\'habillent sans erreur', () => {
    expect(OUTFITS.map((o) => o.id)).toEqual(['overalls', 'knight', 'astronaut', 'pirate', 'wizard', 'explorer', 'robot', 'classic']);
    for (const o of OUTFITS) {
      expect(o.zones).toHaveLength(4);
      const d = dress({ ...defaultLook(), outfit: o.id });
      expect(d.outfit.id).toBe(o.id);
      expect(d.ctx.c).toEqual(o.zones.map((z) => z.def));
    }
    expect(HAIR_COLORS).toHaveLength(6);
    expect(SKIN_TONES).toHaveLength(6);
  });
});
