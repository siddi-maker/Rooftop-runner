import * as THREE from 'three';
import type { Weather as WeatherKind } from './themes';

const COUNT = 700;
const BOX = { x: 40, y: 26, z: 70 };

/**
 * Snow or rain around the camera. Particles live in a box that follows the camera and
 * wrap around its edges, so the effect is endless without spawning anything.
 */
export class Weather {
  private snow: THREE.Points;
  private rain: THREE.LineSegments;
  private snowPos: Float32Array;
  private rainPos: Float32Array;
  private seeds = new Float32Array(COUNT);
  kind: WeatherKind = 'none';

  constructor(scene: THREE.Scene) {
    this.snowPos = new Float32Array(COUNT * 3);
    this.rainPos = new Float32Array(COUNT * 6);
    for (let i = 0; i < COUNT; i++) {
      this.seeds[i] = Math.random();
      this.snowPos[i * 3] = (Math.random() - 0.5) * BOX.x;
      this.snowPos[i * 3 + 1] = Math.random() * BOX.y;
      this.snowPos[i * 3 + 2] = -Math.random() * BOX.z;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.snow = new THREE.Points(
      sg,
      new THREE.PointsMaterial({ color: 0xffffff, size: 0.22, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    this.snow.frustumCulled = false;
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.rain = new THREE.LineSegments(
      rg,
      new THREE.LineBasicMaterial({ color: 0xc8d0e0, transparent: true, opacity: 0.45, depthWrite: false }),
    );
    this.rain.frustumCulled = false;
    this.snow.visible = this.rain.visible = false;
    scene.add(this.snow, this.rain);
  }

  setKind(k: WeatherKind): void {
    this.kind = k;
    this.snow.visible = k === 'snow';
    this.rain.visible = k === 'rain';
  }

  /**
   * @param dt frame seconds
   * @param forward metres the world moved toward the camera this frame
   */
  update(dt: number, forward: number, camX: number, camY: number): void {
    if (this.kind === 'none') return;
    const snow = this.kind === 'snow';
    const fall = snow ? 2.2 : 26;
    const p = this.snowPos;
    for (let i = 0; i < COUNT; i++) {
      const j = i * 3;
      const s = this.seeds[i] as number;
      let x = (p[j] as number) + (snow ? Math.sin((p[j + 1] as number) * 0.7 + s * 10) * dt * 0.8 : -dt * 3);
      let y = (p[j + 1] as number) - fall * (0.7 + s * 0.6) * dt;
      let z = (p[j + 2] as number) + forward;
      if (y < 0) y += BOX.y;
      if (z > 6) z -= BOX.z;
      if (x < -BOX.x / 2) x += BOX.x;
      if (x > BOX.x / 2) x -= BOX.x;
      p[j] = x;
      p[j + 1] = y;
      p[j + 2] = z;
    }
    if (snow) {
      this.snow.position.set(camX, camY - BOX.y * 0.6, 0);
      (this.snow.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    } else {
      const r = this.rainPos;
      for (let i = 0; i < COUNT; i++) {
        const j = i * 3;
        const k = i * 6;
        r[k] = p[j] as number;
        r[k + 1] = p[j + 1] as number;
        r[k + 2] = p[j + 2] as number;
        r[k + 3] = (p[j] as number) + 0.12;
        r[k + 4] = (p[j + 1] as number) + 1.1;
        r[k + 5] = (p[j + 2] as number) + 0.4;
      }
      this.rain.position.set(camX, camY - BOX.y * 0.6, 0);
      (this.rain.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }
}
