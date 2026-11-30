import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Dusk palette shared by the renderer. */
export const PALETTE = {
  ink: 0x140b1f,
  skyTop: 0x2a1b5d,
  skyMid: 0xb3417a,
  skyLow: 0xff8a3d,
  horizon: 0xffb36b,
  fog: 0xd9708a,
  roof: 0x5b4466,
  roofTop: 0x8a6878,
  wall: 0x4a3a5e,
  window: 0xffd27a,
  sun: 0xffe2a0,
};

let gradient: THREE.DataTexture | null = null;

/** A 3-band light ramp: shadow, mid, lit. Nearest filtering gives hard cel steps. */
export function toonGradient(): THREE.DataTexture {
  if (gradient) return gradient;
  const data = new Uint8Array([90, 90, 90, 255, 170, 170, 170, 255, 255, 255, 255, 255]);
  gradient = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  gradient.minFilter = THREE.NearestFilter;
  gradient.magFilter = THREE.NearestFilter;
  gradient.generateMipmaps = false;
  gradient.needsUpdate = true;
  return gradient;
}

export function toonMaterial(color: number, opts: THREE.MeshToonMaterialParameters = {}): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonGradient(), ...opts });
}

/**
 * Geometry for the inverted-hull outline: same shape with smooth (merged) normals so the
 * extruded hull has no cracks at hard edges.
 */
export function outlineGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.clone();
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  const merged = mergeVertices(g, 1e-4);
  merged.computeVertexNormals();
  return merged;
}

const outlineVertex = /* glsl */ `
  uniform float thickness;
  #include <common>
  #include <fog_pars_vertex>
  void main() {
    vec4 pos = vec4(position, 1.0);
    vec3 n = normal;
    #ifdef USE_INSTANCING
      pos = instanceMatrix * pos;
      n = mat3(instanceMatrix) * n;
    #endif
    vec4 mvPosition = modelViewMatrix * pos;
    vec3 vn = normalize(normalMatrix * n);
    // Roughly constant screen-space thickness up close; capped so distant small props
    // don't turn into blobs.
    mvPosition.xyz += vn * thickness * clamp(-mvPosition.z, 1.0, 16.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const outlineFragment = /* glsl */ `
  uniform vec3 color;
  #include <common>
  #include <fog_pars_fragment>
  void main() {
    gl_FragColor = vec4(color, 1.0);
    #include <fog_fragment>
  }
`;

const outlineMats = new Map<number, THREE.ShaderMaterial>();

/** Black back-face hull material. `thickness` is roughly the outline width as a fraction of distance. */
export function outlineMaterial(thickness = 0.012): THREE.ShaderMaterial {
  const cached = outlineMats.get(thickness);
  if (cached) return cached;
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { thickness: { value: thickness }, color: { value: new THREE.Color(PALETTE.ink) } },
    ]),
    vertexShader: outlineVertex,
    fragmentShader: outlineFragment,
    side: THREE.BackSide,
    fog: true,
  });
  outlineMats.set(thickness, m);
  return m;
}

/** Adds an inverted-hull outline child to a regular mesh. */
export function addOutline(mesh: THREE.Mesh, thickness = 0.012): THREE.Mesh {
  const o = new THREE.Mesh(outlineGeometry(mesh.geometry), outlineMaterial(thickness));
  o.raycast = () => {};
  mesh.add(o);
  return o;
}

/**
 * An InstancedMesh with toon shading plus a matching instanced outline hull that shares
 * the same instance matrices.
 */
export class ToonInstanced {
  readonly mesh: THREE.InstancedMesh;
  readonly outline: THREE.InstancedMesh | null;
  count = 0;

  constructor(
    scene: THREE.Object3D,
    geo: THREE.BufferGeometry,
    material: THREE.Material,
    max: number,
    outlineThickness: number | null = 0.012,
  ) {
    this.mesh = new THREE.InstancedMesh(geo, material, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
    if (outlineThickness !== null) {
      this.outline = new THREE.InstancedMesh(outlineGeometry(geo), outlineMaterial(outlineThickness), max);
      this.outline.instanceMatrix = this.mesh.instanceMatrix;
      this.outline.frustumCulled = false;
      this.outline.count = 0;
      scene.add(this.outline);
    } else {
      this.outline = null;
    }
  }

  setMatrixAt(i: number, m: THREE.Matrix4): void {
    this.mesh.setMatrixAt(i, m);
  }

  setColorAt(i: number, c: THREE.Color): void {
    this.mesh.setColorAt(i, c);
  }

  /** Publishes `n` instances for this frame. */
  commit(n: number): void {
    this.count = n;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    if (this.outline) this.outline.count = n;
  }

  setVisible(v: boolean): void {
    this.mesh.visible = v;
    if (this.outline) this.outline.visible = v;
  }

  setOutlineVisible(v: boolean): void {
    if (this.outline) this.outline.visible = v;
  }
}

/**
 * Toon material for buildings with procedurally lit windows on the side faces.
 * Window positions are anchored to absolute world z via `uOrigin`, so they do not slide
 * as the world is re-centred on the player each frame.
 */
export interface BuildingUniforms {
  uOrigin: { value: number };
  /** Lit window colour. */
  uWindow: { value: THREE.Color };
  /** Fraction of windows lit (0..1). */
  uLit: { value: number };
  /** Blend of roof tops toward snow white. */
  uSnow: { value: number };
}

export function buildingMaterial(): THREE.MeshToonMaterial & { userData: BuildingUniforms } {
  const m = toonMaterial(0xffffff) as THREE.MeshToonMaterial & { userData: BuildingUniforms };
  const u: BuildingUniforms = {
    uOrigin: { value: 0 },
    uWindow: { value: new THREE.Color(0xffc76b) },
    uLit: { value: 0.38 },
    uSnow: { value: 0 },
  };
  Object.assign(m.userData, u);
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNormal;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 wp = vec4(transformed, 1.0);
        vec3 wn = objectNormal;
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
          wn = mat3(instanceMatrix) * wn;
        #endif
        vWPos = (modelMatrix * wp).xyz;
        vWNormal = normalize(mat3(modelMatrix) * wn);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWPos;
        varying vec3 vWNormal;
        uniform float uOrigin;
        uniform vec3 uWindow;
        uniform float uLit;
        uniform float uSnow;
        float hash12(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (abs(vWNormal.y) < 0.5) {
          float u = abs(vWNormal.x) > 0.5 ? (uOrigin - vWPos.z) : vWPos.x;
          vec2 cell = vec2(u / 2.4, vWPos.y / 3.2);
          vec2 f = fract(cell);
          float win = step(0.25, f.x) * step(f.x, 0.75) * step(0.3, f.y) * step(f.y, 0.75);
          float lit = step(1.0 - uLit, hash12(floor(cell) + floor(vWNormal.xz * 3.0)));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.55, win);
          totalEmissiveRadiance += win * lit * uWindow * 0.85;
        } else {
          // Roof top: subtle tar-paper stripes.
          float s = step(0.92, fract((uOrigin - vWPos.z) / 3.0));
          diffuseColor.rgb *= 1.0 - s * 0.12;
          if (vWNormal.y > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.96, 1.0), uSnow);
        }`,
      );
  };
  return m;
}
