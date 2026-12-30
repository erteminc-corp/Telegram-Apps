// Draws the match: camera, mirror for the puddles, shadows, effects.
import * as THREE from "three";
import type { Kit } from "./assets";
import { NADE, TEAM, WEAPONS, type LootKind, type WeaponId } from "./conf";
import { cones, Floor, DROP, FIRE, GLOW, rain, RING, SMOKE, Sprites } from "./fx";
import type { Fighter, Game } from "./game";
import { Body } from "./people";
import { groundMaterial, kitMaterial, U, yardMaterial, type Skin } from "./shade";
import { MAP, barrelUp, ray, sees, solids, wet } from "./world";

export type Level = "low" | "medium" | "high";
const LEVEL = {
  low: { dpr: 1.15, mirror: 0, shadow: 768, drops: 260, splash: 90, msaa: false },
  medium: { dpr: 1.6, mirror: 0.34, shadow: 1024, drops: 520, splash: 190, msaa: true },
  high: { dpr: 2, mirror: 0.5, shadow: 1536, drops: 850, splash: 300, msaa: true },
};
interface Puff { k: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; s: number; gs: number; r: number; g: number; b: number; cover: number; t: number; life: number; rot: number; vr: number; grav: number; seed: number; len: number }
interface Mark { k: number; x: number; z: number; s: number; rot: number; t: number; life: number; c: [number, number, number]; a: number; grow: number }
interface Shell { x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; vr: number; t: number }
const LOOT_COL: Record<LootKind, [number, number, number]> = { smg: [0.3, 0.75, 1], shotgun: [1, 0.55, 0.15], rifle: [0.35, 1, 0.45], sniper: [0.7, 0.35, 1], launcher: [1, 0.25, 0.15], medkit: [1, 0.25, 0.3], armour: [0.25, 0.55, 1], grenades: [0.75, 0.9, 0.3] };
const rnd = (a: number, b: number) => a + Math.random() * (b - a), tmp = new THREE.Vector3(), tc = new THREE.Color();
const FAN = 44, FAN_W = 0.42, FAN_R = 11;

export class View {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(36, 1, 1, 70); level: Level = "medium"; scale = 1; frame = 0;
  private sun = new THREE.DirectionalLight(0x8fb4ff, 0.62); private mirrorCam = new THREE.PerspectiveCamera(); private rt: THREE.WebGLRenderTarget | null = null;
  private bodies = new Map<number, { b: Body; seen: number; fan: THREE.Mesh; beam: THREE.Mesh; steps: number; hit: [number, number]; team: THREE.Color }>();
  private lootMesh = new Map<number, THREE.Mesh>(); private lootSkin = {} as Record<LootKind, Skin>; private barrels: THREE.Mesh[] = []; private nadeMesh: THREE.Mesh[] = [];
  private sprites = new Sprites(700); private marks = new Floor(140, false); private glow = new Floor(120, true);
  private puffs: Puff[] = []; private stains: Mark[] = []; private shells: Shell[] = []; private shellMesh: THREE.InstancedMesh; private wetFx: ReturnType<typeof rain> | null = null;
  private hidden: THREE.Object3D[] = []; private at = new THREE.Vector3(); private shake = 0; private flashT = 0; focus: { x: number; z: number } | null = null; private menuT = 0; private kitSkin: Skin;
  private lens = 1; laser = false; private nearLamp = MAP.lamps.filter((l) => l.head === undefined);
  onStep: (x: number, z: number, wet: boolean, own: boolean) => void = () => {}; onShell: (x: number, z: number) => void = () => {};

  constructor(canvas: HTMLCanvasElement, private kit: Kit, level: Level) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: LEVEL[level].msaa, stencil: true, powerPreference: "high-performance", alpha: false });
    const r = this.renderer; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.5; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; r.setClearColor(0x101b2b);
    this.scene.fog = new THREE.Fog(0x070b12, 22, 52); U.light.value = kit.light;
    const env = new THREE.Scene(), pm = new THREE.PMREMGenerator(r), put = (c: number, k: number, p: [number, number, number], s: [number, number]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(...s), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...p); m.lookAt(0, 0, 0); env.add(m); };
    env.background = new THREE.Color(0.012, 0.02, 0.036); put(0xffa04a, 5, [6, 6, -4], [3, 2]); put(0x9ccfff, 5, [-7, 6, 2], [3, 2]); put(0xff3060, 2.5, [-3, 2, -9], [5, 1.4]); put(0x30c0ff, 2.5, [5, 2, -9], [5, 1.4]); put(0xffa04a, 2, [2, 5, 9], [4, 2]);
    this.scene.environment = pm.fromScene(env, 0.04).texture; pm.dispose();

    const ym = yardMaterial(kit); for (const g of kit.yard) { const m = new THREE.Mesh(g, ym); m.receiveShadow = true; this.scene.add(m); }
    const [bx, bz] = MAP.bounds, fg = new THREE.PlaneGeometry(bx * 2, bz * 2); fg.rotateX(-Math.PI / 2); const floor = new THREE.Mesh(fg, groundMaterial(kit)); floor.receiveShadow = true; this.scene.add(floor);
    // plain boxes throw the moving shadows of the static things: far cheaper than the detailed yard
    const cast = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), box = new THREE.BoxGeometry(1, 1, 1), cyl = new THREE.CylinderGeometry(1, 1, 1, 10);
    for (const [geo, list] of [[box, solids.filter((s) => !s.r)], [cyl, solids.filter((s) => s.r && s.h < 3)]] as const) {
      const m = new THREE.InstancedMesh(geo, cast, list.length), o = new THREE.Object3D(); list.forEach((s, i) => { o.position.set(s.x, s.h / 2 - 0.02, s.z); o.rotation.y = Math.atan2(s.s, s.c); o.scale.set(s.r ? s.r * 0.95 : s.hx * 1.94, s.h - 0.06, s.r ? s.r * 0.95 : s.hz * 1.94); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
      m.castShadow = true; m.frustumCulled = false; this.scene.add(m); this.hidden.push(m);
    }
    this.sun.castShadow = true; this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.03; this.sun.shadow.radius = 2.2; const sc = this.sun.shadow.camera; sc.near = 1; sc.far = 50; this.scene.add(this.sun, this.sun.target);
    this.kitSkin = kitMaterial(kit, new THREE.Color(1, 0.3, 0.1)); this.kitSkin.amb.setRGB(0.25, 0.25, 0.27);
    for (const k of Object.keys(LOOT_COL) as LootKind[]) { const s = kitMaterial(kit, new THREE.Color(...LOOT_COL[k])); s.amb.setRGB(0.75, 0.75, 0.8); s.lampCol.setRGB(0.5, 0.5, 0.5); this.lootSkin[k] = s; }
    MAP.barrels.forEach(([x, z], i) => { const s = kitMaterial(kit, new THREE.Color(1, 0.2, 0)); kit.lightAt(x, z, s.amb); this.lampFor(x, z, s, 0.3); const m = new THREE.Mesh(kit.part.barrel, s.mat); m.position.set(x, 0, z); m.rotation.y = i * 1.3; m.castShadow = m.receiveShadow = true; this.scene.add(m); this.barrels.push(m); });
    this.shellMesh = new THREE.InstancedMesh(kit.part.shell, this.kitSkin.mat, 48); this.shellMesh.count = 0; this.shellMesh.frustumCulled = false; this.scene.add(this.shellMesh);
    const co = cones(); this.scene.add(co, this.sprites.mesh, this.marks.mesh, this.glow.mesh); this.hidden.push(floor, this.marks.mesh, this.glow.mesh, co);
    this.setLevel(level); this.at.set(1, 0, -7);
  }

  setLevel(l: Level): void {
    this.level = l; const q = LEVEL[l]; this.sun.shadow.mapSize.set(q.shadow, q.shadow); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    this.rt?.dispose(); this.rt = null; if (q.mirror) { this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true }); U.mirror.value = this.rt.texture; }
    U.mirrorOn.value = q.mirror ? 1 : 0;
    if (this.wetFx) { this.scene.remove(this.wetFx.group); this.hidden = this.hidden.filter((o) => o !== this.wetFx!.group); } this.wetFx = rain(this.kit, q.drops, q.splash); this.scene.add(this.wetFx.group); this.hidden.push(this.wetFx.group);
    this.resize();
  }
  resize(): void {
    const w = innerWidth, h = innerHeight, q = LEVEL[this.level], d = Math.min(devicePixelRatio || 1, q.dpr) * this.scale; this.renderer.setPixelRatio(d); this.renderer.setSize(w, h, false);
    const a = w / h; this.cam.aspect = a; this.lens = a < 1 ? 1 : Math.max(0.72, 1 - (a - 1) * 0.25); this.cam.updateProjectionMatrix();
    if (this.rt) { const s = q.mirror * d; this.rt.setSize(Math.max(8, Math.round(w * s)), Math.max(8, Math.round(h * s))); U.mirrorLod.value = Math.log2(Math.max(8, h * s / 60)); }
  }

  private lampFor(x: number, z: number, s: Skin, k: number): { dx: number; dz: number; d: number; p: number } {
    let best = this.nearLamp[0], bv = 0; for (const l of this.nearLamp) { const q = l.p / (4 + (l.x - x) ** 2 + (l.z - z) ** 2); if (q > bv) { bv = q; best = l; } }
    const dx = best.x - x, dz = best.z - z, d = Math.hypot(dx, dz); s.lampDir.set(dx, best.y - 1.2, dz).normalize(); const p = sees(x, z, best.x, best.z, 2.2) ? 1 : 0.15; s.lampCol.copy(this.kit.lightAt(x, z, tc)).multiplyScalar(k * p); return { dx: dx / (d || 1), dz: dz / (d || 1), d, p };
  }
  private body(f: Fighter) {
    let q = this.bodies.get(f.id); if (q) return q;
    const team = new THREE.Color(...TEAM[f.id % TEAM.length]), b = new Body(this.kit, team), n = FAN + 1, g = new THREE.BufferGeometry(); this.scene.add(b.root);
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((n + 1) * 3), 3)); g.setAttribute("aK", new THREE.BufferAttribute(new Float32Array((n + 1) * 2), 2)); const ix: number[] = []; for (let i = 0; i < FAN; i++) ix.push(0, i + 1, i + 2); g.setIndex(ix);
    const mk = (mul: boolean) => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uK: { value: 1 }, uY: { value: mul ? 0.03 : 1.2 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: mul ? THREE.DstColorFactor : THREE.OneFactor, blendDst: THREE.OneFactor, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      vertexShader: "attribute vec2 aK; varying vec2 vK; uniform float uY; void main() { vK = aK; gl_Position = projectionMatrix * viewMatrix * vec4(position.x, uY, position.z, 1.); }",
      fragmentShader: `varying vec2 vK; uniform float uK; void main() { float d = vK.x, s = 1. - vK.y * vK.y; ${mul ? "float k = s * s * smoothstep(0., .09, d) * (1. - smoothstep(.35, 1., d)) * 0.62 / (.6 + d * 2.0); gl_FragColor = vec4(vec3(1., .96, .86) * k * uK, 0.);" : "float k = s * s * s * pow(1. - d, 2.6) * .055; gl_FragColor = vec4(vec3(.8, .9, 1.) * k * uK, 0.);"} }` }));
      m.frustumCulled = false; m.renderOrder = mul ? 4 : 11; this.scene.add(m); this.hidden.push(m); return m; };
    q = { b, seen: 0, fan: mk(true), beam: mk(false), steps: 0, hit: [0, 1], team }; this.bodies.set(f.id, q); return q;
  }
  drop(id: number): void { const q = this.bodies.get(id); if (!q) return; this.scene.remove(q.b.root, q.fan, q.beam); q.fan.geometry.dispose(); this.hidden = this.hidden.filter((o) => o !== q.fan && o !== q.beam); this.bodies.delete(id); }
  clear(): void { for (const id of [...this.bodies.keys()]) this.drop(id); this.puffs = []; this.stains = []; this.shells = []; for (const m of this.lootMesh.values()) this.scene.remove(m); this.lootMesh.clear(); }

  // ---------- effects ----------
  puff(p: Partial<Puff>): void { if (this.puffs.length > 420) this.puffs.shift(); this.puffs.push({ k: GLOW, x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, s: 0.2, gs: 0, r: 1, g: 1, b: 1, cover: 0, t: 0, life: 0.3, rot: Math.random() * 6.3, vr: 0, grav: 0, seed: Math.random(), len: 0, ...p }); }
  private flash(x: number, y: number, z: number, r: number, g: number, b: number, reach: number, time: number): void { U.flash.value.set(x, y, z, reach); U.flashCol.value.setRGB(r, g, b); this.flashT = time; }
  hurt(f: Fighter, dx: number, dz: number): void { const q = this.bodies.get(f.id); if (q) { q.hit = [dx, dz]; q.b.skin.hit.setRGB(0.9, 0.12, 0.06); } }
  bump(k: number): void { this.shake = Math.min(1.2, this.shake + k); }
  visible(id: number): boolean { return (this.bodies.get(id)?.seen ?? 0) > 0.25; }

  shot(f: Fighter, w: WeaponId, a: number, own: boolean): void {
    const q = this.body(f), W = WEAPONS[w], [r, g, b] = W.tint, v = q.b.muzzle(tmp, W.muzzle * 1.15); q.b.kick = Math.min(1.2, q.b.kick + W.kick); const dx = Math.sin(a), dz = Math.cos(a), big = Math.min(1.5, 0.6 + W.kick * 0.7);
    if (q.seen < 0.05 && !own) v.set(f.x + dx * 0.9, 1.35, f.z + dz * 0.9);
    this.puff({ k: FIRE, x: v.x + dx * 0.12, y: v.y, z: v.z + dz * 0.12, s: 0.24 * big, gs: 1.2, r: r * 5, g: g * 5, b: b * 5, life: 0.05 }); this.puff({ x: v.x, y: v.y, z: v.z, s: 1.1 * big, r: r * 0.9, g: g * 0.9, b: b * 0.9, life: 0.07 });
    this.puff({ k: FIRE, x: v.x + dx * 0.34 * big, y: v.y, z: v.z + dz * 0.34 * big, s: 0.15 * big, gs: 1, r: r * 4, g: g * 4, b: b * 4, life: 0.045 });
    for (let i = 0; i < (W.kick > 0.5 ? 4 : 1); i++) this.puff({ k: SMOKE, x: v.x + dx * 0.2, y: v.y, z: v.z + dz * 0.2, vx: dx * rnd(0.6, 2) + rnd(-0.3, 0.3), vz: dz * rnd(0.6, 2) + rnd(-0.3, 0.3), vy: rnd(0.2, 0.6), s: 0.12, gs: 0.7, r: 0.05, g: 0.055, b: 0.065, cover: 0.16, life: rnd(0.35, 0.7) });
    this.flash(v.x, v.y + 0.35, v.z, r * 0.8 * big, g * 0.8 * big, b * 0.8 * big, 6.5, 0.06);
    this.stain({ k: 0, x: v.x + dx * 0.6, z: v.z + dz * 0.6, s: 3.2 * big, c: [r * 0.8, g * 0.8, b * 0.8], life: 0.07 });
    if (w !== "launcher") { this.shells.push({ x: f.x + dx * 0.4, y: 1.35, z: f.z + dz * 0.4, vx: -dz * rnd(1.2, 2.2) + rnd(-0.3, 0.3), vz: dx * rnd(1.2, 2.2) + rnd(-0.3, 0.3), vy: rnd(1.6, 2.6), r: rnd(0, 6), vr: rnd(-20, 20), t: 0 }); if (this.shells.length > 48) this.shells.shift(); }
    if (own) this.bump(W.kick * 0.22);
  }
  private stain(m: Partial<Mark>): void { if (this.stains.length > 90) this.stains.shift(); this.stains.push({ k: 1, x: 0, z: 0, s: 1, rot: Math.random() * 6.3, t: 0, life: 10, c: [0, 0, 0], a: 0, grow: 0, ...m }); }
  wall(x: number, z: number, nx: number, nz: number, w: WeaponId): void {
    const n = w === "shotgun" ? 2 : 5; this.puff({ x, y: 1.25, z, s: 0.35, r: 1.6, g: 1, b: 0.5, life: 0.07 });
    for (let i = 0; i < n; i++) { const a = rnd(-1.1, 1.1), c = Math.cos(a), s = Math.sin(a), v = rnd(2, 7); this.puff({ x, y: 1.25, z, vx: (nx * c - nz * s) * v, vz: (nx * s + nz * c) * v, vy: rnd(0, 3), grav: 11, s: 0.014, len: 0.035, r: 3.5, g: 2.1, b: 0.9, life: rnd(0.12, 0.35) }); }
    this.puff({ k: SMOKE, x: x + nx * 0.1, y: 1.25, z: z + nz * 0.1, vx: nx * 0.8, vz: nz * 0.8, vy: 0.3, s: 0.1, gs: 0.8, r: 0.06, g: 0.06, b: 0.065, cover: 0.25, life: 0.5 });
  }
  blood(f: Fighter, dx: number, dz: number): void {
    const [r, g, b] = TEAM[f.id % TEAM.length]; this.puff({ x: f.x, y: 1.3, z: f.z, s: 0.6, r: 1.1, g: 0.5, b: 0.35, life: 0.08 });
    for (let i = 0; i < 7; i++) this.puff({ x: f.x + dx * 0.2, y: rnd(1.1, 1.6), z: f.z + dz * 0.2, vx: dx * rnd(1, 5) + rnd(-1.4, 1.4), vz: dz * rnd(1, 5) + rnd(-1.4, 1.4), vy: rnd(0.3, 2.6), grav: 10, s: 0.016, len: 0.03, r: r * 2.5 + 0.8, g: g * 2.5 + 0.4, b: b * 2.5 + 0.4, life: rnd(0.2, 0.45) });
  }
  boom(x: number, z: number, big: boolean): void {
    const k = big ? 1.15 : 1; this.flash(x, 1.6, z, 5, 2.6, 1.1, 12, 0.3); this.stain({ k: 0, x, z, s: 7 * k, c: [1.7, 0.85, 0.34], life: 0.34 }); this.stain({ k: 1, x, z, s: 1.9 * k, a: 0.72, life: 26 }); this.stain({ k: 2, x, z, s: 0.6, grow: 9, c: [1.1, 0.9, 0.7], life: 0.32, a: 0 });
    this.puff({ x, y: 0.9, z, s: 4 * k, r: 1.3, g: 0.65, b: 0.25, life: 0.16 }); for (let i = 0; i < 11; i++) { const a = rnd(0, 6.3), v = rnd(0.5, 3.4); this.puff({ k: FIRE, x: x + Math.sin(a) * 0.3, y: rnd(0.4, 1.2), z: z + Math.cos(a) * 0.3, vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: rnd(0.8, 3), s: rnd(0.5, 0.85) * k, gs: 1.4, r: 2.4, g: 1.1, b: 0.4, cover: 0.5, life: rnd(0.25, 0.55), vr: rnd(-2, 2) }); }
    for (let i = 0; i < 12; i++) { const a = rnd(0, 6.3), v = rnd(0.4, 2); this.puff({ k: SMOKE, x: x + Math.sin(a) * 0.5, y: rnd(0.5, 1.4), z: z + Math.cos(a) * 0.5, vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: rnd(0.6, 1.8), s: 0.6 * k, gs: 0.8, r: 0.028, g: 0.026, b: 0.026, cover: 0.55, life: rnd(0.9, 2), vr: rnd(-0.7, 0.7), t: -0.1 }); }
    for (let i = 0; i < 24; i++) { const a = rnd(0, 6.3), v = rnd(3, 11); this.puff({ x, y: 0.6, z, vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: rnd(2, 8), grav: 12, s: 0.02, len: 0.04, r: 4, g: 2, b: 0.7, life: rnd(0.35, 0.9) }); }
    const c = this.focus ?? this.at, d = Math.hypot(c.x - x, c.z - z); this.bump(Math.max(0, 1.1 - d / 14));
  }
  spawn(f: Fighter): void { const [r, g, b] = TEAM[f.id % TEAM.length]; this.puff({ x: f.x, y: 1, z: f.z, s: 1.7, r, g, b, life: 0.4 }); this.puff({ k: RING, x: f.x, y: 1, z: f.z, s: 0.3, gs: 4, r, g, b, life: 0.4 }); this.stain({ k: 0, x: f.x, z: f.z, s: 2.6, c: [r * 1.2, g * 1.2, b * 1.2], life: 0.6 }); }
  pick(f: Fighter, k: LootKind): void { const [r, g, b] = LOOT_COL[k]; this.puff({ k: RING, x: f.x, y: 0.8, z: f.z, s: 0.3, gs: 3, r, g, b, life: 0.3 }); for (let i = 0; i < 8; i++) this.puff({ x: f.x + rnd(-0.4, 0.4), y: rnd(0.3, 1), z: f.z + rnd(-0.4, 0.4), vy: rnd(1, 2.4), s: 0.05, r: r * 2, g: g * 2, b: b * 2, life: rnd(0.3, 0.6) }); }
  dash(f: Fighter): void { for (let i = 0; i < 10; i++) this.puff({ k: DROP, x: f.x + rnd(-0.3, 0.3), y: 0.1, z: f.z + rnd(-0.3, 0.3), vx: rnd(-1.6, 1.6), vz: rnd(-1.6, 1.6), vy: rnd(1, 2.6), grav: 9, s: 0.03, r: 0.3, g: 0.36, b: 0.45, life: 0.35 }); }

  // ---------- frame ----------
  /** aimAt: where the camera leans. ghosts: all fighters are drawn (menu, end of the match). */
  draw(dt: number, g: Game | null, me: Fighter | null, lead: { x: number; z: number }): void {
    this.frame++; U.time.value = (U.time.value + dt) % 600; const S = this.sprites; S.clear(); this.marks.clear(); this.glow.clear(); this.menuT += dt;
    const cam = this.cam, pitch = 0.99; let dist = (cam.aspect < 1 ? 22 : 17.5) / this.lens * 0.98, tx = this.at.x, tz = this.at.z, ease = 7;
    if (me) { tx = me.x + lead.x; tz = me.z + lead.z; } else if (this.focus) { tx = this.focus.x; tz = this.focus.z; } else { const a = this.menuT * 0.05; tx = 2 + Math.sin(a) * 7; tz = -6.6 + Math.sin(a * 1.7) * 1.4; ease = 1.2; dist *= 1.02; }
    if (Math.hypot(tx - this.at.x, tz - this.at.z) > 16) this.at.set(tx, 0, tz); else { this.at.x += (tx - this.at.x) * (1 - Math.exp(-dt * ease)); this.at.z += (tz - this.at.z) * (1 - Math.exp(-dt * ease)); }
    this.shake *= Math.exp(-dt * 7); const t = U.time.value * 37, sx = Math.sin(t * 1.3) * this.shake * 0.16, sz = Math.sin(t * 1.7 + 2) * this.shake * 0.16;
    cam.position.set(this.at.x + sx, Math.sin(pitch) * dist, this.at.z + Math.cos(pitch) * dist + sz); cam.lookAt(this.at.x + sx, 0.6, this.at.z + sz); cam.updateMatrixWorld();
    const ex = 17, sh = this.sun.shadow.camera; if (sh.right !== ex) { sh.left = -ex; sh.right = ex; sh.top = ex; sh.bottom = -ex; sh.updateProjectionMatrix(); }
    const snap = 34 / LEVEL[this.level].shadow, cx = Math.round(this.at.x / snap) * snap, cz = Math.round((this.at.z - 2) / snap) * snap; this.sun.position.set(cx - 9, 24, cz - 11); this.sun.target.position.set(cx, 0, cz); this.wetFx!.uCam.value.set(this.at.x, 0, this.at.z - 1);

    if (g) this.people(dt, g, me); for (const [i, m] of this.barrels.entries()) m.visible = barrelUp[i];
    if (g) this.things(dt, g); this.lights(dt);
    if ((this.flashT -= dt) <= 0) U.flashCol.value.multiplyScalar(Math.exp(-dt * 22));
    S.flush(); this.marks.flush(); this.glow.flush();
    this.renderer.shadowMap.needsUpdate = true; if (this.rt) this.mirror(); this.renderer.render(this.scene, cam);
  }
  private mirror(): void {
    const c = this.cam, m = this.mirrorCam; m.fov = c.fov; m.aspect = c.aspect; m.near = c.near; m.far = c.far; m.projectionMatrix.copy(c.projectionMatrix); m.projectionMatrixInverse.copy(c.projectionMatrixInverse);
    m.position.set(c.position.x, -c.position.y, c.position.z); m.up.set(0, 1, 0).applyQuaternion(c.quaternion); m.up.y *= -1; tmp.set(0, 0, -1).applyQuaternion(c.quaternion); tmp.y *= -1; m.lookAt(tmp.add(m.position)); m.updateMatrixWorld();
    U.mirrorMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    const vis = this.hidden.map((o) => o.visible); for (const o of this.hidden) if (!(o as THREE.InstancedMesh).isInstancedMesh) o.visible = false;
    U.mirror.value = null; this.renderer.setRenderTarget(this.rt); this.renderer.render(this.scene, m); this.renderer.setRenderTarget(null); U.mirror.value = this.rt!.texture; this.hidden.forEach((o, i) => o.visible = vis[i]);
  }

  private people(dt: number, g: Game, me: Fighter | null): void {
    const S = this.sprites; for (const id of this.bodies.keys()) if (!g.get(id)) this.drop(id);
    for (const f of g.all) {
      const q = this.body(f), own = f === me; if (f.dead === 0 && !f.alive) { q.b.root.visible = q.fan.visible = q.beam.visible = false; continue; }
      let see = own || !me || !me.alive || g.over || Math.hypot(f.x - me.x, f.z - me.z) < 2.4; if (!see) { const dx = f.x - me!.x, dz = f.z - me!.z, d = Math.hypot(dx, dz) || 1, ox = -dz / d * 0.4, oz = dx / d * 0.4; see = sees(me!.x, me!.z, f.x, f.z, 1) || sees(me!.x, me!.z, f.x + ox, f.z + oz, 1) || sees(me!.x, me!.z, f.x - ox, f.z - oz, 1); }
      q.seen += ((see ? 1 : 0) - q.seen) * (1 - Math.exp(-dt * (see ? 16 : 7))); const gone = !f.alive && f.dead < 0.6, on = q.seen > 0.08 && !gone; q.b.root.visible = on;
      q.b.update(dt, f.x, f.z, f.a, f.vx, f.vz, f.gun, f.alive, f.reload > 0, f.dash > 0 || Math.hypot(f.vx, f.vz) > 8, q.hit);
      q.b.ghost.visible = own && f.alive; const sk = q.b.skin; sk.hit.multiplyScalar(Math.exp(-dt * 11)); if (f.prot > 0) sk.hit.lerp(tc.copy(q.team).multiplyScalar(0.35 + 0.25 * Math.sin(U.time.value * 18)), 0.4); sk.glow.value = f.alive ? 3.4 : 0.4;
      this.kit.lightAt(f.x, f.z, sk.amb); sk.amb.multiplyScalar(1.15).add(tc.setRGB(0.05, 0.06, 0.08)); const lp = this.lampFor(f.x, f.z, sk, 1.25);
      if (q.steps !== q.b.steps) { q.steps = q.b.steps; const w = wet(f.x, f.z); this.onStep(f.x, f.z, w, own); if (w && on) { this.stain({ k: 2, x: f.x, z: f.z, s: 0.12, grow: 0.9, c: [0.10, 0.12, 0.15], life: 0.5 }); for (let i = 0; i < 3; i++) this.puff({ k: DROP, x: f.x, y: 0.06, z: f.z, vx: rnd(-0.8, 0.8), vz: rnd(-0.8, 0.8), vy: rnd(0.6, 1.5), grav: 9, s: 0.022, r: 0.16, g: 0.19, b: 0.24, life: 0.25 }); } }
      const lit = on && f.alive; q.fan.visible = q.beam.visible = lit && q.seen > 0.3;
      if (!lit) continue; const [r, gg, b] = TEAM[f.id % TEAM.length];
      this.marks.add(0, f.x, f.z, 0.62, 0.62, 0, 0, 0, 0, 0.55 * q.seen); const len = Math.min(2.6, lp.d / 3.6 + 0.4), ra = Math.atan2(-lp.dx, -lp.dz); this.marks.add(3, f.x - lp.dx * len, f.z - lp.dz * len, 0.42, len, ra, 0, 0, 0, 0.62 * lp.p * q.seen);
      this.glow.add(2, f.x, f.z, 0.72, 0.72, 0, r * 1.6, gg * 1.6, b * 1.6); this.glow.add(0, f.x, f.z, 1.5, 1.5, 0, r * 0.8, gg * 0.8, b * 0.8);
      S.add(GLOW, f.x + Math.sin(f.a) * 0.2, 1.86, f.z + Math.cos(f.a) * 0.2, 0.42, 0.3, 0, r * 0.5 * q.seen, gg * 0.5 * q.seen, b * 0.5 * q.seen); this.torch(q, f);
      if (own && this.laser && f.reload <= 0) { const m = q.b.muzzle(tmp, WEAPONS[f.gun].muzzle * 1.15), dx = Math.sin(f.a), dz = Math.cos(f.a), far = WEAPONS[f.gun].range, h = ray(f.x, f.z, dx, dz, far, true), d = h ? h.t : far; if (d > 1.2) { S.line(f.x + dx * d, 1.2, f.z + dz * d, m.x, m.y, m.z, 0.028, r * 0.5, gg * 0.5, b * 0.5); if (h) S.add(GLOW, f.x + dx * d, 1.2, f.z + dz * d, 0.13, 0.13, 0, r * 2, gg * 2, b * 2); } }
    }
  }
  private torch(q: { fan: THREE.Mesh; beam: THREE.Mesh; seen: number }, f: Fighter): void {
    const p = q.fan.geometry.getAttribute("position") as THREE.BufferAttribute, k = q.fan.geometry.getAttribute("aK") as THREE.BufferAttribute, ox = f.x + Math.sin(f.a) * 0.45, oz = f.z + Math.cos(f.a) * 0.45; p.setXYZ(0, ox, 0, oz); k.setXY(0, 0, 0);
    for (let i = 0; i <= FAN; i++) { const u = i / FAN * 2 - 1, a = f.a + u * FAN_W, dx = Math.sin(a), dz = Math.cos(a), h = ray(ox, oz, dx, dz, FAN_R, true, 0.8), d = h ? h.t + 0.05 : FAN_R; p.setXYZ(i + 1, ox + dx * d, 0, oz + dz * d); k.setXY(i + 1, d / FAN_R, u); }
    p.needsUpdate = k.needsUpdate = true; for (const m of [q.fan, q.beam]) (m.material as THREE.ShaderMaterial).uniforms.uK.value = q.seen;
  }

  private things(dt: number, g: Game): void {
    const S = this.sprites, time = U.time.value;
    for (const [id, m] of this.lootMesh) if (!g.loot.has(id) || m.userData.k !== g.loot.get(id)!.kind) { this.scene.remove(m); this.lootMesh.delete(id); }
    for (const l of g.loot.values()) {
      let m = this.lootMesh.get(l.id); const gun = l.kind in WEAPONS, [r, gg, b] = LOOT_COL[l.kind];
      if (!m) { m = new THREE.Mesh(this.kit.part[l.kind], this.lootSkin[l.kind].mat); m.userData.k = l.kind; m.castShadow = true; m.scale.setScalar(gun ? 1.45 : 1.15); this.scene.add(m); this.lootMesh.set(l.id, m); }
      const fl = 0.55 + Math.sin(time * 2.2 + l.id) * 0.07; m.position.set(l.x, gun ? fl + 0.1 : fl - 0.1, l.z); m.rotation.set(0, time * 1.1 + l.id, 0); if (gun) { m.rotation.x = -0.18; m.translateZ(-0.28); }
      const bl = l.ttl < 5 ? 0.5 + 0.5 * Math.sin(time * 14) : 1; this.glow.add(4, l.x, l.z, 0.62, 0.62, 0, r * 2.6 * bl, gg * 2.6 * bl, b * 2.6 * bl); this.marks.add(4, l.x, l.z, 0.6, 0.6, 0, r * 0.06 * bl, gg * 0.06 * bl, b * 0.06 * bl, 0); S.add(GLOW, l.x, 0.6, l.z, 0.8, 0.8, 0, r * 0.16 * bl, gg * 0.16 * bl, b * 0.16 * bl);
    }
    while (this.nadeMesh.length < g.nades.length) { const m = new THREE.Mesh(this.kit.part.grenade, this.kitSkin.mat); m.scale.setScalar(1.7); m.castShadow = true; this.scene.add(m); this.nadeMesh.push(m); }
    this.nadeMesh.forEach((m, i) => { const n = g.nades[i]; m.visible = !!n; if (!n) return; m.position.set(n.x, n.y, n.z); m.rotation.set(n.spin, n.spin * 0.7, 0); if (n.shell) { this.puff({ k: SMOKE, x: n.x, y: n.y, z: n.z, s: 0.08, gs: 0.6, r: 0.06, g: 0.06, b: 0.065, cover: 0.25, life: 0.5 }); S.add(GLOW, n.x, n.y, n.z, 0.5, 0.5, 0, 2, 0.9, 0.3); } else { const k = 0.5 + 0.5 * Math.sin((NADE.fuse - n.fuse) ** 2 * 26); S.add(GLOW, n.x, n.y + 0.08, n.z, 0.3, 0.3, 0, 2.5 * k, 0.3 * k, 0.1 * k); this.marks.add(0, n.x, n.z, 0.22, 0.22, 0, 0, 0, 0, 0.5); this.glow.add(2, n.x, n.z, NADE.radius, NADE.radius, 0, 1.6 * k, 0.25 * k, 0.1 * k); } });
    for (const b of g.bullets) {
      const w = WEAPONS[b.w], [r, gg, bb] = w.tint, gone = Math.hypot(b.x - b.ox, b.z - b.oz), L = Math.min(gone, b.w === "sniper" ? 7 : 1.7); if (L < 0.1) continue; const y = 1.35 - Math.min(0.12, gone * 0.02), k = b.w === "shotgun" ? 0.9 : 2;
      S.line(b.x - b.dx * L, y, b.z - b.dz * L, b.x, y, b.z, w.width, r * k, gg * k, bb * k); if (b.w !== "shotgun") this.glow.add(0, b.x, b.z, 0.9, 0.9, 0, r * 0.9, gg * 0.9, bb * 0.9);
    }
    const o = new THREE.Object3D(); let n = 0;
    for (const s of this.shells) { s.t += dt; s.vy -= 11 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.r += s.vr * dt; if (s.y < 0.02) { s.y = 0.02; if (s.vy < -1) this.onShell(s.x, s.z); s.vy *= -0.35; s.vx *= 0.5; s.vz *= 0.5; s.vr *= 0.4; if (Math.abs(s.vy) < 0.4) s.vy = s.vr = s.vx = s.vz = 0; } o.position.set(s.x, s.y, s.z); o.rotation.set(1.57, 0, s.r); o.scale.setScalar(1.5); o.updateMatrix(); this.shellMesh.setMatrixAt(n++, o.matrix); }
    this.shells = this.shells.filter((s) => s.t < 9); this.shellMesh.count = n; this.shellMesh.instanceMatrix.needsUpdate = true;
  }
  private lights(dt: number): void {
    const S = this.sprites, fl = Math.sin(U.time.value * 31) > 0.93 || Math.sin(U.time.value * 3.1) > 0.995 ? 0.4 : 1;
    for (const l of MAP.lamps) { const [r, g, b] = l.col, far = Math.abs(l.x - this.at.x) > 15 || Math.abs(l.z - this.at.z) > 17; if (far) continue; const k = l.head !== undefined ? 0.8 : 1.1, s = l.head !== undefined ? 0.8 : 1.5; S.add(GLOW, l.x, l.y, l.z, s, s, 0, r * k, g * k, b * k); S.add(GLOW, l.x, l.y, l.z, s * 0.3, s * 0.3, 0, r * 2, g * 2, b * 2); }
    MAP.neons.forEach((l, i) => { const [r, g, b] = l.col, k = 0.34 * (i === 2 ? fl : 1), c = Math.cos(l.ry), s = Math.sin(l.ry); for (const u of [-0.3, 0, 0.3]) S.add(GLOW, l.x + c * u * l.w + s * 0.3, l.y, l.z - s * u * l.w + c * 0.3, l.w * 0.42, l.h * 1.5, 0, r * k, g * k, b * k); });
    for (const p of this.puffs) {
      p.t += dt; if (p.t < 0) continue; const k = 1 - p.t / p.life; if (k <= 0) continue; p.vy -= p.grav * dt; if (p.k === SMOKE) { const d = Math.exp(-dt * 2); p.vx *= d; p.vz *= d; } p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.vr * dt; if (p.grav && p.y < 0.03) { p.y = 0.03; p.vy *= -0.4; p.vx *= 0.6; p.vz *= 0.6; } p.s += p.gs * dt;
      const e = p.k === SMOKE ? Math.min(1, p.t * 9) * k : p.len ? 1 : k; if (p.len) S.line(p.x - p.vx * p.len, p.y - p.vy * p.len, p.z - p.vz * p.len, p.x, p.y, p.z, p.s, p.r * k, p.g * k, p.b * k); else S.add(p.k, p.x, p.y, p.z, p.s, p.s, p.rot, p.r * e, p.g * e, p.b * e, p.cover * e, p.seed);
    }
    this.puffs = this.puffs.filter((p) => p.t < p.life);
    for (const m of this.stains) { m.t += dt; m.s += m.grow * dt; const k = 1 - m.t / m.life; if (k <= 0) continue; if (m.k === 1) this.marks.add(1, m.x, m.z, m.s, m.s, m.rot, m.rot / 7, 0, 0, m.a * Math.min(1, k * 4)); else if (m.k === 2) this.marks.add(2, m.x, m.z, m.s, m.s, 0, m.c[0] * k, m.c[1] * k, m.c[2] * k, 0); else this.glow.add(0, m.x, m.z, m.s, m.s, 0, m.c[0] * k, m.c[1] * k, m.c[2] * k); }
    this.stains = this.stains.filter((m) => m.t < m.life);
  }
  canvasLost(f: () => void): void { this.renderer.domElement.addEventListener("webglcontextlost", (e) => { e.preventDefault(); setTimeout(f, 600); }); }
  /** A point in the world as a place on the screen. */
  project(x: number, y: number, z: number): { x: number; y: number; front: boolean } { tmp.set(x, y, z).project(this.cam); return { x: (tmp.x + 1) / 2 * innerWidth, y: (1 - tmp.y) / 2 * innerHeight, front: tmp.z < 1 }; }
}
