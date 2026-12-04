/**
 * Petites icônes SVG inline (aucun asset externe) : zones de couleur, moustaches, lunettes, poses,
 * dé « au hasard », maison. Traits épais et formes simples, lisibles par un enfant de 5 ans.
 */
import type { GlassesId, StacheId, ZoneIcon } from './look';

export function css(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

const INK = '#1d2b3a';
const svg = (body: string): string =>
  `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;

const ZONE_PATHS: Record<ZoneIcon, (f: string) => string> = {
  cap: (f) => `<path d="M12 40 C12 18 46 14 48 38 Z" fill="${f}"/><path d="M40 38 L60 40 L58 45 L12 44 L12 40 Z" fill="${f}"/>`,
  hat: (f) => `<path d="M20 40 L22 16 L42 16 L44 40 Z" fill="${f}"/><path d="M4 42 C14 36 50 36 60 42 C50 48 14 48 4 42 Z" fill="${f}"/>`,
  helmet: (f) => `<path d="M10 52 L10 30 C10 10 54 10 54 30 L54 52 Z" fill="${f}"/><rect x="18" y="26" width="28" height="20" rx="5" fill="#bfe8ff"/>`,
  plume: (f) => `<path d="M14 56 C18 30 30 12 52 8 C50 28 38 44 14 56 Z" fill="${f}"/><path d="M14 56 L40 22" fill="none"/>`,
  shirt: (f) => `<path d="M22 8 L8 18 L14 30 L20 26 L20 56 L44 56 L44 26 L50 30 L56 18 L42 8 C38 14 26 14 22 8 Z" fill="${f}"/>`,
  stripes: (f) =>
    `<path d="M22 8 L8 18 L14 30 L20 26 L20 56 L44 56 L44 26 L50 30 L56 18 L42 8 C38 14 26 14 22 8 Z" fill="#fff"/>` +
    `<path d="M20 30 H44 M20 40 H44 M20 50 H44" stroke="${f}" stroke-width="6"/>` +
    `<path d="M22 8 L8 18 L14 30 L20 26 L20 56 L44 56 L44 26 L50 30 L56 18 L42 8 C38 14 26 14 22 8 Z" fill="none"/>`,
  vest: (f) => `<path d="M18 8 L28 34 L28 56 L12 56 L12 18 Z" fill="${f}"/><path d="M46 8 L36 34 L36 56 L52 56 L52 18 Z" fill="${f}"/>`,
  armor: (f) => `<path d="M12 12 L52 12 L50 40 C46 52 18 52 14 40 Z" fill="${f}"/><path d="M32 18 L32 46 M20 28 H44" fill="none"/>`,
  robe: (f) => `<path d="M24 6 L40 6 L44 22 L56 58 L8 58 L20 22 Z" fill="${f}"/><path d="M32 10 V58" fill="none"/>`,
  pants: (f) => `<path d="M16 8 L48 8 L52 58 L36 58 L32 26 L28 58 L12 58 Z" fill="${f}"/>`,
  shoes: (f) => `<path d="M8 22 L28 22 L30 34 C44 34 56 38 58 48 L58 52 L8 52 Z" fill="${f}"/><path d="M8 46 H58" fill="none"/>`,
  cape: (f) => `<path d="M20 8 L44 8 L58 58 L6 58 Z" fill="${f}"/><circle cx="32" cy="12" r="5" fill="#ffe08a"/>`,
  bag: (f) => `<path d="M18 22 C18 8 46 8 46 22" fill="none"/><rect x="8" y="22" width="48" height="34" rx="6" fill="${f}"/><path d="M8 34 H56" fill="none"/><rect x="28" y="30" width="8" height="8" fill="#ffe08a"/>`,
  star: (f) => `<path d="M32 4 L40 23 L60 24 L44 37 L50 58 L32 46 L14 58 L20 37 L4 24 L24 23 Z" fill="${f}"/>`,
  light: (f) => `<circle cx="32" cy="32" r="14" fill="${f}"/><path d="M32 4 V12 M32 52 V60 M4 32 H12 M52 32 H60 M12 12 L18 18 M46 46 L52 52 M52 12 L46 18 M12 52 L18 46" fill="none"/>`,
  panel: (f) => `<rect x="8" y="8" width="48" height="48" rx="6" fill="${f}"/><circle cx="16" cy="16" r="3" fill="${INK}"/><circle cx="48" cy="16" r="3" fill="${INK}"/><circle cx="16" cy="48" r="3" fill="${INK}"/><circle cx="48" cy="48" r="3" fill="${INK}"/>`,
  head: (f) => `<path d="M32 4 V12" fill="none"/><circle cx="32" cy="5" r="3" fill="#7ee04a"/><rect x="8" y="12" width="48" height="44" rx="5" fill="${f}"/><rect x="16" y="22" width="32" height="24" rx="3" fill="#22303f"/><rect x="21" y="28" width="7" height="7" fill="#7ee04a" stroke="none"/><rect x="36" y="28" width="7" height="7" fill="#7ee04a" stroke="none"/>`,
};

export function zoneIcon(icon: ZoneIcon, color: number): string {
  return svg(ZONE_PATHS[icon](css(color)));
}

/** Visage rond (pour les icônes cheveux, peau, moustaches, lunettes). */
function faceBase(skin: string, hair: string | null): string {
  let s = `<circle cx="32" cy="34" r="25" fill="${skin}"/>`;
  if (hair) s += `<path d="M7 32 C7 6 57 6 57 32 C50 20 14 20 7 32 Z" fill="${hair}"/>`;
  s += `<circle cx="23" cy="31" r="3.5" fill="${INK}" stroke="none"/><circle cx="41" cy="31" r="3.5" fill="${INK}" stroke="none"/>`;
  return s;
}

const SMILE = `<path d="M24 47 Q32 53 40 47" fill="none" stroke="#c0504a"/>`;

export function hairIcon(hair: number, skin: number): string {
  return svg(faceBase(css(skin), css(hair)) + SMILE);
}

export function skinIcon(skin: number): string {
  return svg(faceBase(css(skin), null) + SMILE);
}

const STACHE_PATHS: Record<StacheId, (c: string) => string> = {
  none: () => SMILE,
  small: (c) => `${SMILE}<rect x="25" y="39" width="14" height="5" rx="2" fill="${c}"/>`,
  round: (c) => `${SMILE}<path d="M32 40 C26 34 14 36 15 44 C17 50 28 47 32 43 C36 47 47 50 49 44 C50 36 38 34 32 40 Z" fill="${c}"/>`,
  handlebar: (c) => `${SMILE}<path d="M32 40 C26 37 18 41 14 36 C12 34 10 36 12 39 C16 46 27 45 32 43 C37 45 48 46 52 39 C54 36 52 34 50 36 C46 41 38 37 32 40 Z" fill="${c}"/>`,
  gaulish: (c) => `<path d="M32 39 C24 37 18 40 17 46 L16 56 C22 56 22 48 24 45 C27 44 30 44 32 44 C34 44 37 44 40 45 C42 48 42 56 48 56 L47 46 C46 40 40 37 32 39 Z" fill="${c}"/>`,
};

export function stacheIcon(id: StacheId, hair: number, skin: number): string {
  return svg(faceBase(css(skin), css(hair)) + STACHE_PATHS[id](css(hair)));
}

export function glassesIcon(id: GlassesId, hair: number, skin: number): string {
  let g = '';
  if (id === 'round') g = `<circle cx="22" cy="31" r="8" fill="none" stroke="#6a3a5a" stroke-width="3.5"/><circle cx="42" cy="31" r="8" fill="none" stroke="#6a3a5a" stroke-width="3.5"/><path d="M30 30 H34" stroke="#6a3a5a"/>`;
  if (id === 'sun') g = `<rect x="12" y="25" width="18" height="13" rx="4" fill="#24222e"/><rect x="34" y="25" width="18" height="13" rx="4" fill="#24222e"/><path d="M30 29 H34 M7 28 H12 M52 28 H57" stroke="#24222e"/><rect x="15" y="28" width="5" height="3" fill="#fff" stroke="none"/>`;
  return svg(faceBase(css(skin), css(hair)) + SMILE + g);
}

// Poses : petits bonhommes bâtons (tête ronde, traits épais).
const POSE_PATHS = {
  stand: `<circle cx="32" cy="12" r="7" fill="#ffd3ad"/><path d="M32 19 V40 M32 40 L24 58 M32 40 L40 58 M32 24 L20 36 M32 24 L44 36" fill="none" stroke-width="5"/>`,
  walk: `<circle cx="34" cy="12" r="7" fill="#ffd3ad"/><path d="M33 19 L31 40 M31 40 L18 56 M31 40 L42 50 L40 58 M32 25 L20 34 M32 25 L44 32" fill="none" stroke-width="5"/>`,
  sit: `<circle cx="24" cy="12" r="7" fill="#ffd3ad"/><path d="M24 19 V40 H42 V58 M24 26 L38 36" fill="none" stroke-width="5"/><path d="M10 44 H48 M14 44 V60 M46 44 V60" fill="none" stroke="#8a5a3a" stroke-width="4"/>`,
  lie: `<circle cx="12" cy="30" r="7" fill="#ffd3ad"/><path d="M19 32 H56 M30 32 L42 26" fill="none" stroke-width="5"/><path d="M4 40 H60 M6 40 V54 M58 40 V54" fill="none" stroke="#8a5a3a" stroke-width="4"/><rect x="4" y="34" width="14" height="6" rx="3" fill="#fff"/>`,
} as const;
export type PoseId = keyof typeof POSE_PATHS;
export const POSES: readonly PoseId[] = ['stand', 'walk', 'sit', 'lie'];

export function poseIcon(id: PoseId): string {
  return svg(POSE_PATHS[id]);
}

export const DICE_ICON = svg(
  `<rect x="8" y="8" width="48" height="48" rx="10" fill="#fff"/>` +
    [[20, 20], [44, 20], [32, 32], [20, 44], [44, 44]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.5" fill="${INK}" stroke="none"/>`).join(''),
);

export const HOME_ICON = svg(`<path d="M8 30 L32 8 L56 30" fill="none" stroke-width="5"/><path d="M14 28 V56 H50 V28" fill="#ffd84a"/><rect x="27" y="38" width="10" height="18" fill="#8a5a3a"/>`);

/** Coche « c'est bon » (fermer le panneau en gardant le choix). */
export const CHECK_ICON = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><path d="M12 34 L26 48 L52 16" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/** Petit bonhomme (bouton « tenue » de l'accueil tant que le portrait 3D n'est pas prêt). */
export const KID_ICON = svg(
  `<rect x="22" y="6" width="20" height="18" rx="3" fill="#ffd3ad"/><rect x="21" y="4" width="22" height="7" fill="#7a4a2a"/>` +
    `<rect x="18" y="26" width="28" height="18" fill="#f6f4ee"/><rect x="22" y="34" width="20" height="12" fill="#7fb6ea"/>` +
    `<rect x="22" y="46" width="8" height="12" fill="#7fb6ea"/><rect x="34" y="46" width="8" height="12" fill="#7fb6ea"/>`,
);

export const PLAY_ICON = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><path d="M18 10 L54 32 L18 54 Z" fill="#fff" stroke="#fff" stroke-width="6" stroke-linejoin="round"/></svg>`;
