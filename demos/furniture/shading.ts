/**
 * Éclairage « comme le jeu » pour les meubles.
 *
 * Le jeu n'a AUCUNE lumière Three.js : les chunks sont non éclairés et chaque face reçoit une
 * luminosité fixe selon son orientation (FACE_LIGHT de src/engine/mesher.ts) :
 *   +X 0.78 · −X 0.72 · +Y 1.00 · −Y 0.55 · +Z 0.88 · −Z 0.84
 * On applique ici la même règle, calculée à partir de la normale MONDE (pondérée par n², exacte
 * pour les faces alignées sur les axes, douce pour les faces penchées des modèles Kenney et pour
 * les portes en cours de rotation). Brouillard identique (Fog de la scène).
 */
import * as THREE from 'three';
import type { TextureAtlas } from '../../src/engine';

/** GLSL : luminosité de face « jeu » à partir d'une normale monde normalisée. */
export const GAME_FACE_LIGHT_GLSL = /* glsl */ `
float gameFaceLight(vec3 n) {
  vec3 n2 = n * n;
  return n2.x * (n.x > 0.0 ? 0.78 : 0.72) + n2.y * (n.y > 0.0 ? 1.0 : 0.55) + n2.z * (n.z > 0.0 ? 0.88 : 0.84);
}
`;

// ---------------------------------------------------------------------------
// Style A : pavés instanciés, texturés avec l'ATLAS RÉEL du jeu (mêmes tuiles, même adressage).
// ---------------------------------------------------------------------------

const boxVertex = /* glsl */ `
attribute float aTile;
varying vec2 vUv;
varying float vTile;
varying float vShade;
varying vec3 vTint;
${GAME_FACE_LIGHT_GLSL}
#include <fog_pars_vertex>
void main() {
  mat4 im = instanceMatrix;
  // Taille du pavé (échelle de l'instance) : UV en BLOCS, la tuile se répète comme dans le monde
  // (1 tuile = 1 bloc) au lieu de s'étirer sur les pièces fines (pieds, montants).
  vec3 s = vec3(length(im[0].xyz), length(im[1].xyz), length(im[2].xyz));
  vec3 q = (position + 0.5) * s;
  vec3 n = normal;
  vec2 uv2;
  if (abs(n.x) > 0.5) uv2 = vec2(n.x > 0.0 ? s.z - q.z : q.z, q.y);
  else if (abs(n.y) > 0.5) uv2 = vec2(q.x, q.z);
  else uv2 = vec2(n.z > 0.0 ? q.x : s.x - q.x, q.y);
  vUv = uv2;
  vTile = aTile;
  vec3 wn = normalize(mat3(modelMatrix) * mat3(im) * n);
  vShade = gameFaceLight(wn);
  #ifdef USE_INSTANCING_COLOR
    vTint = instanceColor;
  #else
    vTint = vec3(1.0);
  #endif
  vec4 mvPosition = modelViewMatrix * im * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const boxFragment = /* glsl */ `
uniform sampler2D uMap;
uniform vec2 uAtlasSize;
uniform float uCell;
uniform float uPad;
uniform float uTileSize;
uniform float uTilesPerRow;
uniform float uAlphaTest;
uniform float uOpacity;
varying vec2 vUv;
varying float vTile;
varying float vShade;
varying vec3 vTint;
#include <fog_pars_fragment>
void main() {
  float t = floor(vTile + 0.5);
  float row = floor((t + 0.5) / uTilesPerRow);
  float col = t - row * uTilesPerRow;
  float h = 0.5 / uTileSize;
  vec2 f = clamp(fract(vUv), h, 1.0 - h);
  vec2 px = vec2(col * uCell + uPad + f.x * uTileSize, row * uCell + uPad + (1.0 - f.y) * uTileSize);
  vec4 c = texture2D(uMap, px / uAtlasSize);
  if (c.a < uAlphaTest) discard;
  gl_FragColor = vec4(c.rgb * vTint * vShade, c.a * uOpacity);
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export interface BoxMaterials {
  opaque: THREE.ShaderMaterial;
  cutout: THREE.ShaderMaterial;
  blend: THREE.ShaderMaterial;
}

/** Trois passes, comme les chunks : opaque, découpe (feuilles), mélange (verre). */
export function createBoxMaterials(atlas: TextureAtlas): BoxMaterials {
  const shared = {
    uMap: { value: atlas.texture as THREE.Texture },
    uAtlasSize: { value: new THREE.Vector2(atlas.width, atlas.height) },
    uCell: { value: atlas.tileSize + 2 * atlas.padding },
    uPad: { value: atlas.padding },
    uTileSize: { value: atlas.tileSize },
    uTilesPerRow: { value: atlas.tilesPerRow },
  };
  const make = (alphaTest: number, opts: THREE.ShaderMaterialParameters): THREE.ShaderMaterial =>
    new THREE.ShaderMaterial({
      vertexShader: boxVertex,
      fragmentShader: boxFragment,
      uniforms: {
        ...shared,
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uAlphaTest: { value: alphaTest },
        uOpacity: { value: 1 },
      },
      fog: true,
      ...opts,
    });
  return {
    opaque: make(0, { side: THREE.FrontSide }),
    cutout: make(0.5, { side: THREE.DoubleSide }),
    blend: make(0.02, { transparent: true, depthWrite: false, side: THREE.FrontSide }),
  };
}

// ---------------------------------------------------------------------------
// Style B : modèles glTF Kenney → MeshBasicMaterial (couleurs d'origine) + ombrage « jeu ».
// ---------------------------------------------------------------------------

const cache = new Map<string, THREE.MeshBasicMaterial>();

function patchBasic(mat: THREE.MeshBasicMaterial): void {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying float vGameShade;\n${GAME_FACE_LIGHT_GLSL}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 gwN = mat3(modelMatrix) * normal;
        #ifdef USE_INSTANCING
          gwN = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
        #endif
        vGameShade = gameFaceLight(normalize(gwN));`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGameShade;')
      .replace('#include <opaque_fragment>', 'outgoingLight *= vGameShade;\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => 'game-shade';
}

/**
 * Convertit un matériau glTF (MeshStandardMaterial) en matériau non éclairé « jeu » ; les
 * matériaux identiques (même couleur / texture / opacité) sont partagés entre modèles.
 * `recolor` remplace la couleur de base (variantes de couleur du lit, du canapé).
 */
export function toGameMaterial(src: THREE.Material, recolor?: number, srgbFactors = false): THREE.MeshBasicMaterial {
  const s = src as THREE.MeshStandardMaterial;
  const color = recolor !== undefined ? new THREE.Color(recolor) : (s.color ?? new THREE.Color(1, 1, 1)).clone();
  // Furniture Kit (export 2018) : les baseColorFactor sont des valeurs sRGB (orange bois 0.90/0.60/0.39
  // de l'aperçu Kenney) et non linéaires comme le veut glTF ; sans correction tout paraît délavé.
  if (srgbFactors && recolor === undefined) color.convertSRGBToLinear();
  const map = s.map ?? null;
  const transparent = s.transparent || s.opacity < 1;
  const key = `${color.getHexString()}|${map?.uuid ?? '-'}|${s.opacity}|${transparent}`;
  let mat = cache.get(key);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({
      color,
      map,
      transparent,
      opacity: s.opacity,
      depthWrite: !transparent,
      side: THREE.FrontSide,
    });
    if (map) {
      map.magFilter = THREE.NearestFilter; // palette Kenney (colormap) : aplats nets
      map.colorSpace = THREE.SRGBColorSpace;
    }
    patchBasic(mat);
    cache.set(key, mat);
  }
  return mat;
}

export function sharedGameMaterialCount(): number {
  return cache.size;
}
