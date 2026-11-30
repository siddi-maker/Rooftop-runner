import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ObstacleKind } from '../game/obstacles';

/**
 * Obstacle geometries are modelled inside a unit cube centred on the origin, so each
 * instance can be scaled to its exact collision box.
 */
function box(w: number, h: number, d: number, x = 0, y = 0, z = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

function cyl(r: number, h: number, seg: number, x = 0, y = 0, z = 0, axis: 'x' | 'y' | 'z' = 'y'): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, h, seg);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    g.deleteAttribute('uv');
    return g;
  });
  const m = mergeGeometries(clean, false);
  if (!m) throw new Error('merge failed');
  return m;
}

/** Aircon unit: casing, fan housing on top, side grille ribs. */
function aircon(): THREE.BufferGeometry {
  return merge([
    box(1, 0.82, 1, 0, -0.09, 0),
    cyl(0.32, 0.18, 10, -0.18, 0.4, 0),
    cyl(0.22, 0.2, 8, 0.28, 0.4, 0.12),
    box(0.9, 0.06, 0.04, 0, 0.05, -0.51),
    box(0.9, 0.06, 0.04, 0, -0.15, -0.51),
    box(0.9, 0.06, 0.04, 0, -0.35, -0.51),
  ]);
}

/** Low pipe across the lane on two stands. */
function pipe(): THREE.BufferGeometry {
  return merge([cyl(0.5, 1, 10, 0, 0, 0, 'x'), box(0.06, 1, 0.3, -0.42, 0, 0), box(0.06, 1, 0.3, 0.42, 0, 0)]);
}

/** Hanging sign: board in the lower part with chains up to a top bar. */
function sign(): THREE.BufferGeometry {
  return merge([
    box(1, 0.3, 1, 0, -0.35, 0),
    box(0.04, 0.7, 0.3, -0.35, 0.15, 0),
    box(0.04, 0.7, 0.3, 0.35, 0.15, 0),
    box(1.05, 0.04, 0.6, 0, 0.48, 0),
  ]);
}

/** Water tank on legs with a conical lid. */
function tank(): THREE.BufferGeometry {
  const lid = new THREE.ConeGeometry(0.52, 0.18, 12);
  lid.translate(0, 0.41, 0);
  return merge([
    cyl(0.48, 0.6, 12, 0, 0.02, 0),
    lid,
    box(0.08, 0.3, 0.08, -0.3, -0.42, -0.3),
    box(0.08, 0.3, 0.08, 0.3, -0.42, -0.3),
    box(0.08, 0.3, 0.08, -0.3, -0.42, 0.3),
    box(0.08, 0.3, 0.08, 0.3, -0.42, 0.3),
    box(0.9, 0.04, 0.9, 0, -0.28, 0),
  ]);
}

export function obstacleGeometry(kind: ObstacleKind): THREE.BufferGeometry {
  switch (kind) {
    case 'aircon':
      return aircon();
    case 'pipe':
      return pipe();
    case 'sign':
      return sign();
    case 'tank':
      return tank();
  }
}

export const OBSTACLE_COLORS: Record<ObstacleKind, number> = {
  aircon: 0xb9c4cc,
  pipe: 0xe0a43a,
  sign: 0xff4f7b,
  tank: 0x4f86c6,
};

/** Parcel: a little cardboard box with tape. */
export function parcelGeometry(): THREE.BufferGeometry {
  return merge([box(1, 0.8, 0.8), box(1.02, 0.82, 0.16), box(0.16, 0.82, 0.82)]);
}

/** Invented brand names for billboards (all original). */
export const BRANDS: readonly { name: string; tag: string; bg: string; fg: string }[] = [
  { name: 'ZAPPLE FIZZ', tag: 'sparkle in the dark', bg: '#ff4f7b', fg: '#fff6e8' },
  { name: 'NOODLE NOVA', tag: 'slurp at light speed', bg: '#ffd23f', fg: '#140b1f' },
  { name: 'KAZOO FM', tag: '99.7 · all hits, no misses', bg: '#5b2a86', fg: '#ffd23f' },
  { name: 'GLOWBUG CAFÉ', tag: 'open till the stars quit', bg: '#3ee0ff', fg: '#140b1f' },
  { name: 'MOONFRY', tag: 'crispy since tomorrow', bg: '#ff7a2f', fg: '#fff6e8' },
  { name: 'HOPSCOTCH AIR', tag: 'we skip the queue', bg: '#7cff5b', fg: '#140b1f' },
];

/** Draws a billboard face into a canvas texture. */
export function billboardTexture(i: number): THREE.CanvasTexture {
  const b = BRANDS[i % BRANDS.length] as (typeof BRANDS)[number];
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  ctx.fillStyle = b.bg;
  ctx.fillRect(0, 0, 512, 256);
  // Halftone dots in the background.
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  for (let y = 0; y < 256; y += 14) for (let x = (y / 14) % 2 ? 7 : 0; x < 512; x += 14) ctx.fillRect(x, y, 5, 5);
  ctx.strokeStyle = '#140b1f';
  ctx.lineWidth = 16;
  ctx.strokeRect(8, 8, 496, 240);
  ctx.fillStyle = b.fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 76px "Bangers", Impact, sans-serif';
  ctx.lineWidth = 8;
  ctx.strokeText(b.name, 256, 108);
  ctx.fillText(b.name, 256, 108);
  ctx.font = '700 30px "Bangers", Impact, sans-serif';
  ctx.fillText(b.tag, 256, 186);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
