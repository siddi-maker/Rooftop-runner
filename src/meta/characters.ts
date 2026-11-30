import type { CourierLook } from '../render/courier';

/** A playable courier. All couriers are cosmetic: they play identically. */
export interface Character {
  id: string;
  name: string;
  blurb: string;
  price: number;
  look: CourierLook;
}

export const DEFAULT_CHARACTER = 'dash';

export const CHARACTERS: readonly Character[] = [
  {
    id: 'dash',
    name: 'Dash',
    blurb: 'Never late. Rarely on time.',
    price: 0,
    look: { jacket: 0xff7a2f, pants: 0x2b2d5c, skin: 0xe8b48a, cap: 0xffd23f, bag: 0x3ee0ff, shoes: 0xffffff, hat: 'cap' },
  },
  {
    id: 'juno',
    name: 'Juno',
    blurb: 'Runs on cold brew and rooftop wind.',
    price: 1500,
    look: { jacket: 0x2ec4b6, pants: 0x3a2e5c, skin: 0x9c6b4a, cap: 0xff4f7b, bag: 0xffd23f, shoes: 0xff4f7b, hat: 'beanie' },
  },
  {
    id: 'pixel',
    name: 'Pixel',
    blurb: 'Hears the beat before it drops.',
    price: 3000,
    look: { jacket: 0x8b5cf6, pants: 0x1f1b2e, skin: 0xf1c7a3, cap: 0x7cff5b, bag: 0xff7a2f, shoes: 0x7cff5b, hat: 'headphones' },
  },
  {
    id: 'rook',
    name: 'Rook',
    blurb: 'Safety first. Speed a very close second.',
    price: 5000,
    look: { jacket: 0xffd23f, pants: 0x2d3a4a, skin: 0xc68b5e, cap: 0xff3b30, bag: 0x2d3a4a, shoes: 0x111111, hat: 'helmet' },
  },
  {
    id: 'nyx',
    name: 'Nyx',
    blurb: 'Seen only in near misses.',
    price: 8000,
    look: { jacket: 0x22172e, pants: 0x22172e, skin: 0xe2a58a, cap: 0xff4fd8, bag: 0xff4fd8, shoes: 0x3ee0ff, hat: 'hood' },
  },
];

export function characterById(id: string): Character {
  return CHARACTERS.find((c) => c.id === id) ?? (CHARACTERS[0] as Character);
}
