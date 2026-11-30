import * as THREE from 'three';
import { Rng } from '../game/rng';
import { type Theme, THEMES } from './themes';

interface Layer {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  rate: number;
  dist: number;
  height: number;
  seed: number;
}

/**
 * Sky: a gradient dome, a big low sun (or moon), and two silhouetted skyline layers drawn
 * into canvas textures and scrolled slightly for parallax. Re-themeable per city.
 */
export class Sky {
  readonly group = new THREE.Group();
  private uniforms = {
    top: { value: new THREE.Color() },
    mid: { value: new THREE.Color() },
    low: { value: new THREE.Color() },
    horizon: { value: new THREE.Color() },
  };
  private sun: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private halo: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private layers: Layer[] = [];

  constructor() {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(400, 24, 12),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 top; uniform vec3 mid; uniform vec3 low; uniform vec3 horizon;
          varying vec3 vDir;
          void main() {
            float h = vDir.y;
            vec3 c = mix(horizon, low, smoothstep(-0.02, 0.08, h));
            c = mix(c, mid, smoothstep(0.08, 0.28, h));
            c = mix(c, top, smoothstep(0.28, 0.7, h));
            // Posterise slightly for a printed look.
            c = floor(c * 18.0 + 0.5) / 18.0;
            gl_FragColor = vec4(c, 1.0);
          }`,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    );
    dome.renderOrder = -10;
    this.group.add(dome);

    this.sun = new THREE.Mesh(
      new THREE.CircleGeometry(1, 40),
      new THREE.MeshBasicMaterial({ fog: false, depthWrite: false }),
    );
    this.sun.renderOrder = -9;
    this.halo = new THREE.Mesh(
      new THREE.RingGeometry(1.06, 1.4, 40),
      new THREE.MeshBasicMaterial({ fog: false, depthWrite: false, transparent: true, opacity: 0.35 }),
    );
    this.halo.renderOrder = -9;
    this.group.add(this.sun, this.halo);

    for (const [dist, height, base, seed, rate] of [
      [330, 150, 60, 11, 0.0003],
      [260, 110, 45, 23, 0.0007],
    ] as const) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(dist * 3.2, height),
        new THREE.MeshBasicMaterial({ transparent: true, fog: false, depthWrite: false }),
      );
      mesh.position.set(0, base - 10, -dist);
      mesh.renderOrder = -8;
      this.group.add(mesh);
      this.layers.push({ mesh, rate, dist, height, seed });
    }
    this.setTheme(THEMES.dusk as Theme);
  }

  setTheme(t: Theme): void {
    const u = this.uniforms;
    u.top.value.set(t.sky.top);
    u.mid.value.set(t.sky.mid);
    u.low.value.set(t.sky.low);
    u.horizon.value.set(t.sky.horizon);
    this.sun.material.color.set(t.sun.color);
    this.halo.material.color.set(t.sun.halo);
    this.sun.position.set(t.sun.x, t.sun.y, -360);
    this.halo.position.copy(this.sun.position);
    this.sun.scale.setScalar(t.sun.size);
    this.halo.scale.setScalar(t.sun.size);
    this.layers.forEach((l, i) => {
      l.mesh.material.map?.dispose();
      l.mesh.material.map = skylineTexture(t.skyline[i] as number, t.skylineWindows, t.skylineWindowChance * (i === 0 ? 0.8 : 1.2), l.seed);
      l.mesh.material.needsUpdate = true;
    });
  }

  /** Keeps the sky centred on the camera and scrolls the skyline for parallax. */
  update(camera: THREE.Camera, distance: number, cameraX: number): void {
    this.group.position.set(camera.position.x, 0, camera.position.z);
    for (const l of this.layers) {
      const map = l.mesh.material.map;
      if (map) map.offset.x = (distance * l.rate + cameraX * l.rate * 4) % 1;
    }
  }
}

function skylineTexture(color: number, windowColor: string, windowChance: number, seed: number): THREE.CanvasTexture {
  const W = 1024;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  const rng = new Rng(seed);
  const fill = `#${new THREE.Color(color).getHexString()}`;
  ctx.fillStyle = fill;
  let x = 0;
  while (x < W) {
    const w = rng.int(28, 80);
    const h = rng.int(60, H - 20);
    ctx.fillRect(x, H - h, w, h);
    // Occasional antenna / water tower.
    if (rng.chance(0.3)) ctx.fillRect(x + w / 2 - 1, H - h - rng.int(12, 30), 3, 30);
    if (rng.chance(0.2)) {
      ctx.fillRect(x + 6, H - h - 14, 18, 10);
      ctx.fillRect(x + 8, H - h - 4, 2, 4);
      ctx.fillRect(x + 20, H - h - 4, 2, 4);
    }
    // Lit windows.
    ctx.fillStyle = windowColor;
    for (let wy = H - h + 8; wy < H - 6; wy += 10) {
      for (let wx = x + 4; wx < x + w - 6; wx += 8) {
        if (rng.chance(windowChance * 0.25)) ctx.fillRect(wx, wy, 3, 4);
      }
    }
    ctx.fillStyle = fill;
    x += w + rng.int(0, 6);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.repeat.set(2, 1);
  return tex;
}
