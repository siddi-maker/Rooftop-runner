/**
 * City themes ("environments") unlocked through daily deliveries. Pure data (no Three.js)
 * so the UI can draw previews from the same colours.
 */
export type Weather = 'none' | 'snow' | 'rain';

export interface Theme {
  id: string;
  sky: { top: number; mid: number; low: number; horizon: number };
  fog: number;
  fogNear: number;
  fogFar: number;
  sun: { color: number; halo: number; size: number; x: number; y: number };
  /** Far and near skyline silhouettes, and their window colour. */
  skyline: [number, number];
  skylineWindows: string;
  skylineWindowChance: number;
  buildings: readonly number[];
  roof: number;
  ramp: number;
  parapet: number;
  cornice: number;
  street: number;
  /** Lit window colour and how many windows are lit (0..1). */
  windows: number;
  windowsLit: number;
  /** Blend of roof tops toward white (snow). */
  roofSnow: number;
  bulbs: readonly number[];
  hemi: { sky: number; ground: number; intensity: number };
  key: { color: number; intensity: number };
  rim: { color: number; intensity: number };
  /** Halftone shadow-dot tint. */
  ink: number;
  weather: Weather;
}

export const THEMES: Record<string, Theme> = {
  dusk: {
    id: 'dusk',
    sky: { top: 0x2a1b5d, mid: 0xb3417a, low: 0xff8a3d, horizon: 0xffb36b },
    fog: 0xd9708a,
    fogNear: 70,
    fogFar: 230,
    sun: { color: 0xffe2a0, halo: 0xffc98a, size: 34, x: -60, y: 28 },
    skyline: [0x6b2f6e, 0x3d1d4f],
    skylineWindows: '#ffcf7a',
    skylineWindowChance: 0.45,
    buildings: [0x5b4466, 0x6e4a5e, 0x4a3a5e, 0x7a5168, 0x3f4a6b, 0x6a5a7a],
    roof: 0x5b4466,
    ramp: 0xa0788a,
    parapet: 0x9a7a8c,
    cornice: 0x8a6878,
    street: 0x23162f,
    windows: 0xffc76b,
    windowsLit: 0.38,
    roofSnow: 0,
    bulbs: [0xffd27a, 0xff8fb1, 0x8fe9ff, 0xfff1c2, 0xffb36b],
    hemi: { sky: 0xffd9b0, ground: 0x4a2a6a, intensity: 1.2 },
    key: { color: 0xffc48a, intensity: 2.2 },
    rim: { color: 0xff7ac8, intensity: 0.8 },
    ink: 0x6b528c,
    weather: 'none',
  },
  sunrise: {
    id: 'sunrise',
    sky: { top: 0x5d8fd6, mid: 0xb9b6e6, low: 0xffc2b0, horizon: 0xffe9b0 },
    fog: 0xf0c9c4,
    fogNear: 80,
    fogFar: 250,
    sun: { color: 0xfff4c8, halo: 0xffe0a0, size: 40, x: 50, y: 18 },
    skyline: [0xa58fb8, 0x7d6d9e],
    skylineWindows: '#fff4d6',
    skylineWindowChance: 0.12,
    buildings: [0x9a86b0, 0xb08fa8, 0x8495bf, 0xc09a9a, 0x8aa6b8, 0xa79bc4],
    roof: 0x8e7a9e,
    ramp: 0xc7a2a8,
    parapet: 0xd7b8b8,
    cornice: 0xc8a8b8,
    street: 0x6e5a7e,
    windows: 0xfff1c8,
    windowsLit: 0.1,
    roofSnow: 0,
    bulbs: [0xfff1c2, 0xffd6e0],
    hemi: { sky: 0xfff0d8, ground: 0x7a6aa0, intensity: 1.5 },
    key: { color: 0xffe2b0, intensity: 2.4 },
    rim: { color: 0xffb0c8, intensity: 0.6 },
    ink: 0x8a7aa8,
    weather: 'none',
  },
  neon: {
    id: 'neon',
    sky: { top: 0x05051a, mid: 0x170c40, low: 0x3a0f66, horizon: 0xff2fa8 },
    fog: 0x2a0f4a,
    fogNear: 50,
    fogFar: 200,
    sun: { color: 0xe8f4ff, halo: 0x7cc8ff, size: 16, x: 70, y: 70 },
    skyline: [0x241052, 0x120a2e],
    skylineWindows: '#3ee0ff',
    skylineWindowChance: 0.7,
    buildings: [0x1d1b3a, 0x2a1840, 0x15233f, 0x2b1d4f, 0x1a2a40, 0x301a3a],
    roof: 0x2b2148,
    ramp: 0x5a2a7a,
    parapet: 0xff4fd8,
    cornice: 0x3ee0ff,
    street: 0x0a0618,
    windows: 0x5ef0ff,
    windowsLit: 0.6,
    roofSnow: 0,
    bulbs: [0xff4fd8, 0x3ee0ff, 0x7cff5b, 0xffd23f],
    hemi: { sky: 0x8a7cff, ground: 0x1a0a30, intensity: 1.0 },
    key: { color: 0xff8ad8, intensity: 1.8 },
    rim: { color: 0x3ee0ff, intensity: 1.4 },
    ink: 0x2a1a5a,
    weather: 'none',
  },
  winter: {
    id: 'winter',
    sky: { top: 0x7f9cc9, mid: 0xb5c6e2, low: 0xdfe6f2, horizon: 0xf6f2ea },
    fog: 0xdde4ee,
    fogNear: 45,
    fogFar: 190,
    sun: { color: 0xfffbe8, halo: 0xffffff, size: 24, x: -40, y: 40 },
    skyline: [0x9aa6c4, 0x7685a8],
    skylineWindows: '#ffe4a0',
    skylineWindowChance: 0.3,
    buildings: [0x7a7f9e, 0x8c7f96, 0x6f8aa0, 0x9a8a8a, 0x7f8fae],
    roof: 0x7a8098,
    ramp: 0xb9c2d8,
    parapet: 0xeef2f8,
    cornice: 0xeef2f8,
    street: 0x5a6078,
    windows: 0xffd88a,
    windowsLit: 0.3,
    roofSnow: 0.85,
    bulbs: [0xffe0a0, 0xff6b6b, 0x7cff9b],
    hemi: { sky: 0xf0f4ff, ground: 0x7a84a8, intensity: 1.5 },
    key: { color: 0xfff2e0, intensity: 2.0 },
    rim: { color: 0xa8c8ff, intensity: 0.8 },
    ink: 0x7f8aa8,
    weather: 'snow',
  },
  noir: {
    id: 'noir',
    sky: { top: 0x0e0e12, mid: 0x2a2a30, low: 0x5a5a62, horizon: 0xa8a8b0 },
    fog: 0x4a4a52,
    fogNear: 40,
    fogFar: 180,
    sun: { color: 0xd8302a, halo: 0xff5a4a, size: 30, x: -50, y: 24 },
    skyline: [0x3a3a42, 0x1e1e24],
    skylineWindows: '#ffe08a',
    skylineWindowChance: 0.2,
    buildings: [0x3a3a40, 0x4a4a52, 0x2e2e34, 0x55555c, 0x404048],
    roof: 0x3e3e46,
    ramp: 0x6a6a74,
    parapet: 0x8a8a94,
    cornice: 0x707078,
    street: 0x141418,
    windows: 0xffd870,
    windowsLit: 0.18,
    roofSnow: 0,
    bulbs: [0xffe08a, 0xd8302a],
    hemi: { sky: 0xd8d8e0, ground: 0x202028, intensity: 1.1 },
    key: { color: 0xffffff, intensity: 2.1 },
    rim: { color: 0xd8302a, intensity: 1.0 },
    ink: 0x202028,
    weather: 'rain',
  },
};

export function themeById(id: string): Theme {
  return THEMES[id] ?? (THEMES.dusk as Theme);
}
