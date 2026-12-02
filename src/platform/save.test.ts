import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { World } from '../engine/world';
import { BlockId, SAVE_VERSION, WORLD_SIZE_X, WORLD_SIZE_Y, WORLD_SIZE_Z, type SavedWorld, type SaveStore } from '../core/types';
import {
  EMERGENCY_SAVE_KEY,
  EmergencyBackedSaveStore,
  hasEmergencySave,
  hasPreviousSlot,
  mergePlayerRecord,
  IndexedDbSaveStore,
  LocalStorageSaveStore,
  MemorySaveStore,
  createSaveStore,
  lastSaveBackend,
  validateSavedWorld,
  type KeyValueStorage,
} from './save';

let dbCounter = 0;
function freshIdb(): IndexedDbSaveStore {
  return new IndexedDbSaveStore({ dbName: `test-db-${++dbCounter}` });
}

function makeWorld(overrides: Partial<SavedWorld> = {}): SavedWorld {
  const sx = WORLD_SIZE_X, sy = WORLD_SIZE_Y, sz = WORLD_SIZE_Z;
  const blocks = new Uint8Array(sx * sy * sz);
  for (let y = 0; y < 14; y++) blocks.fill(y === 0 ? 22 : y < 13 ? 3 : 1, y * sx * sz, (y + 1) * sx * sz);
  // Quelques blocs dispersés.
  for (let i = 0; i < 500; i++) blocks[(i * 7919) % blocks.length] = (i % 21) + 1;
  return {
    version: SAVE_VERSION,
    sizeX: sx,
    sizeY: sy,
    sizeZ: sz,
    seed: 1234,
    blocks,
    states: new Uint8Array(sx * sy * sz),
    player: { position: { x: 48.5, y: 20, z: 48.5 }, yaw: 1.2, pitch: -0.3 },
    selected: 8,
    savedAt: 1_700_000_000_000,
    ...overrides,
  };
}

class FakeStorage implements KeyValueStorage {
  map = new Map<string, string>();
  quota = Infinity;
  getItem(k: string) {
    return this.map.has(k) ? this.map.get(k)! : null;
  }
  setItem(k: string, v: string) {
    if (v.length > this.quota) throw new Error('QuotaExceededError');
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}

describe('validateSavedWorld', () => {
  it('accepte un monde valide', () => {
    expect(validateSavedWorld(makeWorld())).not.toBeNull();
  });
  it.each([
    ['null', null],
    ['chaîne', 'abc'],
    ['version future', { ...makeWorld(), version: SAVE_VERSION + 1 }],
    ['version 0', { ...makeWorld(), version: 0 }],
    ['taille négative', { ...makeWorld(), sizeX: -1 }],
    ['blocs trop courts', { ...makeWorld(), blocks: new Uint8Array(10) }],
    ['blocs non binaires', { ...makeWorld(), blocks: [1, 2, 3] }],
    ['joueur absent', { ...makeWorld(), player: undefined }],
    ['joueur NaN', { ...makeWorld(), player: { position: { x: NaN, y: 0, z: 0 }, yaw: 0, pitch: 0 } }],
    ['selected invalide', { ...makeWorld(), selected: 'pierre' }],
  ])('rejette : %s', (_label, raw) => {
    expect(validateSavedWorld(raw)).toBeNull();
  });

  it('accepte les nouveaux blocs (minerais) dans les blocs et la sélection', () => {
    const w = makeWorld({ selected: BlockId.SilverOre });
    for (let id = BlockId.DiamondOre; id <= BlockId.SilverOre; id++) w.blocks[1000 + id] = id;
    const v = validateSavedWorld(w);
    expect(v).not.toBeNull();
    expect(v!.selected).toBe(BlockId.SilverOre);
    expect(Array.from(v!.blocks.subarray(1000 + BlockId.DiamondOre, 1000 + BlockId.SilverOre + 1))).toEqual([
      23, 24, 25, 26, 27, 28, 29,
    ]);
  });
});

describe('bloc d’émeraude (id 30)', () => {
  it('accepté dans les blocs et comme bloc choisi', () => {
    const w = makeWorld({ selected: BlockId.EmeraldBlock });
    w.blocks[2000] = BlockId.EmeraldBlock;
    const v = validateSavedWorld(w);
    expect(v).not.toBeNull();
    expect(v!.selected).toBe(30);
    expect(v!.blocks[2000]).toBe(30);
  });

  it('une sauvegarde d’avant l’émeraude (ids 0 à 29) reste valide et identique', () => {
    const w = makeWorld({ selected: BlockId.SilverOre });
    for (let i = 0; i < 30; i++) w.blocks[3000 + i] = i;
    const v = validateSavedWorld(structuredClone(w));
    expect(v).not.toBeNull();
    expect(v!.blocks).toEqual(w.blocks);
    expect(v!.selected).toBe(BlockId.SilverOre);
  });
});

describe('eau (id 31)', () => {
  it('acceptée dans les blocs et comme bloc choisi, rechargée dans le monde', () => {
    const w = makeWorld({ selected: BlockId.Water });
    w.blocks[2000] = BlockId.Water;
    const v = validateSavedWorld(w);
    expect(v).not.toBeNull();
    expect(v!.selected).toBe(31);
    expect(v!.blocks[2000]).toBe(31);
    const world = new World();
    world.load(v!.blocks);
    expect(world.data[2000]).toBe(BlockId.Water);
  });

  it('une sauvegarde d’avant l’eau (ids 0 à 30) reste valide et identique', () => {
    const w = makeWorld({ selected: BlockId.EmeraldBlock });
    for (let i = 0; i <= 30; i++) w.blocks[3000 + i] = i;
    const v = validateSavedWorld(structuredClone(w));
    expect(v).not.toBeNull();
    expect(v!.blocks).toEqual(w.blocks);
    const world = new World();
    world.load(v!.blocks);
    expect(world.serialize()).toEqual(w.blocks);
  });
});

describe('compatibilité : sauvegarde d’avant les minerais', () => {
  /** Monde tel que l’écrivait la version précédente : ids 0 à 22, Diamond = 11 et Gold = 12. */
  function legacyWorld(): SavedWorld {
    const w = makeWorld({ selected: 11 });
    for (let i = 0; i < 23; i++) w.blocks[5000 + i] = i;
    return w;
  }

  it('se recharge depuis IndexedDB et dans le monde, blocs identiques (11 = diamant, 12 = or)', async () => {
    const store = freshIdb();
    const legacy = legacyWorld();
    await store.putRaw(structuredClone(legacy)); // écriture brute, comme l’ancienne version
    const loaded = await store.load();
    expect(loaded).not.toBeNull();
    expect(loaded!.blocks).toEqual(legacy.blocks);
    expect(loaded!.selected).toBe(BlockId.Diamond);
    const world = new World();
    world.load(loaded!.blocks);
    expect(world.serialize()).toEqual(legacy.blocks);
    const at = (i: number) => {
      const idx = 5000 + i;
      const x = idx % world.sizeX;
      const z = Math.floor(idx / world.sizeX) % world.sizeZ;
      const y = Math.floor(idx / (world.sizeX * world.sizeZ));
      return world.getBlock(x, y, z);
    };
    expect(at(11)).toBe(BlockId.Diamond);
    expect(at(12)).toBe(BlockId.Gold);
    expect(at(22)).toBe(BlockId.Bedrock);
  });
});

describe('IndexedDbSaveStore', () => {
  it('load sur base vide → null', async () => {
    expect(await freshIdb().load()).toBeNull();
  });

  it('save → load identique', async () => {
    const store = freshIdb();
    const w = makeWorld();
    await store.save(w);
    const back = await store.load();
    expect(back).not.toBeNull();
    expect(back!.blocks).toBeInstanceOf(Uint8Array);
    expect(back!.blocks).toEqual(w.blocks);
    expect(back).toEqual(w);
  });

  it('persiste entre deux instances (même base)', async () => {
    const name = `test-db-${++dbCounter}`;
    await new IndexedDbSaveStore({ dbName: name }).save(makeWorld({ seed: 99 }));
    const back = await new IndexedDbSaveStore({ dbName: name }).load();
    expect(back?.seed).toBe(99);
  });

  it('écrase la sauvegarde précédente', async () => {
    const store = freshIdb();
    await store.save(makeWorld({ seed: 1 }));
    await store.save(makeWorld({ seed: 2 }));
    expect((await store.load())?.seed).toBe(2);
  });

  it('clear', async () => {
    const store = freshIdb();
    await store.save(makeWorld());
    await store.clear();
    expect(await store.load()).toBeNull();
  });

  it('données corrompues → null', async () => {
    const store = freshIdb();
    for (const junk of ['n importe quoi', 42, { version: 1 }, { ...makeWorld(), blocks: new Uint8Array(3) }]) {
      await store.putRaw(junk);
      expect(await store.load()).toBeNull();
    }
  });
});

describe('LocalStorageSaveStore', () => {
  it('save → load identique, et compression efficace', async () => {
    const storage = new FakeStorage();
    const store = new LocalStorageSaveStore(storage);
    const w = makeWorld();
    await store.save(w);
    const text = [...storage.map.values()][0];
    expect(text.length).toBeLessThan(w.blocks.length / 10);
    expect(await store.load()).toEqual(w);
  });

  it('clear et base vide → null', async () => {
    const store = new LocalStorageSaveStore(new FakeStorage());
    expect(await store.load()).toBeNull();
    await store.save(makeWorld());
    await store.clear();
    expect(await store.load()).toBeNull();
  });

  it('données corrompues → null', async () => {
    const storage = new FakeStorage();
    const store = new LocalStorageSaveStore(storage, 'k');
    const good = new FakeStorage();
    await new LocalStorageSaveStore(good, 'k').save(makeWorld());
    const goodObj = JSON.parse(good.getItem('k')!);
    const cases = [
      '{pas du json',
      'null',
      JSON.stringify({ ...goodObj, encoding: 'autre' }),
      JSON.stringify({ ...goodObj, blocks: '!!!pas-base64!!!' }),
      JSON.stringify({ ...goodObj, blocks: goodObj.blocks.slice(0, 8) }),
      JSON.stringify({ ...goodObj, sizeY: 47 }),
      JSON.stringify({ ...goodObj, version: 999 }),
    ];
    for (const c of cases) {
      storage.map.set('k', c);
      expect(await store.load()).toBeNull();
    }
  });

  it('quota dépassé → save rejette, ancienne sauvegarde intacte', async () => {
    const storage = new FakeStorage();
    const store = new LocalStorageSaveStore(storage);
    await store.save(makeWorld({ seed: 1 }));
    storage.quota = 10;
    await expect(store.save(makeWorld({ seed: 2 }))).rejects.toThrow();
    expect((await store.load())?.seed).toBe(1);
  });
});

describe('MemorySaveStore', () => {
  it('save → load → clear', async () => {
    const s = new MemorySaveStore();
    await s.save(makeWorld());
    expect(await s.load()).toEqual(makeWorld());
    await s.clear();
    expect(await s.load()).toBeNull();
  });
});

describe('createSaveStore', () => {
  it('choisit IndexedDB quand disponible (sans localStorage : pas d’urgence)', async () => {
    const store = await createSaveStore({ emergencyStorage: null });
    expect(store).toBeInstanceOf(IndexedDbSaveStore);
    expect(lastSaveBackend).toBe('indexeddb');
  });

  it('IndexedDB + localStorage : enveloppe avec la sauvegarde d’urgence', async () => {
    const store = await createSaveStore({ emergencyStorage: new FakeStorage() });
    expect(store).toBeInstanceOf(EmergencyBackedSaveStore);
    expect((store as EmergencyBackedSaveStore).primary).toBeInstanceOf(IndexedDbSaveStore);
    expect(hasEmergencySave(store)).toBe(true);
    expect(lastSaveBackend).toBe('indexeddb');
  });
});

/** Délègue la lecture à `inner` mais n'achève jamais une écriture (page détruite pendant l'écriture). */
class NeverFinishingStore implements SaveStore {
  constructor(private inner: SaveStore) {}
  load() {
    return this.inner.load();
  }
  save(): Promise<void> {
    return new Promise(() => {});
  }
  clear() {
    return this.inner.clear();
  }
}

async function until(cond: () => Promise<boolean> | boolean): Promise<void> {
  for (let i = 0; i < 200; i++) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error('condition jamais atteinte');
}

describe('EmergencyBackedSaveStore', () => {
  function setup() {
    const dbName = `test-db-${++dbCounter}`;
    const storage = new FakeStorage();
    const idb = () => new IndexedDbSaveStore({ dbName });
    return { storage, idb };
  }

  it('écriture IndexedDB pas finie + urgence : le rechargement récupère l’état le plus récent', async () => {
    const { storage, idb } = setup();
    await idb().save(makeWorld({ seed: 1, savedAt: 1000 }));

    // Session 1 : un bloc est posé, la page passe en arrière-plan puis est détruite.
    const session1 = new EmergencyBackedSaveStore(new NeverFinishingStore(idb()), storage);
    const latest = makeWorld({ seed: 2, savedAt: 2000 });
    latest.blocks[12345] = 7;
    expect(session1.saveEmergency(latest)).toBe(true);
    void session1.save(latest); // n'aboutit jamais
    expect(storage.getItem(EMERGENCY_SAVE_KEY)).not.toBeNull();

    // Rechargement.
    const session2 = new EmergencyBackedSaveStore(idb(), storage);
    const back = await session2.load();
    expect(back).not.toBeNull();
    expect(back!.seed).toBe(2);
    expect(back!.savedAt).toBe(2000);
    expect(back!.blocks[12345]).toBe(7);
    expect(back!.blocks).toEqual(latest.blocks);

    // L'urgence est recopiée dans IndexedDB puis effacée.
    await until(() => storage.getItem(EMERGENCY_SAVE_KEY) === null);
    expect((await idb().load())!.savedAt).toBe(2000);
  });

  it('urgence plus ancienne que IndexedDB : ignorée', async () => {
    const { storage, idb } = setup();
    new LocalStorageSaveStore(storage, EMERGENCY_SAVE_KEY).saveSync(makeWorld({ seed: 1, savedAt: 1000 }));
    await idb().save(makeWorld({ seed: 2, savedAt: 3000 }));
    const back = await new EmergencyBackedSaveStore(idb(), storage).load();
    expect(back!.seed).toBe(2);
    expect(back!.savedAt).toBe(3000);
  });

  it('urgence seule (IndexedDB vide) : récupérée', async () => {
    const { storage, idb } = setup();
    const s = new EmergencyBackedSaveStore(idb(), storage);
    s.saveEmergency(makeWorld({ seed: 9, savedAt: 500 }));
    expect((await new EmergencyBackedSaveStore(idb(), storage).load())!.seed).toBe(9);
  });

  it.each([
    ['JSON invalide', '{pas du json'],
    ['blocs illisibles', JSON.stringify({ encoding: 'rle-base64', blocks: '@@@', sizeX: 4, sizeY: 4, sizeZ: 4, savedAt: 9e12 })],
    ['mauvais encodage', JSON.stringify({ ...makeWorld({ savedAt: 9e12 }), blocks: [1, 2, 3] })],
  ])('urgence corrompue (%s) : ignorée puis effacée', async (_n, raw) => {
    const { storage, idb } = setup();
    await idb().save(makeWorld({ seed: 3, savedAt: 1000 }));
    storage.setItem(EMERGENCY_SAVE_KEY, raw);
    const s = new EmergencyBackedSaveStore(idb(), storage);
    const back = await s.load();
    expect(back!.seed).toBe(3);
    await s.save(makeWorld({ seed: 4, savedAt: 1500 }));
    expect(storage.getItem(EMERGENCY_SAVE_KEY)).toBeNull();
  });

  it('urgence corrompue sans IndexedDB : null, sans exception', async () => {
    const { storage, idb } = setup();
    storage.setItem(EMERGENCY_SAVE_KEY, 'n’importe quoi');
    expect(await new EmergencyBackedSaveStore(idb(), storage).load()).toBeNull();
  });

  it('écriture IndexedDB confirmée : efface l’urgence seulement si elle n’est pas plus récente', async () => {
    const { storage, idb } = setup();
    const s = new EmergencyBackedSaveStore(idb(), storage);
    s.saveEmergency(makeWorld({ savedAt: 2000 }));
    await s.save(makeWorld({ savedAt: 1500 })); // écriture plus ancienne (lancée avant l'urgence)
    expect(storage.getItem(EMERGENCY_SAVE_KEY)).not.toBeNull();
    await s.save(makeWorld({ savedAt: 2500 }));
    expect(storage.getItem(EMERGENCY_SAVE_KEY)).toBeNull();
  });

  it('quota localStorage dépassé : ignoré silencieusement', async () => {
    const { storage, idb } = setup();
    storage.quota = 10;
    const s = new EmergencyBackedSaveStore(idb(), storage);
    expect(() => s.saveEmergency(makeWorld())).not.toThrow();
    expect(s.saveEmergency(makeWorld())).toBe(false);
    expect(storage.getItem(EMERGENCY_SAVE_KEY)).toBeNull();
  });

  it('clear() efface les deux', async () => {
    const { storage, idb } = setup();
    const s = new EmergencyBackedSaveStore(idb(), storage);
    await s.save(makeWorld({ savedAt: 1000 }));
    s.saveEmergency(makeWorld({ savedAt: 2000 }));
    await s.clear();
    expect(storage.getItem(EMERGENCY_SAVE_KEY)).toBeNull();
    expect(await s.load()).toBeNull();
  });
});

describe('monde précédent (nouveau monde annulable)', () => {
  const stores: Array<[string, () => SaveStore]> = [
    ['IndexedDB', () => freshIdb()],
    ['localStorage', () => new LocalStorageSaveStore(new FakeStorage())],
    ['mémoire', () => new MemorySaveStore()],
    ['IndexedDB + urgence', () => new EmergencyBackedSaveStore(freshIdb(), new FakeStorage())],
  ];

  it.each(stores)('%s : savePrevious, hasPrevious, échange réversible', async (_label, make) => {
    const s = make();
    expect(hasPreviousSlot(s)).toBe(true);
    if (!hasPreviousSlot(s)) return;
    const a = makeWorld({ seed: 1, savedAt: 1000 });
    const b = makeWorld({ seed: 2, savedAt: 2000 });
    a.blocks[5] = BlockId.Glass;

    expect(await s.hasPrevious()).toBe(false);
    expect(await s.swapWithPrevious(b)).toBeNull(); // rien à restaurer : rien ne change
    // « Nouveau monde » : l'ancien (a) part dans « précédent », le nouveau (b) devient courant.
    await s.save(a);
    await s.savePrevious(a);
    await s.save(b);
    expect(await s.hasPrevious()).toBe(true);
    expect((await s.load())?.seed).toBe(2);

    const restored = await s.swapWithPrevious(b);
    expect(restored?.seed).toBe(1);
    expect(restored?.blocks[5]).toBe(BlockId.Glass);
    expect((await s.load())?.seed).toBe(1);
    // Annuler la restauration : nouvel échange.
    const again = await s.swapWithPrevious(restored!);
    expect(again?.seed).toBe(2);
    expect((await s.load())?.seed).toBe(2);
    expect(await s.hasPrevious()).toBe(true);
  });

  it('IndexedDB : le précédent survit à une nouvelle instance', async () => {
    const name = `test-db-prev-${++dbCounter}`;
    const s1 = new IndexedDbSaveStore({ dbName: name });
    await s1.savePrevious(makeWorld({ seed: 7 }));
    const s2 = new IndexedDbSaveStore({ dbName: name });
    expect(await s2.hasPrevious()).toBe(true);
    expect(await s2.load()).toBeNull(); // le précédent n'est jamais renvoyé par load()
  });

  it('urgence : effacée après un échange (elle concerne l’ancien monde courant)', async () => {
    const storage = new FakeStorage();
    const s = new EmergencyBackedSaveStore(freshIdb(), storage);
    await s.savePrevious(makeWorld({ seed: 1, savedAt: 1000 }));
    await s.save(makeWorld({ seed: 2, savedAt: 2000 }));
    s.saveEmergency(makeWorld({ seed: 2, savedAt: 3000 }));
    const restored = await s.swapWithPrevious(makeWorld({ seed: 2, savedAt: 3000 }));
    expect(restored?.seed).toBe(1);
    expect(storage.getItem(EMERGENCY_SAVE_KEY)).toBeNull();
    expect((await s.load())?.seed).toBe(1);
  });

  it('précédent corrompu : hasPrevious = false, échange refusé', async () => {
    const name = `test-db-prev-${++dbCounter}`;
    const raw = new IndexedDbSaveStore({ dbName: name, key: 'previous' });
    await raw.putRaw({ version: 1, blocks: 'n’importe quoi' });
    const s = new IndexedDbSaveStore({ dbName: name });
    expect(await s.hasPrevious()).toBe(false);
    expect(await s.swapWithPrevious(makeWorld())).toBeNull();
  });
});

describe('IndexedDB : connexion fermée par le navigateur', () => {
  it('rouvre la base et réessaie une fois après InvalidStateError', async () => {
    const s = freshIdb();
    await s.save(makeWorld({ seed: 11 }));
    const db = await s.open();
    db.close(); // close() ne déclenche pas onclose : la connexion mémorisée est morte
    await s.save(makeWorld({ seed: 12 }));
    expect((await s.load())?.seed).toBe(12);
  });

  it('onclose oublie la connexion', async () => {
    const s = freshIdb();
    const db1 = await s.open();
    db1.onclose?.call(db1, new Event('close'));
    const db2 = await s.open();
    expect(db2).not.toBe(db1);
    db1.close();
  });
});

describe('IndexedDB : enregistrement « joueur seul »', () => {
  it('savePlayer sans enregistrement complet connu → écriture complète', async () => {
    const s = freshIdb();
    await s.savePlayer(makeWorld({ seed: 3, savedAt: 1000 }));
    expect((await s.load())?.seed).toBe(3);
  });

  it('après save : n’écrit que le joueur, fusionné au chargement (même dans une autre instance)', async () => {
    const name = `test-db-player-${++dbCounter}`;
    const s = new IndexedDbSaveStore({ dbName: name });
    const w = makeWorld({ savedAt: 1000 });
    await s.save(w);
    const moved = makeWorld({
      savedAt: 2000,
      selected: 5,
      player: { position: { x: 10.5, y: 30, z: 20.5 }, yaw: 0.5, pitch: 0.1 },
      blocks: new Uint8Array(w.blocks.length), // ignorés : seuls joueur / sélection sont écrits
    });
    await s.savePlayer(moved);
    const back = await new IndexedDbSaveStore({ dbName: name }).load();
    expect(back?.player.position).toEqual({ x: 10.5, y: 30, z: 20.5 });
    expect(back?.selected).toBe(5);
    expect(back?.savedAt).toBe(2000);
    expect(back?.blocks).toEqual(w.blocks); // blocs de l'écriture complète
  });

  it('écriture complète suivante : l’enregistrement joueur obsolète est supprimé', async () => {
    const s = freshIdb();
    await s.save(makeWorld({ savedAt: 1000 }));
    await s.savePlayer(makeWorld({ savedAt: 2000, selected: 5 }));
    await s.save(makeWorld({ savedAt: 3000, selected: 7 }));
    const back = await s.load();
    expect(back?.selected).toBe(7);
    expect(back?.savedAt).toBe(3000);
  });

  it('enregistrement joueur rattaché à un autre monde ou invalide : ignoré', () => {
    const w = makeWorld({ savedAt: 1000 });
    const p = { position: { x: 1, y: 2, z: 3 }, yaw: 0, pitch: 0 };
    expect(mergePlayerRecord(w, { worldSavedAt: 999, player: p, selected: 2, savedAt: 2000 })).toBe(w);
    expect(mergePlayerRecord(w, { worldSavedAt: 1000, player: { position: { x: NaN } }, selected: 2, savedAt: 2000 })).toBe(w);
    expect(mergePlayerRecord(w, { worldSavedAt: 1000, player: p, selected: 2, savedAt: 500 })).toBe(w);
    expect(mergePlayerRecord(w, null)).toBe(w);
    expect(mergePlayerRecord(w, { worldSavedAt: 1000, player: p, selected: 2, savedAt: 2000 }).player.position.z).toBe(3);
  });

  it('ancienne sauvegarde (sans enregistrement joueur) : se recharge telle quelle', async () => {
    const s = freshIdb();
    await s.putRaw(makeWorld({ seed: 42 }));
    expect((await s.load())?.seed).toBe(42);
  });

  it('enveloppe d’urgence : urgence présente → savePlayer devient une écriture complète', async () => {
    const storage = new FakeStorage();
    const s = new EmergencyBackedSaveStore(freshIdb(), storage);
    await s.save(makeWorld({ seed: 1, savedAt: 1000 }));
    s.saveEmergency(makeWorld({ seed: 2, savedAt: 2000 }));
    await s.savePlayer(makeWorld({ seed: 2, savedAt: 3000 }));
    expect(storage.getItem(EMERGENCY_SAVE_KEY)).toBeNull();
    expect((await s.load())?.seed).toBe(2);
  });
});

describe('SAVE_VERSION 2 : états des meubles', () => {
  /** Monde de jeu avec un lit tourné, une armoire ouverte et une porte « gonds à droite ». */
  function furnishedWorld(): SavedWorld {
    const world = new World();
    world.load(makeWorld().blocks);
    expect(world.placeFurniture(10, 20, 10, BlockId.BedBlue, 3)).toBe(true);
    expect(world.placeFurniture(14, 20, 10, BlockId.Wardrobe, 1)).toBe(true);
    world.setFurnitureOpen(14, 21, 10, true);
    expect(world.placeFurniture(20, 20, 20, BlockId.DoorWood, 2, true)).toBe(true);
    return makeWorld({ blocks: world.serialize(), states: world.statesSnapshot().slice(), selected: BlockId.ChairBlue });
  }

  function expectFurniture(s: SavedWorld): void {
    const world = new World();
    world.load(s.blocks, s.states);
    const bed = world.furnitureAt(11, 20, 10)!; // 2e case du lit (rot 3 → vers +X)
    expect([bed.x, bed.def.id, bed.state & 3]).toEqual([10, BlockId.BedBlue, 3]);
    expect(world.furnitureAt(14, 21, 10)!.state & 4).toBe(4); // armoire ouverte
    expect(world.isSolid(20, 21, 20)).toBe(true); // porte fermée
    expect(world.furnitureAt(20, 20, 20)!.state & 0x40).toBe(0x40); // gonds à droite
  }

  it('SAVE_VERSION vaut 2 ; une sauvegarde v2 sans états valides est refusée', () => {
    expect(SAVE_VERSION).toBe(2);
    const w = furnishedWorld();
    expect(validateSavedWorld({ ...w, states: new Uint8Array(3) })).toBeNull();
    expect(validateSavedWorld({ ...w, states: 'abc' })).toBeNull();
    expect(validateSavedWorld({ ...w, states: undefined })).toBeNull();
  });

  it('ancienne sauvegarde v1 (sans états) : migrée, états à zéro, blocs identiques', async () => {
    const v1: Record<string, unknown> = { ...makeWorld(), version: 1 };
    delete v1.states;
    const migrated = validateSavedWorld(v1)!;
    expect(migrated.version).toBe(2);
    expect(migrated.states.length).toBe(migrated.blocks.length);
    expect(migrated.states.every((s) => s === 0)).toBe(true);
    expect(migrated.blocks).toEqual(v1.blocks);
    // Écrite telle quelle par l'ancienne version dans IndexedDB.
    const store = freshIdb();
    await store.putRaw(structuredClone(v1));
    const loaded = await store.load();
    expect(loaded?.version).toBe(2);
    expect(loaded!.states.every((s) => s === 0)).toBe(true);
    // Et dans localStorage (RLE + base64, sans champ `states`).
    const storage = new FakeStorage();
    const ls = new LocalStorageSaveStore(storage, 'k');
    ls.saveSync(makeWorld());
    const raw = JSON.parse(storage.getItem('k')!) as Record<string, unknown>;
    delete raw.states;
    raw.version = 1;
    storage.setItem('k', JSON.stringify(raw));
    const fromLs = await ls.load();
    expect(fromLs?.version).toBe(2);
    expect(fromLs!.states.every((s) => s === 0)).toBe(true);
  });

  it('aller-retour v2 : IndexedDB, localStorage (RLE), mémoire — orientation et ouverture conservées', async () => {
    const w = furnishedWorld();
    const idb = freshIdb();
    await idb.save(w);
    expectFurniture((await idb.load())!);
    const storage = new FakeStorage();
    const ls = new LocalStorageSaveStore(storage, 'k');
    await ls.save(w);
    expect(typeof JSON.parse(storage.getItem('k')!).states).toBe('string');
    expectFurniture((await ls.load())!);
    const mem = new MemorySaveStore();
    await mem.save(w);
    expectFurniture((await mem.load())!);
    expect((await mem.load())!.selected).toBe(BlockId.ChairBlue);
  });

  it('sauvegarde d’urgence, « joueur seul » et monde précédent gardent les états', async () => {
    const w = furnishedWorld();
    const storage = new FakeStorage();
    const store = new EmergencyBackedSaveStore(freshIdb(), storage);
    expect(store.saveEmergency(w)).toBe(true);
    expectFurniture((await store.load())!);
    await store.save(w);
    await store.savePlayer({ ...w, player: { ...w.player, yaw: 0.5 }, savedAt: w.savedAt + 10 });
    const merged = (await store.load())!;
    expect(merged.player.yaw).toBe(0.5);
    expectFurniture(merged);
    await store.savePrevious(w);
    const back = (await store.swapWithPrevious(makeWorld({ savedAt: w.savedAt + 20 })))!;
    expectFurniture(back);
  });
});
