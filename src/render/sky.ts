import * as THREE from 'three';
import { PALETTE } from './toon';
import { Rng } from '../game/rng';

/**
 * Dusk sky: a gradient dome, a big low sun, and two silhouetted skyline layers drawn once
 * into canvas textures and scrolled for parallax.
 */
export class Sky {
  readonly group = new THREE.Group();
  private layers: { mesh: THREE.Mesh; tex: THREE.CanvasTexture; rate: number }[] = [];

  constructor() {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(400, 24, 12),
      new THREE.ShaderMaterial({
        uniforms: {
          top: { value: new THREE.Color(PALETTE.skyTop) },
          mid: { value: new THREE.Color(PALETTE.skyMid) },
          low: { value: new THREE.Color(PALETTE.skyLow) },
          horizon: { value: new THREE.Color(PALETTE.horizon) },
        },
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

    const sun = new THREE.Mesh(
      new THREE.CircleGeometry(34, 40),
      new THREE.MeshBasicMaterial({ color: PALETTE.sun, fog: false, depthWrite: false }),
    );
    sun.position.set(-60, 28, -360);
    sun.renderOrder = -9;
    this.group.add(sun);
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(36, 48, 40),
      new THREE.MeshBasicMaterial({ color: 0xffc98a, fog: false, depthWrite: false, transparent: true, opacity: 0.35 }),
    );
    halo.position.copy(sun.position);
    halo.renderOrder = -9;
    this.group.add(halo);

    this.addLayer(0x6b2f6e, 330, 150, 60, 11, 0.0003, 0.35);
    this.addLayer(0x3d1d4f, 260, 110, 45, 23, 0.0007, 0.55);
  }

  private addLayer(
    color: number,
    dist: number,
    height: number,
    base: number,
    seed: number,
    rate: number,
    windowChance: number,
  ): void {
    const W = 1024;
    const H = 256;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    const rng = new Rng(seed);
    const col = new THREE.Color(color);
    ctx.fillStyle = `#${col.getHexString()}`;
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
      ctx.fillStyle = '#ffcf7a';
      for (let wy = H - h + 8; wy < H - 6; wy += 10) {
        for (let wx = x + 4; wx < x + w - 6; wx += 8) {
          if (rng.chance(windowChance * 0.25)) ctx.fillRect(wx, wy, 3, 4);
        }
      }
      ctx.fillStyle = `#${col.getHexString()}`;
      x += w + rng.int(0, 6);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.repeat.set(2, 1);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(dist * 3.2, height),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: false, depthWrite: false }),
    );
    mesh.position.set(0, base - 10, -dist);
    mesh.renderOrder = -8;
    this.group.add(mesh);
    this.layers.push({ mesh, tex, rate });
  }

  /** Keeps the sky centred on the camera and scrolls the skyline for parallax. */
  update(camera: THREE.Camera, distance: number, cameraX: number): void {
    this.group.position.set(camera.position.x, 0, camera.position.z);
    for (const l of this.layers) l.tex.offset.x = (distance * l.rate + cameraX * l.rate * 4) % 1;
  }
}
