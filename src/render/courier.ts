import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { addOutline, toonMaterial } from './toon';

/** Colour scheme for a courier. Characters are cosmetic only. */
export interface CourierLook {
  jacket: number;
  pants: number;
  skin: number;
  cap: number;
  bag: number;
  shoes: number;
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
  /** Real seconds since the last pose. */
  dt: number;
  /** Run cycle phase in radians. */
  phase: number;
  /** Run speed in m/s (drives stride length and lean). */
  speed: number;
  /** Vertical velocity (m/s) for jump stretch / fall reach. */
  vy: number;
  running: boolean;
  sliding: boolean;
  airborne: boolean;
  wallrun: boolean;
  /** -1 left wall, 1 right wall. */
  wallSide: number;
  drone: boolean;
  /** 0..1 death tumble. */
  dead: number;
}

const OUTLINE = 0.007;

/** Every animated joint angle, so poses can be blended smoothly. */
interface Joints {
  hipsY: number;
  hipsX: number;
  hipsYaw: number;
  spineX: number;
  spineYaw: number;
  spineRoll: number;
  headX: number;
  armLX: number;
  armLZ: number;
  armRX: number;
  armRZ: number;
  elbowL: number;
  elbowR: number;
  legLX: number;
  legRX: number;
  legLZ: number;
  legRZ: number;
  kneeL: number;
  kneeR: number;
  footL: number;
  footR: number;
}

function zeroJoints(): Joints {
  return {
    hipsY: 0, hipsX: 0, hipsYaw: 0, spineX: 0, spineYaw: 0, spineRoll: 0, headX: 0,
    armLX: 0, armLZ: 0, armRX: 0, armRZ: 0, elbowL: 0, elbowR: 0,
    legLX: 0, legRX: 0, legLZ: 0, legRZ: 0, kneeL: 0, kneeR: 0, footL: 0, footR: 0,
  };
}

/** Capsule along -y from the joint, so rotating the joint swings the limb. */
function limb(radius: number, length: number, color: number, radiusEnd = radius): THREE.Mesh {
  const g = new THREE.CapsuleGeometry((radius + radiusEnd) / 2, length, 4, 10);
  // Taper slightly towards the far end.
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = THREE.MathUtils.clamp(0.5 - y / (length + radius * 2), 0, 1);
    const k = THREE.MathUtils.lerp(radius, radiusEnd, t) / ((radius + radiusEnd) / 2);
    pos.setX(i, pos.getX(i) * k);
    pos.setZ(i, pos.getZ(i) * k);
  }
  g.computeVertexNormals();
  g.translate(0, -length / 2, 0);
  return part(g, color);
}

function part(geo: THREE.BufferGeometry, color: number, outline = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, toonMaterial(color));
  if (outline) addOutline(m, OUTLINE);
  return m;
}

function damp(cur: number, target: number, rate: number, dt: number): number {
  return cur + (target - cur) * (1 - Math.exp(-rate * dt));
}

/**
 * Procedural low-poly courier: rounded capsule limbs with elbows and knees, a tapered
 * torso, a delivery bag with a little secondary bounce, and smoothly blended poses with
 * squash-and-stretch. The root sits at the feet, facing -z.
 */
export class Courier {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private hips = new THREE.Group();
  private spine = new THREE.Group();
  private head = new THREE.Group();
  private bag: THREE.Mesh;
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private elbowL = new THREE.Group();
  private elbowR = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private kneeL = new THREE.Group();
  private kneeR = new THREE.Group();
  private footL = new THREE.Group();
  private footR = new THREE.Group();
  private materials: THREE.Material[] = [];
  private cur = zeroJoints();
  private tgt = zeroJoints();
  private squash = 0;
  private squashV = 0;
  private bagSwing = 0;
  private bagV = 0;
  private wasAirborne = false;
  private idleT = 0;
  private tumble = 0;

  constructor(look: CourierLook = DEFAULT_LOOK) {
    this.root.add(this.body);
    this.body.add(this.hips);
    this.hips.position.y = 0.95;

    // Pelvis + spine/torso.
    const pelvis = part(new THREE.SphereGeometry(0.2, 12, 8), look.pants);
    pelvis.scale.set(1.25, 0.8, 0.95);
    this.hips.add(pelvis);
    this.hips.add(this.spine);
    this.spine.position.y = 0.06;
    const torsoGeo = new THREE.CapsuleGeometry(0.2, 0.28, 4, 12);
    torsoGeo.translate(0, 0.27, 0);
    // Broader shoulders than waist.
    const tp = torsoGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < tp.count; i++) {
      const k = 1 + THREE.MathUtils.clamp((tp.getY(i) - 0.1) / 0.4, 0, 1) * 0.35;
      tp.setX(i, tp.getX(i) * k * 1.15);
      tp.setZ(i, tp.getZ(i) * 0.85);
    }
    torsoGeo.computeVertexNormals();
    this.spine.add(part(torsoGeo, look.jacket));
    // Collar and zip stripe for a bit of detail.
    const collar = part(new THREE.TorusGeometry(0.13, 0.04, 6, 14), look.jacket);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.56;
    this.spine.add(collar);

    // The bag hangs from the shoulders with its top kept below the shoulder line, so its
    // corners never poke up beside the head when seen from the front. (The geometry is
    // offset *before* the mesh is made so its outline hull lines up with it.)
    const bagGeo = new RoundedBoxGeometry(0.42, 0.4, 0.24, 3, 0.07);
    bagGeo.translate(0, -0.2, 0);
    this.bag = part(bagGeo, look.bag);
    this.bag.position.set(0, 0.45, 0.24);
    this.spine.add(this.bag);
    // Two shoulder straps: loops over each shoulder from the chest to the bag.
    for (const side of [-1, 1]) {
      const strap = part(new THREE.TorusGeometry(0.21, 0.026, 6, 24), look.bag, false);
      strap.rotation.y = Math.PI / 2;
      strap.scale.set(1, 1.3, 1);
      strap.position.set(side * 0.15, 0.36, 0.05);
      this.spine.add(strap);
    }
    // Chest clip joining the straps.
    const clip = part(new THREE.BoxGeometry(0.3, 0.04, 0.03), look.bag, false);
    clip.position.set(0, 0.34, -0.165);
    this.spine.add(clip);

    // Head.
    this.head.position.y = 0.6;
    const neck = part(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 8), look.skin, false);
    neck.position.y = 0.03;
    this.head.add(neck);
    const skull = part(new THREE.SphereGeometry(0.2, 16, 12), look.skin);
    skull.scale.set(1, 1.08, 1);
    skull.position.y = 0.22;
    this.head.add(skull);
    const nose = part(new THREE.SphereGeometry(0.04, 8, 6), look.skin, false);
    nose.position.set(0, 0.2, -0.2);
    this.head.add(nose);
    this.addHat(look);
    this.spine.add(this.head);

    // Arms: shoulder → upper arm → elbow → forearm → hand.
    for (const [arm, elbow, side] of [
      [this.armL, this.elbowL, -1],
      [this.armR, this.elbowR, 1],
    ] as const) {
      // Shoulder joints sit just under the shoulder line so the tops of the upper arms
      // blend into the torso instead of poking up beside the neck.
      arm.position.set(side * 0.29, 0.4, 0);
      arm.add(limb(0.075, 0.2, look.jacket, 0.065));
      elbow.position.y = -0.3;
      elbow.add(limb(0.06, 0.18, look.jacket, 0.055));
      const hand = part(new THREE.SphereGeometry(0.07, 10, 8), look.skin);
      hand.position.y = -0.3;
      elbow.add(hand);
      arm.add(elbow);
      this.spine.add(arm);
    }

    // Legs: hip → thigh → knee → shin → ankle → shoe.
    for (const [leg, knee, foot, side] of [
      [this.legL, this.kneeL, this.footL, -1],
      [this.legR, this.kneeR, this.footR, 1],
    ] as const) {
      leg.position.set(side * 0.12, -0.04, 0);
      leg.add(limb(0.1, 0.26, look.pants, 0.085));
      knee.position.y = -0.43;
      knee.add(limb(0.08, 0.27, look.pants, 0.065));
      foot.position.y = -0.43;
      const shoe = part(new RoundedBoxGeometry(0.17, 0.12, 0.32, 3, 0.05), look.shoes);
      shoe.position.set(0, -0.02, -0.07);
      const sole = part(new RoundedBoxGeometry(0.18, 0.04, 0.33, 2, 0.015), 0x2c2440, false);
      sole.position.set(0, -0.08, -0.07);
      foot.add(shoe, sole);
      knee.add(foot);
      leg.add(knee);
      this.hips.add(leg);
    }

    this.root.traverse((o) => {
      // Outline materials are shared and cached, so only the toon materials are owned here.
      if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshToonMaterial) this.materials.push(o.material);
    });
  }

  /**
   * Headwear is built from closed shapes (flattened spheres, full cylinders): an open
   * shell would let the black outline hull show through its open side as a dark blob.
   */
  private addHat(look: CourierLook): void {
    const h = this.head;
    const blob = (r: number, color: number, sx: number, sy: number, sz: number, y: number, z = 0): THREE.Mesh => {
      const m = part(new THREE.SphereGeometry(r, 16, 12), color);
      m.scale.set(sx, sy, sz);
      m.position.set(0, y, z);
      return m;
    };
    switch (look.hat) {
      case 'cap': {
        const crown = blob(0.215, look.cap, 1.02, 0.62, 1.02, 0.32);
        const brimGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.035, 16);
        const brim = part(brimGeo, look.cap);
        brim.scale.set(1, 1, 1.25);
        brim.position.set(0, 0.3, -0.15);
        h.add(crown, brim);
        break;
      }
      case 'beanie': {
        const b = blob(0.22, look.cap, 1.03, 0.82, 1.03, 0.32);
        const pom = part(new THREE.IcosahedronGeometry(0.07, 1), look.cap);
        pom.position.y = 0.52;
        h.add(b, pom);
        break;
      }
      case 'helmet': {
        const shell = blob(0.245, look.cap, 1, 0.78, 1.05, 0.3);
        const stripe = part(new THREE.TorusGeometry(0.2, 0.025, 5, 20, Math.PI), 0xffffff, false);
        stripe.rotation.y = Math.PI / 2;
        stripe.position.y = 0.33;
        h.add(shell, stripe);
        break;
      }
      case 'headphones': {
        const hair = blob(0.212, 0x2c1b10, 1.02, 0.62, 1.04, 0.31, 0.01);
        const band = part(new THREE.TorusGeometry(0.22, 0.03, 6, 16, Math.PI), look.cap, false);
        band.position.y = 0.24;
        const cupGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.07, 12);
        cupGeo.rotateZ(Math.PI / 2);
        const l = part(cupGeo, look.cap);
        l.position.set(-0.21, 0.22, 0);
        const r = part(cupGeo, look.cap);
        r.position.set(0.21, 0.22, 0);
        h.add(hair, band, l, r);
        break;
      }
      case 'hood': {
        // A closed hood sitting slightly behind the head so the face pokes out the front.
        const hood = blob(0.25, look.cap, 1.02, 1.02, 1.02, 0.24, 0.1);
        h.add(hood);
        break;
      }
    }
  }

  /** Computes target joint angles for the current state, then eases toward them. */
  pose(p: CourierPose): void {
    const t = this.tgt;
    const dt = Math.min(0.1, Math.max(0.0001, p.dt));
    Object.assign(t, ZERO);
    const s = Math.sin(p.phase);
    const c = Math.cos(p.phase);
    let rate = 18;

    // Landing: compress (spring), then settle.
    if (this.wasAirborne && !p.airborne && !p.wallrun && !p.drone) this.squashV -= 3.2;
    this.wasAirborne = p.airborne;

    if (p.dead > 0) {
      const d = p.dead;
      t.hipsX = d * 1.3;
      t.hipsY = -d * 0.45;
      t.spineX = d * 0.3;
      t.headX = -0.5 * d;
      t.armLX = -2.2 * d;
      t.armRX = -2.6 * d;
      t.armLZ = -0.9 * d;
      t.armRZ = 0.9 * d;
      t.legLX = 0.5;
      t.legRX = -0.2;
      t.kneeL = -0.8;
      t.kneeR = -0.3;
      rate = 10;
    } else if (p.drone) {
      // Hanging from the drone: arms overhead, legs dangling and swaying.
      t.armLX = 3.0;
      t.armRX = 3.0;
      t.armLZ = 0.15;
      t.armRZ = -0.15;
      t.elbowL = 0.3;
      t.elbowR = 0.3;
      t.legLX = 0.25 + s * 0.2;
      t.legRX = -0.05 - s * 0.2;
      t.kneeL = -0.6;
      t.kneeR = -0.3;
      t.footL = 0.4;
      t.footR = 0.4;
      t.spineX = 0.1;
      rate = 8;
    } else if (p.sliding) {
      // Baseball slide: hips rock back so the torso lies back and the legs shoot forward
      // (positive hip pitch = lean back), lead leg straight, trailing leg tucked under.
      t.hipsY = -0.62;
      t.hipsX = 1.15;
      t.spineX = -0.3;
      t.headX = -0.55;
      t.legLX = 0.3;
      t.kneeL = -0.05;
      t.footL = -0.25;
      t.legRX = -0.35;
      t.kneeR = -1.7;
      t.footR = 0.3;
      t.armLX = -0.7;
      t.armLZ = -0.55;
      t.elbowL = 0.3;
      t.armRX = 1.1;
      t.armRZ = 0.5;
      t.elbowR = 0.9;
      rate = 22;
    } else if (p.airborne && !p.wallrun) {
      // Leap: rising = stretched reach, falling = legs reaching for the roof.
      const rising = THREE.MathUtils.clamp(p.vy / 10, -1, 1);
      t.hipsX = -0.15;
      t.spineX = 0.08 * rising;
      t.legLX = 1.1 + rising * 0.3;
      t.kneeL = -1.5 - rising * 0.2;
      t.legRX = -0.35 + (1 - rising) * 0.25;
      t.kneeR = -0.9 + rising * 0.4;
      t.footL = 0.3;
      t.footR = 0.5;
      t.armLX = 2.4 * (0.4 + 0.6 * Math.max(0, rising));
      t.armRX = -0.9;
      t.armLZ = -0.25;
      t.armRZ = 0.45;
      t.elbowL = 0.5;
      t.elbowR = 1.0;
      rate = 14;
    } else if (p.running || p.wallrun) {
      // Run cycle with counter-rotating shoulders and hips, knee lift on the swing leg.
      const stride = THREE.MathUtils.clamp(0.75 + p.speed * 0.015, 0.75, 1.15);
      t.hipsY = -0.04 + Math.abs(c) * 0.07;
      // Negative pitch leans forward; lean more as speed builds.
      t.hipsX = -(0.12 + p.speed * 0.007);
      t.hipsYaw = -s * 0.18;
      t.spineYaw = s * 0.3;
      t.spineX = -0.06;
      t.headX = 0.22;
      t.legLX = s * stride;
      t.legRX = -s * stride;
      t.kneeL = -(0.25 + Math.max(0, Math.sin(p.phase + 1.2)) * 1.6);
      t.kneeR = -(0.25 + Math.max(0, Math.sin(p.phase + 1.2 + Math.PI)) * 1.6);
      t.footL = Math.max(0, -s) * 0.4;
      t.footR = Math.max(0, s) * 0.4;
      t.armLX = -s * 1.0;
      t.armRX = s * 1.0;
      t.armLZ = -0.12;
      t.armRZ = 0.12;
      t.elbowL = 1.35 + Math.max(0, -s) * 0.3;
      t.elbowR = 1.35 + Math.max(0, s) * 0.3;
      if (p.wallrun) {
        // Running along the billboard face: the whole body is turned sideways by the
        // renderer, so just push a longer, punchier stride with arms pumping wide.
        t.legLX = s * 1.15;
        t.legRX = -s * 1.15;
        t.hipsX = -0.2;
        t.armLZ = -0.35;
        t.armRZ = 0.35;
        t.headX = 0.05;
      }
      rate = 30;
    } else {
      // Idle: breathing, weight shift, relaxed arms.
      this.idleT += dt;
      const b = Math.sin(this.idleT * 2.2);
      t.hipsY = b * 0.012;
      t.spineX = 0.02 + b * 0.02;
      t.hipsYaw = Math.sin(this.idleT * 0.7) * 0.06;
      t.headX = Math.sin(this.idleT * 0.9) * 0.05;
      t.armLZ = -0.18;
      t.armRZ = 0.18;
      t.elbowL = 0.25;
      t.elbowR = 0.25;
      t.legLZ = -0.05;
      t.legRZ = 0.05;
      t.kneeL = -0.08;
      t.kneeR = -0.04;
      rate = 6;
    }

    this.tumble = damp(this.tumble, p.dead * 0.5, 8, dt);

    // Blend every joint toward its target.
    const cur = this.cur;
    for (let i = 0; i < JOINT_KEYS.length; i++) {
      const k = JOINT_KEYS[i] as keyof Joints;
      cur[k] = damp(cur[k], t[k], rate, dt);
    }

    // Squash/stretch spring (stretch while rising fast).
    const stretchTarget = p.airborne && !p.drone ? THREE.MathUtils.clamp(p.vy * 0.008, -0.06, 0.1) : 0;
    this.squashV += (-(this.squash - stretchTarget) * 180 - this.squashV * 16) * dt;
    this.squash += this.squashV * dt;
    const sq = THREE.MathUtils.clamp(this.squash, -0.25, 0.2);

    // Bag lags behind the torso (secondary motion).
    const bagTarget = p.running ? -c * 0.12 : p.airborne ? -p.vy * 0.02 : 0;
    this.bagV += ((bagTarget - this.bagSwing) * 120 - this.bagV * 10) * dt;
    this.bagSwing += this.bagV * dt;

    this.apply(sq);
  }

  private apply(sq: number): void {
    const j = this.cur;
    this.body.scale.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5);
    this.hips.position.y = 0.95 + j.hipsY;
    this.hips.rotation.set(j.hipsX, j.hipsYaw, 0);
    this.spine.rotation.set(j.spineX, j.spineYaw, j.spineRoll);
    this.head.rotation.set(j.headX, -j.spineYaw * 0.6, 0);
    this.armL.rotation.set(j.armLX, 0, j.armLZ);
    this.armR.rotation.set(j.armRX, 0, j.armRZ);
    // Elbows bend forward (positive x brings the hand up in front).
    this.elbowL.rotation.x = j.elbowL;
    this.elbowR.rotation.x = j.elbowR;
    this.legL.rotation.set(j.legLX, 0, j.legLZ);
    this.legR.rotation.set(j.legRX, 0, j.legRZ);
    this.kneeL.rotation.x = j.kneeL;
    this.kneeR.rotation.x = j.kneeR;
    this.footL.rotation.x = j.footL;
    this.footR.rotation.x = j.footR;
    this.bag.rotation.x = this.bagSwing;
    this.body.rotation.x = this.tumble;
  }

  dispose(): void {
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    for (const m of this.materials) m.dispose();
  }
}

const ZERO = zeroJoints();
const JOINT_KEYS = Object.keys(ZERO) as (keyof Joints)[];
