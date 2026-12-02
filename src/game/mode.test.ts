import { describe, expect, it } from 'vitest';
import { MODE_STORAGE_KEY, loadMode, saveMode } from './mode';

function memory(): Storage {
  const m = new Map<string, string>();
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

describe('mode de jeu (localStorage)', () => {
  it('calme par défaut', () => {
    expect(loadMode(memory())).toBe('calm');
    expect(loadMode(null)).toBe('calm');
  });

  it('mémorise et relit le mode monstres, puis le mode calme', () => {
    const s = memory();
    expect(saveMode('monsters', s)).toBe(true);
    expect(s.getItem(MODE_STORAGE_KEY)).toBe('monsters');
    expect(loadMode(s)).toBe('monsters');
    saveMode('calm', s);
    expect(loadMode(s)).toBe('calm');
  });

  it('valeur inconnue → calme', () => {
    const s = memory();
    s.setItem(MODE_STORAGE_KEY, 'dragons');
    expect(loadMode(s)).toBe('calm');
  });

  it('stockage indisponible ou qui lève une exception : repli calme, sans planter', () => {
    expect(loadMode(broken)).toBe('calm');
    expect(saveMode('monsters', broken)).toBe(false);
    expect(saveMode('monsters', null)).toBe(false);
  });
});
