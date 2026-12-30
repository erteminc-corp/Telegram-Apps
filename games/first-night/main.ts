import * as THREE from "three";
import { haptic as raw, insideTelegram, tg } from "../../shared/telegram";
import { loadCar, loadModels } from "./assets";
import { Car, type Input } from "./car";
import { conf, load, loadLevel, save, saveLevel } from "./conf";
import { Controls } from "./controls";
import { City, blockRect, plan, SUN, VIEW, collide, dist, rayWall, seen, setSeed, xStreet, zStreet } from "./city";
import { Crowd, type Agent } from "./crowd";
import { Events, GUARD, HORDE, TIME, type Kind } from "./events";
import { Blobs, Effects } from "./fx";
import { Garage, listPapers, showPaper, tellStory } from "./garage";
import { Guns } from "./guns";
import { lang, setLang, t, type Key } from "./i18n";
import { Settings } from "./menu";
import { cityMaterials, skylineMaterial, U, uGore } from "./materials";
import { PAY, SPECS, earn, gun, loadOwn, maxHp, own, saveOwn, type CarId } from "./own";
import { Props } from "./props";
import { Pipeline, QUALITY, type Quality, type Tier } from "./render";
import { Sound } from "./sound";
import { beam } from "./textures";
import { angDiff, clamp, damp, lerp } from "./util";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const haptic = { impact: (k: "light" | "medium" | "heavy") => { if (conf.vib) raw.impact(k); }, notify: (k: "error" | "success") => { if (conf.vib) raw.notify(k); } };
type Mode = "menu" | "drive" | "pause" | "over";
let mode: Mode = "menu";

// ---------- Telegram shell ----------
type Full = { requestFullscreen?(): void; disableVerticalSwipes?(): void; enableClosingConfirmation?(): void; disableClosingConfirmation?(): void; setHeaderColor?(c: string): void; setBackgroundColor?(c: string): void; isVersionAtLeast(v: string): boolean; platform: string; initData: string; BackButton?: { show(): void; hide(): void; onClick(f: () => void): void } };
const app = tg() as (ReturnType<typeof tg> & Full) | undefined;
if (app) { app.ready(); app.expand(); const at = (v: string, f: () => void) => { try { if (app.isVersionAtLeast(v)) f(); } catch { /* unsupported client */ } }; at("6.1", () => { app.setHeaderColor?.("#07090d"); app.setBackgroundColor?.("#07090d"); }); at("7.7", () => app.disableVerticalSwipes?.()); at("8.0", () => { if (/ios|android/.test(app.platform)) app.requestFullscreen?.(); }); }
const guard = (on: boolean) => { try { if (app?.isVersionAtLeast("6.2")) on ? app.enableClosingConfirmation?.() : app.disableClosingConfirmation?.(); } catch { /* */ } };

const canvas = $<HTMLCanvasElement>("view"), sound = new Sound(); sound.preload();
document.addEventListener("gesturestart", (e) => e.preventDefault()); document.addEventListener("contextmenu", (e) => e.preventDefault());

const volume = (v: number) => (v / 100) ** 1.5 * 1.15;
/** Where automatic graphics starts on a phone it has not measured yet, by what the browser tells about the hardware. */
function guess(gl: WebGLRenderingContext | WebGL2RenderingContext): number {
  const ua = navigator.userAgent, cls = /Telegram-Android[^)]*;\s*(LOW|AVERAGE|HIGH)\s*\)/.exec(ua)?.[1], x = gl.getExtension("WEBGL_debug_renderer_info"), gpu = String(x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : ""), mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8, cores = navigator.hardwareConcurrency || 4;
  if (/iPhone|iPad|Macintosh/.test(ua)) return 3; let l = 4; const ad = /Adreno[^0-9]*(\d)(\d\d)/.exec(gpu), mali = /Mali-G(\d+)/.exec(gpu);
  if (ad) l = +ad[1]! >= 8 ? 2 : +ad[1]! === 7 ? (+ad[2]! >= 30 ? 2 : 4) : +ad[1]! === 6 ? (+ad[2]! >= 50 ? 3 : 5) : 6; else if (mali) { const n = +mali[1]!; l = n >= 700 ? 3 : n >= 600 ? 5 : n >= 77 && n < 100 ? 3 : n >= 71 && n < 77 ? 4 : 6; } else if (/PowerVR|Mali-[T4]|Adreno/.test(gpu)) l = 6; else if (/Xclipse|Immortalis/.test(gpu)) l = 2;
  if (cls === "LOW") l = Math.max(l, 6); if (cls === "AVERAGE") l = Math.max(l, 4); if (mem <= 3 || cores <= 4) l = Math.max(l, 6); return l;
}

async function boot() {
  await Promise.all([load(), loadOwn()]); setLang(conf.lang); for (const k of ["music", "sfx", "amb"] as const) sound.set(k, volume(conf[k]));
  if (!canvas.getContext("webgl2", { antialias: false, powerPreference: "high-performance", stencil: false, depth: false, alpha: true })) throw new Error("no WebGL2");
  await Promise.race([Promise.all([document.fonts.load("600 74px Oswald", "АПТЕКА"), document.fonts.load("600 60px Oswald", "ОБ’ЇЗД Detour"), document.fonts.load("400 17px Oswald", "Їдь Drive")]), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
  const models = await loadModels(SPECS[own.car].file);
  const mobile = matchMedia("(pointer: coarse)").matches; const tier = (): Tier => (conf.q === "auto" ? autoTier : conf.q); // automatic quality walks along this ladder and remembers where it stopped
  const LADDER = [["high", 1], ["high", 0.8], ["medium", 1], ["medium", 0.82], ["low", 1], ["low", 0.82], ["min", 1], ["min", 0.75]] as const; const kept = loadLevel(); let level = kept >= 0 && kept < LADDER.length ? kept : mobile ? guess(canvas.getContext("webgl2")!) : 0, autoTier: Tier = LADDER[level]![0], dyn = conf.q === "auto" ? LADDER[level]![1] as number : 1;
  const r = new THREE.WebGLRenderer({ canvas, context: canvas.getContext("webgl2") as WebGL2RenderingContext, antialias: false, powerPreference: "high-performance", stencil: false, depth: false }); r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = true;
  let qKey = "", qNow: Quality = QUALITY[tier()];
  /** The level with the player's own choices on top; the same object while nothing changes. */
  const quality = (): Quality => {
    const k = [tier(), conf.shadow, conf.refl, conf.ao, conf.aa, conf.view, conf.crowd].join(); if (k === qKey) return qNow; qKey = k; const q = { ...QUALITY[tier()] };
    if (conf.shadow) q.shadow = +conf.shadow; if (conf.refl) q.ssr = +conf.refl; if (q.ssr > 20) q.ss = Math.min(q.ss, 1.6); if (conf.ao) q.gi = +conf.ao; if (q.gi) q.gs = Math.min(q.gs, 2.75); if (conf.aa) q.msaa = +conf.aa; if (conf.view) q.far = +conf.view; if (conf.crowd) q.crowd = +conf.crowd; return (qNow = q);
  };
  const pipe = new Pipeline(r, qNow), scene = pipe.scene, cam = new THREE.PerspectiveCamera(60, 1, 0.12, 90); cam.rotation.order = "YXZ";
  const { mats, road, shiny } = cityMaterials();
  // ---------- light ----------
  const es = new THREE.Scene(); es.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), skylineMaterial())); const pm = new THREE.PMREMGenerator(r), env = pm.fromScene(es, 0.01, 0.1, 100).texture; for (const m of shiny) m.envMap = env;
  const hemi = new THREE.HemisphereLight(0x8fa3cc, 0x3a2c22, 0.42); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0x9db2e0, 0.5); sun.castShadow = true; scene.add(sun, sun.target); { const s = sun.shadow.camera; s.left = s.bottom = -34; s.right = s.top = 34; s.near = 1; s.far = 110; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05; }
  const head = new THREE.SpotLight(0xffecd0, 385, 60, 0.62, 0.35, 0.9); head.castShadow = true; head.map = beam(); head.shadow.camera.near = 0.4; head.shadow.bias = -0.0008; head.shadow.normalBias = 0.03; scene.add(head, head.target);
  U.uLamps.value = Array.from({ length: 6 }, () => new THREE.Vector4());
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), road); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.renderOrder = 1; scene.add(ground);

  const city = new City(scene, mats), car = new Car(models.car, own.car); car.env = env; scene.add(car.group); const blobs = new Blobs(); scene.add(blobs); const fx = new Effects(pipe, scene); const wind = U.uWind.value; uGore.value = conf.blood ? 1 : 0;
  // ---------- game state ----------
  const HARD = { easy: [0.6, 360, 0, 1], normal: [1, 240, 0, 1], hard: [1.5, 140, 0.2, 4 / 3] } as const, level3 = () => HARD[conf.diff as keyof typeof HARD] ?? HARD.normal; // damage, seconds to full heat, heat at the start, points
  const st = { hp: maxHp(own.car), max: maxHp(own.car), gain: 0, look: 0, score: 0, dist: 0, kills: 0, civ: 0, t: 0, hurt: 0, safe: 0, shake: 0, near: 0, far: 9, beat: 0, danger: 0, lastVer: -1, slow: 1, crow: 20, rec: false };
  let toastT = 0; const toast = (s: string) => { const e = $("toast"); e.textContent = s; e.classList.add("on"); toastT = 2; };
  const damage = (v: number) => { if (mode !== "drive") return; st.hp -= v * level3()[0]; st.hurt = Math.min(1, st.hurt + v * 0.05); st.safe = 0; if (st.hp <= 0) finish(); };
  const shake = (k: number) => { st.shake = Math.max(st.shake, k); };
  const money = (n: number) => { n = Math.round(n * level3()[3]); earn(n); st.gain = Math.max(0, st.gain + n); if (n > 2) sound.play("coin", { gain: 0.22, wet: 0 }); return n; };
  const repair = (share: number) => { const was = Math.max(1, st.max - st.hp), add = Math.min(st.max * share, st.max - st.hp); st.hp += add; car.heal(1 - (st.max - st.hp) / was); if (add >= 1) toast(t("fixed", Math.round(add))); };
  /** A zombie less, thanks to the player. */
  const kill = (a: Agent, pay: number) => { st.kills++; st.score += 25 * level3()[3]; events.felled(a); if (a.brute) { const n = money(a.stalk ? PAY.stalker : PAY.giant); toast(`${t(a.stalk ? "ok_stalker" : "ok_giant")}  +${n}`); toastT = 2.6; } else money(pay + (a.runner ? PAY.runner : 0)); };
  const explode = (p: THREE.Vector3, r: number, harm: boolean) => {
    fx.explosion(p, r); const l = car.local(p.x, p.z), d = Math.hypot(l.x, l.z); sound.play("blast", { x: p.x, z: p.z, gain: 2.6, max: 120, gap: 0 }); sound.dip(0.5); shake(clamp(1.4 - d / 30, 0, 1)); if (d < 25) haptic.impact("heavy"); props.blast(p.x, p.z, r); crowd.blast(p.x, p.z, r);
    if (harm && d < r + 2) { const k = 1 - Math.max(0, d - 2) / r; damage(26 * k); car.dent(p.x, p.z, 0.8, 0.2 * k); const a = Math.atan2(p.x - car.x, p.z - car.z); car.vx -= (Math.sin(a) * 5 * k) / car.push; car.vz -= (Math.cos(a) * 5 * k) / car.push; }
  };
  const props = new Props(scene, {
    knock: (t, x, z, s) => { const g = clamp(s / 9, 0.15, 1); if (t === "bin") { sound.play("bin", { x, z, gain: g }); sound.play("trash", { x, z, gain: g * 0.6 }); } else if (t === "can") sound.play("metal", { x, z, gain: g }); else if (t === "tin" || t === "bottle") sound.play("metal", { x, z, gain: g * 0.22, rate: 1.9 + Math.random() * 0.4 }); else sound.play(t === "bag" ? "trash" : "leaves", { x, z, gain: g * 0.8 }); if (t === "bin" || t === "can") { st.shake = Math.max(st.shake, g * 0.35); if (mode === "drive" && s > 4) haptic.impact("light"); } },
    lamp: (x, z) => { sound.play("crash", { x, z, gain: 0.8 }); sound.play("metal", { x, z, gain: 0.8, rate: 0.7 }); fx.sparks(x, 2.6, z, 34, car.vx, car.vz); st.shake = 0.8; car.dent(x, z, 0.6, 0.06); damage(2.5); haptic.impact("heavy"); },
    carHit: (s, x, z, w) => { car.dent(x, z, 0.6 + Math.random() * 0.3, s * 0.014); if (w.armed && s > 2.5) { w.armed = false; w.alarm = 12 + Math.random() * 14; } sound.play("crash", { x, z, gain: clamp(s / 11, 0.25, 1) }); fx.sparks(x, 0.7, z, Math.min(30, s * 3), car.vx, car.vz); st.shake = Math.max(st.shake, clamp(s / 11, 0.2, 1)); if (s > 3) damage((s - 3) * 1.1); haptic.impact("medium"); },
    fix: (k) => { if (mode !== "drive" || st.hp > st.max - 1) return false; repair(0.3); sound.play("repair", { gain: 0.8 }); fx.light(new THREE.Vector3(k.x, 1.1, k.z), 6, 0x59ff80); return true; },
    beep: (x, z) => sound.play("horn", { x, z, gain: 0.8, rate: 1.7, max: 60, gap: 0.3 }),
  });
  const crowd = new Crowd(models.people, scene, {
    hit: (a, s) => { const g = clamp(s / 11, 0.35, 1); sound.play("flesh", { x: a.x, z: a.z, gain: g * 1.1, wet: 0.15 }); if (conf.blood) fx.blood(a.x, 0.9, a.z, car.vx * 0.7, car.vz * 0.7, 9); if (conf.blood) U.uBlood.value = Math.min(1, U.uBlood.value + 0.07); car.shove(0.955); car.dent(a.x, a.z, 0.7 + Math.random() * 0.4, 0.012); st.shake = Math.max(st.shake, 0.45); if (mode !== "drive") return; haptic.impact("heavy"); if (a.zombie) { kill(a, PAY.ram); damage(0.7); } else { st.civ++; st.score = Math.max(0, st.score - 100); events.ranOver(a); toast(t("human", -money(PAY.human))); sound.play(crowd.sex(a) === "male" ? "manHit" : "womanScream", { x: a.x, z: a.z }); } },
    scream: (a, k) => { const m = crowd.sex(a) === "male"; sound.play(m ? "manScream" : "womanScream", { x: a.x, z: a.z, gain: k === "caught" ? 1.15 : 0.85, gap: 0.35, rate: 0.9 + a.seed * 0.22, wet: 0.5 }); },
    groan: (a, at) => sound.play(at ? "zombieAttack" : "zombie", { x: a.x, z: a.z, gain: at ? 0.95 : 0.75, gap: 0.25, rate: 0.82 + a.seed * 0.4, wet: 0.4 }),
    claw: (a) => { sound.play("metal", { x: a.x, z: a.z, gain: 0.4, rate: 0.6 + Math.random() * 0.2 }); damage(a.brute ? 4 : 1.5); shake(a.brute ? 0.7 : 0.2); car.dent(a.x, a.z, 0.8, a.brute ? 0.05 : 0.01); },
    step: (a) => { if (a.brute) { sound.play("stomp", { x: a.x, z: a.z, gain: 1.5, gap: 0.1, max: 60 }); shake(0.22 * clamp(1 - Math.hypot(a.x - car.x, a.z - car.z) / 24, 0, 1)); } else sound.play("step", { x: a.x, z: a.z, gain: 0.55, gap: 0.07, wet: 0.2, max: 24 }); },
    turned: (a) => sound.play("zombieAttack", { x: a.x, z: a.z, gain: 0.9, wet: 0.5 }),
    killed: (a, how) => {
      if (how === "cut") { sound.play("cut", { x: a.x, z: a.z, gain: 1.1 }); car.shove(0.972 + 0.005 * gun("blades", "sharp")); shake(0.25); if (conf.blood) U.uBlood.value = Math.min(1, U.uBlood.value + 0.1); } else if (how === "shot") sound.play("flesh", { x: a.x, z: a.z, gain: 0.5 });
      if (conf.blood && how !== "blast") fx.blood(a.x, a.y + 0.9, a.z, a.vx * 0.7, a.vz * 0.7, how === "cut" ? 12 : 5); if (mode !== "drive") return; if (events.acts.helping) events.felled(a); else kill(a, PAY[how]);
    },
    fell: (a) => { sound.play("fall", { x: a.x, z: a.z, gain: 1.8, max: 70 }); if (conf.blood) fx.blood(a.x, 0.3, a.z, 0, 0, 14); if (Math.hypot(a.x - car.x, a.z - car.z) < 9) shake(0.3); },
    rammed: (a, s) => { sound.play("crash", { x: a.x, z: a.z }); sound.play("flesh", { x: a.x, z: a.z }); shake(1); haptic.impact("heavy"); car.dent(a.x, a.z, 0.9, 0.12); damage(3 + s * 0.5); },
  });
  const guns = new Guns(scene, car, crowd, fx, sound), events = new Events({ scene, car, crowd, props, fx, sound, pipe }); guns.onBoom = (p, r) => explode(p, r, false); events.onBoom = (p, r) => explode(p, r, true); guns.onClip = (empty) => sound.play(empty ? "empty" : "loaded", { gain: 0.5, wet: 0.1 }); guns.fit();
  events.onBegin = (k) => { if (k === "dark" || k === "mist" || k === "horde" || k === "giant" || k === "stalker") st.danger = Math.max(st.danger, 0.5); haptic.impact("light"); };
  events.onEnd = (k, ok, pay) => {
    if (mode !== "drive") return; if (ok) { if (pay > 0) { toast(`${t(`ok_${k}` as Key)}  +${money(pay)}`); toastT = 2.6; sound.play("buy", { gain: 0.6, wet: 0.1 }); haptic.notify("success"); } if (k === "drop" || k === "army") { repair(k === "drop" ? 0.4 : 0.25); guns.ammo = guns.mag; guns.reload = 0; } } else if (k === "drop" || k === "rescue" || k === "army" || k === "stalker") { toast(t(`no_${k}`)); toastT = 2.6; }
  };
  events.onNear = () => { toast(t("note_near")); toastT = 2.6; }; events.onNote = (n) => { own.notes.push(n); money(PAY.note); void saveOwn(); mode = "pause"; ctl.release(); sound.play("paper", { gain: 0.9, wet: 0 }); sound.muffled = 0.6; reading = true; showPaper(n); show("paper"); }; car.onWipe = () => { if (mode === "drive" && car.inside) sound.play("leaves", { gain: 0.12, rate: 0.6, wet: 0 }); };
  car.onCrash = (i, x, z) => { sound.play("crash", { x, z, gain: clamp(i / 10, 0.15, 1), gap: 0.2 }); if (i > 3) { fx.sparks(x, 0.7, z, Math.min(26, i * 3), car.vx, car.vz); haptic.impact("medium"); } car.dent(x, z, 0.55 + Math.random() * 0.4, i * 0.017); st.shake = Math.max(st.shake, clamp(i / 10, 0, 1)); if (i > 5) { sound.dip(0.5); sound.play("glass", { x, z, gain: clamp(i / 14, 0.3, 0.9), gap: 0.8 }); } if (i > 3) damage((i - 3) * 1.3); };
  sound.blocked = (x, z) => { const dx = x - cam.position.x, dz = z - cam.position.z, d = Math.hypot(dx, dz); return rayWall(cam.position.x, cam.position.z, dx / d, dz / d, d) < d - 1; };
  /** Somewhere in the city: gunfire, breaking glass, a scream. */
  const faraway = () => { const a = Math.random() * 6.28, d = 34 + Math.random() * 20, x = car.x + Math.sin(a) * d, z = car.z + Math.cos(a) * d, k = Math.random(), o = { x, z, max: 90, bus: "amb" as const, wet: 0.7 }; if (k < 0.5) { let t = 0; for (let n = 2 + Math.floor(Math.random() * 5); n > 0; n--) { sound.play("shot", { ...o, gain: 2.6, delay: t, gap: 0 }); t += 0.16 + Math.random() * 0.5; } } else if (k < 0.75) sound.play("glass", { ...o, gain: 2 }); else sound.play(Math.random() < 0.5 ? "womanScream" : "manScream", { ...o, gain: 2.2 }); };
  fx.onThunder = (d, near) => sound.play("thunder", { delay: d, gain: 0.35 + near * 0.65, i: near > 0.5 ? [0, 1, 2][Math.floor(Math.random() * 3)]! : 3, rate: 0.85 + Math.random() * 0.25, bus: "amb", wet: 0.3 });

  // ---------- sizes and quality ----------
  scene.traverse((o) => { const m = (o as THREE.Mesh).material; for (const k of Array.isArray(m) ? m : m ? [m] : []) if ((k as THREE.MeshStandardMaterial).isMeshStandardMaterial) (k as THREE.MeshStandardMaterial).envMap = env; });
  let ui: Settings | undefined;
  const fov = () => (car.inside && mode !== "menu" ? (innerWidth < innerHeight ? 80 : 60) : innerWidth < innerHeight ? 72 : 54);
  const applyQuality = () => {
    const q = quality(), w = innerWidth, h = innerHeight, dpr = devicePixelRatio || 1, k = conf.res ? (dpr * +conf.res) / 100 : Math.min(q.scale, dpr) * dyn; sun.castShadow = q.shadow > 0; head.castShadow = q.shadow > 256; r.setPixelRatio(1); r.setSize(Math.round(w * k), Math.round(h * k), false); pipe.setup(Math.round(w * k), Math.round(h * k), q); pipe.film.value = conf.film ? 1 : 0;
    cam.aspect = w / h; cam.fov = fov(); cam.far = q.far * 1.08; U.uFar.value = VIEW.far = city.far = q.far; VIEW.lod = q.lod; VIEW.t = Math.tan((cam.fov * Math.PI) / 360) * cam.aspect * 1.12; cam.updateProjectionMatrix(); for (const s of [sun, head]) { const n = s === sun ? Math.max(512, q.shadow) : Math.min(1024, q.shadow); if (!s.castShadow) continue; if (s.shadow.mapSize.x !== n) { s.shadow.mapSize.set(n, n); s.shadow.map?.dispose(); s.shadow.map = null; } }
    SUN.dynamic = q.name === "high" || q.name === "ultra"; sun.shadow.autoUpdate = SUN.dynamic; sun.shadow.needsUpdate = true; U.uLampN.value = q.lights; for (let i = q.lights; i < 6; i++) U.uLamps.value[i]!.set(0, -50, 0, 0); crowd.max = q.crowd; fx.quality(q.lights, q.rain, q.parts); props.quality(q.leaves); car.furnish(q.name !== "min" && q.name !== "low"); ui?.size();
  };
  /** From the driver's seat or from above. */
  const seat = (on: boolean) => { car.view(on); guns.inside(on); cam.near = on ? 0.06 : 0.12; cam.fov = fov(); VIEW.t = Math.tan((cam.fov * Math.PI) / 360) * cam.aspect * 1.12; cam.updateProjectionMatrix(); camReady = false; if (on) st.near = 0; };
  addEventListener("resize", applyQuality); applyQuality();

  // ---------- controls ----------
  const ctl = new Controls(), { keys, touch } = ctl; ctl.layout(); ctl.onNoTilt = () => { toast(t("tiltOff")); toastT = 3.5; };
  addEventListener("keydown", (e) => { if (e.repeat) return; keys.add(e.code); if (e.code === "Escape") back(); if (e.code === "KeyC" && mode === "drive") $("view2").click(); if (e.code === "KeyH" && mode === "drive") honk(); if (/Arrow|Space/.test(e.code) && mode === "drive" && at === null) e.preventDefault(); }); addEventListener("keyup", (e) => keys.delete(e.code));

  // ---------- screens ----------
  let at: string | null = "menu", reading = false; const inTg = insideTelegram() && app?.isVersionAtLeast("6.1") ? app.BackButton : undefined;
  const show = (id: string | null) => { at = id; for (const s of ["menu", "paused", "over", "settings", "credits", "garage", "story", "paper", "notes"]) $(s).hidden = s !== id; $("hud").hidden = !(mode === "drive" && id === null); id === "settings" || id === "credits" || id === "paused" || id === "garage" || id === "story" || id === "paper" || id === "notes" ? inTg?.show() : inTg?.hide(); };
  const base = () => (mode === "pause" ? "paused" : mode === "over" ? "over" : "menu"), best = () => { $("best").textContent = conf.best ? `${t("best")} ${conf.best}` : ""; $("purse").textContent = $("purse2").textContent = `${own.coins}`; };
  /** One step back, wherever the player is: the header button, Telegram's own back button and Escape. */
  const back = () => { if (at === "paper") { if (reading) { reading = false; resume(); } else show("notes"); } else if (at === "story") storyEnd(); else if (at === "garage") leaveGarage(); else if (at === "notes") show(base()); else if (at === "credits") show("settings"); else if (at === "settings") { void save(); show(base()); } else if (at === "paused") resume(); else if (mode === "drive") pause(); };
  const garage = new Garage({ show: refit, look: () => car.dress(), fit: () => { void refit(garage.seen); }, sound: (ok) => { void sound.start(); if (ok) sound.play("buy", { gain: 0.7, wet: 0 }); else sound.play("empty", { gain: 0.3, wet: 0 }); } });
  /** Puts together the car the player drives, or the one on display. */
  async function refit(c: CarId) { const p = await loadCar(SPECS[c].file); car.use(p, c); guns.fit(); st.max = st.hp = maxHp(c); applyShadow(); }
  const applyShadow = () => { sun.shadow.needsUpdate = true; };
  const openGarage = () => { if (mode !== "menu") toMenu(); garage.tab = "car"; garage.open(); show("garage"); void sound.start(); }; const leaveGarage = () => { if (garage.seen !== own.car) void refit(own.car); best(); show("menu"); };
  $("shop").onclick = openGarage; $("shop2").onclick = openGarage; $("pnext").onclick = () => back(); let after = false; const storyEnd = () => { own.story = true; void saveOwn(); show("menu"); if (after) { after = false; start(); } }; $("tale").onclick = () => { void sound.start(); after = false; tellStory(storyEnd); show("story"); };
  inTg?.onClick(back); document.querySelectorAll<HTMLElement>("[data-back]").forEach((b) => (b.onclick = back)); document.querySelectorAll<HTMLElement>("[data-open]").forEach((b) => (b.onclick = () => { void sound.start(); if (b.dataset.open === "notes") listPapers((n) => { showPaper(n); sound.play("paper", { gain: 0.8, wet: 0 }); show("paper"); }); show(b.dataset.open!); }));
  const far = (m: number) => (conf.unit === "mi" ? `${(m / 1609.34).toFixed(2)} ${t("mi")}` : `${Math.floor(m)} ${t("m")}`);
  const stats = () => { $("stats").replaceChildren(...([["score", Math.floor(st.score) + (st.rec ? `, ${t("record")}` : "")], ["earned", st.gain], ["distance", far(st.dist)], ["kills", st.kills], ["civ", st.civ]] as [Key, string | number][]).flatMap(([k, v]) => { const a = document.createElement("dt"), b = document.createElement("dd"); a.textContent = t(k); b.textContent = String(v); return [a, b]; })); };
  ui = new Settings($("tabs"), $("rows"), $("langs"), {
    graphics: applyQuality, credits: () => show("credits"), level: () => ctl.level(), size: () => { const d = devicePixelRatio || 1; return [`${r.domElement.width}×${r.domElement.height}`, `${Math.round(innerWidth * d)}×${Math.round(innerHeight * d)}`]; },
    controls: () => { ctl.release(); void ctl.sensor(false).then(() => ctl.sensor(true)); ctl.layout(); }, volume: (k) => sound.set(k, volume(conf[k])),
    changed: (k) => { if (k === "sfx") { void sound.start(); sound.play("womanScream", { gain: 0.6 }); } if (k === "q") dyn = conf.q === "auto" ? LADDER[level]![1] : 1; if (k === "fps") $("fps").hidden = !conf.fps; if (k === "blood") { uGore.value = conf.blood ? 1 : 0; if (!conf.blood) U.uBlood.value = 0; } if (k === "inside" && mode !== "menu") seat(conf.inside); if (k === "lang" || k === "unit") { best(); if (mode === "over") stats(); hudT = 0; } if (k === "weather") fx.weather = conf.weather as typeof fx.weather; if (k === "vib") haptic.impact("medium"); },
  });
  $("fps").hidden = !conf.fps; fx.weather = conf.weather as typeof fx.weather;
  const reset = () => { rise(); events.reset(); guns.reset(); const s = (Math.random() * 1e6) | 0; setSeed(s); city.clear(); props.clear(); crowd.clear(); fx.clear(); const z = zStreet(0) + 24; st.max = maxHp(own.car); car.reset(xStreet(0, 0), z, 0); { const p = { x: car.x, z: car.z }; collide(p, 1.2); car.x = p.x; } for (let k = 0; k < 40; k++) city.update(car.x, car.z, 1e4); reveal = 1e9; Object.assign(VIEW, { x: car.x, z: car.z, fx: 0, fz: 1 }); Object.assign(st, { hp: st.max, gain: 0, score: 0, dist: 0, kills: 0, civ: 0, t: 0, hurt: 0, safe: 0, shake: 0, lastVer: -1, slow: 1, rec: false }); U.uBlood.value = 0; crowd.heat = level3()[2]; crowd.populate(car, 14, 60); camReady = false; };
  const start = () => { void sound.start(); if (!own.story && !location.hash.includes("test")) { after = true; void ctl.sensor(true); tellStory(storyEnd); show("story"); return; } if (st.t > 0) reset(); mode = "drive"; st.near = 1; show(null); guard(true); void ctl.sensor(true); ctl.rest(); ctl.lock(true); if (conf.inside) seat(true); toast(t(mobile ? ctl.mode === "tilt" ? ({ one: "hOne", two: "hintTilt", auto: "hAuto", lean: "hLean" } as const)[conf.ped] : ({ strip: "hintStrip", buttons: "hintButtons", swipe: "hintSwipe", wheel: "hintWheel" } as const)[ctl.mode] : "hintKeys")); toastT = 4.5; if (Math.random() < 0.9) setTimeout(() => sound.play("boom", { gain: 0.6, bus: "amb" }), 200); };
  const pause = () => { if (mode !== "drive") return; mode = "pause"; ctl.release(); ctl.lock(false); show("paused"); sound.muffled = 1; }, resume = () => { mode = "drive"; void ctl.sensor(true); ctl.rest(); ctl.lock(true); show(null); sound.muffled = 0; };
  const finish = () => { mode = "over"; guard(false); haptic.notify("error"); sound.play("crash", { gain: 1 }); sound.play("blast", { gain: 0.5, rate: 1.2 }); sound.play("empty", { gain: 0.8, rate: 0.6 }); st.hp = 0; car.health = 0; if (car.inside) seat(false); void saveOwn(); { const p = car.at(0, 0.9, car.meta.lamps[2] * 0.75); events.fires.push({ p, t: 60 }); fx.light(p, 40); for (let i = 0; i < 14; i++) fx.fire(p.x, p.y, p.z, car.vx * 0.5, car.vz * 0.5, 1.1, 1.4); for (let i = 0; i < 8; i++) fx.add({ x: p.x, y: 1, z: p.z, vx: car.vx * 0.4 + Math.random() - 0.5, vy: 2, vz: car.vz * 0.4 + Math.random() - 0.5, life: 3, s0: 0.7, s1: 3.6, a: 0.5, kind: 1 }); } st.rec = Math.floor(st.score) > conf.best; if (st.rec) { conf.best = Math.floor(st.score); void save(); } ctl.release(); ctl.lock(false); void ctl.sensor(false); stats(); setTimeout(() => { if (mode === "over") show("over"); }, 1400); $("hud").hidden = true; best(); };
  const toMenu = () => { mode = "menu"; void saveOwn(); if (car.inside) seat(false); guard(false); ctl.lock(false); void ctl.sensor(false); reset(); best(); show("menu"); sound.muffled = 0; };
  $("play").onclick = start; $("again").onclick = () => { reset(); st.t = 0; start(); }; $("home").onclick = toMenu; $("quit").onclick = toMenu; $("resume").onclick = resume; $("pause").onclick = pause;
  const honk = () => { sound.play("horn", { gain: 0.8, wet: 0.5, gap: 0.5, rate: SPECS[car.id].tone }); crowd.horn = 6; }; $("horn").onclick = honk; $("view2").onclick = () => { conf.inside = !conf.inside; void save(); seat(conf.inside); };
  document.addEventListener("visibilitychange", () => { if (document.hidden) { pause(); void saveOwn(); } sound.suspend(document.hidden); last = 0; });

  // ---------- frame ----------
  let camReady = false, camYaw = 0, last = 0, acc = 0, frames = 0; const cp = new THREE.Vector3(), ct = new THREE.Vector3(), hp3 = new THREE.Vector3();
  const lampList: [number, number, number, number, number][] = [], v3 = new THREE.Vector3();
  const lamps = () => { // the nearest street lamps light the scene
    const n = pipe.q.lights, px = cam.position.x + VIEW.fx * 13, pz = cam.position.z + VIEW.fz * 13, c = lampList, M = cam.matrixWorldInverse; c.length = 0;
    for (const s of props.lamps) { const dx = s.l.x - px, dz = s.l.z - pz; if (dx * dx + dz * dz > 1700) continue; const k = props.head(s, hp3); c.push([Math.hypot(hp3.x - px, hp3.z - pz), hp3.x, hp3.y, hp3.z, k]); } c.sort((a, b) => a[0] - b[0]); const edge = c[n]?.[0] ?? 40;
    for (let i = 0; i < n; i++) { const v = U.uLamps.value[i]!, w = U.uLampV.value[i]!, q = c[i]; if (!q) { v.set(0, -50, 0, 0); w.w = 0; continue; } const k = q[4] * clamp((edge - q[0]) / 4, 0, 1); v.set(q[1], q[2], q[3], k); v3.set(q[1], q[2], q[3]).applyMatrix4(M); w.set(v3.x, v3.y, v3.z, 72 * k); }
    U.uDownV.value.set(0, -1, 0).transformDirection(M);
  };
  const point = (i: number, p: THREE.Vector3, k: number) => { v3.copy(p).applyMatrix4(cam.matrixWorldInverse); U.uPtV.value[i]!.set(v3.x, v3.y, v3.z, k); };
  let reveal = 0;
  const step = (dt: number) => {
    const live = mode === "drive", inp: Input = live ? ctl.read() : mode === "over" ? { steer: 0, gas: 0, brake: car.speed > 0.7 ? 0.4 : 0 } : { steer: 0, gas: 0, brake: 0 }; const ox = car.x, oz = car.z;
    if (mode !== "menu") { car.update(dt, inp); st.t += dt; } else car.update(dt, inp);
    car.health = clamp(st.hp / st.max, 0, 1); car.assist = conf.assist; car.wear(1 - car.health); car.wipers_(dt, U.uRain.value); city.update(car.x, car.z, 1.6, car.vx * 1.5, car.vz * 1.5); if (city.version !== st.lastVer) { st.lastVer = city.version; props.sync(city.chunks, car.x, car.z); }
    const k = 1 + 0.4 * Math.sin(U.uTime.value * 0.31); wind.set(0.9 * k, 0.45 * k + 0.3 * Math.sin(U.uTime.value * 0.17));
    props.update(dt, car, cam.position, wind, (q) => car.shove(q), (x, z) => { car.x += x; car.z += z; }); crowd.cars = props.wrecks; crowd.update(dt, car, mode !== "menu"); crowd.populate(car, 34, 1); guns.update(dt, live); events.update(dt, live);
    if (live) { const d = Math.hypot(car.x - ox, car.z - oz); if (d < 3) { const was = Math.floor(st.dist / 1000); st.dist += d; st.score += d * 0.4 * level3()[3]; if (Math.floor(st.dist / 1000) > was) money(PAY.km); } crowd.heat = clamp(level3()[2] + st.t / level3()[1], 0, 1); st.safe += dt; const share = st.hp / st.max; U.uBlood.value *= Math.exp(-dt * 0.006 * U.uRain.value); st.far -= dt; if (st.far < 0) { st.far = 9 + Math.random() * 20; faraway(); } let z = 0; for (const a of crowd.agents) if (a.zombie && !a.dead) z += Math.max(0, 1 - Math.hypot(a.x - car.x, a.z - car.z) / 24); st.danger = damp(st.danger, clamp(z / 4 + (share < 0.3 ? 0.4 : 0), 0, 1), 0.7, dt); st.beat -= dt; if (share < 0.35 && st.beat < 0) { st.beat = 0.62 + share * 1.4; sound.play("heart", { gain: 0.9, rate: 1, wet: 0 }); } st.crow -= dt; if (st.crow < 0) { st.crow = 25 + Math.random() * 40; sound.play("crow", { gain: 0.5, x: car.x + 20 - Math.random() * 40, z: car.z + 25 }); } }
    if (st.hp < st.max * 0.45 && mode !== "menu") { acc += dt * (st.hp < st.max * 0.2 ? 14 : 6); while (acc > 1) { acc--; const p = car.at((Math.random() - 0.5) * 0.7, 1.15, car.meta.lamps[2] * 0.72); fx.add({ x: p.x, y: p.y, z: p.z, vx: car.vx * 0.5, vy: 1, vz: car.vz * 0.5, kind: 1, life: 2, s0: 0.3, s1: 1.8, a: 0.4 }); } }
    const sp = Math.abs(car.speed); if (sp > 6 && Math.random() < dt * sp * 1.6) { const s = Math.random() < 0.5 ? 1 : -1, p = car.at(s * car.meta.track, 0.12, -car.hl * 0.72); fx.add({ x: p.x, y: p.y, z: p.z, vx: car.vx * 0.45 + (Math.random() - 0.5), vy: 0.9, vz: car.vz * 0.45 + (Math.random() - 0.5), life: 0.55, s0: 0.25, s1: 1.1 + sp * 0.03, a: 0.08 + U.uRain.value * 0.12 }); }
    if (Math.random() < dt * (3 + inp.gas * 9)) { const p = car.at(car.meta.pipe[0], car.meta.pipe[1], -Math.abs(car.meta.pipe[2])); fx.add({ x: p.x, y: p.y, z: p.z, vx: car.vx * 0.6 - Math.sin(car.yaw) * 0.8, vy: 0.25, vz: car.vz * 0.6 - Math.cos(car.yaw) * 0.8, life: 1.1, s0: 0.1, s1: 0.8, a: 0.16 }); }
  };
  const camera = (dt: number) => {
    const sp = clamp(Math.abs(car.speed) / 20, 0, 1), menu = mode === "menu"; st.shake = Math.max(0, st.shake - dt * 2.2);
    if (menu) { const a = car.yaw + Math.PI + 2.55 + Math.sin(U.uTime.value * 0.11) * 0.35, d = cam.aspect < 1 ? 6.9 : 6, q = Math.min(d, rayWall(car.x, car.z, Math.sin(a), Math.cos(a), d + 1) - 0.5); cp.set(car.x + Math.sin(a) * q, 1.05, car.z + Math.cos(a) * q); ct.set(car.x, cam.aspect < 1 ? 0.35 : 0.9, car.z); if (cam.aspect >= 1) { ct.x += Math.cos(a) * -1.6; ct.z += Math.sin(a) * 1.6; } camYaw = a + Math.PI; cam.position.copy(cp); camReady = false; if (at === "garage") { const a2 = car.yaw + 0.65 + Math.sin(U.uTime.value * 0.16) * 0.55, up = cam.aspect < 1, d2 = car.id === "apc" ? 9.4 : 7.4, q2 = Math.min(d2, rayWall(car.x, car.z, Math.sin(a2), Math.cos(a2), d2 + 1) - 0.5); cam.position.set(car.x + Math.sin(a2) * q2, 2.3, car.z + Math.cos(a2) * q2); ct.set(car.x, up ? -1.7 : 0.9, car.z); if (!up) { ct.x += Math.cos(a2) * 2; ct.z -= Math.sin(a2) * 2; } camYaw = a2 + Math.PI; } }
    else if (car.inside) { // the driver's head: looks into the bend and nods a little when braking
      car.eye(cam.position); st.look = damp(st.look, clamp(car.steer * 0.62, -0.42, 0.42), 5, dt); camYaw = car.yaw + st.look; const s = conf.shake ? st.shake ** 2 * 0.03 + sp * 0.0012 : 0, q = U.uTime.value * 34; cam.position.y += Math.sin(q * 1.31) * s; const e = cam.aspect < 1 ? -0.1 : -0.04; ct.set(cam.position.x + Math.sin(camYaw) * 10, cam.position.y + e * 10 + Math.sin(q) * s * 20, cam.position.z + Math.cos(camYaw) * 10); }
    else {
      const back = car.speed < -1.5; if (!camReady) { camYaw = car.yaw; camReady = true; } camYaw += angDiff(car.yaw, camYaw) * (1 - Math.exp(-(back ? 2 : 4.2) * dt)); const zoom = conf.cam === "near" ? 0.82 : conf.cam === "far" ? 1.2 : 1, d = ((cam.aspect < 1 ? 8.6 : 7.8) + sp * 1.4) * zoom, bx = -Math.sin(camYaw), bz = -Math.cos(camYaw), w = Math.min(d, rayWall(car.x, car.z, bx, bz, d + 1) - 0.4), h = 6.1 * zoom + sp * 0.5 + (d - w) * 0.35; const p = { x: car.x + bx * w, z: car.z + bz * w }; collide(p, 0.35); cp.set(p.x, h, p.z);
      if (st.near > 0) { st.near = Math.max(0, st.near - dt * 0.8); const e = st.near ** 2 * (3 - 2 * st.near); cam.position.lerp(cp, 1 - e * 0.985); } else cam.position.set(cp.x, damp(cam.position.y, cp.y, 6, dt), cp.z); ct.set(car.x - bx * (4.6 + sp * 2.5), 0.9, car.z - bz * (4.6 + sp * 2.5));
      const s = conf.shake ? st.shake ** 2 * 0.16 + sp * sp * 0.006 : 0, t = U.uTime.value * 34; cam.position.x += Math.sin(t) * s; cam.position.y += Math.sin(t * 1.31 + 2) * s; ct.y += Math.sin(t * 0.9) * s * 1.5;
    }
    cam.lookAt(ct); cam.updateMatrixWorld(); VIEW.x = cam.position.x; VIEW.z = cam.position.z; const l = Math.hypot(ct.x - cam.position.x, ct.z - cam.position.z) || 1; VIEW.fx = (ct.x - cam.position.x) / l; VIEW.fz = (ct.z - cam.position.z) / l;
  };
  const contact = () => { // soft dark spots stand in for the moving shadows of the sky light
    blobs.begin(); blobs.put(car.x, car.z, car.yaw, car.hw * 2.75, car.hl * 2.45, 0.8); for (const a of crowd.agents) if (seen(a.x, a.z, 1.5)) blobs.put(a.x, a.z, 0, a.dead ? 1.5 : 0.95, a.dead ? 1.5 : 0.95, a.dead ? 0.45 : 0.6); props.blobs(blobs.put); blobs.end();
  };
  const draw = (dt: number) => {
    U.uTime.value = (U.uTime.value + dt) % 3600; camera(dt); crowd.pose(); events.acts.dress();
    // lights
    const o = 1 / 1.4, gx = car.x + Math.sin(camYaw) * 12, gz = car.z + Math.cos(camYaw) * 12; if (SUN.dynamic || Math.hypot(gx - sun.target.position.x, gz - sun.target.position.z) > 7) { const sx = Math.round(gx), sz = Math.round(gz); sun.target.position.set(sx, 0, sz); sun.position.set(sx + 26 * o, 62 * o, sz + 34 * o); sun.shadow.needsUpdate = true; } sun.intensity = 0.5 + U.uFlash.value * 7; hemi.intensity = 0.42 + U.uFlash.value * 1.6;
    const on = mode === "over" ? (Math.sin(U.uTime.value * 31) > 0.3 ? 0.5 : 0.1) : 1, p = car.at(0, car.meta.lamps[1] + 0.28, car.meta.lamps[2] + 0.1), f = car.at(0, 0.1, 13); head.position.copy(p); head.target.position.copy(f); head.intensity = 385 * on * lerp(0.35, 1, clamp((rayWall(p.x, p.z, Math.sin(car.yaw), Math.cos(car.yaw), 9) - 1) / 7, 0, 1)); U.uHeadPos.value.copy(p); U.uHeadDir.value.set(f.x - p.x, f.y - p.y, f.z - p.z).normalize(); U.uHead.value = on; car.glow("lamp", 7 * on); head.color.setRGB(1, 0.85, 0.63).multiply(car.lampTint); U.uFar.value = lerp(pipe.q.far, 27, events.thick);
    const wd = rayWall(car.x, car.z, Math.sin(car.yaw), Math.cos(car.yaw), 34) - 2.4; point(1, car.at(0, 1.3, 2.4 + Math.max(0.3, wd - 1.4)), (on * 6 * clamp(1 - wd / 32, 0, 1) * clamp(wd / 5, 0.15, 1)) / (1 + wd * 0.06)); if (guns.flash > 0 && fx.lamp.k < 9) { fx.lamp.k = 9; fx.lamp.p.copy(guns.muzzle); fx.lamp.c.setHex(0xffb85c); }
    if (fx.lamp.k > 1.5) { point(0, fx.lamp.p, fx.lamp.k); U.uPtC.value[0]!.copy(fx.lamp.c); } else if (car.inside) { const e = car.meta.eye; point(0, car.at(0, e[1] + 0.1, e[2] + 0.15), 0.5 + 0.12 * U.uFlash.value); U.uPtC.value[0]!.setRGB(1, 0.72, 0.42); } else { point(0, car.at(0, 0.42, -car.hl - 0.9), car.braking ? 6 : 1.1); U.uPtC.value[0]!.setHex(0xff2010); }
    let up = reveal || 2; reveal = 0; // new blocks reach the GPU a couple of meshes per frame, while the fog still hides them
    for (const c of city.chunks.values()) { const d = dist(c.rect, cam.position.x, cam.position.z); for (const m of c.group.children as THREE.Mesh[]) { const n = m.name; m.visible = d < (n === "near" ? (pipe.q.far > 70 ? 36 : 30) : n === "shadow" ? 40 : n === "paint" ? 40 : pipe.q.far); m.receiveShadow = d < 34; if (n === "detail") m.castShadow = d < 12 && (pipe.q.name === "high" || pipe.q.name === "ultra"); if (m.visible && !m.userData.up) { if (up-- > 0) { m.userData.up = 1; if (n === "shadow") sun.shadow.needsUpdate = true; } else m.visible = false; } } }
    if (!SUN.dynamic) contact(); blobs.visible = !SUN.dynamic; lamps(); fx.update(dt, cam.position, city.chunks.values(), wind, 1); ground.position.set(Math.round(car.x), 0, Math.round(car.z)); st.hurt = Math.max(0, st.hurt - dt * 0.9); pipe.damage.value = st.hurt + (mode === "drive" && st.hp < st.max * 0.25 ? 0.18 + 0.1 * Math.sin(U.uTime.value * 6) : 0);
    pipe.render(cam);
  };
  let hudT = 0; const put = (id: string, v: string) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
  const hud = (dt: number) => { // ten times a second is enough for the eye, and every change costs the browser a layout
    if (toastT > 0 && (toastT -= dt) <= 0) $("toast").classList.remove("on"); if ((hudT -= dt) > 0) return; hudT = 0.1;
    put("score", String(Math.floor(st.score))); put("dist", far(st.dist)); put("speed", String(Math.round(Math.abs(car.speed) * (conf.unit === "mi" ? 2.237 : 3.6)))); put("unit", t(conf.unit === "mi" ? "mph" : "kmh")); $("hp").style.transform = `scaleX(${clamp(st.hp / st.max, 0, 1)})`; $("hp").parentElement!.classList.toggle("low", st.hp < st.max * 0.3);
    const bar = (id: string, k: number, cls: string, on: boolean) => { const e = $(id); (e.firstElementChild as HTMLElement).style.transform = `scaleX(${k.toFixed(3)})`; e.classList.toggle(cls, on); }; bar("ammo", guns.reload > 0 ? 1 - guns.reload / guns.reloadTime : guns.ammo / guns.mag, "wait", guns.reload > 0); $("shell").hidden = !guns.hasRocket; if (guns.hasRocket) bar("shell", 1 - guns.rocket / guns.rocketTime, "set", guns.rocket <= 0); { const n = $("nuts").lastElementChild!, v = String(own.coins); if (n.textContent !== v) n.textContent = v; }
    const k = events.kind, box = $("event"); box.hidden = !k || k === "burst"; if (box.hidden) return; const [name, sub, bar2] = [box.children[0]!, box.children[1]!, box.children[3] as HTMLElement], g = events.goal, kk = k as Exclude<Kind, "burst">, s1 = t(`e_${kk}`), s2 = t(`s_${kk}`, events.count, k === "army" ? GUARD : HORDE); if (name.textContent !== s1) name.textContent = s1; if (sub.textContent !== s2) sub.textContent = s2; bar2.style.transform = `scaleX(${(events.left / TIME[kk]).toFixed(3)})`; const ar = $("arrow"); ar.style.visibility = g ? "" : "hidden"; if (g) { const dx = g.x - car.x, dz = g.z - car.z; ar.style.setProperty("--a", `${(-angDiff(Math.atan2(dx, dz), camYaw)).toFixed(2)}rad`); const m = far(Math.hypot(dx, dz)); if (ar.lastElementChild!.textContent !== m) ar.lastElementChild!.textContent = m; }
  };
  let due = 0, sum = 0, cnt = 0, late = 0, skip = 40, before = 0, calm = 0, cap = 19.5, ceil = 0, shown = 0, busy = 0, bad = 0, worst = 0, better = false;
  const go = (l: number) => { level = clamp(l, 0, LADDER.length - 1); const n = LADDER[level]!, full = n[0] !== autoTier; autoTier = n[0]; dyn = n[1]; skip = full ? 45 : 12; saveLevel(level); applyQuality(); };
  /** A better level is tried only between drives, because switching it costs a visible pause. */
  function rise() { if (better && level > 0) { better = false; calm = 0; go(level - 1); } }
  const adapt = (ms: number) => { // measures short windows, both the average and how many frames came late, and moves along the ladder
    if (skip > 0) { skip--; return; } sum += ms; const T = 1000 / +conf.fpsCap, uneven = T > 17 && T < 33 ? 17 : 0; if (ms > T * 1.32 + uneven) late++; if (++cnt < 40) return; const avg = sum / cnt, share = late / cnt; sum = cnt = late = 0; shown = avg;
    if (conf.q !== "auto") return; const own60 = conf.fpsCap === "60", lim = own60 ? cap : T * 1.15;
    if (before && Math.abs(avg - before) < 1.2 && Math.abs(avg - 33.3) < 1.5 && cap < 30 && T < 30) { cap = 36; before = 0; go(level - 2); return; } // the phone itself holds 30 fps (low power mode): dropping quality is pointless
    if (avg > lim && level < LADDER.length - 1) { calm = 0; better = false; ceil = Math.max(ceil, level + 1); before = avg; go(level + (avg > T * 1.7 ? 2 : 1)); return; }
    before = 0; bad = T < 30 && cap < 30 && share > 0.07 ? bad + 1 : 0; // a steady sprinkle of late frames looks worse than a slightly softer picture
    if (bad >= 3 && level < LADDER.length - 1 && (!worst || share < worst * 0.75)) { bad = 0; worst = share; calm = 0; better = false; ceil = Math.max(ceil, level + 1); go(level + 1); return; }
    calm = share < 0.03 && avg < T * 1.05 ? calm + 1 : 0; if (calm > 24 && level > ceil && level > (mobile ? 2 : 0)) better = true;
  };
  const tick = (now: number) => {
    requestAnimationFrame(tick); const T = 1000 / +conf.fpsCap; if (!last) { last = due = now; return; } if (now < due - 2.5) return; due = now > due + T * 2 ? now + T : due + T; // the limit keeps its own clock, so 40 and 50 come out right on average too
    const raw = now - last; last = now; const dt = Math.min(raw / 1000, 0.05); frames++; if (raw < 250 && mode !== "pause" && !document.hidden) adapt(raw); if (conf.fps && frames % 30 === 0) $("fps").textContent = `${Math.round(1000 / (shown || raw))} ${t("fps")}, CPU ${busy.toFixed(1)} ms, ${r.domElement.width}×${r.domElement.height}, ${t(({ min: "qMin", low: "qLow", medium: "qMed", high: "qHigh", ultra: "qUltra" } as const)[pipe.q.name])}`; const t0 = performance.now();
    if (mode === "pause") { if (frames % 3) return; draw(0.0001); } else { const s = mode === "over" ? 0.35 : 1, n = dt > 0.026 ? 2 : 1; for (let i = 0; i < n; i++) step((dt * s) / n); draw(dt * s); hud(dt); }
    sound.listener(cam.position.x, cam.position.z, camYaw); sound.frame({ rpm: car.rpm, gas: car.gas, speed: car.speed, slip: car.slip, rain: U.uRain.value, wind: 0.5 + 0.4 * Math.sin(U.uTime.value * 0.31), panic: lerp(0.75, 0.4, crowd.heat), alive: mode === "over" ? 0.25 : 1, menu: mode === "menu", danger: mode === "drive" ? st.danger : 0.25, tone: SPECS[car.id].tone, inside: car.inside, chase: mode === "drive" ? events.chase() : 0, heli: events.acts.hum(), saw: guns.spinning ? 1 : 0, fire: events.crackle() }); busy += (performance.now() - t0 - busy) * 0.05;
  };
  reset(); best(); step(0.016); draw(0.016); await r.compileAsync(scene, cam).catch(() => {});
  const b = $<HTMLButtonElement>("play"); b.disabled = false; b.textContent = t("play");  b.dataset.t = "play"; $<HTMLButtonElement>("shop").disabled = false; if (!location.hash.includes("test")) requestAnimationFrame(tick);
  if (import.meta.env.DEV || location.hash.includes("test")) Object.assign(window, { G: { plan, blockRect, guns, events, own, garage, refit, seat, explode, camera, openGarage, showPaper, tellStory, tick, ctl, ui, show, lang, sound, car, crowd, props, city, fx, st, pipe, cam, r, U, conf, step, draw, hud, start, keys, touch, reset, applyQuality, rayWall, setMode: (m: Mode) => (mode = m), setTier: (q: typeof conf.q) => { conf.q = q; applyQuality(); }, agents: (): Agent[] => crowd.agents } });
}
boot().catch((e) => { console.error(e); const b = $<HTMLButtonElement>("play"); b.textContent = t("noGl"); b.dataset.t = "noGl"; $("tag").textContent = t("noGlHint"); $("tag").dataset.t = "noGlHint"; });
