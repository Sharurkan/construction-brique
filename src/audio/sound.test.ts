import { describe, expect, it } from 'vitest';
import { BlockId } from '../core/types';
import { WebAudioSoundPlayer } from './sound';

/** AudioContext factice : enregistre les buffers joués. */
function fakeContext() {
  const played: unknown[] = [];
  const node = () => ({ connect() {}, disconnect() {} });
  const ctx = {
    state: 'running',
    currentTime: 0,
    destination: {},
    played,
    resume: () => Promise.resolve(),
    createGain: () => ({ ...node(), gain: { value: 1, setValueAtTime() {} } }),
    createBufferSource: () => {
      const src = {
        ...node(),
        buffer: null as unknown,
        playbackRate: { value: 1 },
        onended: null as unknown,
        start() {
          played.push(src.buffer);
        },
      };
      return src;
    },
    decodeAudioData: (data: ArrayBuffer) => {
      const tag = new TextDecoder().decode(data);
      if (tag === 'bad') return Promise.reject(new Error('décodage'));
      return Promise.resolve({ tag });
    },
  };
  return ctx;
}

const fetchBuffer = async (url: string): Promise<ArrayBuffer> => {
  if (url.includes('404')) throw new Error('404');
  return new TextEncoder().encode(url.includes('bad') ? 'bad' : url).buffer as ArrayBuffer;
};

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('WebAudioSoundPlayer', () => {
  it('ne fait rien (ni erreur) avant unlock ou sans Web Audio', () => {
    const p = new WebAudioSoundPlayer({ place: ['a.ogg'] }, { createContext: () => null, fetchBuffer });
    expect(() => p.play('place')).not.toThrow();
    expect(() => p.unlock()).not.toThrow();
    expect(() => p.play('break', { blockId: BlockId.Stone })).not.toThrow();
  });

  it('charge après unlock, choisit le groupe selon le bloc et ignore les fichiers en échec', async () => {
    const ctx = fakeContext();
    const p = new WebAudioSoundPlayer(
      { break_stone: ['stone1.ogg', 'stone-404.ogg', 'stone-bad.ogg'], place: ['place.ogg'] },
      { createContext: () => ctx as unknown as AudioContext, fetchBuffer, rand: () => 0 },
    );
    p.setEnabled(true);
    p.unlock();
    await flush();
    await flush();
    p.play('break', { blockId: BlockId.Brick });
    p.play('place');
    p.play('jump'); // groupe absent : silence
    p.play('break', { blockId: BlockId.Glass }); // groupe absent : silence
    expect(ctx.played).toEqual([{ tag: 'stone1.ogg' }, { tag: 'place.ogg' }]);
  });

  it('respecte le bouton son coupé', async () => {
    const ctx = fakeContext();
    const p = new WebAudioSoundPlayer({ click: ['c.ogg'] }, { createContext: () => ctx as unknown as AudioContext, fetchBuffer });
    p.unlock();
    await flush();
    await flush();
    p.setEnabled(false);
    p.play('click');
    expect(ctx.played).toHaveLength(0);
    expect(p.enabled).toBe(false);
    p.setEnabled(true);
    p.play('click');
    expect(ctx.played).toHaveLength(1);
  });

  it('échec total de chargement : rien de mémorisé, nouvel essai après le délai minimal', async () => {
    let t = 0;
    let online = false;
    let fetches = 0;
    const flaky = async (url: string): Promise<ArrayBuffer> => {
      fetches++;
      if (!online) throw new Error('hors ligne');
      return new TextEncoder().encode(url).buffer as ArrayBuffer;
    };
    const ctx = fakeContext();
    const p = new WebAudioSoundPlayer(
      { place: ['p.ogg'] },
      { createContext: () => ctx as unknown as AudioContext, fetchBuffer: flaky, now: () => t, retryDelayMs: 5000 },
    );
    p.unlock();
    await flush();
    const afterUnlock = fetches;
    p.play('place');
    await flush();
    expect(ctx.played.length).toBe(0);
    expect(fetches).toBe(afterUnlock); // pas de nouvel essai avant le délai (pas de boucle)
    online = true;
    t = 6000;
    p.play('place'); // relance le chargement (silence cette fois)
    await flush();
    expect(fetches).toBe(afterUnlock + 1);
    p.play('place');
    expect(ctx.played).toEqual([{ tag: 'p.ogg' }]);
  });
});

describe('WebAudioSoundPlayer – hauteur et volume', () => {
  it('rate multiplie la hauteur, volume passe par un gain propre au son', async () => {
    const ctx = fakeContext();
    const rates: number[] = [];
    const gains: Array<{ gain: { value: number } }> = [];
    const makeSrc = ctx.createBufferSource;
    ctx.createBufferSource = () => {
      const s = makeSrc();
      const start = s.start.bind(s);
      s.start = () => {
        rates.push(s.playbackRate.value);
        start();
      };
      return s;
    };
    const makeGain = ctx.createGain;
    ctx.createGain = () => {
      const g = makeGain();
      gains.push(g);
      return g;
    };
    // rand = 0,5 : aucune variation aléatoire de hauteur.
    const p = new WebAudioSoundPlayer({ jump: ['j.ogg'] }, { createContext: () => ctx as unknown as AudioContext, fetchBuffer, rand: () => 0.5 });
    p.setEnabled(true);
    p.unlock();
    await flush();
    gains.length = 0; // gain maître
    p.play('jump');
    p.play('jump', { rate: 0.75, volume: 0.5 });
    expect(rates).toEqual([1, 0.75]);
    expect(gains.map((g) => g.gain.value)).toEqual([0.5]);
  });
});
