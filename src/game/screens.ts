import './game.css';
import { NO_LOOK_ATTR } from '../controls/input';

const svg = (body: string): string =>
  `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}</svg>`;

const PLAY_ICON = svg('<path d="M17 10 L39 24 L17 38 Z" fill="currentColor" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>');
/** Flèche « retour » (annuler). */
const UNDO_ICON = svg('<path d="M18 10 L8 20 L18 30 M9 20 H29 A10 10 0 0 1 29 40 H22" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>');
const CLOSE_ICON = svg('<path d="M12 12 L36 36 M36 12 L12 36" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>');

/**
 * Écran de démarrage sans texte : un grand bouton « jouer » sur fond ciel.
 * Le clic sert de geste utilisateur (plein écran, déverrouillage audio).
 * `onPlay` est appelé une seule fois, puis l'écran disparaît en fondu.
 */
let startScreenVisible = false;

/** Vrai tant que l'écran de démarrage attend l'appui sur « jouer » (on peut alors recharger la page sans gêner). */
export function isStartScreenVisible(): boolean {
  return startScreenVisible;
}

/**
 * Icônes de secours des deux modes (aplats « en pavés »), affichées tant que les mini-rendus 3D
 * des modèles (setStartScreenModeIcons) ne sont pas prêts, ou si WebGL manque.
 */
const CALM_ICON = svg(
  '<rect x="22" y="22" width="4" height="22" fill="#3da53f"/><rect x="26" y="32" width="9" height="4" fill="#5fd35f"/>' +
    '<rect x="13" y="36" width="9" height="4" fill="#5fd35f"/>' +
    '<rect x="20" y="4" width="8" height="8" fill="#ff6fb5"/><rect x="20" y="20" width="8" height="8" fill="#ff6fb5"/>' +
    '<rect x="12" y="12" width="8" height="8" fill="#ff6fb5"/><rect x="28" y="12" width="8" height="8" fill="#ff6fb5"/>' +
    '<rect x="13" y="5" width="7" height="7" fill="#ff8fc6"/><rect x="28" y="5" width="7" height="7" fill="#ff8fc6"/>' +
    '<rect x="13" y="20" width="7" height="7" fill="#ff8fc6"/><rect x="28" y="20" width="7" height="7" fill="#ff8fc6"/>' +
    '<rect x="19" y="11" width="10" height="10" fill="#ffd23a"/>',
);
const MONSTERS_ICON = svg(
  '<rect x="7" y="12" width="34" height="30" rx="3" fill="#7be05a"/><rect x="7" y="38" width="34" height="4" fill="#5fb447"/>' +
    '<rect x="11" y="15" width="10" height="2" fill="#c6f5b4"/>' +
    '<rect x="13" y="21" width="8" height="9" fill="#fff"/><rect x="27" y="21" width="8" height="9" fill="#fff"/>' +
    '<rect x="16" y="24" width="4" height="5" fill="#2a2238"/><rect x="28" y="24" width="4" height="5" fill="#2a2238"/>' +
    '<path d="M12 17 L21 20 M36 17 L27 20" stroke="#2f6b25" stroke-width="3"/>' +
    '<rect x="21" y="33" width="6" height="4" fill="#2a2238"/>' +
    '<rect x="10" y="32" width="5" height="3" fill="#ff8fb0"/><rect x="33" y="32" width="5" height="3" fill="#ff8fb0"/>',
);

export type StartMode = 'calm' | 'monsters';

export interface StartScreenOptions {
  /** Mode sélectionné au départ (mémorisé par le jeu). Sans `onModeChange`, aucun choix affiché. */
  mode?: StartMode;
  /** Appelé quand l'enfant choisit un mode (avant « jouer »). */
  onModeChange?: (mode: StartMode) => void;
  /** Bouton rond « tenue » (portrait du personnage) sous les modes : ouvre le panneau de tenue. */
  onWear?: () => void;
}

/** Portrait 3D du personnage choisi (bouton « tenue ») ; icône de secours tant qu'il manque. */
let wearIcon: string | undefined;

/** Installe le portrait du bouton « tenue » (écran affiché maintenant et futurs). */
export function setStartScreenWearIcon(url: string | undefined): void {
  if (!url) return;
  wearIcon = url;
  for (const btn of document.querySelectorAll<HTMLButtonElement>('.cb-wear')) applyWearIcon(btn);
}

function applyWearIcon(btn: HTMLButtonElement): void {
  if (!wearIcon) return;
  const img = document.createElement('img');
  img.alt = '';
  img.draggable = false;
  img.src = wearIcon;
  btn.replaceChildren(img);
}

/** Petit bonhomme en salopette (secours du bouton « tenue »). */
const WEAR_ICON = svg(
  '<rect x="16" y="4" width="16" height="15" rx="2" fill="#ffd3ad"/><rect x="15" y="3" width="18" height="6" fill="#ff9a1f"/>' +
    '<rect x="13" y="20" width="22" height="14" fill="#f6f4ee"/><rect x="16" y="26" width="16" height="10" fill="#7fb6ea"/>' +
    '<rect x="16" y="36" width="7" height="9" fill="#7fb6ea"/><rect x="25" y="36" width="7" height="9" fill="#7fb6ea"/>' +
    '<rect x="19" y="10" width="3" height="4" fill="#2a2238"/><rect x="26" y="10" width="3" height="4" fill="#2a2238"/>',
);

/** Mini-rendus 3D des modèles (fleur, Gloup) : remplacent les icônes de secours. */
const modeIcons: Partial<Record<StartMode, string>> = {};

/** Installe les vignettes des deux boutons de mode (écran affiché maintenant et futurs). */
export function setStartScreenModeIcons(icons: Partial<Record<StartMode, string>>): void {
  Object.assign(modeIcons, icons);
  for (const btn of document.querySelectorAll<HTMLButtonElement>('.cb-mode')) applyModeIcon(btn);
}

function applyModeIcon(btn: HTMLButtonElement): void {
  const mode = btn.dataset.mode as StartMode;
  const url = modeIcons[mode];
  if (!url) return;
  const img = document.createElement('img');
  img.alt = '';
  img.draggable = false;
  img.src = url;
  btn.replaceChildren(img);
}

export function showStartScreen(parent: HTMLElement, onPlay: () => void, opts: StartScreenOptions = {}): HTMLElement {
  startScreenVisible = true;
  const screen = document.createElement('div');
  screen.className = 'cb-start';
  screen.setAttribute(NO_LOOK_ATTR, '');
  const col = document.createElement('div');
  col.className = 'cb-start-col';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'cb-start-play';
  btn.setAttribute('aria-label', 'Jouer');
  btn.innerHTML = PLAY_ICON;
  col.appendChild(btn);
  screen.appendChild(col);

  // Choix du mode : deux gros boutons à icône (fleur = calme, Gloup = monstres), sans texte.
  if (opts.onModeChange) {
    const row = document.createElement('div');
    row.className = 'cb-modes';
    row.setAttribute('role', 'radiogroup');
    row.setAttribute('aria-label', 'Mode de jeu');
    let current: StartMode = opts.mode ?? 'calm';
    const buttons: HTMLButtonElement[] = [];
    const sync = (): void => {
      for (const b of buttons) b.setAttribute('aria-checked', String(b.dataset.mode === current));
    };
    for (const mode of ['calm', 'monsters'] as const) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `cb-mode cb-mode-${mode}`;
      b.dataset.mode = mode;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', mode === 'calm' ? 'Sans monstres' : 'Avec des monstres');
      b.innerHTML = mode === 'calm' ? CALM_ICON : MONSTERS_ICON;
      applyModeIcon(b);
      b.addEventListener('click', (e) => {
        e.preventDefault();
        if (current === mode) return;
        current = mode;
        sync();
        opts.onModeChange?.(mode);
      });
      buttons.push(b);
      row.appendChild(b);
    }
    sync();
    col.appendChild(row);
  }

  // Tenue : bouton rond plus petit, toujours plein (ce n'est pas un choix exclusif).
  if (opts.onWear) {
    const wear = document.createElement('button');
    wear.type = 'button';
    wear.className = 'cb-wear';
    wear.setAttribute('aria-label', 'Tenue du personnage');
    wear.innerHTML = WEAR_ICON;
    applyWearIcon(wear);
    wear.addEventListener('click', (e) => {
      e.preventDefault();
      opts.onWear?.();
    });
    col.appendChild(wear);
  }

  let done = false;
  const go = (e: Event): void => {
    e.preventDefault();
    e.stopPropagation();
    if (done) return;
    done = true;
    startScreenVisible = false;
    onPlay();
    screen.classList.add('is-leaving');
    window.setTimeout(() => screen.remove(), 350);
  };
  // pointerup (et pas pointerdown) : Chrome accepte le plein écran sur la fin du geste.
  btn.addEventListener('pointerup', go);
  btn.addEventListener('click', go); // clavier (Entrée / Espace)
  screen.addEventListener('pointerdown', (e) => e.stopPropagation());
  parent.appendChild(screen);
  return screen;
}

/** Transforme le Markdown très simple de CREDITS.md en nœuds DOM (sans innerHTML). */
function renderCredits(text: string): DocumentFragment {
  const frag = document.createDocumentFragment();
  let para: string[] = [];
  const flush = (): void => {
    if (para.length === 0) return;
    const p = document.createElement('p');
    p.textContent = para.join('\n');
    frag.appendChild(p);
    para = [];
  };
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    // Liens [texte](url) → « texte (url) » ; emphase retirée.
    const line = raw.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)').replace(/\*\*|__|`/g, '');
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      flush();
      const el = document.createElement(h[1].length <= 1 ? 'h2' : 'h3');
      el.textContent = h[2];
      frag.appendChild(el);
    } else if (line.trim() === '') {
      flush();
    } else if (/^\s*\|[\s:|-]+\|\s*$/.test(line)) {
      // Ligne de séparation d'un tableau Markdown : ignorée.
    } else if (/^\s*\|.*\|\s*$/.test(line)) {
      // Ligne de tableau : « cellule 1 ← cellule 2 ».
      const cells = line.trim().slice(1, -1).split('|').map((c) => c.trim());
      para.push(cells.join(' ← '));
    } else {
      para.push(line.replace(/^\s*[-*]\s+/, '• '));
    }
  }
  flush();
  return frag;
}

export interface CreditsPanelOptions {
  onClose?: () => void;
  /** Bouton « Restaurer le monde précédent » (zone parents) ; masqué tant que `setRestoreAvailable(true)` n'est pas appelé. */
  onRestorePrevious?: () => void;
  /** Bouton « écran d'accueil » (zone parents) : ferme les crédits et rouvre le choix du mode. */
  onHome?: () => void;
}

/** Tablette barrée : WebGL indisponible (aucun texte, l'enfant ne lit pas forcément). */
const NO_WEBGL_ICON =
  '<svg viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
  '<rect x="18" y="12" width="60" height="72" rx="8" fill="#fff" stroke="#1d2433" stroke-width="5"/>' +
  '<circle cx="48" cy="74" r="3.5" fill="#1d2433"/>' +
  '<path d="M14 82 L82 14" stroke="#ff4f5a" stroke-width="9" stroke-linecap="round"/>' +
  '</svg>';

/** Écran de repli quand le rendu 3D ne peut pas démarrer : fond ciel + tablette barrée. */
export function showNoWebGlScreen(parent: HTMLElement): HTMLElement {
  const el = document.createElement('div');
  el.className = 'cb-nowebgl';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'Jeu indisponible sur cet appareil');
  el.innerHTML = NO_WEBGL_ICON;
  parent.appendChild(el);
  return el;
}

/** Panneau des crédits (pour les parents) avec un gros bouton fermer. */
export class CreditsPanel {
  private readonly el: HTMLDivElement;
  private readonly restoreBtn: HTMLButtonElement | null = null;

  constructor(parent: HTMLElement, text: string, opts: CreditsPanelOptions = {}) {
    const { onClose, onRestorePrevious, onHome } = opts;
    const el = document.createElement('div');
    el.className = 'cb-credits';
    el.setAttribute(NO_LOOK_ATTR, '');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Crédits');
    el.hidden = true;

    const box = document.createElement('div');
    box.className = 'cb-credits-box';
    if (onRestorePrevious) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cb-credits-restore';
      btn.hidden = true;
      btn.innerHTML = UNDO_ICON;
      const label = document.createElement('span');
      label.textContent = 'Restaurer le monde précédent';
      btn.appendChild(label);
      btn.addEventListener('click', () => onRestorePrevious());
      box.appendChild(btn);
      this.restoreBtn = btn;
    }
    if (onHome) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cb-credits-restore cb-credits-home';
      btn.innerHTML = PLAY_ICON;
      const label = document.createElement('span');
      label.textContent = "Écran d'accueil : choisir le mode (calme ou monstres)";
      btn.appendChild(label);
      btn.addEventListener('click', () => {
        this.hide();
        onHome();
      });
      box.appendChild(btn);
    }
    box.appendChild(renderCredits(text));

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'cb-credits-close';
    close.setAttribute('aria-label', 'Fermer');
    close.innerHTML = CLOSE_ICON;
    close.addEventListener('click', () => {
      this.hide();
      onClose?.();
    });

    el.append(box, close);
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    parent.appendChild(el);
    this.el = el;
  }

  get visible(): boolean {
    return !this.el.hidden;
  }

  show(): void {
    this.el.hidden = false;
    this.el.querySelector('.cb-credits-box')?.scrollTo(0, 0);
  }

  hide(): void {
    this.el.hidden = true;
  }

  /** Affiche / masque le bouton « Restaurer le monde précédent ». */
  setRestoreAvailable(on: boolean): void {
    if (this.restoreBtn) this.restoreBtn.hidden = !on;
  }

  /** Désactive le bouton pendant une restauration. */
  setRestoreBusy(busy: boolean): void {
    if (this.restoreBtn) this.restoreBtn.disabled = busy;
  }
}
