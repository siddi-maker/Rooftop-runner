import * as THREE from 'three';
import type { Game } from '../game/game';
import { LANE_WIDTH, SIM_DT } from '../game/constants';
import type { ObstacleKind } from '../game/obstacles';

const MAX_PER_KIND = 64;
const MAX_ROOFS = 64;
const BUILDING_DEPTH = 40;
const ROOF_WIDTH = LANE_WIDTH * 3 + 2.2;

export type Quality = 'low' | 'high';

/**
 * Greybox renderer. Everything dynamic is drawn with InstancedMesh and matrices are
 * rewritten in place each frame, so nothing is allocated per frame.
 */
export class Renderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.1, 260);
  private obstacleMeshes: Record<ObstacleKind, THREE.InstancedMesh>;
  private roofs: THREE.InstancedMesh;
  private player = new THREE.Group();
  private body: THREE.Mesh;
  private head: THREE.Mesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private camTilt = 0;
  private quality: Quality = 'high';

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x2a1b3d);
    this.scene.fog = new THREE.Fog(0x2a1b3d, 70, 200);

    this.scene.add(new THREE.HemisphereLight(0xffd2a1, 0x3b2a5a, 1.6));
    const sun = new THREE.DirectionalLight(0xffb070, 1.6);
    sun.position.set(-4, 8, -6);
    this.scene.add(sun);

    const box = new THREE.BoxGeometry(1, 1, 1);
    const mk = (color: number, count: number): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial({ color }), count);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      return mesh;
    };
    this.obstacleMeshes = {
      aircon: mk(0x9aa7b0, MAX_PER_KIND),
      pipe: mk(0xd9a441, MAX_PER_KIND),
      sign: mk(0xe0525a, MAX_PER_KIND),
      tank: mk(0x5b7fa6, MAX_PER_KIND),
    };
    this.roofs = mk(0x6b5a78, MAX_ROOFS);

    this.body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.2, 0.5), new THREE.MeshLambertMaterial({ color: 0xff7a2f }));
    this.head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshLambertMaterial({ color: 0xf2c59b }));
    this.player.add(this.body, this.head);
    this.scene.add(this.player);

    this.camera.position.set(0, 4.8, 7.5);
    this.resize();
  }

  setQuality(q: Quality): void {
    this.quality = q;
    this.resize();
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cap = this.quality === 'low' ? 1.5 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.camera.aspect = w / h;
    // Portrait phones need a wider vertical FOV so all three lanes stay visible.
    this.camera.fov = w / h < 0.75 ? 70 : 60;
    this.camera.updateProjectionMatrix();
  }

  render(game: Game, alpha: number, frameDt: number): void {
    const p = game.player;
    const moving = game.state === 'playing' || game.state === 'dying';
    // Interpolate forward by the leftover fraction of a sim step.
    const origin = p.z + (moving && game.state === 'playing' ? game.speed * SIM_DT * alpha : 0);

    // Obstacles
    const counts: Record<ObstacleKind, number> = scratchCounts;
    counts.aircon = counts.pipe = counts.sign = counts.tank = 0;
    for (const o of game.track.obstacles) {
      if (!o.active) continue;
      const mesh = this.obstacleMeshes[o.kind];
      const i = counts[o.kind];
      if (i >= MAX_PER_KIND) continue;
      const b = o.box;
      this.v.set(b.x, b.y, -(b.z - origin));
      this.s.set(b.hx * 2, b.hy * 2, b.hz * 2);
      this.q.identity();
      mesh.setMatrixAt(i, this.m.compose(this.v, this.q, this.s));
      counts[o.kind] = i + 1;
    }
    for (const k of KINDS) {
      const mesh = this.obstacleMeshes[k];
      mesh.count = counts[k];
      mesh.instanceMatrix.needsUpdate = true;
    }

    // Roofs: each ground segment is the top of a building.
    let r = 0;
    for (const g of game.track.ground) {
      if (!g.active || r >= MAX_ROOFS) continue;
      const len = g.z1 - g.z0;
      const top = Math.max(g.h0, g.h1);
      this.v.set(0, top - BUILDING_DEPTH * 0.5, -((g.z0 + g.z1) * 0.5 - origin));
      this.s.set(ROOF_WIDTH, BUILDING_DEPTH, len);
      this.q.identity();
      this.roofs.setMatrixAt(r++, this.m.compose(this.v, this.q, this.s));
    }
    this.roofs.count = r;
    this.roofs.instanceMatrix.needsUpdate = true;

    // Player
    const h = p.height;
    this.player.position.set(p.x, p.y, 0);
    this.body.scale.set(1, p.sliding ? 0.45 : 1, 1);
    this.body.position.set(0, p.sliding ? 0.3 : 0.6 + 0.0, 0);
    this.head.position.set(0, p.sliding ? 0.65 : h - 0.3, p.sliding ? -0.3 : 0);
    this.player.rotation.z = -p.lean * 0.25;
    this.player.rotation.x = p.sliding ? -0.5 : 0;

    // Camera: follow behind with a slight tilt into lane changes.
    const k = 1 - Math.exp(-frameDt * 10);
    this.camTilt += (p.lean * 0.06 - this.camTilt) * k;
    const camX = p.x * 0.55;
    this.camera.position.x += (camX - this.camera.position.x) * k;
    const targetY = p.lastRoof + 4.8 + Math.max(0, p.y - p.lastRoof) * 0.35;
    this.camera.position.y += (targetY - this.camera.position.y) * (1 - Math.exp(-frameDt * 6));
    this.camera.position.z = 7.5;
    this.camera.lookAt(p.x * 0.4, this.camera.position.y - 3.2, -12);
    this.camera.rotateZ(this.camTilt);

    this.renderer.render(this.scene, this.camera);
  }
}

const KINDS: readonly ObstacleKind[] = ['aircon', 'pipe', 'sign', 'tank'];
const scratchCounts: Record<ObstacleKind, number> = { aircon: 0, pipe: 0, sign: 0, tank: 0 };
