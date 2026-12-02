/**
 * Mode de jeu choisi sur l'écran d'accueil : calme (par défaut) ou monstres.
 * Mémorisé en localStorage (préférence de l'appareil), JAMAIS dans la sauvegarde du monde.
 * Toute erreur de stockage (mode privé, quota, stockage bloqué) = mode calme, sans planter.
 */
export type GameMode = 'calm' | 'monsters';

export const MODE_STORAGE_KEY = 'construction-brique:mode';

type ReadStorage = Pick<Storage, 'getItem'>;
type WriteStorage = Pick<Storage, 'setItem'>;

function defaultStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // l'accès même à localStorage peut lever une exception
  }
}

/** Mode mémorisé ; « calme » si rien n'est mémorisé, valeur inconnue ou stockage indisponible. */
export function loadMode(storage: ReadStorage | null = defaultStorage()): GameMode {
  try {
    return storage?.getItem(MODE_STORAGE_KEY) === 'monsters' ? 'monsters' : 'calm';
  } catch {
    return 'calm';
  }
}

/** Mémorise le mode ; renvoie false si le stockage a échoué (le jeu continue normalement). */
export function saveMode(mode: GameMode, storage: WriteStorage | null = defaultStorage()): boolean {
  try {
    if (!storage) return false;
    storage.setItem(MODE_STORAGE_KEY, mode);
    return true;
  } catch {
    return false;
  }
}
