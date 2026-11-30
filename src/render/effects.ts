import * as THREE from 'three';

const MAX = 160;

interface Particle {
  life: number;
  max: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  color: THREE.Color;
}

/** Pooled particle bursts (parcel sparks, shield shards, landing dust, impact). */
export class Effects {
  private mesh: THREE.InstancedMesh;
  private parts: Particle[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private e = new THREE.Euler();

  constructor(scene: THREE.Scene) {
    this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial(), MAX);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.setColorAt(0, new THREE.Color());
    scene.add(this.mesh);
    for (let i = 0; i < MAX; i++) {
      this.parts.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, color: new THREE.Color() });
    }
  }

  burst(x: number, y: number, z: number, n: number, color: number, speed: number, size: number, life = 0.5): void {
    for (const p of this.parts) {
      if (n <= 0) break;
      if (p.life > 0) continue;
      n--;
      const a = Math.random() * Math.PI * 2;
      const u = Math.random() * 2 - 1;
      const r = Math.sqrt(1 - u * u);
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(a) * r * speed;
      p.vy = Math.abs(u) * speed + speed * 0.3;
      p.vz = Math.sin(a) * r * speed;
      p.size = size * (0.6 + Math.random() * 0.6);
      p.life = p.max = life * (0.7 + Math.random() * 0.6);
      p.color.set(color);
    }
  }

  clear(): void {
    for (const p of this.parts) p.life = 0;
  }

  update(dt: number, origin: number): void {
    let n = 0;
    for (const p of this.parts) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= 14 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const k = p.life / p.max;
      this.v.set(p.x, p.y, -(p.z - origin));
      this.e.set(k * 6, k * 4, 0);
      this.q.setFromEuler(this.e);
      const sz = p.size * k;
      this.s.set(sz, sz, sz);
      this.mesh.setMatrixAt(n, this.m.compose(this.v, this.q, this.s));
      this.mesh.setColorAt(n++, p.color);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
