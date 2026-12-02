/**
 * Matériaux des meubles : pavés instanciés, texturés avec l'ATLAS RÉEL du jeu (mêmes tuiles,
 * même adressage, mêmes UV « en blocs » que les chunks).
 *
 * Éclairage « comme le monde » : aucune lumière Three.js, chaque face reçoit la luminosité fixe
 * de son orientation (FACE_LIGHT de engine/mesher.ts : +X 0.78 · −X 0.72 · +Y 1.00 · −Y 0.55 ·
 * +Z 0.88 · −Z 0.84), calculée ici à partir de la normale MONDE (exacte pour les faces alignées,
 * douce pour les battants en cours de rotation). Brouillard identique (Fog de la scène).
 */
import * as THREE from 'three';
import type { TextureAtlas } from '../../engine';

/** GLSL : luminosité de face « jeu » à partir d'une normale monde normalisée. */
const GAME_FACE_LIGHT_GLSL = /* glsl */ `
float gameFaceLight(vec3 n) {
  vec3 n2 = n * n;
  return n2.x * (n.x > 0.0 ? 0.78 : 0.72) + n2.y * (n.y > 0.0 ? 1.0 : 0.55) + n2.z * (n.z > 0.0 ? 0.88 : 0.84);
}
`;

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
  #ifdef FORCE_SRGB_OUTPUT
    // Vignettes rendues dans une cible hors écran (sortie linéaire chez Three) : encodage sRGB
    // explicite pour obtenir exactement les couleurs de l'écran.
    gl_FragColor = sRGBTransferOETF(gl_FragColor);
  #else
    #include <colorspace_fragment>
  #endif
  #include <fog_fragment>
}
`;

export interface BoxMaterials {
  opaque: THREE.ShaderMaterial;
  cutout: THREE.ShaderMaterial;
  blend: THREE.ShaderMaterial;
  /** Matériaux par passe (index = Pass). */
  list: [THREE.ShaderMaterial, THREE.ShaderMaterial, THREE.ShaderMaterial];
  dispose(): void;
}

/**
 * Trois passes, comme les chunks : opaque, découpe (feuilles), mélange (verre).
 * `forIcons` : sans brouillard, sortie encodée sRGB (rendu hors écran des vignettes).
 */
export function createBoxMaterials(atlas: TextureAtlas, forIcons = false): BoxMaterials {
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
      fog: !forIcons,
      defines: forIcons ? { FORCE_SRGB_OUTPUT: '' } : {},
      ...opts,
    });
  const opaque = make(0, { side: THREE.FrontSide });
  const cutout = make(0.5, { side: THREE.DoubleSide });
  const blend = make(0.02, { transparent: true, depthWrite: false, side: THREE.FrontSide });
  return {
    opaque,
    cutout,
    blend,
    list: [opaque, cutout, blend],
    dispose() {
      opaque.dispose();
      cutout.dispose();
      blend.dispose();
    },
  };
}
