/**
 * Petits « Z » qui montent au-dessus de l'enfant couché dans un lit. Trois sprites (une seule
 * texture dessinée en canvas au démarrage : aucun asset ni police), recyclés en boucle ; rien
 * n'est alloué par frame. Invisibles debout ou assis.
 */
import * as THREE from 'three';

const COUNT = 3;
/** Durée de la montée d'un Z (s). */
const RISE_TIME = 2.4;
const RISE_HEIGHT = 1.1;

function drawZ(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    g.lineJoin = 'round';
    g.lineCap = 'round';
    const path = (): void => {
      g.beginPath();
      g.moveTo(16, 16);
      g.lineTo(48, 16);
      g.lineTo(16, 48);
      g.lineTo(48, 48);
    };
    path();
    g.strokeStyle = '#2a3a6a';
    g.lineWidth = 14;
    g.stroke();
    path();
    g.strokeStyle = '#ffffff';
    g.lineWidth = 7;
    g.stroke();
  }
  return c;
}

export class SleepZs {
  private readonly group = new THREE.Group();
  private readonly sprites: THREE.Sprite[] = [];
  private readonly texture: THREE.CanvasTexture;
  private time = 0;

  constructor(scene: THREE.Scene) {
    this.texture = new THREE.CanvasTexture(drawZ());
    this.texture.colorSpace = THREE.SRGBColorSpace;
    for (let i = 0; i < COUNT; i++) {
      const m = new THREE.SpriteMaterial({ map: this.texture, transparent: true, depthWrite: false, fog: false });
      const s = new THREE.Sprite(m);
      s.renderOrder = 2;
      this.sprites.push(s);
      this.group.add(s);
    }
    this.group.visible = false;
    this.group.name = 'sleep Zs';
    scene.add(this.group);
  }

  /** `head` : position de la tête (œil) ; `yaw` : orientation du lit (les Z montent un peu vers les pieds). */
  update(dt: number, lying: boolean, head: { x: number; y: number; z: number }, yaw: number): void {
    this.group.visible = lying;
    if (!lying) {
      this.time = 0;
      return;
    }
    this.time += dt;
    const fx = -Math.sin(yaw) * 0.25;
    const fz = -Math.cos(yaw) * 0.25;
    for (let i = 0; i < COUNT; i++) {
      const t = ((this.time / RISE_TIME + i / COUNT) % 1 + 1) % 1;
      const s = this.sprites[i];
      const sway = Math.sin((t + i) * Math.PI * 2) * 0.12;
      s.position.set(head.x + fx + sway, head.y + 0.7 + t * RISE_HEIGHT, head.z + fz - sway * 0.5);
      const size = 0.08 + t * 0.1;
      s.scale.set(size, size, 1);
      // Apparaît vite, s'efface en haut.
      (s.material as THREE.SpriteMaterial).opacity = Math.min(1, t * 6) * (1 - t);
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const s of this.sprites) (s.material as THREE.SpriteMaterial).dispose();
    this.texture.dispose();
  }
}
