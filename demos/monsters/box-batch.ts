/**
 * Pavés texturés DYNAMIQUES (monstres, mannequin, épée, étoiles, lave) : un seul InstancedMesh
 * par lot, ré-émis à chaque image (≈ quelques centaines de pavés : coût CPU négligeable).
 *
 * Même principe et même éclairage que les meubles du jeu (src/game/furniture/shading.ts) :
 * cube unitaire partagé, tuile de l'atlas + teinte par instance, UV en blocs, luminosité de face
 * « jeu » (aucune lumière Three.js), brouillard identique. Ajouts propres à la démo, par instance
 * (attribut aFx) :
 *   0 : normal (ombrage de face) ;
 *   1 : LAVE — non éclairée (elle « brille »), tuile qui défile lentement + pulsation lumineuse ;
 *   2 : DIAMANT — ombrage de face + bande de reflet qui balaie la lame (idée du matériau gemme) ;
 *   3 : NON ÉCLAIRÉ — étoiles, éclats (couleur pleine, lisible de loin).
 */
import * as THREE from 'three';
import type { TextureAtlas } from '../../src/engine';

export const FX_NORMAL = 0;
export const FX_LAVA = 1;
export const FX_DIAMOND = 2;
export const FX_UNLIT = 3;

const vertexShader = /* glsl */ `
attribute float aTile;
attribute float aFx;
uniform float uTime;
varying vec2 vUv;
varying float vTile;
varying float vShade;
varying float vFx;
varying vec3 vTint;
varying vec3 vWorld;
#include <fog_pars_vertex>
float gameFaceLight(vec3 n) {
  vec3 n2 = n * n;
  return n2.x * (n.x > 0.0 ? 0.78 : 0.72) + n2.y * (n.y > 0.0 ? 1.0 : 0.55) + n2.z * (n.z > 0.0 ? 0.88 : 0.84);
}
void main() {
  mat4 im = instanceMatrix;
  vec3 s = vec3(length(im[0].xyz), length(im[1].xyz), length(im[2].xyz));
  vec3 q = (position + 0.5) * s;
  vec3 n = normal;
  vec2 uv2;
  if (abs(n.x) > 0.5) uv2 = vec2(n.x > 0.0 ? s.z - q.z : q.z, q.y);
  else if (abs(n.y) > 0.5) uv2 = vec2(q.x, q.z);
  else uv2 = vec2(n.z > 0.0 ? q.x : s.x - q.x, q.y);
  vec4 wp = modelMatrix * im * vec4(position, 1.0);
  vWorld = wp.xyz;
  vFx = aFx;
  if (aFx > 0.5 && aFx < 1.5) {
    // Lave : UV monde sur le dessus (les cases voisines se raccordent), défilement lent.
    if (abs(n.y) > 0.5) uv2 = wp.xz;
    uv2 += vec2(uTime * 0.06, uTime * 0.035) + 0.04 * vec2(sin(uTime * 0.9 + wp.z * 1.7), cos(uTime * 0.7 + wp.x * 1.3));
  }
  vUv = uv2;
  vTile = aTile;
  vec3 wn = normalize(mat3(modelMatrix) * mat3(im) * n);
  vShade = (aFx > 0.5 && aFx < 1.5) || aFx > 2.5 ? 1.0 : gameFaceLight(wn);
  #ifdef USE_INSTANCING_COLOR
    vTint = instanceColor;
  #else
    vTint = vec3(1.0);
  #endif
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const fragmentShader = /* glsl */ `
uniform sampler2D uMap;
uniform vec2 uAtlasSize;
uniform float uCell;
uniform float uPad;
uniform float uTileSize;
uniform float uTilesPerRow;
uniform float uTime;
varying vec2 vUv;
varying float vTile;
varying float vShade;
varying float vFx;
varying vec3 vTint;
varying vec3 vWorld;
#include <fog_pars_fragment>
void main() {
  float t = floor(vTile + 0.5);
  float row = floor((t + 0.5) / uTilesPerRow);
  float col = t - row * uTilesPerRow;
  float h = 0.5 / uTileSize;
  vec2 f = clamp(fract(vUv), h, 1.0 - h);
  vec2 px = vec2(col * uCell + uPad + f.x * uTileSize, row * uCell + uPad + (1.0 - f.y) * uTileSize);
  vec4 c = texture2D(uMap, px / uAtlasSize);
  if (c.a < 0.5) discard;
  vec3 rgb = c.rgb * vTint * vShade;
  if (vFx > 0.5 && vFx < 1.5) {
    // Pulsation lumineuse douce, décalée selon la position (la mare « respire »).
    float p = 0.5 + 0.5 * sin(uTime * 2.2 + vWorld.x * 1.1 + vWorld.z * 0.8);
    rgb *= 1.0 + 0.16 * p;
  } else if (vFx > 1.5 && vFx < 2.5) {
    // Diamant : bande de reflet qui balaie + léger éclat permanent.
    float band = pow(max(0.0, sin((vWorld.x + vWorld.y * 1.4 + vWorld.z) * 2.2 - uTime * 3.2)), 14.0);
    rgb = rgb * 1.08 + vec3(0.55, 0.75, 0.8) * band * 0.55;
  }
  gl_FragColor = vec4(rgb, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export function createDynamicBoxMaterial(atlas: TextureAtlas, fog = true): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uMap: { value: atlas.texture as THREE.Texture },
      uAtlasSize: { value: new THREE.Vector2(atlas.width, atlas.height) },
      uCell: { value: atlas.tileSize + 2 * atlas.padding },
      uPad: { value: atlas.padding },
      uTileSize: { value: atlas.tileSize },
      uTilesPerRow: { value: atlas.tilesPerRow },
      uTime: { value: 0 },
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    },
    fog,
    side: THREE.FrontSide,
  });
}

/**
 * Lot de pavés ré-émis à chaque image, avec une pile de matrices (comme un petit « turtle ») :
 * les modèles s'écrivent en code (push / translate / rotate / box / pop).
 */
export class BoxBatch {
  readonly mesh: THREE.InstancedMesh;
  readonly material: THREE.ShaderMaterial;
  private readonly tileAttr: THREE.InstancedBufferAttribute;
  private readonly fxAttr: THREE.InstancedBufferAttribute;
  private readonly tileCache = new Map<string, number>();
  private readonly stack: THREE.Matrix4[] = [];
  private readonly pool: THREE.Matrix4[] = [];
  /** Matrice courante. */
  m = new THREE.Matrix4();
  count = 0;
  private readonly tmp = new THREE.Matrix4();
  private readonly tmp2 = new THREE.Matrix4();
  private readonly col = new THREE.Color();
  private readonly v = new THREE.Vector3();
  private readonly sv = new THREE.Vector3();
  private readonly qi = new THREE.Quaternion();

  constructor(private readonly atlas: TextureAtlas, readonly capacity: number, fog = true) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    this.tileAttr = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    this.fxAttr = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    this.tileAttr.setUsage(THREE.DynamicDrawUsage);
    this.fxAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aTile', this.tileAttr);
    geo.setAttribute('aFx', this.fxAttr);
    this.material = createDynamicBoxMaterial(atlas, fog);
    this.mesh = new THREE.InstancedMesh(geo, this.material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  tile(key: string): number {
    let i = this.tileCache.get(key);
    if (i === undefined) {
      i = this.atlas.tileIndex(key);
      this.tileCache.set(key, i);
    }
    return i;
  }

  begin(): void {
    this.count = 0;
    this.m.identity();
    while (this.stack.length) this.pool.push(this.stack.pop()!);
  }

  push(): this {
    const s = this.pool.pop() ?? new THREE.Matrix4();
    s.copy(this.m);
    this.stack.push(s);
    return this;
  }

  pop(): this {
    const s = this.stack.pop();
    if (s) {
      this.m.copy(s);
      this.pool.push(s);
    }
    return this;
  }

  translate(x: number, y: number, z: number): this {
    this.m.multiply(this.tmp.makeTranslation(x, y, z));
    return this;
  }

  rotX(a: number): this {
    if (a) this.m.multiply(this.tmp.makeRotationX(a));
    return this;
  }

  rotY(a: number): this {
    if (a) this.m.multiply(this.tmp.makeRotationY(a));
    return this;
  }

  rotZ(a: number): this {
    if (a) this.m.multiply(this.tmp.makeRotationZ(a));
    return this;
  }

  scale(x: number, y: number, z: number): this {
    this.m.multiply(this.tmp.makeScale(x, y, z));
    return this;
  }

  /** Pavé [x0,x1]×[y0,y1]×[z0,z1] dans le repère courant. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tile: string, tint = 0xffffff, fx = FX_NORMAL, glow = 1): this {
    if (this.count >= this.capacity) return this;
    this.v.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    this.sv.set(Math.max(1e-4, x1 - x0), Math.max(1e-4, y1 - y0), Math.max(1e-4, z1 - z0));
    this.tmp2.compose(this.v, this.qi, this.sv);
    this.tmp.multiplyMatrices(this.m, this.tmp2);
    const i = this.count++;
    this.mesh.setMatrixAt(i, this.tmp);
    this.col.setHex(tint).multiplyScalar(glow);
    this.mesh.setColorAt(i, this.col);
    this.tileAttr.setX(i, this.tile(tile));
    this.fxAttr.setX(i, fx);
    return this;
  }

  /** Pavé centré (cx, cy, cz) de taille (sx, sy, sz). */
  cbox(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, tile: string, tint = 0xffffff, fx = FX_NORMAL, glow = 1): this {
    return this.box(cx - sx / 2, cy - sy / 2, cz - sz / 2, cx + sx / 2, cy + sy / 2, cz + sz / 2, tile, tint, fx, glow);
  }

  end(time: number): void {
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
    this.tileAttr.needsUpdate = true;
    this.fxAttr.needsUpdate = true;
    this.material.uniforms.uTime.value = time;
  }
}
