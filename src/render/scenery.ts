import * as THREE from 'three';
import { LANE_X } from '../game/constants';
import { WALLRUN_X_OFFSET } from '../game/player';
import type { Track } from '../game/track';
import { billboardTexture, BRANDS, obstacleGeometry } from './props';
import { ToonInstanced, buildingMaterial, outlineMaterial, outlineGeometry, toonMaterial } from './toon';

export const ROOF_WIDTH = 9.4;
/** Billboard centre distance from the track centre, and its running face (|x|). */
export const BILLBOARD_X = Math.abs(LANE_X[2] as number) + WALLRUN_X_OFFSET + 0.55;
export const BILLBOARD_FACE_X = BILLBOARD_X - 0.1 - 0.125;
const SLICE = 18;
const BEHIND = 30;
const AHEAD = 230;
import { type Theme, THEMES } from './themes';

function hash(n: number, salt: number): number {
  let x = Math.imul(n ^ (salt * 0x9e3779b1), 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/**
 * Decorative city around the track: neighbouring buildings with antennas, string lights
 * over the running roofs, roof parapets and brand billboards on wall-run sections.
 * Everything is instanced and rebuilt from deterministic hashes each frame, so it costs
 * no allocations and needs no pooling bookkeeping.
 */
export class Scenery {
  readonly buildings: ToonInstanced;
  readonly antennas: ToonInstanced;
  readonly lips: ToonInstanced;
  readonly cornices: ToonInstanced;
  readonly roofTanks: ToonInstanced;
  readonly roofUnits: ToonInstanced;
  readonly poles: ToonInstanced;
  readonly bulbs: THREE.InstancedMesh;
  readonly street: THREE.Mesh;
  private billboards: THREE.Group[] = [];
  private boardMats: THREE.MeshToonMaterial[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  readonly buildingMat = buildingMaterial();
  private theme: Theme = THEMES.dusk as Theme;
  private lipMat = toonMaterial(0x9a7a8c);
  private corniceMat = toonMaterial(0x8a6878);

  constructor(scene: THREE.Scene) {
    const box = new THREE.BoxGeometry(1, 1, 1);
    this.buildings = new ToonInstanced(scene, box, this.buildingMat, 64, 0.006);
    this.antennas = new ToonInstanced(scene, box, toonMaterial(0x2c2440), 64, 0.02);
    this.lips = new ToonInstanced(scene, box, this.lipMat, 96, 0.012);
    this.cornices = new ToonInstanced(scene, box, this.corniceMat, 140, 0.006);
    this.roofTanks = new ToonInstanced(scene, obstacleGeometry('tank'), toonMaterial(0x5a78a8), 48, 0.01);
    this.roofUnits = new ToonInstanced(scene, obstacleGeometry('aircon'), toonMaterial(0xa9b2bd), 64, 0.01);
    this.poles = new ToonInstanced(scene, box, toonMaterial(0x2c2440), 64, null);
    this.bulbs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.11, 0), new THREE.MeshBasicMaterial(), 600);
    this.bulbs.frustumCulled = false;
    this.bulbs.count = 0;
    this.bulbs.setColorAt(0, this.c.set(0xffffff));
    scene.add(this.bulbs);

    this.street = new THREE.Mesh(new THREE.PlaneGeometry(400, 600), new THREE.MeshBasicMaterial({ color: 0x23162f }));
    this.street.rotation.x = -Math.PI / 2;
    this.street.position.y = -34;
    scene.add(this.street);

    // Billboards: a board with a printed brand face, a frame and two struts.
    const boardGeo = new THREE.BoxGeometry(0.25, 1, 1);
    const frameGeo = new THREE.BoxGeometry(0.4, 1, 1);
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      const mat = toonMaterial(0xffffff);
      this.boardMats.push(mat);
      const board = new THREE.Mesh(boardGeo, mat);
      board.name = 'board';
      const frame = new THREE.Mesh(frameGeo, toonMaterial(0x2c2440));
      frame.name = 'frame';
      const outline = new THREE.Mesh(outlineGeometry(frameGeo), outlineMaterial(0.008));
      frame.add(outline);
      g.add(frame, board);
      g.visible = false;
      scene.add(g);
      this.billboards.push(g);
    }
    this.applyBrandTextures();
    // Redraw once the comic font has loaded so the brand names use it.
    if ('fonts' in document) void document.fonts.load('76px "Bangers"').then(() => this.applyBrandTextures());
  }

  setTheme(t: Theme): void {
    this.theme = t;
    const u = this.buildingMat.userData;
    u.uWindow.value.set(t.windows);
    u.uLit.value = t.windowsLit;
    u.uSnow.value = t.roofSnow;
    this.lipMat.color.set(t.parapet);
    this.corniceMat.color.set(t.cornice);
    (this.street.material as THREE.MeshBasicMaterial).color.set(t.street);
  }

  private applyBrandTextures(): void {
    this.boardMats.forEach((m, i) => {
      m.map?.dispose();
      const t = billboardTexture(i * 2 + (i % BRANDS.length));
      t.wrapS = THREE.RepeatWrapping;
      m.map = t;
      m.needsUpdate = true;
    });
  }

  update(track: Track, origin: number, quality: 'low' | 'high'): void {
    this.buildingMat.userData.uOrigin.value = origin;
    const { m, q, v, s, c } = this;
    q.identity();

    // Neighbouring buildings, two rows on each side.
    let b = 0;
    let a = 0;
    let co = 0;
    let rt = 0;
    let ru = 0;
    const first = Math.floor((origin - BEHIND) / SLICE);
    const last = Math.floor((origin + AHEAD) / SLICE);
    const rows = quality === 'high' ? 2 : 1;
    for (let k = first; k <= last; k++) {
      for (let side = -1; side <= 1; side += 2) {
        for (let row = 0; row < rows; row++) {
          const salt = side * 7 + row * 13;
          if (hash(k, salt + 1) < 0.12) continue;
          const w = 5 + hash(k, salt + 2) * 9;
          const d = SLICE - 1 - hash(k, salt + 3) * 5;
          const h = row === 0 ? -14 + hash(k, salt + 4) * 22 : 4 + hash(k, salt + 4) * 30;
          const gap = 3 + hash(k, salt + 5) * 5 + row * 14;
          const x = side * (ROOF_WIDTH / 2 + gap + w / 2);
          const zc = k * SLICE + SLICE / 2;
          const bottom = -36;
          v.set(x, (h + bottom) / 2, -(zc - origin));
          s.set(w, h - bottom, d);
          this.buildings.setMatrixAt(b, m.compose(v, q, s));
          const pal = this.theme.buildings;
          this.buildings.setColorAt(b++, c.set(pal[Math.floor(hash(k, salt + 6) * pal.length)] as number));
          // Cornice: a slightly wider cap breaks up the plain box silhouette.
          if (co < 138) {
            v.set(x, h + 0.25, -(zc - origin));
            s.set(w + 0.7, 0.5, d + 0.7);
            this.cornices.setMatrixAt(co++, m.compose(v, q, s));
            if (hash(k, salt + 11) < 0.5) {
              v.set(x, h * 0.55 + bottom * 0.45, -(zc - origin));
              s.set(w + 0.4, 0.35, d + 0.4);
              this.cornices.setMatrixAt(co++, m.compose(v, q, s));
            }
          }
          // Rooftop clutter.
          if (row === 0 && hash(k, salt + 12) < 0.55 && rt < 48) {
            v.set(x + (hash(k, salt + 13) - 0.5) * w * 0.5, h + 1.9, -(zc - origin) + (hash(k, salt + 14) - 0.5) * d * 0.4);
            s.set(2.2, 3.4, 2.2);
            this.roofTanks.setMatrixAt(rt++, m.compose(v, q, s));
          }
          if (hash(k, salt + 15) < 0.7 && ru < 63) {
            v.set(x - (hash(k, salt + 16) - 0.5) * w * 0.6, h + 0.85, -(zc - origin) - (hash(k, salt + 17) - 0.3) * d * 0.4);
            s.set(1.8, 1.2, 1.5);
            this.roofUnits.setMatrixAt(ru++, m.compose(v, q, s));
          }
          if (hash(k, salt + 7) < 0.45 && a < 62) {
            const ah = 2 + hash(k, salt + 8) * 6;
            v.set(x + (hash(k, salt + 9) - 0.5) * w * 0.6, h + ah / 2, -(zc - origin));
            s.set(0.18, ah, 0.18);
            this.antennas.setMatrixAt(a++, m.compose(v, q, s));
            v.y = h + ah * 0.75;
            s.set(1.2, 0.12, 0.12);
            this.antennas.setMatrixAt(a++, m.compose(v, q, s));
          }
        }
      }
    }
    this.buildings.commit(b);
    this.antennas.commit(a);
    this.cornices.commit(co);
    this.roofTanks.commit(rt);
    this.roofUnits.commit(ru);

    // Parapets along running roofs, string lights over some of them.
    let l = 0;
    let p = 0;
    let n = 0;
    const edge = ROOF_WIDTH / 2 - 0.15;
    for (const g of track.ground) {
      if (!g.active || g.h0 !== g.h1) continue;
      const len = g.z1 - g.z0;
      if (len < 1) continue;
      for (let sd = -1; sd <= 1; sd += 2) {
        if (l >= 95) break;
        v.set(sd * edge, g.h0 + 0.2, -((g.z0 + g.z1) / 2 - origin));
        s.set(0.3, 0.4, len);
        this.lips.setMatrixAt(l++, m.compose(v, q, s));
      }
      if (len < 20 || quality === 'low') continue;
      const seed = Math.floor(g.z0 * 10);
      if (hash(seed, 3) < 0.35) continue;
      // Poles every 14m within view, both edges, bulbs strung between them.
      const startZ = g.z0 + 3;
      const stepZ = 14;
      const iFirst = Math.max(0, Math.ceil((origin - BEHIND - startZ) / stepZ));
      for (let i = iFirst; ; i++) {
        const z0 = startZ + i * stepZ;
        const z1 = z0 + stepZ;
        if (z1 > g.z1 - 2 || z0 > origin + AHEAD) break;
        for (let sd = -1; sd <= 1; sd += 2) {
          if (p >= 62 || n >= 590) break;
          const top = g.h0 + 3.1;
          v.set(sd * edge, g.h0 + 1.55, -(z0 - origin));
          s.set(0.12, 3.1, 0.12);
          this.poles.setMatrixAt(p++, m.compose(v, q, s));
          for (let j = 1; j < 9; j++) {
            const t = j / 9;
            v.set(sd * edge, top - 0.9 * 4 * t * (1 - t), -(z0 + stepZ * t - origin));
            s.set(1, 1, 1);
            this.bulbs.setMatrixAt(n, m.compose(v, q, s));
            const bulbs = this.theme.bulbs;
            this.bulbs.setColorAt(n++, c.set(bulbs[(j + i) % bulbs.length] as number));
          }
        }
      }
    }
    this.lips.commit(l);
    this.poles.commit(p);
    this.bulbs.count = n;
    this.bulbs.instanceMatrix.needsUpdate = true;
    if (this.bulbs.instanceColor) this.bulbs.instanceColor.needsUpdate = true;

    // Billboards on wall-run sections.
    let bb = 0;
    for (const w of track.walls) {
      if (!w.active || bb >= this.billboards.length) continue;
      const g = this.billboards[bb++] as THREE.Group;
      const sd = w.side === 0 ? -1 : 1;
      const len = w.z1 - w.z0 + 4;
      g.visible = true;
      g.position.set(sd * BILLBOARD_X, w.h + 2.2, -((w.z0 + w.z1) / 2 - origin));
      const board = g.getObjectByName('board') as THREE.Mesh;
      board.scale.set(1, 4.2, len);
      board.position.x = -sd * 0.1;
      board.rotation.y = sd > 0 ? Math.PI : 0;
      const frame = g.getObjectByName('frame') as THREE.Mesh;
      frame.scale.set(1, 4.6, len + 0.6);
      frame.position.x = sd * 0.15;
      // Board faces the track: map the +x/-x face. Box UVs per face are fine for a long panel.
      const mat = board.material as THREE.MeshToonMaterial;
      if (mat.map) mat.map.repeat.set(Math.max(1, Math.round(len / 12)), 1);
    }
    for (let i = bb; i < this.billboards.length; i++) (this.billboards[i] as THREE.Group).visible = false;
  }

  setOutlines(on: boolean): void {
    this.buildings.setOutlineVisible(on);
    this.antennas.setOutlineVisible(on);
    this.lips.setOutlineVisible(on);
    this.cornices.setOutlineVisible(on);
  }
}
