// The fighter's body: bones moved by hand, no recorded animation.
import * as THREE from "three";
import type { Kit } from "./assets";
import type { WeaponId } from "./conf";
import { kitMaterial, type Skin } from "./shade";

const PIVOT: [number, number, number][] = [[0, 0.95, 0], [0, 1.05, 0], [0, 1.52, 0.01], [-0.262, 1.41, 0], [-0.262, 1.13, 0], [0.262, 1.41, 0], [0.262, 1.13, 0], [-0.108, 0.9, 0], [-0.112, 0.49, 0.01], [0.108, 0.9, 0], [0.112, 0.49, 0.01]];
/** Right hand and left hand on the gun, seen from the feet of a fighter who looks along +z; then how much the chest turns. */
const HOLD: Record<WeaponId, { r: [number, number, number]; l: [number, number, number]; turn: number }> = {
  pistol: { r: [-0.05, 1.33, 0.48], l: [0.0, 1.29, 0.47], turn: 0 },
  smg: { r: [-0.12, 1.24, 0.33], l: [-0.1, 1.22, 0.55], turn: -0.45 },
  shotgun: { r: [-0.13, 1.23, 0.26], l: [-0.1, 1.24, 0.6], turn: -0.62 },
  rifle: { r: [-0.13, 1.24, 0.28], l: [-0.1, 1.2, 0.62], turn: -0.6 },
  sniper: { r: [-0.13, 1.25, 0.24], l: [-0.1, 1.24, 0.6], turn: -0.62 },
  launcher: { r: [-0.13, 1.22, 0.28], l: [-0.1, 1.17, 0.6], turn: -0.6 },
};
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m1 = new THREE.Matrix4();
const DOWN = new THREE.Vector3(0, -1, 0), Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
const UP_ARM = 0.28, FORE = 0.3;

export class Body {
  root = new THREE.Group(); skin: Skin; mesh: THREE.SkinnedMesh; ghost: THREE.SkinnedMesh; gun = new THREE.Group();
  private bones: THREE.Bone[]; private guns: Partial<Record<WeaponId, THREE.Mesh>> = {}; private phase = Math.random() * 6; private legs = 0; private lean = new THREE.Vector2();
  kick = 0; private hold = { r: new THREE.Vector3(0, 1.2, 0.3), l: new THREE.Vector3(0, 1.2, 0.4), turn: 0 }; private fall = 0; private fallA = 0; private was = "";
  steps = 0;
  constructor(private kit: Kit, team: THREE.Color) {
    this.skin = kitMaterial(kit, team);
    const g = kit.part.fighter; if (!g.getAttribute("skinIndex")) {
      const m = g.getAttribute("aMat").array as Uint8Array, n = m.length / 4, si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4);
      for (let i = 0; i < n; i++) { si[i * 4] = m[i * 4 + 3]; sw[i * 4] = 255; } g.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4)); g.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4, true));
    }
    this.bones = PIVOT.map((p) => { const b = new THREE.Bone(); b.position.set(...p); return b; });
    this.mesh = new THREE.SkinnedMesh(g, this.skin.mat); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true;
    for (const b of this.bones) this.mesh.add(b); this.mesh.updateMatrixWorld(true); const sk = new THREE.Skeleton(this.bones); this.mesh.bind(sk);
    const M = this.skin.mat; M.stencilWrite = true; M.stencilRef = 1; M.stencilZPass = THREE.ReplaceStencilOp;
    this.ghost = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial({ color: team, transparent: true, opacity: 0.42, depthFunc: THREE.GreaterDepth, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp, fog: false }));
    this.ghost.bind(sk, this.mesh.bindMatrix); this.ghost.frustumCulled = false; this.ghost.visible = false; this.ghost.renderOrder = 1;
    this.root.add(this.mesh, this.ghost, this.gun); this.root.scale.setScalar(1.12);
  }
  setGun(w: WeaponId): void {
    if (this.was === w) return; this.was = w;
    for (const m of Object.values(this.guns)) m.visible = false;
    let m = this.guns[w]; if (!m) { m = this.guns[w] = new THREE.Mesh(this.kit.part[w], this.skin.mat); m.castShadow = true; m.scale.setScalar(1.15); this.gun.add(m); }
    m.visible = true;
  }
  /** Bends an arm so that the hand reaches t. Elbows point down and out. */
  private arm(i: number, sh: THREE.Vector3, t: THREE.Vector3, side: number): void {
    const d = v1.copy(t).sub(sh), L = Math.min(d.length(), (UP_ARM + FORE) * 0.999); d.normalize();
    const c = (UP_ARM * UP_ARM + L * L - FORE * FORE) / (2 * UP_ARM * L), a = Math.acos(Math.max(-1, Math.min(1, c)));
    const pole = v2.set(side * 0.6, -1, -0.15), n = pole.addScaledVector(d, -pole.dot(d)).normalize();
    const el = v3.copy(sh).addScaledVector(d, Math.cos(a) * UP_ARM).addScaledVector(n, Math.sin(a) * UP_ARM);
    const A = this.bones[i], B = this.bones[i + 1]; A.position.copy(sh); A.quaternion.setFromUnitVectors(DOWN, v4.copy(el).sub(sh).normalize());
    B.position.copy(el); B.quaternion.setFromUnitVectors(DOWN, v4.copy(t).sub(el).normalize());
  }
  /** vx, vz in the world; a = where the fighter looks. */
  update(dt: number, x: number, z: number, a: number, vx: number, vz: number, w: WeaponId, alive: boolean, reload: boolean, dash: boolean, hit: [number, number]): void {
    this.setGun(w); const sp = Math.hypot(vx, vz), run = Math.min(1, sp / 4.2);
    this.root.position.set(x, 0, z); this.root.rotation.set(0, a, 0);
    if (alive) this.fall = 0; else { if (!this.fall) this.fallA = Math.atan2(hit[0], hit[1]) - a; this.fall = Math.min(1, this.fall + dt * 2.6); }
    // which way the legs go, seen from the chest
    let dir = sp > 0.3 ? Math.atan2(vx, vz) - a : 0; dir = Math.atan2(Math.sin(dir), Math.cos(dir)); let back = 1; if (Math.abs(dir) > 1.75) { dir -= Math.sign(dir) * Math.PI; back = -1; }
    let dl = dir - this.legs; this.legs += dl * (1 - Math.exp(-dt * 12)); const old = this.phase; this.phase += sp * dt * 2.35 * back;
    if (run > 0.3 && Math.floor(old / Math.PI) !== Math.floor(this.phase / Math.PI)) this.steps++;
    const s = Math.sin(this.phase), bob = Math.abs(Math.cos(this.phase)) * 0.055 * run, crouch = dash ? 0.22 : 0.05 + 0.03 * (1 - run);
    const lx = Math.sin(dir) * run * back, lz = Math.cos(dir) * run * back; this.lean.x += (lx - this.lean.x) * Math.min(1, dt * 10); this.lean.y += (lz - this.lean.y) * Math.min(1, dt * 10);
    const breath = Math.sin(performance.now() * 0.0022 + this.phase) * 0.006, hy = 0.95 - crouch + bob;
    const [hips, chest, head] = this.bones; hips.position.set(0, hy, 0); hips.quaternion.setFromAxisAngle(Y, this.legs * 0.8);
    const h = HOLD[w], k = 1 - Math.exp(-dt * 16); this.hold.turn += (h.turn - this.hold.turn) * k;
    const pitch = 0.1 + this.lean.y * 0.13 + (dash ? 0.45 : 0), roll = -this.lean.x * 0.1;
    chest.position.set(0, hy + 0.1, 0); chest.quaternion.setFromAxisAngle(X, pitch).multiply(q1.setFromAxisAngle(v1.set(0, 0, 1), roll)).multiply(q1.setFromAxisAngle(Y, this.hold.turn + s * 0.05 * run));
    head.position.copy(v1.set(0, 0.47 + breath, 0.01).applyQuaternion(chest.quaternion)).add(chest.position); head.quaternion.setFromAxisAngle(X, 0.06 + (dash ? 0.2 : 0));
    // legs
    for (const [i, sg] of [[7, 1], [9, -1]] as const) {
      const c = Math.sin(this.phase + (sg > 0 ? 0 : Math.PI)), up = Math.max(0, Math.cos(this.phase + (sg > 0 ? 0 : Math.PI)));
      const th = c * 0.72 * run - 0.32 * crouch * 4 * 0.5 - up * 0.35 * run, kn = 0.2 + crouch * 2.2 + up * 1.25 * run + (1 - run) * 0.02;
      const spread = (1 - run) * 0.12 * -sg; q1.copy(hips.quaternion).multiply(q2.setFromAxisAngle(X, th - 0.04)).multiply(q2.setFromAxisAngle(v1.set(0, 0, 1), -spread));
      const T = this.bones[i], S = this.bones[i + 1]; T.position.copy(v1.set(-0.108 * sg, -0.05, 0).applyQuaternion(hips.quaternion)).add(hips.position); T.quaternion.copy(q1);
      S.position.copy(v1.set(0, -0.41, 0.01).applyQuaternion(q1)).add(T.position); S.quaternion.copy(q1).multiply(q2.setFromAxisAngle(X, kn));
    }
    // gun and hands
    this.kick *= Math.exp(-dt * 13); const kb = this.kick, low = reload ? 0.13 : 0, dy = hy - 0.9 + breath, sway = s * 0.018 * run;
    this.hold.r.lerp(v1.set(h.r[0] + sway, h.r[1] + dy - low, h.r[2]), k); this.hold.l.lerp(v1.set(h.l[0] + sway, h.l[1] + dy - low, h.l[2]), k);
    const gp = this.gun.position.copy(this.hold.r); gp.z -= kb * 0.13; gp.y += kb * 0.02; this.gun.rotation.set(-kb * 0.2 + (reload ? 0.35 : 0), 0, reload ? 0.5 : 0);
    const shR = v2.set(-0.262, 0.36, 0).applyQuaternion(chest.quaternion).add(chest.position).clone(), shL = v2.set(0.262, 0.36, 0).applyQuaternion(chest.quaternion).add(chest.position).clone();
    const hR = gp.clone(); hR.y -= 0.05; hR.z -= 0.02; const hL = this.hold.l.clone(); hL.z -= kb * 0.13; if (reload) { const u = (Math.sin(performance.now() * 0.009) + 1) * 0.5; hL.y -= 0.22 * u; hL.z -= 0.2 * u; }
    this.arm(3, shR, hR, -1); this.arm(5, shL, hL, 1);
    if (this.fall) {
      const e = this.fall * this.fall * (3 - 2 * this.fall), ax = v1.set(Math.cos(this.fallA), 0, -Math.sin(this.fallA)); q1.setFromAxisAngle(ax, e * 1.5);
      this.root.quaternion.multiply(q1); this.root.position.y = 0.16 * e; this.root.position.x += Math.sin(this.fallA + a) * 0.3 * e; this.root.position.z += Math.cos(this.fallA + a) * 0.3 * e;
    }
  }
  /** Tip of the barrel in the world. */
  muzzle(out: THREE.Vector3, len: number): THREE.Vector3 { this.root.updateMatrixWorld(); return out.set(0, 0.05, len).applyMatrix4(m1.copy(this.root.matrixWorld).multiply(this.gun.matrix)); }
}
