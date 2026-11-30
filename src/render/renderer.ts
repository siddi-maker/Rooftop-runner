import * as THREE from 'three';
import { SIM_DT, SPEED_MAX } from '../game/constants';
import type { Game, GameEvent } from '../game/game';
import type { ObstacleKind } from '../game/obstacles';
import type { PowerKind } from '../game/powerups';
import { Courier, type CourierLook, DEFAULT_LOOK } from './courier';
import { Effects } from './effects';
import { PostFX } from './post';
import { OBSTACLE_COLORS, obstacleGeometry, parcelGeometry } from './props';
import { BILLBOARD_FACE_X, ROOF_WIDTH, Scenery } from './scenery';
import { Sky } from './sky';
import { type Theme, THEMES } from './themes';
import { Weather } from './weather';
import { ToonInstanced, addOutline, toonMaterial } from './toon';

const MAX_PER_KIND = 64;
const MAX_ROOFS = 64;
const MAX_PARCELS = 400;
const MAX_PICKUPS = 8;
const BUILDING_DEPTH = 40;
const KINDS: readonly ObstacleKind[] = ['aircon', 'pipe', 'sign', 'tank'];

export const PICKUP_COLORS: Record<PowerKind, number> = {
  magnet: 0xff3b5c,
  shield: 0x3ee0ff,
  drone: 0x7cff5b,
  x2: 0xffd23f,
};

export type Quality = 'low' | 'high';

/**
 * Comic-book renderer: toon materials with inverted-hull outlines, halftone post pass,
 * dusk sky. Everything dynamic is instanced; matrices are rewritten in place each frame,
 * so nothing is allocated per frame.
 */
export class Renderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.1, 900);
  private obstacles: Record<ObstacleKind, ToonInstanced>;
  private roofs: ToonInstanced;
  private ramps: ToonInstanced;
  private parcels: ToonInstanced;
  private pickups: ToonInstanced;
  private scenery: Scenery;
  private sky = new Sky();
  private effects: Effects;
  private post: PostFX;
  private courier: Courier;
  private player = new THREE.Group();
  private shieldBubble: THREE.Mesh;
  private drone = new THREE.Group();
  private rotors: THREE.Mesh[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  private axisY = new THREE.Vector3(0, 1, 0);
  private axisX = new THREE.Vector3(1, 0, 0);
  private spin = 0;
  private time = 0;
  private camTilt = 0;
  private shake = 0;
  private flash = 0;
  private runPhase = 0;
  private bodyYaw = 0;
  /** 0..1 blend into the sideways wall-run pose. */
  private wallBlend = 0;
  private wallSign = 1;
  private bob = 0;
  private deadT = 0;
  private quality: Quality = 'high';
  private origin = 0;
  private hemi = new THREE.HemisphereLight();
  private key = new THREE.DirectionalLight();
  private rim = new THREE.DirectionalLight();
  private rampMat = toonMaterial(0xa0788a);
  private weather: Weather;
  private theme: Theme = THEMES.dusk as Theme;
  private lastOrigin = 0;
  /** Dynamic resolution: 1 = full (capped) DPR; drops when frames run long. */
  private resScale = 1;
  private frameAcc = 0;
  private frameCount = 0;
  private slowWindows = 0;
  private fastWindows = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.scene.fog = new THREE.Fog(0x000000, 70, 230);

    this.scene.add(this.hemi);
    this.key.position.set(-5, 9, 7);
    this.scene.add(this.key);
    this.rim.position.set(6, 3, -8);
    this.scene.add(this.rim);
    this.scene.add(this.sky.group);

    this.scenery = new Scenery(this.scene);
    const box = new THREE.BoxGeometry(1, 1, 1);
    this.roofs = new ToonInstanced(this.scene, box, this.scenery.buildingMat, MAX_ROOFS, 0.005);
    this.ramps = new ToonInstanced(this.scene, box, this.rampMat, MAX_ROOFS, 0.008);
    this.obstacles = {
      aircon: new ToonInstanced(this.scene, obstacleGeometry('aircon'), toonMaterial(OBSTACLE_COLORS.aircon), MAX_PER_KIND),
      pipe: new ToonInstanced(this.scene, obstacleGeometry('pipe'), toonMaterial(OBSTACLE_COLORS.pipe), MAX_PER_KIND),
      sign: new ToonInstanced(this.scene, obstacleGeometry('sign'), toonMaterial(OBSTACLE_COLORS.sign), MAX_PER_KIND),
      tank: new ToonInstanced(this.scene, obstacleGeometry('tank'), toonMaterial(OBSTACLE_COLORS.tank), MAX_PER_KIND),
    };
    this.parcels = new ToonInstanced(this.scene, parcelGeometry(), toonMaterial(0xd99a5b), MAX_PARCELS, 0.007);
    this.pickups = new ToonInstanced(
      this.scene,
      new THREE.OctahedronGeometry(0.6, 0),
      toonMaterial(0xffffff, { emissive: 0x333333 }),
      MAX_PICKUPS,
      0.009,
    );
    this.pickups.setColorAt(0, this.c.set(0xffffff));
    this.effects = new Effects(this.scene);

    // Player: courier + shield bubble + carrier drone.
    this.courier = new Courier(DEFAULT_LOOK);
    this.player.add(this.courier.root);
    this.shieldBubble = new THREE.Mesh(
      new THREE.SphereGeometry(1.3, 20, 14),
      new THREE.MeshBasicMaterial({ color: 0x3ee0ff, transparent: true, opacity: 0.22, depthWrite: false }),
    );
    this.shieldBubble.position.y = 0.95;
    this.player.add(this.shieldBubble);
    const droneBody = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 0.9), toonMaterial(0x7cff5b));
    addOutline(droneBody, 0.008);
    this.drone.add(droneBody);
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.08, 0.08), toonMaterial(0x2c2440));
      arm.rotation.y = Math.PI / 4 + (i * Math.PI) / 2;
      arm.position.set(Math.cos(arm.rotation.y) * 0.5, 0.05, -Math.sin(arm.rotation.y) * 0.5);
      const rotor = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.32, 0.03, 12),
        new THREE.MeshBasicMaterial({ color: 0xfff6e8, transparent: true, opacity: 0.6 }),
      );
      rotor.position.set(Math.cos(arm.rotation.y) * 0.85, 0.15, -Math.sin(arm.rotation.y) * 0.85);
      this.rotors.push(rotor);
      this.drone.add(arm, rotor);
    }
    this.drone.position.y = 2.35;
    this.player.add(this.drone);
    this.scene.add(this.player);

    this.post = new PostFX(this.renderer);
    this.weather = new Weather(this.scene);
    this.setTheme(THEMES.dusk as Theme);
    this.camera.position.set(0, 4.8, 7.5);
    this.resize();
  }

  setLook(look: CourierLook): void {
    this.player.remove(this.courier.root);
    this.courier.dispose();
    this.courier = new Courier(look);
    this.player.add(this.courier.root);
  }

  /** Switches the city environment (sky, buildings, lights, weather). */
  setTheme(t: Theme): void {
    this.theme = t;
    this.renderer.setClearColor(t.sky.top);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.set(t.fog);
    fog.near = t.fogNear;
    fog.far = t.fogFar;
    this.hemi.color.set(t.hemi.sky);
    this.hemi.groundColor.set(t.hemi.ground);
    this.hemi.intensity = t.hemi.intensity;
    this.key.color.set(t.key.color);
    this.key.intensity = t.key.intensity;
    this.rim.color.set(t.rim.color);
    this.rim.intensity = t.rim.intensity;
    this.rampMat.color.set(t.ramp);
    this.sky.setTheme(t);
    this.scenery.setTheme(t);
    this.post.setInk(t.ink);
    this.weather.setKind(t.weather);
  }

  setQuality(q: Quality): void {
    if (q === this.quality) return;
    this.quality = q;
    this.post.enabled = q === 'high';
    this.resize();
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cap = this.quality === 'low' ? 1.5 : 2;
    const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, cap) * this.resScale);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post.setSize(w, h, dpr);
  }

  /** Visual reactions to game events. */
  onEvent(game: Game, e: GameEvent): void {
    const p = game.player;
    const y = p.y + 1;
    switch (e.type) {
      case 'parcel':
        this.effects.burst(p.x, y, p.z + 0.6, 4, 0xffd23f, 4, 0.22, 0.35);
        break;
      case 'powerup':
        this.effects.burst(p.x, y, p.z + 0.6, 14, PICKUP_COLORS[e.kind], 6, 0.35, 0.6);
        this.flash = 0.25;
        break;
      case 'shield':
        this.effects.burst(p.x, y, p.z + 1, 18, 0x3ee0ff, 8, 0.4, 0.6);
        this.shake = 0.35;
        break;
      case 'land':
        this.effects.burst(p.x, p.y + 0.1, p.z, 3, 0xc9a7b8, 2.5, 0.25, 0.3);
        break;
      case 'nearMiss':
        this.effects.burst(p.x, y, p.z + 0.5, 6, 0xfff6e8, 5, 0.2, 0.3);
        break;
      case 'revive':
        this.flash = 0.6;
        this.shake = 0.3;
        this.effects.burst(p.x, y, p.z + 0.6, 20, 0xff4fd8, 7, 0.35, 0.7);
        break;
      case 'ability':
        this.flash = 0.3;
        this.effects.burst(p.x, y, p.z + 0.6, 16, 0xffd23f, 6, 0.3, 0.6);
        break;
      case 'hit':
        this.shake = 0.6;
        this.flash = 0.7;
        this.effects.burst(p.x, y, p.z + 0.8, 16, 0xffd23f, 7, 0.35, 0.6);
        break;
      case 'state':
        if (e.state === 'playing' && game.runTime === 0) {
          this.effects.clear();
          this.deadT = 0;
        }
        break;
    }
  }

  /**
   * Keeps the frame rate steady by trading resolution: if 2s of frames average under
   * ~50fps the render scale steps down; after a sustained stretch at 60fps it steps back up.
   */
  private adaptResolution(frameDt: number, active: boolean): void {
    if (!active || frameDt <= 0 || frameDt > 0.25) return;
    this.frameAcc += frameDt;
    this.frameCount++;
    if (this.frameAcc < 2) return;
    const avg = this.frameAcc / this.frameCount;
    this.frameAcc = 0;
    this.frameCount = 0;
    if (avg > 1 / 50) {
      this.fastWindows = 0;
      if (++this.slowWindows >= 1 && this.resScale > 0.6) {
        this.resScale = Math.max(0.6, this.resScale - 0.15);
        this.slowWindows = 0;
        this.resize();
      }
    } else if (avg < 1 / 57) {
      this.slowWindows = 0;
      if (++this.fastWindows >= 3 && this.resScale < 1) {
        this.resScale = Math.min(1, this.resScale + 0.1);
        this.fastWindows = 0;
        this.resize();
      }
    }
  }

  get renderScale(): number {
    return this.resScale;
  }

  render(game: Game, alpha: number, frameDt: number): void {
    this.adaptResolution(frameDt, game.state === 'playing');
    const p = game.player;
    const playing = game.state === 'playing';
    this.time += frameDt;
    // Interpolate forward by the leftover fraction of a sim step.
    const origin = p.z + (playing ? game.speed * SIM_DT * alpha : 0);
    this.origin = origin;
    const { m, q, v, s, c } = this;

    // Obstacles
    for (const k of KINDS) this.obstacles[k].count = 0;
    for (const o of game.track.obstacles) {
      if (!o.active) continue;
      const inst = this.obstacles[o.kind];
      if (inst.count >= MAX_PER_KIND) continue;
      const b = o.box;
      v.set(b.x, b.y, -(b.z - origin));
      s.set(b.hx * 2, b.hy * 2, b.hz * 2);
      q.identity();
      inst.setMatrixAt(inst.count++, m.compose(v, q, s));
    }
    for (const k of KINDS) this.obstacles[k].commit(this.obstacles[k].count);

    // Roofs: each ground segment is the top of a building; ramps get a sloped slab.
    let r = 0;
    let rp = 0;
    for (const g of game.track.ground) {
      if (!g.active || r >= MAX_ROOFS) continue;
      const len = g.z1 - g.z0;
      const top = Math.min(g.h0, g.h1);
      v.set(0, top - BUILDING_DEPTH * 0.5, -((g.z0 + g.z1) * 0.5 - origin));
      s.set(ROOF_WIDTH, BUILDING_DEPTH, len);
      q.identity();
      this.roofs.setMatrixAt(r, m.compose(v, q, s));
      this.roofs.setColorAt(r++, c.set(this.theme.roof));
      if (g.h0 !== g.h1) {
        const dh = g.h1 - g.h0;
        const slen = Math.sqrt(len * len + dh * dh);
        q.setFromAxisAngle(this.axisX, Math.atan2(dh, len));
        v.set(0, (g.h0 + g.h1) * 0.5 - 0.25, -((g.z0 + g.z1) * 0.5 - origin));
        s.set(ROOF_WIDTH - 1, 0.5, slen);
        this.ramps.setMatrixAt(rp++, m.compose(v, q, s));
        // Support wall under the high end so the ramp doesn't float.
        q.identity();
        v.set(0, g.h0 + (g.h1 - g.h0) / 2 - 0.5, -(g.z1 - 0.6 - origin));
        s.set(ROOF_WIDTH - 1.2, Math.abs(dh), 1);
        this.ramps.setMatrixAt(rp++, m.compose(v, q, s));
      }
    }
    this.roofs.commit(r);
    this.ramps.commit(rp);

    // Parcels and pickups (spinning).
    this.spin += frameDt * 3;
    q.setFromAxisAngle(this.axisY, this.spin);
    s.set(0.55, 0.55, 0.55);
    let n = 0;
    for (const k of game.track.parcels) {
      if (!k.active || n >= MAX_PARCELS) continue;
      v.set(k.x, k.y, -(k.z - origin));
      this.parcels.setMatrixAt(n++, m.compose(v, q, s));
    }
    this.parcels.commit(n);
    s.set(1, 1, 1);
    n = 0;
    for (const k of game.track.pickups) {
      if (!k.active || n >= MAX_PICKUPS) continue;
      v.set(k.x, k.y + Math.sin(this.spin * 1.3) * 0.15, -(k.z - origin));
      this.pickups.setMatrixAt(n, m.compose(v, q, s));
      this.pickups.setColorAt(n++, c.set(PICKUP_COLORS[k.kind]));
    }
    this.pickups.commit(n);

    this.scenery.update(game.track, origin, this.quality);
    this.effects.update(frameDt * (game.state === 'dying' ? 0.4 : 1), origin);

    // Player
    this.player.position.set(p.x, p.y, 0);
    if (game.state === 'dying' || game.state === 'gameover') this.deadT = Math.min(1, this.deadT + frameDt * 2.5);
    else if (game.state === 'menu') this.deadT = 0;
    // Showcase (character picker): stand the courier on the roof, facing the orbit camera.
    if (this.showcase.on) this.player.position.set(p.x, p.lastRoof, 0);
    else if (playing) this.deadT = 0;
    if (playing) this.runPhase += frameDt * (6 + game.speed * 0.42);
    this.courier.pose({
      dt: frameDt,
      phase: this.runPhase,
      speed: game.speed,
      vy: p.vy,
      running: playing || game.state === 'paused',
      sliding: p.sliding,
      airborne: !p.grounded && !p.wallrun,
      wallrun: p.wallrun,
      wallSide: p.wallSide === 0 ? -1 : 1,
      drone: p.drone,
      dead: this.deadT,
    });
    // Bank into lane changes and turn the body toward where it's heading.
    this.bodyYaw += (-p.lean * 0.45 - this.bodyYaw) * (1 - Math.exp(-frameDt * 14));
    // Wall-run: turn the courier 90° so their feet run along the billboard face and their
    // body sticks out horizontally over the gap, then blend back when they hop off.
    if (p.wallrun) this.wallSign = p.wallSide === 0 ? -1 : 1;
    this.wallBlend += ((p.wallrun ? 1 : 0) - this.wallBlend) * (1 - Math.exp(-frameDt * (p.wallrun ? 16 : 10)));
    const wb = this.wallBlend;
    const roll = wb * this.wallSign * (Math.PI / 2) + (1 - wb) * -p.lean * 0.2;
    this.player.rotation.set(0, this.bodyYaw * (1 - wb), roll);
    if (wb > 0.001) {
      const feetX = this.wallSign * BILLBOARD_FACE_X;
      const feetY = p.wallH + 1.75 + (p.wallrun ? p.y - (p.wallH + 1.3) : 0) * 0.6;
      this.player.position.set(p.x + (feetX - p.x) * wb, p.y + (feetY - p.y) * wb, 0);
    }
    this.shieldBubble.visible = game.state !== 'menu' && game.state !== 'gameover' && (game.power.shield || (game.grace > 0 && Math.floor(game.grace * 12) % 2 === 0));
    this.drone.visible = p.drone && game.state !== 'menu';
    for (const rot of this.rotors) rot.rotation.y = this.time * 40;

    this.updateCamera(game, frameDt);
    const forward = Math.max(0, origin - this.lastOrigin);
    this.lastOrigin = origin;
    this.weather.update(frameDt, forward < 50 ? forward : 0, this.camera.position.x, this.camera.position.y);
    this.sky.update(this.camera, game.distance, this.camera.position.x);

    const speed01 = Math.max(0, Math.min(1, (game.speed - 17) / (SPEED_MAX - 17))) + (p.drone ? 0.6 : 0);
    this.flash = Math.max(0, this.flash - frameDt * 2.5);
    this.post.render(this.scene, this.camera, playing ? Math.min(1, speed01) : 0, this.time, this.flash);
  }

  /** Character-picker turntable: an orbit camera around the courier. */
  private showcase = { on: false, yaw: 0, idle: 0 };

  /** Turn the turntable so the courier faces the camera (e.g. a new pick). */
  faceShowcase(): void {
    this.showcase.yaw = 0;
    this.showcase.idle = 0;
  }

  setShowcase(on: boolean): void {
    if (on === this.showcase.on) return;
    this.showcase.on = on;
    // Track clutter (parcels, obstacles, pickups) would block the turntable view.
    for (const k of KINDS) this.obstacles[k].setVisible(!on);
    this.parcels.setVisible(!on);
    this.pickups.setVisible(!on);
    this.showcase.yaw = 0;
    this.showcase.idle = 0;
    if (!on) {
      this.camera.clearViewOffset();
      this.camera.position.set(0, 4.8, 7.5);
    }
  }

  /** Rotate the turntable by a horizontal drag of `dx` CSS pixels. */
  spinShowcase(dx: number): void {
    this.showcase.yaw += dx * 0.012;
    this.showcase.idle = 0;
  }

  private updateShowcase(game: Game, frameDt: number): void {
    const p = game.player;
    const sc = this.showcase;
    const cam = this.camera;
    // Spin slowly on its own unless the player has just dragged it.
    sc.idle += frameDt;
    if (sc.idle > 1.5) sc.yaw += frameDt * 0.55;
    const r = 7;
    // yaw 0 = in front of the courier (who faces -z), looking at their face.
    cam.position.set(p.x + Math.sin(sc.yaw) * r, p.lastRoof + 1.5, -Math.cos(sc.yaw) * r);
    cam.lookAt(p.x, p.lastRoof + 0.95, 0);
    if (Math.abs(cam.fov - 44) > 0.05) cam.fov = 44;
    // Frame the courier in the turntable area near the top (the list sits below it).
    const w = window.innerWidth;
    const h = window.innerHeight;
    cam.setViewOffset(w, h, 0, h * 0.11, w, h);
  }

  /** Dev only: fixed camera offset from the player (for inspecting animation). */
  debugCam: { x: number; y: number; z: number } | null = null;

  private updateCamera(game: Game, frameDt: number): void {
    const p = game.player;
    const cam = this.camera;
    if (this.showcase.on) {
      this.updateShowcase(game, frameDt);
      return;
    }
    if (this.debugCam) {
      cam.position.set(p.x + this.debugCam.x, p.y + this.debugCam.y, this.debugCam.z);
      cam.lookAt(p.x, p.y + 0.9, 0);
      return;
    }
    const k = 1 - Math.exp(-frameDt * 10);
    this.camTilt += ((p.wallrun ? p.lean * 0.16 : p.lean * 0.06) - this.camTilt) * k;
    const camX = p.x * 0.55;
    cam.position.x += (camX - cam.position.x) * k;
    const base = p.drone ? p.y - 3.2 : p.wallrun ? p.wallH : p.lastRoof;
    const targetY = base + 4.8 + Math.max(0, p.y - base) * 0.35;
    cam.position.y += (targetY - cam.position.y) * (1 - Math.exp(-frameDt * 6));
    // Pull back a touch as speed builds; a gentle footstep bob while running on a roof.
    const speed01 = Math.max(0, (game.speed - 11) / 15);
    cam.position.z = 7.5 + speed01 * 1.2;
    if (game.state === 'playing' && p.grounded && !p.sliding) this.bob = Math.sin(this.runPhase * 2) * 0.05;
    else this.bob *= 0.9;
    cam.position.y += this.bob * k;
    // Widen the FOV with speed for a sense of velocity; portrait needs a wider base FOV.
    const portrait = cam.aspect < 0.75;
    const fov = (portrait ? 68 : 58) + Math.max(0, game.speed - 11) * 0.35 + (p.drone ? 4 : 0);
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov += (fov - cam.fov) * k;
      cam.updateProjectionMatrix();
    }
    cam.lookAt(p.x * 0.4, cam.position.y - 3.2, -12);
    cam.rotateZ(this.camTilt);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - frameDt);
      const a = this.shake * 0.35;
      cam.position.x += (Math.random() - 0.5) * a;
      cam.position.y += (Math.random() - 0.5) * a;
    }
  }

  get worldOrigin(): number {
    return this.origin;
  }
}
