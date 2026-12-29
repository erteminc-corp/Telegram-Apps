import * as THREE from "three";
import { haptic, storage, tg } from "../../shared/telegram";
import { loadModels } from "./assets";
import { Car, type Input } from "./car";
import { City, VIEW, collide, dist, rayWall, setSeed, xStreet, zStreet } from "./city";
import { Crowd, type Agent } from "./crowd";
import { Effects } from "./fx";
import { cityMaterials, skylineMaterial, U } from "./materials";
import { Props } from "./props";
import { Pipeline, QUALITY, type Quality, type Tier } from "./render";
import { Sound } from "./sound";
import { beam } from "./textures";
import { angDiff, clamp, damp, lerp } from "./util";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type Q = "auto" | Tier;
// overrides: empty string means "as the level says"
const conf = { res: "", shadow: "", refl: "", ao: "", aa: "", view: "", crowd: "", fpsCap: "60", music: 70, sfx: 90, amb: 80, q: "auto" as Q, film: true, auto: false, best: 0, fps: false, level: -1 };
const KEY = "first_night_v1"; const save = async () => { try { await storage.set(KEY, JSON.stringify(conf)); } catch { /* storage may be blocked */ } };
type Mode = "menu" | "drive" | "pause" | "over";
let mode: Mode = "menu";

// ---------- Telegram shell ----------
type Full = { requestFullscreen?(): void; disableVerticalSwipes?(): void; enableClosingConfirmation?(): void; disableClosingConfirmation?(): void; setHeaderColor?(c: string): void; setBackgroundColor?(c: string): void; isVersionAtLeast(v: string): boolean; platform: string };
const app = tg() as (ReturnType<typeof tg> & Full) | undefined;
if (app) { app.ready(); app.expand(); const at = (v: string, f: () => void) => { try { if (app.isVersionAtLeast(v)) f(); } catch { /* unsupported client */ } }; at("6.1", () => { app.setHeaderColor?.("#07090d"); app.setBackgroundColor?.("#07090d"); }); at("7.7", () => app.disableVerticalSwipes?.()); at("8.0", () => { if (/ios|android/.test(app.platform)) app.requestFullscreen?.(); }); }
const guard = (on: boolean) => { try { if (app?.isVersionAtLeast("6.2")) on ? app.enableClosingConfirmation?.() : app.disableClosingConfirmation?.(); } catch { /* */ } };

const canvas = $<HTMLCanvasElement>("view"), sound = new Sound(); sound.preload();
document.addEventListener("gesturestart", (e) => e.preventDefault()); document.addEventListener("contextmenu", (e) => e.preventDefault());

async function boot() {
  try { const s = await storage.get(KEY); if (s) Object.assign(conf, JSON.parse(s)); } catch { /* first run */ }
  await Promise.race([Promise.all([document.fonts.load("600 74px Oswald", "АПТЕКА"), document.fonts.load("400 17px Oswald", "Їдь")]), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
  const models = await loadModels();
  const mobile = matchMedia("(pointer: coarse)").matches; const tier = (): Tier => (conf.q === "auto" ? autoTier : conf.q); // automatic quality walks along this ladder and remembers where it stopped
  const LADDER = [["high", 1], ["high", 0.8], ["medium", 1], ["medium", 0.82], ["low", 1], ["low", 0.82], ["min", 1], ["min", 0.75]] as const; let level = conf.level >= 0 && conf.level < LADDER.length ? conf.level : mobile ? 2 : 0, autoTier: Tier = LADDER[level]![0], dyn = conf.q === "auto" ? LADDER[level]![1] as number : 1;
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", stencil: false, depth: false }); r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = true;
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
  const head = new THREE.SpotLight(0xffecd0, 1300, 60, 0.62, 0.35, 1.35); head.castShadow = true; head.map = beam(); head.shadow.camera.near = 0.4; head.shadow.bias = -0.0008; head.shadow.normalBias = 0.03; scene.add(head, head.target);
  U.uLamps.value = Array.from({ length: 6 }, () => new THREE.Vector4());
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), road); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.renderOrder = 1; scene.add(ground);

  const city = new City(scene, mats), car = new Car(models.car); scene.add(car.group); const fx = new Effects(pipe, scene); const wind = U.uWind.value;
  // ---------- game state ----------
  const st = { hp: 100, score: 0, dist: 0, kills: 0, civ: 0, t: 0, hurt: 0, safe: 0, shake: 0, near: 0, far: 9, beat: 0, danger: 0, lastVer: -1, slow: 1, crow: 20 };
  let toastT = 0; const toast = (s: string) => { const e = $("toast"); e.textContent = s; e.classList.add("on"); toastT = 1.8; };
  const damage = (v: number) => { if (mode !== "drive") return; st.hp -= v; st.hurt = Math.min(1, st.hurt + v * 0.05); st.safe = 0; if (st.hp <= 0) finish(); };
  const props = new Props(scene, {
    knock: (t, x, z, s) => { const g = clamp(s / 9, 0.15, 1); if (t === "bin") { sound.play("bin", { x, z, gain: g }); sound.play("trash", { x, z, gain: g * 0.6 }); } else if (t === "can") sound.play("metal", { x, z, gain: g }); else if (t === "tin" || t === "bottle") sound.play("metal", { x, z, gain: g * 0.22, rate: 1.9 + Math.random() * 0.4 }); else sound.play(t === "bag" ? "trash" : "leaves", { x, z, gain: g * 0.8 }); if (t === "bin" || t === "can") { st.shake = Math.max(st.shake, g * 0.35); if (mode === "drive" && s > 4) haptic.impact("light"); } },
    lamp: (x, z) => { sound.play("crash", { x, z, gain: 0.8 }); sound.play("metal", { x, z, gain: 0.8, rate: 0.7 }); fx.sparks(x, 2.6, z, 34, car.vx, car.vz); st.shake = 0.8; damage(2); haptic.impact("heavy"); },
    carHit: (s, x, z) => { sound.play("crash", { x, z, gain: clamp(s / 11, 0.25, 1) }); fx.sparks(x, 0.7, z, Math.min(30, s * 3), car.vx, car.vz); st.shake = Math.max(st.shake, clamp(s / 11, 0.2, 1)); if (s > 4) damage((s - 4) * 0.9); haptic.impact("medium"); },
  });
  const crowd = new Crowd(models.people, scene, {
    hit: (a, s) => { const g = clamp(s / 11, 0.35, 1); sound.play("flesh", { x: a.x, z: a.z, gain: g * 1.1, wet: 0.15 }); fx.blood(a.x, 0.9, a.z, car.vx * 0.7, car.vz * 0.7, 9); U.uBlood.value = Math.min(1, U.uBlood.value + 0.07); car.shove(0.955); st.shake = Math.max(st.shake, 0.45); if (mode !== "drive") return; haptic.impact("heavy"); if (a.zombie) { st.kills++; st.score += 25; damage(0.5); } else { st.civ++; st.score = Math.max(0, st.score - 100); toast("Це була людина. −100"); sound.play(crowd.sex(a) === "male" ? "manHit" : "womanScream", { x: a.x, z: a.z }); } },
    scream: (a, k) => { const m = crowd.sex(a) === "male"; sound.play(m ? "manScream" : "womanScream", { x: a.x, z: a.z, gain: k === "caught" ? 1.15 : 0.85, gap: 0.35, rate: 0.9 + a.seed * 0.22, wet: 0.5 }); },
    groan: (a, at) => sound.play(at ? "zombieAttack" : "zombie", { x: a.x, z: a.z, gain: at ? 0.95 : 0.75, gap: 0.25, rate: 0.82 + a.seed * 0.4, wet: 0.4 }),
    claw: (a) => { sound.play("metal", { x: a.x, z: a.z, gain: 0.4, rate: 0.6 + Math.random() * 0.2 }); damage(1.5); st.shake = Math.max(st.shake, 0.2); },
    step: (a) => sound.play("step", { x: a.x, z: a.z, gain: 0.55, gap: 0.07, wet: 0.2, max: 24 }),
    turned: (a) => sound.play("zombieAttack", { x: a.x, z: a.z, gain: 0.9, wet: 0.5 }),
  });
  car.onCrash = (i, x, z) => { sound.play("crash", { x, z, gain: clamp(i / 10, 0.15, 1), gap: 0.2 }); if (i > 3) { fx.sparks(x, 0.7, z, Math.min(26, i * 3), car.vx, car.vz); haptic.impact("medium"); } st.shake = Math.max(st.shake, clamp(i / 10, 0, 1)); if (i > 5) { sound.dip(0.5); sound.play("glass", { x, z, gain: clamp(i / 14, 0.3, 0.9), gap: 0.8 }); } if (i > 4) damage((i - 4) * 1.05); };
  sound.blocked = (x, z) => { const dx = x - cam.position.x, dz = z - cam.position.z, d = Math.hypot(dx, dz); return rayWall(cam.position.x, cam.position.z, dx / d, dz / d, d) < d - 1; };
  /** Somewhere in the city: gunfire, breaking glass, a scream. */
  const faraway = () => { const a = Math.random() * 6.28, d = 34 + Math.random() * 20, x = car.x + Math.sin(a) * d, z = car.z + Math.cos(a) * d, k = Math.random(), o = { x, z, max: 90, bus: "amb" as const, wet: 0.7 }; if (k < 0.5) { let t = 0; for (let n = 2 + Math.floor(Math.random() * 5); n > 0; n--) { sound.play("shot", { ...o, gain: 2.6, delay: t, gap: 0 }); t += 0.16 + Math.random() * 0.5; } } else if (k < 0.75) sound.play("glass", { ...o, gain: 2 }); else sound.play(Math.random() < 0.5 ? "womanScream" : "manScream", { ...o, gain: 2.2 }); };
  fx.onThunder = (d, near) => sound.play("thunder", { delay: d, gain: 0.35 + near * 0.65, i: near > 0.5 ? [0, 1, 2][Math.floor(Math.random() * 3)]! : 3, rate: 0.85 + Math.random() * 0.25, bus: "amb", wet: 0.3 });

  // ---------- sizes and quality ----------
  scene.traverse((o) => { const m = (o as THREE.Mesh).material; for (const k of Array.isArray(m) ? m : m ? [m] : []) if ((k as THREE.MeshStandardMaterial).isMeshStandardMaterial) (k as THREE.MeshStandardMaterial).envMap = env; });
  const applyQuality = () => {
    const q = quality(), w = innerWidth, h = innerHeight, dpr = devicePixelRatio || 1, k = conf.res ? (dpr * +conf.res) / 100 : Math.min(q.scale, dpr) * dyn; sun.castShadow = q.shadow > 0; head.castShadow = q.shadow > 256; r.setPixelRatio(1); r.setSize(Math.round(w * k), Math.round(h * k), false); pipe.setup(Math.round(w * k), Math.round(h * k), q); pipe.film.value = conf.film ? 1 : 0;
    cam.aspect = w / h; cam.fov = w < h ? 72 : 54; cam.far = q.far * 1.08; U.uFar.value = VIEW.far = city.far = q.far; VIEW.lod = q.lod; VIEW.t = Math.tan((cam.fov * Math.PI) / 360) * cam.aspect * 1.12; cam.updateProjectionMatrix(); for (const s of [sun, head]) { const n = s === sun ? Math.max(512, q.shadow) : Math.min(1024, q.shadow); if (!s.castShadow) continue; if (s.shadow.mapSize.x !== n) { s.shadow.mapSize.set(n, n); s.shadow.map?.dispose(); s.shadow.map = null; } }
    U.uLampN.value = q.lights; for (let i = q.lights; i < 6; i++) U.uLamps.value[i]!.set(0, -50, 0, 0); crowd.max = q.crowd; fx.quality(q.lights, q.rain, q.parts); props.quality(q.leaves); const e = document.getElementById("resnow"); if (e) e.textContent = `Зараз ${r.domElement.width}×${r.domElement.height}, екран ${Math.round(w * dpr)}×${Math.round(h * dpr)}`;
  };
  addEventListener("resize", applyQuality); applyQuality();

  // ---------- controls ----------
  const keys = new Set<string>(), touch = { steer: 0, gas: 0, brake: 0 };
  addEventListener("keydown", (e) => { if (e.repeat) return; keys.add(e.code); if (e.code === "Escape") mode === "drive" ? pause() : mode === "pause" && resume(); if (/Arrow|Space/.test(e.code) && mode === "drive") e.preventDefault(); }); addEventListener("keyup", (e) => keys.delete(e.code));
  { const pad = $("steer"), knob = $("knob"); let id = -1, x0 = 0; const mv = (x: number) => { const d = clamp((x - x0) / 62, -1, 1); touch.steer = -Math.sign(d) * Math.abs(d) ** 1.35; knob.style.transform = `translateX(${d * 46}px)`; }, end = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; touch.steer = 0; knob.style.transform = ""; };
    pad.addEventListener("pointerdown", (e) => { if (id !== -1) return; id = e.pointerId; x0 = e.clientX; pad.setPointerCapture(id); mv(x0); e.preventDefault(); }); pad.addEventListener("pointermove", (e) => { if (e.pointerId === id) mv(e.clientX); }); pad.addEventListener("pointerup", end); pad.addEventListener("pointercancel", end);
    for (const k of ["gas", "brake"] as const) { const b = $(k), off = () => { touch[k] = 0; b.classList.remove("on"); }; b.addEventListener("pointerdown", (e) => { b.setPointerCapture(e.pointerId); touch[k] = 1; b.classList.add("on"); e.preventDefault(); }); b.addEventListener("pointerup", off); b.addEventListener("pointercancel", off); b.addEventListener("lostpointercapture", off); } }
  const read = (): Input => { const k = (...c: string[]) => (c.some((q) => keys.has(q)) ? 1 : 0), brake = Math.max(touch.brake, k("ArrowDown", "KeyS", "Space")); return { steer: clamp(touch.steer + k("ArrowLeft", "KeyA") - k("ArrowRight", "KeyD"), -1, 1), gas: brake ? 0 : Math.max(touch.gas, k("ArrowUp", "KeyW"), conf.auto ? 0.72 : 0), brake }; };

  // ---------- screens ----------
  const show = (id: string | null) => { for (const s of ["menu", "paused", "over", "settings", "credits"]) $(s).hidden = s !== id; $("hud").hidden = !(mode === "drive" && id === null); };
  const base = () => (mode === "pause" ? "paused" : mode === "over" ? "over" : "menu"); const best = () => { $("best").textContent = conf.best ? `Рекорд: ${conf.best}` : ""; };
  const reset = () => { const s = (Math.random() * 1e6) | 0; setSeed(s); city.clear(); props.clear(); crowd.clear(); fx.clear(); const z = zStreet(0) + 24; car.reset(xStreet(0, 0), z, 0); { const p = { x: car.x, z: car.z }; collide(p, 1.2); car.x = p.x; } for (let k = 0; k < 40; k++) city.update(car.x, car.z, 1e4); reveal = 1e9; Object.assign(VIEW, { x: car.x, z: car.z, fx: 0, fz: 1 }); Object.assign(st, { hp: 100, score: 0, dist: 0, kills: 0, civ: 0, t: 0, hurt: 0, safe: 0, shake: 0, lastVer: -1, slow: 1 }); U.uBlood.value = 0; crowd.heat = 0; crowd.populate(car, 14, 60); camReady = false; };
  const start = () => { void sound.start(); if (st.t > 0) reset(); mode = "drive"; st.near = 1; show(null); guard(true); toast(mobile ? "Ліворуч кермо, праворуч газ" : "WASD або стрілки"); toastT = 3.2; if (Math.random() < 0.9) setTimeout(() => sound.play("boom", { gain: 0.6, bus: "amb" }), 200); };
  const pause = () => { if (mode !== "drive") return; mode = "pause"; keys.clear(); show("paused"); sound.muffled = 1; }, resume = () => { mode = "drive"; show(null); sound.muffled = 0; };
  const finish = () => { mode = "over"; guard(false); haptic.notify("error"); sound.play("crash", { gain: 1 }); const rec = st.score > conf.best; if (rec) { conf.best = Math.floor(st.score); void save(); } $("stats").innerHTML = [["Рахунок", Math.floor(st.score) + (rec ? ", рекорд" : "")], ["Відстань", `${Math.floor(st.dist)} м`], ["Збито зомбі", st.kills], ["Постраждало людей", st.civ]].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join(""); setTimeout(() => { if (mode === "over") show("over"); }, 1400); $("hud").hidden = true; best(); };
  const toMenu = () => { mode = "menu"; guard(false); reset(); best(); show("menu"); sound.muffled = 0; };
  $("play").onclick = start; $("again").onclick = () => { reset(); st.t = 0; start(); }; $("home").onclick = toMenu; $("quit").onclick = toMenu; $("resume").onclick = resume; $("pause").onclick = pause;
  document.querySelectorAll<HTMLElement>("[data-open]").forEach((b) => (b.onclick = () => { void sound.start(); show(b.dataset.open!); })); document.querySelector<HTMLElement>("[data-back]")!.onclick = () => show("settings"); $("done").onclick = () => { void save(); show(base()); };
  for (const k of ["music", "sfx", "amb"] as const) { const e = $<HTMLInputElement>(`v-${k}`); e.value = String(conf[k]); const f = () => { conf[k] = +e.value; sound.set(k, (conf[k] / 100) ** 1.5 * 1.15); }; f(); e.oninput = f; e.onchange = () => { void save(); if (k === "sfx") sound.play("womanScream", { gain: 0.6 }); }; }
  const pick = (key: "q" | "res" | "shadow" | "refl" | "ao" | "aa" | "view" | "crowd" | "fpsCap", name: string, opts: [string, string][]) => {
    const l = document.createElement("label"), e = document.createElement("select"); l.append(name, e); for (const [v, n] of opts) e.add(new Option(n, v)); e.value = String(conf[key]); if (e.selectedIndex < 0) e.selectedIndex = 0;
    e.onchange = () => { (conf as Record<string, unknown>)[key] = e.value; if (key === "q") { for (const k of ["res", "shadow", "refl", "ao", "aa", "view", "crowd"] as const) conf[k] = ""; dyn = e.value === "auto" ? LADDER[level]![1] : 1; } void save(); applyQuality(); sync(); }; $("gfx").append(l); return () => { e.value = String(conf[key]); };
  };
  const as: [string, string] = ["", "За рівнем"], all = [
    pick("q", "Рівень графіки", [["auto", "Авто, за швидкістю телефона"], ["min", "Мінімальний"], ["low", "Легкий"], ["medium", "Середній"], ["high", "Високий"], ["ultra", "Ультра"]]),
    pick("res", "Роздільна здатність 3D", [as, ["25", "25% екрана"], ["33", "33% екрана"], ["40", "40% екрана"], ["50", "50% екрана"], ["60", "60% екрана"], ["75", "75% екрана"], ["100", "100% екрана"]]),
    pick("shadow", "Тіні", [as, ["0", "Без тіней"], ["256", "Лише від неба"], ["512", "Прості"], ["1024", "Звичайні"], ["2048", "Чіткі"]]),
    pick("refl", "Відображення на мокрій дорозі", [as, ["0", "Прості"], ["9", "Легкі"], ["14", "Звичайні"], ["28", "Детальні"]]),
    pick("ao", "Затінення й відбите світло", [as, ["0", "Вимкнено"], ["5", "Легке"], ["10", "Детальне"]]),
    pick("aa", "Згладжування країв", [as, ["0", "Швидке"], ["2", "Краще, MSAA ×2"], ["4", "Найкраще, MSAA ×4"]]),
    pick("view", "Де починається туман", [as, ["45", "Близько"], ["66", "Середньо"], ["85", "Далеко"]]),
    pick("crowd", "Людей і зомбі на вулицях", [as, ["12", "Мало"], ["26", "Середньо"], ["44", "Багато"]]),
    pick("fpsCap", "Частота кадрів", [["60", "Найвища"], ["30", "30, менше гріється"]]),
  ], sync = () => all.forEach((f) => f());
  { const f = $<HTMLInputElement>("film"), a = $<HTMLInputElement>("auto"), s = $<HTMLInputElement>("showfps"), sf = () => { $("fps").hidden = !conf.fps; }; s.checked = conf.fps; sf(); s.onchange = () => { conf.fps = s.checked; sf(); void save(); }; f.checked = conf.film; a.checked = conf.auto; f.onchange = () => { conf.film = f.checked; pipe.film.value = f.checked ? 1 : 0; void save(); }; a.onchange = () => { conf.auto = a.checked; void save(); }; }
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); sound.suspend(document.hidden); last = 0; });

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
    const live = mode === "drive", inp: Input = live ? read() : mode === "over" ? { steer: 0, gas: 0, brake: car.speed > 0.7 ? 0.4 : 0 } : { steer: 0, gas: 0, brake: 0 }; const ox = car.x, oz = car.z;
    if (mode !== "menu") { car.update(dt, inp); st.t += dt; } else car.update(dt, inp);
    city.update(car.x, car.z, 1.6, car.vx * 1.5, car.vz * 1.5); if (city.version !== st.lastVer) { st.lastVer = city.version; props.sync(city.chunks, car.x, car.z); }
    const k = 1 + 0.4 * Math.sin(U.uTime.value * 0.31); wind.set(0.9 * k, 0.45 * k + 0.3 * Math.sin(U.uTime.value * 0.17));
    props.update(dt, car, cam.position, wind, (q) => car.shove(q), (x, z) => { car.x += x; car.z += z; }); crowd.cars = props.wrecks; crowd.update(dt, car, mode !== "menu"); crowd.populate(car, 34, 1);
    if (live) { const d = Math.hypot(car.x - ox, car.z - oz); if (d < 3) { st.dist += d; st.score += d * 0.4; } crowd.heat = clamp(st.t / 240, 0, 1); st.safe += dt; if (st.safe > 6 && st.hp < 100) st.hp = Math.min(100, st.hp + dt * 1.1); U.uBlood.value *= Math.exp(-dt * 0.006 * U.uRain.value); st.far -= dt; if (st.far < 0) { st.far = 9 + Math.random() * 20; faraway(); } let z = 0; for (const a of crowd.agents) if (a.zombie && !a.dead) z += Math.max(0, 1 - Math.hypot(a.x - car.x, a.z - car.z) / 24); st.danger = damp(st.danger, clamp(z / 4 + (st.hp < 30 ? 0.4 : 0), 0, 1), 0.7, dt); st.beat -= dt; if (st.hp < 35 && st.beat < 0) { st.beat = 0.62 + st.hp * 0.014; sound.play("heart", { gain: 0.9, rate: 1, wet: 0 }); } st.crow -= dt; if (st.crow < 0) { st.crow = 25 + Math.random() * 40; sound.play("crow", { gain: 0.5, x: car.x + 20 - Math.random() * 40, z: car.z + 25 }); } }
    if (st.hp < 45 && mode !== "menu") { acc += dt * (st.hp < 20 ? 14 : 6); while (acc > 1) { acc--; const p = car.at((Math.random() - 0.5) * 0.7, 1.15, 1.6); fx.add({ x: p.x, y: p.y, z: p.z, vx: car.vx * 0.5, vy: 1, vz: car.vz * 0.5, kind: 1, life: 2, s0: 0.3, s1: 1.8, a: 0.4 }); } }
    const sp = Math.abs(car.speed); if (sp > 6 && Math.random() < dt * sp * 1.6) { const s = Math.random() < 0.5 ? 1 : -1, p = car.at(s * 0.8, 0.12, -1.75); fx.add({ x: p.x, y: p.y, z: p.z, vx: car.vx * 0.45 + (Math.random() - 0.5), vy: 0.9, vz: car.vz * 0.45 + (Math.random() - 0.5), life: 0.55, s0: 0.25, s1: 1.1 + sp * 0.03, a: 0.08 + U.uRain.value * 0.12 }); }
    if (Math.random() < dt * (3 + inp.gas * 9)) { const p = car.at(-0.62, 0.36, -2.45); fx.add({ x: p.x, y: p.y, z: p.z, vx: car.vx * 0.6 - Math.sin(car.yaw) * 0.8, vy: 0.25, vz: car.vz * 0.6 - Math.cos(car.yaw) * 0.8, life: 1.1, s0: 0.1, s1: 0.8, a: 0.16 }); }
  };
  const camera = (dt: number) => {
    const sp = clamp(Math.abs(car.speed) / 20, 0, 1), menu = mode === "menu"; st.shake = Math.max(0, st.shake - dt * 2.2);
    if (menu) { const a = car.yaw + Math.PI + 2.55 + Math.sin(U.uTime.value * 0.11) * 0.35, d = cam.aspect < 1 ? 6.9 : 6, q = Math.min(d, rayWall(car.x, car.z, Math.sin(a), Math.cos(a), d + 1) - 0.5); cp.set(car.x + Math.sin(a) * q, 1.05, car.z + Math.cos(a) * q); ct.set(car.x, cam.aspect < 1 ? 0.35 : 0.9, car.z); if (cam.aspect >= 1) { ct.x += Math.cos(a) * -1.6; ct.z += Math.sin(a) * 1.6; } camYaw = a + Math.PI; cam.position.copy(cp); camReady = false; }
    else {
      const back = car.speed < -1.5; if (!camReady) { camYaw = car.yaw; camReady = true; } camYaw += angDiff(car.yaw, camYaw) * (1 - Math.exp(-(back ? 2 : 4.2) * dt)); const d = (cam.aspect < 1 ? 8.6 : 7.8) + sp * 1.4, bx = -Math.sin(camYaw), bz = -Math.cos(camYaw), w = Math.min(d, rayWall(car.x, car.z, bx, bz, d + 1) - 0.4), h = 6.1 + sp * 0.5 + (d - w) * 0.35; const p = { x: car.x + bx * w, z: car.z + bz * w }; collide(p, 0.35); cp.set(p.x, h, p.z);
      if (st.near > 0) { st.near = Math.max(0, st.near - dt * 0.8); const e = st.near ** 2 * (3 - 2 * st.near); cam.position.lerp(cp, 1 - e * 0.985); } else cam.position.set(cp.x, damp(cam.position.y, cp.y, 6, dt), cp.z); ct.set(car.x - bx * (4.6 + sp * 2.5), 0.9, car.z - bz * (4.6 + sp * 2.5));
      const s = st.shake ** 2 * 0.16 + sp * sp * 0.006, t = U.uTime.value * 34; cam.position.x += Math.sin(t) * s; cam.position.y += Math.sin(t * 1.31 + 2) * s; ct.y += Math.sin(t * 0.9) * s * 1.5;
    }
    cam.lookAt(ct); cam.updateMatrixWorld(); VIEW.x = cam.position.x; VIEW.z = cam.position.z; const l = Math.hypot(ct.x - cam.position.x, ct.z - cam.position.z) || 1; VIEW.fx = (ct.x - cam.position.x) / l; VIEW.fz = (ct.z - cam.position.z) / l;
  };
  const draw = (dt: number) => {
    U.uTime.value = (U.uTime.value + dt) % 3600; camera(dt); crowd.pose();
    // lights
    const o = 1 / 1.4, sx = Math.round(car.x + Math.sin(camYaw) * 12), sz = Math.round(car.z + Math.cos(camYaw) * 12); sun.target.position.set(sx, 0, sz); sun.position.set(sx + 26 * o, 62 * o, sz + 34 * o); sun.intensity = 0.5 + U.uFlash.value * 7; hemi.intensity = 0.42 + U.uFlash.value * 1.6;
    const on = mode === "over" ? (Math.sin(U.uTime.value * 31) > 0.3 ? 0.5 : 0.1) : 1, p = car.at(0, 1.2, 2.4), f = car.at(0, 0.1, 13); head.position.copy(p); head.target.position.copy(f); head.intensity = 1300 * on; U.uHeadPos.value.copy(p); U.uHeadDir.value.set(f.x - p.x, f.y - p.y, f.z - p.z).normalize(); U.uHead.value = on; car.mat("lamp").emissiveIntensity = 7 * on;
    const wd = rayWall(car.x, car.z, Math.sin(car.yaw), Math.cos(car.yaw), 34) - 2.4; point(1, car.at(0, 1.3, 2.4 + Math.max(0.3, wd - 1.4)), (on * 6 * clamp(1 - wd / 32, 0, 1) * clamp(wd / 5, 0.15, 1)) / (1 + wd * 0.06)); point(0, car.at(0, 0.42, -3.2), car.braking ? 6 : 1.1);
    let up = reveal || 2; reveal = 0; // new blocks reach the GPU a couple of meshes per frame, while the fog still hides them
    for (const c of city.chunks.values()) { const d = dist(c.rect, cam.position.x, cam.position.z); for (const m of c.group.children as THREE.Mesh[]) { const n = m.name; m.visible = d < (n === "fine" ? 24 : n === "metal" ? 36 : n === "shadow" ? 36 : n === "paint" ? 40 : pipe.q.far); m.receiveShadow = d < 34; if (n === "detail") m.castShadow = d < 12 && (pipe.q.name === "high" || pipe.q.name === "ultra"); if (m.visible && !m.userData.up) { if (up-- > 0) m.userData.up = 1; else m.visible = false; } } }
    lamps(); fx.update(dt, cam.position, city.chunks.values(), wind, 1); ground.position.set(Math.round(car.x), 0, Math.round(car.z)); st.hurt = Math.max(0, st.hurt - dt * 0.9); pipe.damage.value = st.hurt + (mode === "drive" && st.hp < 25 ? 0.18 + 0.1 * Math.sin(U.uTime.value * 6) : 0);
    pipe.render(cam);
  };
  const hud = (dt: number) => { $("score").textContent = String(Math.floor(st.score)); $("dist").textContent = `${Math.floor(st.dist)} м`; $("speed").textContent = String(Math.round(Math.abs(car.speed) * 3.6)); $("hp").style.transform = `scaleX(${clamp(st.hp / 100, 0, 1)})`; $("hp").parentElement!.classList.toggle("low", st.hp < 30); if (toastT > 0 && (toastT -= dt) <= 0) $("toast").classList.remove("on"); };
  let sum = 0, cnt = 0, skip = 40, before = 0, calm = 0, cap = 19.5, ceil = 0, shown = 0;
  const go = (l: number) => { level = clamp(l, 0, LADDER.length - 1); const t = LADDER[level]!, full = t[0] !== autoTier; autoTier = t[0]; dyn = t[1]; skip = full ? 45 : 12; conf.level = level; void save(); applyQuality(); };
  const adapt = (ms: number) => { // measures short windows and moves along the ladder
    if (skip > 0) { skip--; return; } sum += ms; if (++cnt < 40) return; const avg = sum / cnt; sum = cnt = 0; shown = avg;
    if (conf.q !== "auto") return;
    if (before && Math.abs(avg - before) < 1.2 && Math.abs(avg - 33.3) < 1.5 && cap < 30) { cap = 36; before = 0; go(level - 2); return; } // the phone itself holds 30 fps (low power mode): dropping quality is pointless
    if (avg > (conf.fpsCap === "30" ? 38 : cap) && level < LADDER.length - 1) { calm = 0; ceil = Math.max(ceil, level + 1); before = avg; go(level + (avg > 28 ? 2 : 1)); } else { before = 0; calm = avg < (conf.fpsCap === "30" ? 34 : 17.6) ? calm + 1 : 0; if (calm > 24 && level > ceil && level > (mobile ? 2 : 0)) { calm = 0; go(level - 1); } }
  };
  const tick = (now: number) => {
    requestAnimationFrame(tick); if (conf.fpsCap === "30" && last && now - last < 28) return; if (!last) { last = now; return; } const raw = now - last; last = now; const dt = Math.min(raw / 1000, 0.05); frames++; if (raw < 250 && mode !== "pause" && !document.hidden) adapt(raw); if (conf.fps && frames % 30 === 0) $("fps").textContent = `${Math.round(1000 / (shown || raw))} к/с, ${r.domElement.width}×${r.domElement.height}, ${{ min: "мінімальний", low: "легкий", medium: "середній", high: "високий", ultra: "ультра" }[pipe.q.name]}`;
    if (mode === "pause") { if (frames % 3) return; draw(0.0001); } else { const s = mode === "over" ? 0.35 : 1, n = dt > 0.026 ? 2 : 1; for (let i = 0; i < n; i++) step((dt * s) / n); draw(dt * s); hud(dt); }
    sound.listener(cam.position.x, cam.position.z, camYaw); sound.frame({ rpm: car.rpm, gas: car.gas, speed: car.speed, slip: car.slip, rain: U.uRain.value, wind: 0.5 + 0.4 * Math.sin(U.uTime.value * 0.31), panic: lerp(0.75, 0.4, crowd.heat), alive: mode === "over" ? 0.25 : 1, menu: mode === "menu", danger: mode === "drive" ? st.danger : 0.25 });
  };
  reset(); best(); step(0.016); draw(0.016); await r.compileAsync(scene, cam).catch(() => {});
  const b = $<HTMLButtonElement>("play"); b.disabled = false; b.textContent = "Їхати"; if (!location.hash.includes("test")) requestAnimationFrame(tick);
  if (import.meta.env.DEV || location.hash.includes("test")) Object.assign(window, { G: { sound, car, crowd, props, city, fx, st, pipe, cam, r, U, conf, step, draw, hud, start, keys, touch, reset, applyQuality, rayWall, setMode: (m: Mode) => (mode = m), setTier: (q: Q) => { conf.q = q; applyQuality(); }, agents: (): Agent[] => crowd.agents } });
}
boot().catch((e) => { console.error(e); const b = $<HTMLButtonElement>("play"); b.textContent = "Не вдалося запустити 3D"; $("tag").textContent = "Онови Telegram або відкрий гру в Safari."; });
