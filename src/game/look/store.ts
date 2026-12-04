/**
 * Choix du personnage (tenue, couleurs, cheveux, peau, moustache, lunettes), mémorisé en
 * localStorage (préférence de l'appareil, clé « cb-look »), JAMAIS dans la sauvegarde du monde.
 * Toute erreur de stockage ou valeur corrompue = valeur par défaut, sans planter.
 */
import { defaultLook, parseLook, type Look } from './look';

export const LOOK_STORAGE_KEY = 'cb-look';

type ReadStorage = Pick<Storage, 'getItem'>;
type WriteStorage = Pick<Storage, 'setItem'>;

function defaultStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // l'accès même à localStorage peut lever une exception
  }
}

/** Choix mémorisé, validé ; tenue par défaut (salopette) si rien, corrompu ou stockage indisponible. */
export function loadLook(storage: ReadStorage | null = defaultStorage()): Look {
  try {
    const raw = storage?.getItem(LOOK_STORAGE_KEY);
    return raw ? parseLook(JSON.parse(raw)) : defaultLook();
  } catch {
    return defaultLook();
  }
}

/** Mémorise le choix ; renvoie false si le stockage a échoué (le jeu continue normalement). */
export function saveLook(look: Look, storage: WriteStorage | null = defaultStorage()): boolean {
  try {
    if (!storage) return false;
    storage.setItem(LOOK_STORAGE_KEY, JSON.stringify(look));
    return true;
  } catch {
    return false;
  }
}
