import * as THREE from 'three';
import { addOutline, toonMaterial } from './toon';

/** Colour scheme for a courier. Characters are cosmetic only. */
export interface CourierLook {
  jacket: number;
  pants: number;
  skin: number;
  cap: number;
  bag: number;
  shoes: number;
  /** Optional accessory: 'cap' | 'beanie' | 'helmet' | 'headphones' | 'hood'. */
  hat: 'cap' | 'beanie' | 'helmet' | 'headphones' | 'hood';
}

export const DEFAULT_LOOK: CourierLook = {
  jacket: 0xff7a2f,
  pants: 0x2b2d5c,
  skin: 0xe8b48a,
  cap: 0xffd23f,
  bag: 0x3ee0ff,
  shoes: 0xffffff,
  hat: 'cap',
};

export interface CourierPose {
  /** Run cycle phase in radians. */
  phase: number;
  sliding: boolean;
  airborne: boolean;
  wallrun: boolean;
  drone: boolean;
  /** 0..1 death tumble. */
  dead: number;
}

const OUTLINE = 0.007;

function part(geo: THREE.BufferGeometry, color: number, outline = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, toonMaterial(color));
  if (outline) addOutline(m, OUTLINE);
  return m;
}

/**
 * Procedural low-poly courier with a simple limb rig. The root sits at the feet.
 */
export class Courier {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private hips = new THREE.Group();
  private torso: THREE.Mesh;
  private head: THREE.Group;
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private shinL = new THREE.Group();
  private shinR = new THREE.Group();
  private materials: THREE.MeshToonMaterial[] = [];

  constructor(look: CourierLook = DEFAULT_LOOK) {
    this.root.add(this.body);
    this.body.add(this.hips);
    this.hips.position.y = 0.92;

    // Torso + bag
    this.torso = part(new THREE.BoxGeometry(0.62, 0.66, 0.36), look.jacket);
    this.torso.position.y = 0.36;
    this.hips.add(this.torso);
    const bag = part(new THREE.BoxGeometry(0.5, 0.52, 0.3), look.bag);
    bag.position.set(0, 0.4, 0.3);
    this.hips.add(bag);
    const strap = part(new THREE.BoxGeometry(0.64, 0.08, 0.4), look.bag, false);
    strap.position.set(0, 0.56, 0.02);
    strap.rotation.z = 0.5;
    this.hips.add(strap);

    // Head
    this.head = new THREE.Group();
    this.head.position.y = 0.88;
    const skull = part(new THREE.IcosahedronGeometry(0.24, 1), look.skin);
    this.head.add(skull);
    this.addHat(look);
    this.hips.add(this.head);

    // Arms
    for (const [arm, side] of [
      [this.armL, -1],
      [this.armR, 1],
    ] as const) {
      arm.position.set(side * 0.4, 0.62, 0);
      const upper = part(new THREE.BoxGeometry(0.16, 0.5, 0.16), look.jacket);
      upper.position.y = -0.22;
      const hand = part(new THREE.BoxGeometry(0.14, 0.14, 0.14), look.skin);
      hand.position.y = -0.52;
      arm.add(upper, hand);
      this.hips.add(arm);
    }

    // Legs (thigh + shin + shoe)
    for (const [leg, shin, side] of [
      [this.legL, this.shinL, -1],
      [this.legR, this.shinR, 1],
    ] as const) {
      leg.position.set(side * 0.17, 0, 0);
      const thigh = part(new THREE.BoxGeometry(0.22, 0.46, 0.24), look.pants);
      thigh.position.y = -0.22;
      leg.add(thigh);
      shin.position.y = -0.44;
      const calf = part(new THREE.BoxGeometry(0.19, 0.42, 0.2), look.pants);
      calf.position.y = -0.2;
      const shoe = part(new THREE.BoxGeometry(0.22, 0.12, 0.34), look.shoes);
      shoe.position.set(0, -0.42, -0.06);
      shin.add(calf, shoe);
      leg.add(shin);
      this.hips.add(leg);
    }

    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshToonMaterial) this.materials.push(o.material);
    });
  }

  private addHat(look: CourierLook): void {
    switch (look.hat) {
      case 'cap': {
        const crown = part(new THREE.SphereGeometry(0.26, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), look.cap);
        crown.position.y = 0.04;
        const brim = part(new THREE.BoxGeometry(0.34, 0.04, 0.24), look.cap);
        brim.position.set(0, 0.06, -0.26);
        this.head.add(crown, brim);
        break;
      }
      case 'beanie': {
        const b = part(new THREE.SphereGeometry(0.27, 10, 6, 0, Math.PI * 2, 0, Math.PI / 1.8), look.cap);
        const pom = part(new THREE.IcosahedronGeometry(0.08, 0), look.cap);
        pom.position.y = 0.3;
        this.head.add(b, pom);
        break;
      }
      case 'helmet': {
        const h = part(new THREE.SphereGeometry(0.3, 10, 7, 0, Math.PI * 2, 0, Math.PI / 1.9), look.cap);
        const visor = part(new THREE.BoxGeometry(0.4, 0.12, 0.06), 0x222244);
        visor.position.set(0, 0.02, -0.27);
        this.head.add(h, visor);
        break;
      }
      case 'headphones': {
        const band = part(new THREE.TorusGeometry(0.27, 0.035, 5, 12, Math.PI), look.cap);
        band.position.y = 0.02;
        const l = part(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10), look.cap);
        l.rotation.z = Math.PI / 2;
        l.position.x = -0.27;
        const r = l.clone();
        r.position.x = 0.27;
        this.head.add(band, l, r);
        break;
      }
      case 'hood': {
        const hood = part(new THREE.SphereGeometry(0.3, 10, 7, 0, Math.PI * 2, 0, Math.PI / 1.6), look.cap);
        hood.position.set(0, 0, 0.04);
        hood.rotation.x = -0.35;
        this.head.add(hood);
        break;
      }
    }
  }

  /** Poses the rig. Cheap: only rotations on a handful of groups. */
  pose(p: CourierPose): void {
    const s = Math.sin(p.phase);
    const c = Math.cos(p.phase);
    this.body.rotation.set(0, 0, 0);
    this.body.position.set(0, 0, 0);
    this.hips.rotation.set(0, 0, 0);
    this.head.rotation.set(0, 0, 0);
    if (p.dead > 0) {
      this.body.rotation.x = p.dead * 1.4;
      this.body.position.y = -p.dead * 0.4;
      this.armL.rotation.set(-2.6 * p.dead, 0, -0.4);
      this.armR.rotation.set(-2.6 * p.dead, 0, 0.4);
      this.legL.rotation.x = 0.4;
      this.legR.rotation.x = -0.3;
      return;
    }
    if (p.drone) {
      // Hanging from the drone: arms up, legs dangling.
      this.armL.rotation.set(Math.PI, 0, 0.15);
      this.armR.rotation.set(Math.PI, 0, -0.15);
      this.legL.rotation.x = 0.2 + s * 0.15;
      this.legR.rotation.x = -0.1 - s * 0.15;
      this.shinL.rotation.x = 0.3;
      this.shinR.rotation.x = 0.4;
      return;
    }
    if (p.sliding) {
      this.body.position.y = -0.55;
      this.hips.rotation.x = 0.9;
      this.head.rotation.x = -0.7;
      this.legL.rotation.x = -1.45;
      this.legR.rotation.x = -1.2;
      this.shinL.rotation.x = 0.2;
      this.shinR.rotation.x = 0.6;
      this.armL.rotation.set(0.6, 0, -0.6);
      this.armR.rotation.set(-1.2, 0, 0.3);
      return;
    }
    if (p.airborne && !p.wallrun) {
      // Tucked leap.
      this.hips.rotation.x = -0.15;
      this.legL.rotation.x = -1.1;
      this.shinL.rotation.x = 1.4;
      this.legR.rotation.x = 0.5;
      this.shinR.rotation.x = 0.9;
      this.armL.rotation.set(-2.4, 0, -0.3);
      this.armR.rotation.set(0.9, 0, 0.3);
      return;
    }
    // Run cycle (also used on billboards).
    this.hips.rotation.x = -0.18;
    this.body.position.y = Math.abs(c) * 0.08;
    this.legL.rotation.x = s * 0.95;
    this.legR.rotation.x = -s * 0.95;
    this.shinL.rotation.x = Math.max(0, -s) * 1.4 + 0.2;
    this.shinR.rotation.x = Math.max(0, s) * 1.4 + 0.2;
    this.armL.rotation.set(-s * 1.0, 0, -0.1);
    this.armR.rotation.set(s * 1.0, 0, 0.1);
    this.head.rotation.x = 0.1;
  }

  dispose(): void {
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    for (const m of this.materials) m.dispose();
  }
}
