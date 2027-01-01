// Undead Rush: drive through Harlow City and do not stop. This is the test build.
import "./style.css";
import * as THREE from "three";
import { angDiff, clamp, damp, lerp } from "../first-night/util";
import { Sound } from "../first-night/sound";
import worldUrl from "./assets/world.webp?url";
import glowUrl from "./assets/glow.webp?url";
import { PLAYER, SPECS, TRACK, carGeometry, wheelGeometry, type CarId, type Ride } from "./cars";
import { buildCity } from "./city";
import { Car, settle, rope, shove, type Keys, type Loose } from "./drive";
import { Fx } from "./fx";
import { Horde, aloft, loadPeople, type Z } from "./horde";
import { Radio, STATIONS } from "./radio";
import deadUrl from "./assets/dead.mp3?url";
import crowdUrl from "./assets/crowd.mp3?url";
import dead from "./assets/dead.json";
import detailUrl from "./assets/detail.mp3?url";
import roofUrl from "./assets/roof.mp3?url";
import detail from "./assets/detail.json";
import { Rescue } from "./rescue";
import { ARMS, LIST, PIVOT, STEP, TOP, armGeometry, mountGeometry, type Arm } from "./arms";
import { Events } from "./events";
import { SITES } from "./decor";
import { Jobs, type Job } from "./jobs";
import { Post } from "./post";
import { Weather } from "./weather";
import { Lights } from "./light";
import { LooseThings } from "./loose";
import { buildOutskirts } from "./outskirts";
import { HALF, around, ground, inPond, overlap, rampRects, push, ray, road, top, water } from "./map";
import { U, carMat, leaf, loadTiles, sky } from "./mats";
import { MAP, S as PS, drawPaper } from "./paper";

const $ = <T extends HTMLElement>(q: string) => document.querySelector(q) as T,
  TEST = location.hash.includes("test");
const WORDS = {
  en: {
    kmh: "km/h",
    brake: "Brake",
    gas: "Gas",
    drive: "DRIVE",
    speed: "Speed",
    grip: "Grip",
    armour: "Armour",
    help: "Rescue people and take them to the hospital. WASD or arrows to drive, Space for the handbrake, R to get back on your wheels, M for the map, H for the horn, C for the camera, Q to change weapon, E to hook a car and drag it, T to change the radio station. Yellow rings are timed jobs. Hold the right mouse button to look around. Weapons fire by themselves.",
    kills: "zombies",
    reload: "Reloading",
    start: "Follow the arrow to the red flare and stop beside the survivors.",
    over: "Wrecked",
    again: "DRIVE AGAIN",
    fixed: "Repaired",
    water: "Pulled out of the water",
    find: "Survivors",
    bring: "Hospital",
    seats: "Aboard",
    saved: "Rescued",
    got: "aboard. Take them to the hospital!",
    full: "No free seats. Drive to the hospital!",
    safe: "Safe!",
    cash: "Parts",
    engine: "Engine",
    plate: "Plating",
    gun: "Roof gun",
    tyre: "Tyres",
    best: "Best score",
    max: "max",
    last: "Last run",
    gfx: "Graphics",
    low: "Low",
    mid: "Medium",
    high: "High",
    grain: "Film grain",
    vhs: "VHS effect",
    on: "On",
    off: "Off",
    nitro: "Nitro!",
    rapid: "Rapid fire!",
    shield: "Armour shield!",
    drop: "Supply drop! Look for the green smoke.",
    wave: "The horde is coming!",
    shake: "It is on the roof! Swerve to shake it off!",
    arms: "Weapons",
    buy: "Buy",
    won: "Job done",
    lost: "Too late!",
    left: "Left",
    fuel: "Filled up: repaired, loaded, nitro!",
    j_clear: "Clear the street",
    j_hold: "Hold the circle",
    j_race: "Checkpoint race",
    j_courier: "Deliver the medicine",
    j_smash: "Smash the street",
    j_hunt: "Kill the giant",
    j_chase: "Stop the looter",
    j_bomb: "Bomb on board: stay fast",
    j_stunt: "Fly off the ramps",
    j_drift: "Drift",
    j_loot: "Collect the supplies",
    j_tow: "Tow the wreck to the circle",
    hook: "Hook",
    unhook: "Let go",
    snap: "The rope snapped",
    faster: "Faster!",
    tip: "Press E to hook the car and swing it at them",
    flail: "Wrecking ball!",
    jobgo: "Job",
    jobs: "jobs",
    music: "Music",
    credits: "Music and sound",
  },
  uk: {
    kmh: "км/год",
    brake: "Гальмо",
    gas: "Газ",
    drive: "ЇХАТИ",
    speed: "Швидкість",
    grip: "Зчеплення",
    armour: "Міцність",
    help: "Рятуй людей і вези їх до лікарні. WASD або стрілки: їзда. Пробіл: ручне гальмо. R: стати на колеса. M: мапа. H: сигнал. C: камера. Q: інша зброя. E: зачепити машину тросом. T: інша радіостанція. Жовті кола: завдання на час. Тримай праву кнопку миші, щоб озирнутися. Зброя стріляє сама.",
    kills: "зомбі",
    reload: "Перезаряджання",
    start: "Їдь за стрілкою до червоного вогню й зупинися біля вцілілих.",
    over: "Машину розбито",
    again: "ЇХАТИ ЗНОВУ",
    fixed: "Полагоджено",
    water: "Витягли з води",
    find: "Уцілілі",
    bring: "Лікарня",
    seats: "В машині",
    saved: "Врятовано",
    got: "в машині. Вези до лікарні!",
    full: "Вільних місць немає. Їдь до лікарні!",
    safe: "У безпеці!",
    cash: "Запчастини",
    engine: "Двигун",
    plate: "Броня",
    gun: "Кулемет",
    tyre: "Шини",
    best: "Рекорд",
    max: "макс.",
    last: "Минулий заїзд",
    gfx: "Графіка",
    low: "Низько",
    mid: "Середньо",
    high: "Високо",
    grain: "Зернистість",
    vhs: "Ефект VHS",
    on: "Увімкнено",
    off: "Вимкнено",
    nitro: "Нітро!",
    rapid: "Шалений кулемет!",
    shield: "Броньований щит!",
    drop: "Скинули припаси! Шукай зелений дим.",
    wave: "Суне орда!",
    shake: "Він на даху! Виляй, щоб скинути!",
    arms: "Зброя",
    buy: "Купити",
    won: "Завдання виконано",
    lost: "Не встиг!",
    left: "Лишилося",
    fuel: "Бак повний: ремонт, набої, нітро!",
    j_clear: "Зачисти вулицю",
    j_hold: "Втримай коло",
    j_race: "Гонка за мітками",
    j_courier: "Довези ліки",
    j_smash: "Рознеси вулицю",
    j_hunt: "Убий велетня",
    j_chase: "Зупини мародера",
    j_bomb: "Бомба в машині: не гальмуй",
    j_stunt: "Злети з трамплінів",
    j_drift: "Дрифт",
    j_loot: "Збери припаси",
    j_tow: "Дотягни машину в коло",
    hook: "Зачепити",
    unhook: "Відпустити",
    snap: "Трос порвався",
    faster: "Швидше!",
    tip: "Натисни E, щоб зачепити машину й бити нею зомбі",
    flail: "Таран на тросі!",
    jobgo: "Завдання",
    jobs: "завдань",
    music: "Музика",
    credits: "Музика і звук",
  },
};
type Lang = keyof typeof WORDS;
const load = (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  keep = (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* private window */
    }
  };
let lang: Lang = (load("ur_lang") as Lang) || (/^uk/.test(navigator.language) ? "uk" : "en");
const T = (k: keyof (typeof WORDS)["en"]) => WORDS[lang][k];

// ---- what this machine can do
const canvas = $<HTMLCanvasElement>("#view");
const probe = (() => {
  const g = document.createElement("canvas").getContext("webgl2");
  if (!g) return "";
  const e = g.getExtension("WEBGL_debug_renderer_info");
  const s = String(e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER));
  g.getExtension("WEBGL_lose_context")?.loseContext();
  return s;
})();
const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8,
  cores = navigator.hardwareConcurrency || 4,
  soft = /swiftshader|llvmpipe|basic render/i.test(probe),
  phone = matchMedia("(pointer: coarse)").matches,
  strong = /nvidia|geforce|rtx|radeon rx|apple m\d/i.test(probe) && !phone,
  weak = soft || mem <= 4 || cores <= 4 || /mali-[gt]?[4567]\d\b|adreno \(tm\) [3456]\d\d/i.test(probe);
const PRESET = {
    low: { max: 50, far: 125, lod: 0, parts: 200, dpr: 0.9, full: 12, aa: 0, drops: 600 },
    mid: { max: 85, far: 165, lod: 20, parts: 420, dpr: phone ? 1.5 : 1.25, full: 26, aa: 2, drops: 1400 },
    high: { max: 120, far: 215, lod: 36, parts: 420, dpr: 2, full: 42, aa: 4, drops: 2600 },
  },
  LEVELS = ["low", "mid", "high"] as const;
type Level = (typeof LEVELS)[number];
let level: Level = LEVELS.includes(load("ur_q") as Level) ? (load("ur_q") as Level) : strong ? "high" : weak ? "low" : "mid";
const Q = { ...PRESET[level] },
  still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const gl = new THREE.WebGLRenderer({ canvas, antialias: !soft, powerPreference: "high-performance", stencil: false });
gl.autoClear = false;
gl.outputColorSpace = THREE.LinearSRGBColorSpace;
gl.info.autoReset = false;
const sharp = () => Math.min(devicePixelRatio || 1, Q.dpr);
let scale = sharp();
const post = new Post(gl);
post.samples = Q.aa;
post.grain = (load("ur_grain") ?? (level === "low" ? "0" : "1")) === "1";
post.vhs = (load("ur_vhs") ?? (level === "low" || still ? "0" : "1")) === "1";
const scene = new THREE.Scene();
scene.matrixWorldAutoUpdate = true;
const cam = new THREE.PerspectiveCamera(60, 1, 0.3, 420);
const size = () => {
  gl.setPixelRatio(scale);
  gl.setSize(innerWidth, innerHeight, false);
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
};
addEventListener("resize", size);
size();
U.uFar.value = Q.far;
const bar = (p: number) => {
  $("#load b").style.width = `${p}%`;
  return new Promise<void>((r) => setTimeout(r, 0));
};

async function boot() {
  const sound = new Sound();
  const [tiles, people] = await Promise.all([loadTiles(worldUrl, glowUrl, weak && mem <= 4), loadPeople()]);
  tiles.anisotropy = weak ? 2 : Math.min(8, gl.capabilities.getMaxAnisotropy());
  U.uTex.value = tiles;
  await bar(45);
  const city = buildCity(scene);
  await bar(70);
  const lights = new Lights(city.emits);
  await bar(85);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14), sky);
  dome.frustumCulled = false;
  dome.renderOrder = 2.5;
  scene.add(dome);
  buildOutskirts(scene);
  const things = new LooseThings(scene, city.puts),
    fx = new Fx(scene),
    horde = new Horde(scene, people),
    weather = new Weather(scene),
    news = new Events(scene, city, horde, fx);
  weather.most(Q.drops);
  weather.calm = still;
  fx.limit = Q.parts;
  fx.fires = city.fires;
  const job = new Rescue(scene, horde),
    jobs = new Jobs(scene, horde);
  horde.max = Q.max;

  // ---- cars in the street, drawn by kind
  const IDS = PLAYER,
    TINT = [0x7d2a1a, 0x3f5a6b, 0x8a8468, 0x3d4a33, 0x6c6c68, 0x8a6a2c, 0x2c3138, 0x8f8d84, 0x23454a, 0x5b1f26],
    OWN: Partial<Record<Ride, number>> = { police: 0x15181d, taxi: 0xd29a1c, ambulance: 0xd9d8d0 },
    loose: Loose[] = [];
  // who stands where: buses and lorries only where the street has room for them
  {
    const jumps = rampRects(0.5, 6),
      SMALL: Ride[] = ["hatch", "old", "pickup", "taxi", "rat", "hatch", "tin", "police", "old", "high", "pickup", "hatch", "taxi", "tin"],
      BIG: Ride[] = ["bus", "truck", "ambulance"];
    let big = 0,
      small = 0;
    const rect = (x: number, z: number, yaw: number, S: { w: number; len: number }, m = 0) => ({ x, z, hw: S.w + m, hd: S.len + m, c: Math.cos(yaw), s: Math.sin(yaw) });
    city.parked.forEach((p, i) => {
      const free = (id: Ride) => {
        const S = SPECS[id],
          r = rect(p.x, p.z, p.yaw, S, 0.15);
        for (const e of [-1, 1]) for (const u of [-1, 1]) if (road(p.x + r.s * S.len * e + r.c * S.w * u, p.z + r.c * S.len * e - r.s * S.w * u) > -0.15) return false;
        return (
          !jumps.some((o) => overlap(r, o)) &&
          !around(p.x, p.z, S.len + 1).some((o) => overlap(r, o)) &&
          !loose.some((o) => overlap(r, o)) &&
          !(Math.hypot(p.x + 3, p.z - 30) < 14)
        );
      };
      let id = SMALL[small % SMALL.length]!;
      if (i % 3 === 1 && free(BIG[big % 3]!)) id = BIG[big++ % 3]!;
      else small++;
      const S = SPECS[id];
      if (loose.some((o) => overlap(rect(p.x, p.z, p.yaw, S), o)) || jumps.some((o) => overlap(rect(p.x, p.z, p.yaw, S), o))) return;
      const burn = !!p.burn && id !== "bus",
        c: Loose = {
          ...rect(p.x, p.z, p.yaw, S),
          yaw: p.yaw,
          y: 0,
          vx: 0,
          vz: 0,
          w: 0,
          id,
          tint: new THREE.Color(burn ? 0x241d19 : (OWN[id] ?? TINT[(i * 7) % 10]!)),
          rust: burn ? 0.9 : S.rust * 0.6 + ((i * 37) % 30) / 100,
          awake: false,
          pitch: 0,
          roll: 0,
          burn,
          m: S.mass,
        };
      settle(c);
      loose.push(c);
    });
  }
  const parkMat = carMat();
  parkMat.defines = { INST: 1 };
  parkMat.uniforms.uLit!.value = 0.05;
  const parked = (Object.keys(SPECS) as Ride[]).flatMap((id) => {
    const list = loose.filter((c) => c.id === id),
      n = list.length;
    return n
      ? [true, false].map((hi) => {
          const g = carGeometry(id, true, hi),
            o = new THREE.InstancedMesh(g, parkMat, n),
            t = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
          g.setAttribute("iTint", t);
          o.frustumCulled = false;
          scene.add(o);
          return { id, o, t, list, hi };
        })
      : [];
  });

  // ---- the player's car
  const car = new Car(),
    mat = carMat(),
    rig = new THREE.Group(),
    hull = new THREE.Mesh(new THREE.BufferGeometry(), mat),
    tyres = Array.from({ length: 4 }, () => new THREE.Mesh(new THREE.BufferGeometry(), mat)),
    turret = new THREE.Group(),
    head = new THREE.Group(),
    mount = new THREE.Mesh(new THREE.BufferGeometry(), mat),
    armHead = new THREE.Mesh(new THREE.BufferGeometry(), mat),
    barrels = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  head.add(armHead, barrels);
  turret.add(mount, head);
  rig.add(hull, turret);
  scene.add(rig, ...tyres);
  for (const o of [hull, ...tyres]) o.frustumCulled = false;
  turret.traverse((o) => (o.frustumCulled = false));
  const geos = new Map<string, THREE.BufferGeometry>(),
    geoOf = (k: string, f: () => THREE.BufferGeometry) => {
      let g = geos.get(k);
      if (!g) {
        g = f();
        geos.set(k, g);
      }
      return g;
    };
  const choose = (id: CarId) => {
    const S = SPECS[id];
    car.use(id);
    hull.geometry = geoOf(id, () => carGeometry(id, false));
    hull.position.y = -car.cy;
    for (const t of tyres) t.geometry = geoOf(`${id}w`, () => wheelGeometry(id));
    turret.position.set(0, S.roof - car.cy, S.gun[2]);
    const ph = PIVOT[id];
    mount.geometry = geoOf(`${id}m`, () => mountGeometry(ph));
    head.position.y = ph;
    mat.uniforms.uPaint!.value.set(S.paint);
    mat.uniforms.uPaint2!.value.set(S.paint2);
    mat.uniforms.uRust!.value = S.rust;
    keep("ur_car", id);
    const pct = (v: number) => `<dd><i style="width:${Math.round(clamp(v, 0.1, 1) * 100)}%"></i></dd>`;
    $("#car").textContent = S.name;
    $("#specs").innerHTML = `<dt>${T("speed")}</dt>${pct((S.top - 20) / 17)}<dt>${T("grip")}</dt>${pct((S.grip - 0.9) / 0.32)}<dt>${T("armour")}</dt>${pct(S.hp / 200)}`;
  };
  // ---- weapons: 0 is not bought yet, 1 and up is the level
  let parts = Number(load("ur_parts")) || 0;
  const have: Record<Arm, number> = { mini: 1, scatter: 0, flame: 0, tesla: 0, rocket: 0 };
  try {
    const o = JSON.parse(load("ur_arms") ?? "{}") as Partial<typeof have>,
      old = JSON.parse(load("ur_up") ?? "{}") as { gun?: number };
    for (const k of LIST) have[k] = clamp(Math.floor(Number(o[k]) || 0), 0, TOP);
    have.mini = Math.max(1, have.mini, load("ur_arms") ? 1 : 1 + Math.floor(Number(old.gun) || 0));
  } catch {
    /* start from nothing */
  }
  let arm: Arm = "mini";
  const wield = (k: Arm) => {
      arm = k;
      keep("ur_arm", k);
      const g = armGeometry(k);
      armHead.geometry.dispose();
      barrels.geometry.dispose();
      armHead.geometry = g.head;
      barrels.geometry = g.spin ?? new THREE.BufferGeometry();
      barrels.visible = !!g.spin;
    },
    armName = (k: Arm) => ARMS[k].name[lang === "uk" ? 1 : 0],
    power = () => 1 + (have[arm] - 1) * 0.24;
  {
    const k = load("ur_arm") as Arm;
    wield(LIST.includes(k) && have[k] ? k : "mini");
  }
  const swap = () => {
    const own = LIST.filter((k) => have[k]);
    if (own.length < 2) return;
    wield(own[(own.indexOf(arm) + 1) % own.length]!);
    wait = 0.7;
    sound.play("loaded", { gain: 0.5 });
    arsenal();
  };
  const arsenal = () => {
    const box = $("#arms");
    box.innerHTML =
      `<h2>${T("arms")}</h2>` +
      LIST.map((k) => {
        const n = have[k],
          c = n ? STEP[n]! : ARMS[k].price,
          full2 = n >= TOP;
        return `<div class="${k === arm ? "on" : ""}"><button data-a="${k}" ${n ? "" : "disabled"} aria-pressed="${k === arm}"><span>${armName(k)}</span><i>${Array.from({ length: TOP }, (_, i) => `<u class="${i < n ? "on" : ""}"></u>`).join("")}</i></button><button data-p="${k}" ${full2 || c > parts ? "disabled" : ""} aria-label="${n ? "+" : T("buy")} ${armName(k)}">${full2 ? T("max") : n ? `+ ${c}` : `${T("buy")} ${c}`}</button></div>`;
      }).join("");
    for (const b of box.querySelectorAll<HTMLButtonElement>("button"))
      b.onclick = () => {
        const a = b.dataset.a as Arm | undefined,
          p = b.dataset.p as Arm | undefined;
        if (a) wield(a);
        if (p) {
          const c = have[p] ? STEP[have[p]]! : ARMS[p].price;
          if (c > parts || have[p] >= TOP) return;
          parts -= c;
          have[p]++;
          wield(p);
          keep("ur_parts", String(parts));
          keep("ur_arms", JSON.stringify(have));
        }
        sound.play("loaded", { gain: 0.6 });
        shop();
      };
  };
  // a soft dark patch under every car and walker instead of real shadows
  const SH = 260,
    shade = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -6,
        vertexShader: "varying vec2 v; void main(){ v=uv*2.-1.; gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.); }",
        fragmentShader: "varying vec2 v; void main(){ vec2 a=abs(v); float d=length(max(a-.45,0.))/.55; gl_FragColor=vec4(0.,0.,0.,.62*(1.-smoothstep(0.,1.,d))); }",
      }),
      SH,
    );
  shade.frustumCulled = false;
  shade.renderOrder = 6;
  scene.add(shade);

  // ---- the radio
  const MIX = { rain: 0.3, wind: 0.5, engine: 0.55 };
  $("#songs").innerHTML =
    STATIONS.flatMap((s) => s.songs)
      .map((s) => `<a href="${s.at}" target="_blank" rel="noopener">${s.title}</a>, ${s.by}, ${s.lic}`)
      .join("<br>") + "<br>Shortened silence and levels only.";
  const radio = new Radio(sound, Number(load("ur_fm")) || 0, load("ur_music") !== "0"),
    knob = $("#radio"),
    tuned = () => {
      keep("ur_fm", String(radio.at));
      keep("ur_music", radio.on ? "1" : "0");
      knob.innerHTML = radio.on ? `<b>♪ ${radio.label}</b><span>${radio.song.title} · ${radio.song.by}</span>` : `<b>♪ ${T("off")}</b>`;
      knob.setAttribute("aria-label", `${T("music")}: ${radio.on ? radio.label : T("off")}`);
    },
    dial = () => {
      radio.tune(radio.on ? radio.at + 1 : radio.at);
      tuned();
      options();
    };
  knob.onclick = () => {
    dial();
    knob.blur();
  };
  radio.onSong = () => tuned();
  // the dead have their own recordings, and a crowd of them is heard before it is seen
  let voiced = false;
  const voices = async () => {
    await sound.start();
    if (voiced) return;
    voiced = true;
    await Promise.all([
      sound.bank(deadUrl, dead.sprite),
      sound.ambience(["crowdL", "crowdR"], crowdUrl, dead.crowd[0]!, dead.crowd[1]!),
      sound.bank(detailUrl, detail.sprite),
      sound.ambience(["roof"], roofUrl, detail.roof[0]!, detail.roof[1]!, "amb"),
    ]).catch((e) => console.warn("audio", e));
  };
  /** What the street sounds like from the driver's seat: the crowd on either side, the nearest fire, feet, drops on the roof. */
  let dropT = 0,
    stepT = 0;
  const hear = (dt: number) => {
    const live = mode === "drive",
      px = car.pos.x,
      pz = car.pos.z,
      s = Math.sin(camYaw),
      c = Math.cos(camYaw),
      side = [0, 0, 0, 0, 0, 0];
    let close: Z | null = null,
      bd = 16 * 16;
    for (const a of horde.list) {
      if (aloft(a)) continue;
      const dx = a.x - px,
        dz = a.z - pz,
        d2 = dx * dx + dz * dz,
        w = 1 / (1 + d2 / 260),
        k = dx * c - dz * s > 0 ? 0 : 3;
      side[k]! += w;
      side[k + 1]! += dx * w;
      side[k + 2]! += dz * w;
      if (a.spd > 0.6 && d2 * (0.5 + Math.random()) < bd) {
        bd = d2;
        close = a;
      }
    }
    ["crowdL", "crowdR"].forEach((n, i) => {
      const w = side[i * 3]!;
      if (w > 0) sound.emit(n, px + side[i * 3 + 1]! / w, pz + side[i * 3 + 2]! / w, live ? clamp(w / 6, 0, 1) * 0.42 : 0, 1.5);
      else sound.level(n, 0);
    });
    let fd = 1e9,
      fx1 = 0,
      fz1 = 0;
    for (const f of [...fx.fires, ...fx.extra]) {
      const d = Math.hypot(f.x - px, f.z - pz);
      if (d < fd) {
        fd = d;
        fx1 = f.x;
        fz1 = f.z;
      }
    }
    if (fd < 60) sound.emit("fire", fx1, fz1, live ? 2.4 / (1 + (fd / 7) ** 1.8) : 0, 0.8);
    else sound.level("fire", 0);
    const wet = weather.rain;
    sound.level("roof", live ? wet * 0.5 : 0, 0.5);
    if (live && (dropT -= dt) < 0) {
      const r = Math.random,
        drip = wet > 0.05 ? wet : U.uWet.value > 0.5 ? 0.06 : 0;
      dropT = drip ? (0.05 + r() * 0.11) / drip : 0.5;
      if (drip) {
        const u = (r() - 0.5) * 2 * car.S.w,
          v = (r() - 0.5) * 2 * car.S.len;
        sound.play("drop", { x: px + c * u + s * v, z: pz - s * u + c * v, y: 1.2, gain: 0.45 + r() * r() * 1.3, rate: 0.7 + r() * 0.75, gap: 0.03, wet: 0.05 });
      }
    }
    if (live && close && (stepT -= dt) < 0) {
      stepT = close.spd > 2.8 ? 0.13 : 0.24;
      sound.play(U.uWet.value > 0.5 && Math.random() < 0.6 ? "wStep" : "dStep", {
        x: close.x,
        z: close.z,
        gain: 0.55,
        rate: 0.75 + Math.random() * 0.3,
        gap: 0.1,
        max: 20,
        wet: 0.15,
      });
    }
  };
  // ---- input
  const keys = new Set<string>(),
    inp: Keys = { steer: 0, gas: 0, brake: 0, hand: false };
  let look = { x: 0, y: 0, on: false },
    camMode = 0;
  const MAPK: Record<string, string> = {
    KeyW: "up",
    ArrowUp: "up",
    KeyS: "down",
    ArrowDown: "down",
    KeyA: "left",
    ArrowLeft: "left",
    KeyD: "right",
    ArrowRight: "right",
    Space: "hand",
  };
  addEventListener("keydown", (e) => {
    const k = MAPK[e.code];
    if (k) {
      keys.add(k);
      e.preventDefault();
    }
    if (e.repeat) return;
    if (mode === "menu") {
      if (e.code === "Enter" && document.activeElement?.tagName !== "BUTTON") begin();
      if (k === "left") step(-1);
      if (k === "right") step(1);
      return;
    }
    if (e.code === "KeyR") rescue();
    else if (e.code === "KeyM") atlas();
    else if (e.code === "KeyQ") swap();
    else if (e.code === "KeyE") hook();
    else if (e.code === "KeyT") dial();
    else if (e.code === "KeyH") sound.play("horn", { gain: 0.8 });
    else if (e.code === "KeyC") camMode = (camMode + 1) % 3;
    else if (e.code === "Escape") menu();
  });
  addEventListener("keyup", (e) => {
    const k = MAPK[e.code];
    if (k) keys.delete(k);
  });
  addEventListener("blur", () => keys.clear());
  addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button === 2 || (phone && mode === "drive")) {
      look.on = true;
      canvas.setPointerCapture(e.pointerId);
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (look.on) {
      look.x -= e.movementX * 0.005;
      look.y = clamp(look.y + e.movementY * 0.003, -0.25, 0.7);
    }
  });
  for (const n of ["pointerup", "pointercancel"]) canvas.addEventListener(n, () => (look.on = false));
  document.body.classList.toggle("touch", phone);
  $("#touch").hidden = !phone;
  for (const b of document.querySelectorAll<HTMLButtonElement>("#touch button")) {
    const k = b.dataset.k!;
    b.addEventListener("pointerdown", (e) => {
      b.setPointerCapture(e.pointerId);
      keys.add(k);
    });
    for (const n of ["pointerup", "pointercancel"]) b.addEventListener(n, () => keys.delete(k));
  }
  let padHook = false,
    padDial = false;
  const read = () => {
    const h = (k: string) => (keys.has(k) ? 1 : 0);
    inp.steer = h("left") - h("right");
    inp.gas = h("up");
    inp.brake = h("down");
    inp.hand = keys.has("hand");
    const p = navigator.getGamepads?.().find((g) => g?.connected);
    if (p) {
      const x = p.axes[0] ?? 0;
      if (Math.abs(x) > 0.14) inp.steer = -x;
      inp.gas = Math.max(inp.gas, p.buttons[7]?.value ?? 0);
      inp.brake = Math.max(inp.brake, p.buttons[6]?.value ?? 0);
      inp.hand ||= !!p.buttons[0]?.pressed;
      const b = !!p.buttons[2]?.pressed;
      if (b && !padHook && mode === "drive") hook();
      padHook = b;
      const d = !!p.buttons[15]?.pressed;
      if (d && !padDial && mode === "drive") dial();
      padDial = d;
    }
  };

  // ---- the run
  let mode: "menu" | "drive" | "over" = "menu",
    score = 0,
    kills = 0,
    combo = 0,
    comboT = 0,
    ammo = 100,
    wait = 0,
    shotT = 0,
    time = 0,
    shake = 0,
    hurt = 0,
    sayT = 0,
    aim = 0,
    spin = 0,
    slow = 1,
    seenN = 0,
    fuseT = -1;
  let target: Z | null = null;
  const crates: { x: number; z: number; t: number }[] = [];
  const say = (t: string, s = 2.4) => {
      const e = $("#say");
      e.textContent = t;
      e.style.opacity = "1";
      sayT = s;
    },
    add = (n: number, x = 1) => {
      combo += x;
      comboT = 3.2;
      score += Math.round(n * (1 + Math.min(combo, 50) * 0.1));
    };
  const damage = (d: number) => {
    if (mode !== "drive") return;
    if (news.power === "shield") d *= 0.2;
    car.hp -= d;
    hurt = Math.min(1, hurt + d * 0.05);
    if (car.hp <= 0 && fuseT < 0) {
      car.hp = 0;
      mode = "over";
      fuseT = 1.1;
      const won = job.saved * 60 + Math.round(score / 60);
      parts += won;
      top1 = Math.max(top1, score);
      keep("ur_parts", String(parts));
      keep("ur_best", String(top1));
      const fin = score,
        got = job.saved;
      recap = () => `${T("last")}: ${fin.toLocaleString(lang)}, ${T("saved").toLowerCase()} ${got}, +${won} ${T("cash").toLowerCase()}`;
    }
  };
  job.onBoard = (n) => {
    sound.play("horn", { gain: 0.5 });
    add(40 * n, 1);
    say(job.aboard >= job.seats ? T("full") : `+${n} ${T("got")}`, 2.6);
  };
  job.onSaved = (n) => {
    add(150 * n, 3);
    car.hp = Math.min(full(), car.hp + full() * 0.25);
    ammo = 100;
    say(`${T("safe")} ${T("saved")}: ${job.saved}`, 2.6);
    sound.play("loaded", { gain: 0.9 });
  };
  const rescue = () => {
    let x = car.pos.x,
      z = car.pos.z;
    for (let r = 0; r < 60 && (road(x, z) > -2.4 || water(x, z) < -2); r += 1) {
      const a = r * 2.4;
      x = car.pos.x + Math.sin(a) * r;
      z = car.pos.z + Math.cos(a) * r;
    }
    car.place(x, z, car.yaw);
  };
  const words = () => {
    document.documentElement.lang = lang;
    for (const e of document.querySelectorAll<HTMLElement>("[data-t]")) e.textContent = T(e.dataset.t as "kmh");
    $("#help").textContent = T("help");
    $("#lang").textContent = lang === "uk" ? "English" : "Українська";
    choose(car.id);
    shop();
  };
  // ---- upgrades, paid with parts brought home from a run
  const UP = ["engine", "plate", "tyre"] as const,
    lv: Record<(typeof UP)[number], number> = { engine: 0, plate: 0, tyre: 0 };
  let top1 = Number(load("ur_best")) || 0,
    recap = (): string => "";
  try {
    const o = JSON.parse(load("ur_up") ?? "{}") as Partial<typeof lv>;
    for (const k of UP) lv[k] = clamp(Math.floor(Number(o[k]) || 0), 0, 5);
  } catch {
    /* start from nothing */
  }
  const price = (k: (typeof UP)[number]) => STEP[lv[k] + 1]!,
    full = () => car.S.hp * (1 + lv.plate * 0.16);
  const shop = () => {
    arsenal();
    $("#shop").innerHTML =
      `<h2>${T("cash")}: <b>${parts}</b></h2>` +
      UP.map(
        (k) =>
          `<button data-u="${k}" ${lv[k] > 4 || price(k) > parts ? "disabled" : ""}><span>${T(k)}</span><span>${lv[k] > 4 ? T("max") : price(k)}</span><i>${[0, 1, 2, 3, 4].map((i) => `<u class="${i < lv[k] ? "on" : ""}"></u>`).join("")}</i></button>`,
      ).join("");
    for (const b of document.querySelectorAll<HTMLButtonElement>("#shop button"))
      b.onclick = () => {
        const k = b.dataset.u as (typeof UP)[number],
          c = price(k);
        if (lv[k] > 4 || c > parts) return;
        parts -= c;
        lv[k]++;
        keep("ur_parts", String(parts));
        keep("ur_up", JSON.stringify(lv));
        sound.play("loaded", { gain: 0.6 });
        shop();
      };
    $("#last").textContent = [recap(), top1 ? `${T("best")}: ${top1.toLocaleString(lang)}` : ""].filter(Boolean).join(" · ");
  };
  const fit = () => {
    car.hp = full();
    car.power = 1 + lv.engine * 0.07;
    car.stick = 1 + lv.tyre * 0.045;
  };
  const step = (d: number) => {
      choose(IDS[(IDS.indexOf(car.id) + d + 4) % 4]!);
      car.place(...PODIUM);
    },
    PODIUM: [number, number, number] = [0, 46.5, 2.2];
  const menu = () => {
    mode = "menu";
    $("#menu").hidden = false;
    $("#hud").hidden = true;
    $("#big").hidden = true;
    car.use(car.id);
    car.place(...PODIUM);
    mat.uniforms.uHurt!.value = 0;
    horde.list = [];
    job.clear();
    jobs.clear();
    shots.length = 0;
    news.reset();
    weather.set("clear", 1e9);
    shop();
  };
  const begin = () => {
    void voices();
    radio.play();
    mode = "drive";
    $("#menu").hidden = true;
    $("#hud").hidden = false;
    score = kills = combo = 0;
    ammo = 100;
    wait = 0;
    fuseT = -1;
    slow = 1;
    time = 0;
    hurt = 0;
    horde.list = [];
    horde.rage = horde.rush = 0;
    news.reset();
    weather.set((["rain", "storm", "fog", "ash", "clear"] as const)[Math.floor(Math.random() * 5)]!);
    car.use(car.id);
    fit();
    car.place(-3, 30, Math.PI);
    job.reset(-3, 30);
    jobs.reset(-3, 30);
    shots.length = 0;
    look = { x: 0, y: 0, on: false };
    camYaw = Math.PI;
    for (let i = 0; i < 16; i++) horde.make(-1 + (Math.random() - 0.5) * 20, 4 + (Math.random() - 0.5) * 22, 0);
    crates.length = 0;
    say(T("start"), 4.5);
    (document.activeElement as HTMLElement | null)?.blur();
  };
  $("#go").onclick = begin;
  $("#prev").onclick = () => step(-1);
  $("#next").onclick = () => step(1);
  $("#lang").onclick = () => {
    lang = lang === "uk" ? "en" : "uk";
    keep("ur_lang", lang);
    words();
    options();
    tuned();
  };

  // ---- settings: one choice of three and three switches
  const options = () => {
    const sw = (k: "grain" | "vhs") =>
      `<p>${T(k)}</p><div class="sw"><button title="${T(k)}" data-s="${k}" aria-pressed="${post[k]}">${T(post[k] ? "on" : "off")}</button></div>`;
    $("#opts").innerHTML =
      `<p>${T("gfx")}</p><div>${LEVELS.map((l) => `<button data-l="${l}" aria-pressed="${l === level}">${T(l)}</button>`).join("")}</div>${sw("grain")}${sw("vhs")}<p>${T("music")}</p><div class="sw"><button title="${T("music")}" data-m="1" aria-pressed="${radio.on}">${T(radio.on ? "on" : "off")}</button></div>`;
    for (const b of document.querySelectorAll<HTMLButtonElement>("#opts button"))
      b.onclick = () => {
        if (b.dataset.m) {
          void voices();
          radio.power(!radio.on);
          tuned();
        }
        const l = b.dataset.l as Level | undefined,
          k = b.dataset.s as "grain" | "vhs" | undefined;
        if (l) {
          level = l;
          keep("ur_q", l);
          Object.assign(Q, PRESET[l]);
          post.samples = Q.aa;
          fx.limit = Q.parts;
          horde.max = Q.max;
          weather.most(Q.drops);
          U.uFar.value = Q.far;
          scale = sharp();
          size();
        }
        if (k) {
          post[k] = !post[k];
          keep(`ur_${k}`, post[k] ? "1" : "0");
        }
        options();
        ($("#opts").querySelector(b.dataset.m ? "[data-m]" : l ? `[data-l="${l}"]` : `[data-s="${k}"]`) as HTMLElement).focus({ preventScroll: true });
      };
  };
  // ---- what happens when things meet
  const fronts = new Map(city.fronts.map((f) => [f.box, f]));
  car.breakable = (b, v) => {
    const f = fronts.get(b);
    if (!f || v < 3.2) return false;
    f.on = b.on = false;
    f.mesh.visible = false;
    const y = ground(f.x, f.z) + 0.3,
      vx = car.v.x * 0.8,
      vz = car.v.z * 0.8;
    if (f.wood) {
      things.splinter(f.x, y, f.z, vx, vz, 14);
      sound.play("crash", { x: f.x, z: f.z, gain: 0.8 });
    } else {
      things.splinter(f.x, y, f.z, vx, vz, 5);
      fx.shards(f.x, y, f.z, 46, vx, vz);
      sound.play("glass", { x: f.x, z: f.z, gain: 1.3 });
    }
    for (let i = 0; i < 5; i++) fx.dust(f.x, y + i * 0.4, f.z, 1, 0.4, 3);
    car.v.multiplyScalar(0.93);
    shake = Math.max(shake, 0.5);
    add(50, 2);
    return true;
  };
  car.onHit = (v, x, z) => {
    shake = Math.max(shake, Math.min(1, v * 0.06));
    sound.play(v > 7 ? "crash" : "metal", { x, z, gain: clamp(v * 0.09, 0.2, 1.1), gap: 0.12 });
    fx.sparks(x, car.pos.y, z, Math.min(18, Math.round(v * 1.6)), 3 + v * 0.5);
    if (v > 6.5) damage((v - 6) * 1.1);
  };
  car.onLand = (v) => {
    if (v > 2.5) {
      shake = Math.max(shake, Math.min(0.9, v * 0.08));
      sound.play("metal", { gain: clamp(v * 0.06, 0.1, 0.7), rate: 0.6 });
      for (const w of car.wh) fx.dust(w.x, w.y + 0.2, w.z, 0.5, 0.3, 2);
      if (v > 11) damage((v - 10) * 1.5);
    }
  };
  things.onHit = (t, v) => {
    const o = { x: t.x, z: t.z, gain: clamp(v * 0.06, 0.2, 0.9) };
    sound.play(
      t.kind === "cone" || t.kind === "box" || t.kind === "fence" || t.kind === "shelf" || t.kind === "board" ? "bin" : t.kind === "lamp" ? "crash" : "metal",
      o,
    );
    if (t.kind === "lamp") {
      if (t.light !== undefined) {
        lights.off(t.light);
        fx.sparks(t.x, t.y + 4.6, t.z, 20, 6);
        fx.light(t.x, t.y + 4, t.z, 5, 0.7, 0.8, 1);
      }
      shake = Math.max(shake, 0.4);
      add(30);
    } else add(5, 0);
    if (t.kind === "fence" || t.kind === "shelf" || t.kind === "box") things.splinter(t.x, t.y, t.z, car.v.x * 0.6, car.v.z * 0.6, 3);
    if (t.kind === "hydrant") geyser.push({ x: t.x, z: t.z, t: 9 });
    if (t.kind === "barrel" && v > 6) boom(t.x, t.z);
    if (t.kind === "pump") {
      boom(t.x, t.z);
      blaze.push({ x: t.x, y: top(t.x, t.z), z: t.z, s: 1.5, t: 25 });
    }
    if (mode === "drive") jobs.broke();
  };
  const blaze: { x: number; y: number; z: number; s: number; t: number }[] = [];
  const geyser: { x: number; z: number; t: number }[] = [],
    boom = (x: number, z: number) => {
      const y = top(x, z);
      fx.boom(x, y, z);
      sound.play("blast", { x, z, gain: 1.2 });
      shake = 1;
      horde.blast(x, z, 7);
      things.blast(x, z, 6);
      for (const c of loose) {
        const dx = c.x - x,
          dz = c.z - z,
          d = Math.hypot(dx, dz);
        if (d < 7 && d > 0.05) {
          c.vx += (dx / d) * (8 - d);
          c.vz += (dz / d) * (8 - d);
          c.w += (Math.random() - 0.5) * 4;
          c.awake = true;
        }
      }
      if (Math.hypot(car.pos.x - x, car.pos.z - z) < 5) damage(6);
    };
  horde.onKill = (z, how, v) => {
    kills++;
    sound.play("dDie", { x: z.x, z: z.z, gain: 0.8, gap: 0.14, rate: (z.kind === 3 ? 0.6 : 0.86) + z.seed * 0.3 });
    jobs.killed(z);
    add([10, 20, 10, 250, 30, 40, 60, 25][z.kind]!);
    if (z.kind === 4) burst(z);
    if (how === "ram") {
      shake = Math.max(shake, 0.16 + v * 0.008);
      sound.play("fall", { x: z.x, z: z.z, gain: clamp(v * 0.05, 0.3, 0.9), gap: 0.08, rate: 1.2 });
      sound.play("flesh", { x: z.x, z: z.z, gain: clamp(v * 0.02, 0.1, 0.35), gap: 0.12 });
      fx.goo(z.x, z.y, z.z, 9, car.v.x, car.v.z);
      damage(0.25);
    } else fx.goo(z.x, z.y + 0.3, z.z, 6, 0, 0);
    if (Math.random() < (car.hp < full() * 0.5 ? 0.05 : 0.018) && crates.length < 3) crates.push({ x: z.x, z: z.z, t: 40 });
  };
  // the swollen one goes off like a bag of gas: good from afar, bad up close
  const burst = (z: Z) => {
    const r = Math.random;
    sound.play("boom", { x: z.x, z: z.z, gain: 0.7, rate: 1.3 });
    sound.play("flesh", { x: z.x, z: z.z, gain: 1 });
    fx.light(z.x, z.y + 1, z.z, 5, 0.5, 1, 0.2);
    fx.goo(z.x, z.y + 0.6, z.z, 16, 0, 0);
    for (let i = 0; i < 12; i++)
      fx.add({
        x: z.x,
        y: z.y + 0.6,
        z: z.z,
        vx: (r() - 0.5) * 7,
        vy: 1 + r() * 3,
        vz: (r() - 0.5) * 7,
        s: 0.8,
        grow: 1.6,
        life: 1.5 + r(),
        r: 0.24,
        c: 0.36,
        b: 0.05,
        a: 0.6,
        drag: 2.5,
        spin: r() - 0.5,
      });
    const d = Math.hypot(z.x - car.pos.x, z.z - car.pos.z);
    if (d < 5) {
      damage(7);
      shake = Math.max(shake, 0.7);
    }
    horde.blast(z.x, z.z, 4.2);
  };
  horde.onScream = (z) => {
    sound.play("womanScream", { x: z.x, z: z.z, gain: 1.5, rate: 0.72, max: 90 });
    horde.spawn(car, 5, eye);
  };
  horde.onGrip = () => {
    shake = Math.max(shake, 0.5);
    sound.play("metal", { gain: 0.8 });
    say(T("shake"), 2.6);
  };
  horde.onThud = (z, hit) => {
    sound.play(hit ? "crash" : "fall", { x: z.x, z: z.z, gain: hit ? 0.9 : 1.3 });
    sound.play("flesh", { x: z.x, z: z.z, gain: 0.8 });
    fx.goo(z.x, z.y + 0.2, z.z, 12, 0, 0);
    if (hit) {
      damage(5);
      shake = 0.9;
    }
  };
  news.onRoof = (x, z) => sound.play("moan", { x, z, gain: 1.4 });
  news.onDrop = () => {
    say(T("drop"), 3);
    sound.play("radio", { gain: 0.6 });
  };
  news.onWave = () => {
    say(T("wave"), 3);
    sound.play("roar", { gain: 0.8 });
  };
  news.onPower = (p) => {
    say(T(p), 2.2);
    sound.play("loaded", { gain: 0.9 });
    add(50);
    car.hp = Math.min(full(), car.hp + full() * 0.2);
    ammo = 100;
    wait = 0;
  };
  // ---- the rope: hook a car and use it as a wrecking ball
  const line = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.07, 0.07, 1),
    new THREE.ShaderMaterial({
      vertexShader: "varying float v; void main(){ v=position.y; gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.); }",
      fragmentShader: "varying float v; void main(){ gl_FragColor=vec4(vec3(.62,.50,.34)*(.75+v*5.),1.); }",
    }),
    8,
  );
  line.frustumCulled = false;
  line.visible = false;
  scene.add(line);
  const ends = { ax: 0, az: 0, bx: 0, bz: 0 },
    struck = new WeakMap<Z, number>();
  let tied: Loose | null = null,
    tail = 1,
    tipped = Number(load("ur_tip")) || 0,
    tipT = 0,
    near: Loose | null = null,
    flailT = 0;
  const REACH = 6.5,
    ROPE = 5.5,
    gap = (c: Loose) => Math.hypot(c.x - car.pos.x, c.z - car.pos.z) - c.hd - car.S.len * 0.6;
  const untie = () => {
      tied = null;
      line.visible = false;
    },
    hook = () => {
      if (mode !== "drive") return;
      if (tied) {
        untie();
        sound.play("empty", { gain: 0.5 });
        return;
      }
      if (!near) return;
      tied = near;
      const k = car.S.len,
        ax = car.pos.x - Math.sin(car.yaw) * k,
        az = car.pos.z - Math.cos(car.yaw) * k,
        d = (e: number) => Math.hypot(tied!.x + tied!.s * tied!.hd * e - ax, tied!.z + tied!.c * tied!.hd * e - az);
      tail = d(1) < d(-1) ? 1 : -1;
      sound.play("metal", { gain: 0.9 });
      sound.play("loaded", { gain: 0.5 });
      tipped = 3;
      keep("ur_tip", "3");
    };
  const wreck = (g: number) => {
    near = null;
    if (!tied) {
      let best = REACH;
      for (const c of loose) {
        const d = gap(c);
        if (d < best && Math.abs(c.y + car.cy - car.pos.y) < 2.5) {
          best = d;
          near = c;
        }
      }
      if (near && tipped < 3 && !jobs.now && time > 12 && (tipT -= g) < 0) {
        tipT = 25;
        tipped++;
        keep("ur_tip", String(tipped));
        say(T("tip"), 4);
      }
    } else if (!rope(tied, tail, car, ROPE, ends)) {
      untie();
      say(T("snap"), 1.6);
      sound.play("metal", { gain: 0.7, rate: 1.6 });
    } else {
      const ya = car.pos.y - car.cy + 0.55,
        yb = tied.y + 0.5,
        L2 = Math.hypot(ends.ax - ends.bx, ends.az - ends.bz),
        sag = Math.min(0.5, Math.max(0, ROPE - L2) * 0.35),
        at2 = (t: number, o: THREE.Vector3) => o.set(lerp(ends.ax, ends.bx, t), lerp(ya, yb, t) - 4 * t * (1 - t) * sag, lerp(ends.az, ends.bz, t));
      for (let i = 0; i < 8; i++) {
        at2(i / 8, tmp);
        at2((i + 1) / 8, nv);
        const l = tmp.distanceTo(nv),
          dx = nv.x - tmp.x,
          dy = nv.y - tmp.y,
          dz = nv.z - tmp.z;
        quat.setFromEuler(eul.set(-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0, "YXZ"));
        m4.compose(nv.add(tmp).multiplyScalar(0.5), quat, one.set(1, 1, l));
        line.setMatrixAt(i, m4);
      }
      eul.order = "XYZ";
      line.visible = true;
      line.instanceMatrix.needsUpdate = true;
    }
    flailT -= g;
    for (const c of loose) {
      if (!c.awake) continue;
      const v = Math.hypot(c.vx, c.vz);
      if (v < 2.5) continue;
      const k = things.ram(c, c.vx, c.vz, c.m);
      c.vx *= k;
      c.vz *= k;
      if (v < 3.5) continue;
      for (const a of [...horde.list]) {
        const dx = a.x - c.x,
          dz = a.z - c.z;
        if (dx * dx + dz * dz > (c.hd + 1) ** 2 || aloft(a) || a.st === "down") continue;
        const u = dx * c.c - dz * c.s,
          w = dx * c.s + dz * c.c;
        if (Math.abs(u) > c.hw + 0.4 || Math.abs(w) > c.hd + 0.4 || time - (struck.get(a) ?? -9) < 0.4) continue;
        struck.set(a, time);
        if (c.burn) a.burn = Math.max(a.burn, 3);
        fx.goo(a.x, a.y + 0.8, a.z, 6, c.vx, c.vz);
        sound.play("flesh", { x: a.x, z: a.z, gain: 0.8, gap: 0.08 });
        horde.hurt(a, v * v * 1.6, c.vx / v, c.vz / v, "blast");
        if (c === tied && a.hp <= 0) {
          add(10, 1);
          if (flailT < 0) {
            flailT = 12;
            say(T("flail"), 1.4);
          }
        }
      }
    }
  };
  // cars that burn carry their flames and their light along
  const flames = () => {
    const F = U.uFire.value,
      hot: { c: Loose; d: number }[] = [];
    for (const c of loose) {
      if (!c.burn) continue;
      const d = Math.hypot(c.x - car.pos.x, c.z - car.pos.z);
      if (Math.hypot(c.x - eye.x, c.z - eye.z) < U.uFar.value) {
        const o = c.hd * 0.42;
        fx.extra.push({ x: c.x + c.s * o, y: c.y + 0.85, z: c.z + c.c * o, s: 1.5 });
      }
      if (Number.isFinite(d)) hot.push({ c, d });
    }
    hot.sort((a, b) => a.d - b.d);
    const edge = hot[4]?.d ?? 1e3;
    F.forEach((v, i) => {
      const q = hot[i];
      if (!q || (mode === "menu" && q.d > 60)) {
        v.w = 0;
        return;
      }
      const t = U.uTime.value * 9 + q.c.m;
      v.set(q.c.x, q.c.y + 2, q.c.z, clamp((edge - q.d) / 10, 0, 1) * (0.68 + 0.09 * Math.sin(t) + 0.07 * Math.sin(t * 2.3)));
    });
  };
  const pay = (n: number) => {
      parts += n;
      keep("ur_parts", String(parts));
    },
    title = (id: Job) => T(`j_${id}` as "j_clear");
  jobs.onStart = (j) => {
    say(`${T("jobgo")}: ${title(j.id)}! +${j.pay}`, 3);
    sound.play("bell", { gain: 0.6 });
  };
  jobs.onStep = () => sound.play("coin", { gain: 0.35, gap: 0.08 });
  jobs.onEnd = (j, won) => {
    if (won) {
      pay(j.pay);
      add(200, 3);
      say(`${T("won")}! +${j.pay} ${T("cash").toLowerCase()}`, 3);
      sound.play("buy", { gain: 0.8 });
    } else {
      say(T("lost"), 2.5);
      sound.play("empty", { gain: 0.7 });
    }
  };
  jobs.onBlow = (c) => {
    if (c) {
      c.burn = true;
      c.tint.set(0x241d19);
      c.rust = 0.85;
      boom(c.x, c.z);
    } else {
      boom(car.pos.x, car.pos.z);
      damage(28);
    }
  };
  jobs.onSlow = () => {
    say(T("faster"), 0.5);
    sound.play("bell", { gain: 0.5, rate: 1.6, gap: 0.5 });
  };
  jobs.onPump = () => {
    car.hp = full();
    ammo = 100;
    wait = 0;
    news.power = "nitro";
    news.left = 9;
    say(T("fuel"), 3);
    sound.play("repair", { gain: 0.9 });
  };
  weather.onThunder = (n) => {
    sound.play("thunder", { gain: 0.9 - n * 0.4, delay: 0.3 + n * 1.8 });
  };
  horde.onRam = (z, v) => {
    shake = 0.8;
    sound.play("metal", { gain: 0.9 });
    fx.goo(z.x, z.y + 1.2, z.z, 12, 0, 0);
    damage(v * 0.25);
  };
  horde.onClaw = (z, d) => {
    damage(d * (car.speed > 6 && z.st !== "ride" ? 0.3 : 1));
    sound.play("metal", { x: z.x, z: z.z, gain: 0.25, gap: 0.25 });
    sound.play("dSnarl", { x: z.x, z: z.z, gain: 0.6, gap: 0.5, rate: 0.9 + z.seed * 0.3 });
    shake = Math.max(shake, 0.14);
  };
  horde.onGroan = (z, near) => {
    const k = z.kind,
      r = Math.random();
    sound.play(k === 3 ? "giant" : near ? (r < 0.55 ? "dSnarl" : r < 0.75 ? "dGroan" : "zombieAttack") : r < 0.7 ? "dGroan" : "zombie", {
      x: z.x,
      z: z.z,
      gain: near ? 0.8 : 0.9,
      gap: 0.3,
      max: 70,
      rate: (k === 4 ? 0.68 : k === 1 || k === 5 ? 1.12 : 0.88) + z.seed * 0.24,
    });
  };
  sound.blocked = (x, z) => {
    const dx = x - car.pos.x,
      dz = z - car.pos.z,
      l = Math.hypot(dx, dz) || 1;
    return ray(car.pos.x, car.pos.z, dx / l, dz / l, l, 3) < l - 0.5;
  };

  const tmp = new THREE.Vector3(),
    muzzle = new THREE.Vector3(),
    m4 = new THREE.Matrix4(),
    quat = new THREE.Quaternion(),
    eul = new THREE.Euler(0, 0, 0, "YXZ"),
    one = new THREE.Vector3(1, 1, 1),
    nv = new THREE.Vector3();
  let atlas = () => {};
  const shots: { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; a: Z | null }[] = [],
    spark = (x: number, y: number, z: number, s2: number, r: number, c: number, b: number, life = 0.05) => fx.add({ x, y, z, s: s2, life, kind: 1, r, c, b });
  const burstAt = (x: number, y: number, z: number) => {
    fx.boom(x, y, z);
    sound.play("blast", { x, z, gain: 1 });
    shake = Math.max(shake, 0.35);
    horde.blast(x, z, 5.5, ARMS.rocket.dmg * (1 + (have.rocket - 1) * 0.24));
    things.blast(x, z, 4);
  };
  const GUN = { mini: 0.58, scatter: 1.25, flame: 1.3, tesla: 1, rocket: 0.65 },
    fire = (S: typeof car.S, mx: number, my: number, mz: number, a: Z) => {
      void S;
      const r = Math.random,
        yaw = car.yaw + aim,
        dx = Math.sin(yaw),
        dz = Math.cos(yaw),
        d = Math.hypot(a.x - mx, a.z - mz),
        ty = a.y + 1.2,
        dy = (ty - my) / Math.max(1, d),
        pw = power() * (news.power === "rapid" ? 1.2 : 1);
      if (arm === "mini") {
        spark(mx, my, mz, 0.34 + r() * 0.25, 3.4, 2.1, 0.8);
        fx.light(mx, my, mz, 3.2);
        for (let k = 1; k < 5; k++) {
          const f = ((k + r()) / 5) * d;
          spark(mx + dx * f, my + dy * f, mz + dz * f, 0.07, 3, 2, 0.8);
        }
        fx.goo(a.x, ty, a.z, 2, dx * 2, dz * 2);
        horde.hurt(a, 15 * pw, dx, dz);
        sound.play("gun", { gain: GUN.mini, gap: 0.06, wet: 0.22 });
      } else if (arm === "scatter") {
        spark(mx, my, mz, 1, 3.4, 1.9, 0.6, 0.07);
        fx.light(mx, my, mz, 7);
        shake = Math.max(shake, 0.16);
        for (let k = 0; k < 14; k++) {
          const g = yaw + (r() - 0.5) * 0.42,
            f = 4 + r() * 14;
          spark(mx + Math.sin(g) * f, my + dy * f, mz + Math.cos(g) * f, 0.06, 3, 1.8, 0.6, 0.06);
        }
        for (const o of [...horde.list]) {
          if (aloft(o)) continue;
          const ex = o.x - mx,
            ez = o.z - mz,
            e = Math.hypot(ex, ez);
          if (e > ARMS.scatter.range || Math.abs(angDiff(Math.atan2(ex, ez), yaw)) > 0.26) continue;
          fx.goo(o.x, o.y + 1.2, o.z, 3, dx * 5, dz * 5);
          horde.hurt(o, ARMS.scatter.dmg * pw * clamp(1.35 - e / ARMS.scatter.range, 0.3, 1.2), ex / e, ez / e, "blast");
        }
        sound.play("gun", { gain: GUN.scatter, rate: 0.55, wet: 0.5 });
      } else if (arm === "flame") {
        for (let k = 0; k < 2; k++) {
          const v = 19 + r() * 6,
            g = yaw + (r() - 0.5) * 0.16;
          fx.add({
            x: mx,
            y: my,
            z: mz,
            vx: Math.sin(g) * v + car.v.x,
            vy: dy * v + (r() - 0.3) * 1.5,
            vz: Math.cos(g) * v + car.v.z,
            s: 0.22,
            grow: 2.2,
            life: 0.5 + r() * 0.15,
            kind: 1,
            r: 1.5,
            c: 0.5,
            b: 0.09,
            drag: 0.9,
          });
        }
        fx.light(mx + dx * 4, my, mz + dz * 4, 5, 1, 0.5, 0.15);
        for (const o of [...horde.list]) {
          if (aloft(o)) continue;
          const ex = o.x - mx,
            ez = o.z - mz,
            e = Math.hypot(ex, ez);
          if (e > ARMS.flame.range || Math.abs(angDiff(Math.atan2(ex, ez), yaw)) > 0.2) continue;
          if (o.kind !== 7) o.burn = Math.max(o.burn, 2.5);
          o.hp -= ARMS.flame.dmg * pw;
          if (o.hp <= 0) horde.hurt(o, 1, ex / e, ez / e);
        }
        sound.play("trash", { gain: GUN.flame, gap: 0.12, rate: 0.6 });
      } else if (arm === "tesla") {
        let px = mx,
          py = my,
          pz = mz,
          left = 2 + have.tesla,
          dmg = ARMS.tesla.dmg * pw,
          n: Z | null = a;
        const hit = new Set<Z>();
        fx.light(a.x, ty, a.z, 7, 0.45, 0.7, 1);
        spark(mx, my, mz, 0.5, 0.8, 1.6, 3.2, 0.1);
        while (n && left-- > 0) {
          const o: Z = n;
          hit.add(o);
          const qx = o.x,
            qy = o.y + 1.2,
            qz = o.z,
            L2 = Math.hypot(qx - px, qz - pz),
            m = Math.ceil(L2 * 2.2);
          for (let k = 0; k <= m; k++) {
            const f = k / m,
              w = Math.sin(f * 3.14) * 0.45;
            spark(px + (qx - px) * f + (r() - 0.5) * w, py + (qy - py) * f + (r() - 0.5) * w, pz + (qz - pz) * f + (r() - 0.5) * w, 0.11, 0.9, 1.9, 3.6, 0.13);
          }
          spark(qx, qy, qz, 0.7, 0.5, 1, 2, 0.12);
          const l = L2 || 1;
          horde.hurt(o, dmg, (qx - px) / l, (qz - pz) / l);
          dmg *= 0.82;
          px = qx;
          py = qy;
          pz = qz;
          n = null;
          let best = 7.5;
          for (const c of horde.list) {
            if (aloft(c) || hit.has(c)) continue;
            const e = Math.hypot(c.x - px, c.z - pz);
            if (e < best) {
              best = e;
              n = c;
            }
          }
        }
        sound.play("cut", { gain: GUN.tesla, rate: 1.7, gap: 0.1 });
        sound.play("glass", { gain: 0.15, rate: 2, gap: 0.1 });
      } else {
        const v = 27;
        shots.push({ x: mx, y: my, z: mz, vx: dx * v + car.v.x * 0.5, vy: dy * v + 1, vz: dz * v + car.v.z * 0.5, t: 0, a });
        spark(mx - dx * 0.8, my, mz - dz * 0.8, 0.8, 2.4, 1.2, 0.4, 0.08);
        fx.light(mx, my, mz, 5);
        sound.play("rocket", { gain: GUN.rocket });
      }
    };
  const gun = (dt: number) => {
    const A = ARMS[arm],
      S = car.S,
      ph = PIVOT[car.id],
      rapid = news.power === "rapid";
    shotT -= dt;
    if (wait > 0) {
      wait -= dt;
      if (wait <= 0) {
        ammo = 100;
        sound.play("loaded", { gain: 0.6 });
      }
    }
    muzzle
      .set(0, S.roof - car.cy + ph, S.gun[2])
      .applyQuaternion(car.q)
      .add(car.pos);
    if (!target || aloft(target) || Math.hypot(target.x - car.pos.x, target.z - car.pos.z) > A.range + 2 || (seenN + 1) % 12 === 0) {
      let best = 1e9;
      target = null;
      for (const a of horde.list) {
        if (aloft(a)) continue;
        const dx = a.x - car.pos.x,
          dz = a.z - car.pos.z,
          d = Math.hypot(dx, dz);
        if (d > A.range || d < (arm === "rocket" ? 7 : 2.4)) continue;
        const off = Math.abs(angDiff(Math.atan2(dx, dz), car.yaw)),
          w = d + off * 9 - (a.kind === 3 ? 8 : a.kind === 6 ? 14 : a.kind === 4 && d > 8 ? 10 : 0) + (arm === "flame" && a.burn > 1 ? 6 : 0);
        if (w < best && ray(car.pos.x, car.pos.z, dx / d, dz / d, d, 1.5) >= d - 0.5) {
          best = w;
          target = a;
        }
      }
    }
    seenN++;
    let want = 0,
      pitch = 0;
    if (target) {
      const dx = target.x - muzzle.x,
        dz = target.z - muzzle.z;
      want = angDiff(Math.atan2(dx, dz), car.yaw);
      pitch = Math.atan2(muzzle.y - target.y - 1.25, Math.hypot(dx, dz));
    }
    aim += clamp(angDiff(want, aim), -9 * dt, 9 * dt);
    turret.rotation.y = aim;
    head.rotation.x = clamp(pitch, -0.3, 0.45) * 0.8;
    const go = mode === "drive" && !!target && wait <= 0 && Math.abs(angDiff(want, aim)) < (arm === "mini" || arm === "rocket" ? 0.12 : 0.25);
    spin = damp(spin, go ? 26 : 0, 5, dt);
    if (arm === "mini") barrels.rotation.z += spin * dt;
    if (go && shotT <= 0 && (arm !== "mini" || spin > 12)) {
      shotT = Math.max(dt * 0.5, A.gap * (rapid ? 0.6 : 1));
      if (!rapid) ammo -= 100 / A.mag;
      const yaw = car.yaw + aim;
      fire(S, muzzle.x + Math.sin(yaw) * 0.9, muzzle.y, muzzle.z + Math.cos(yaw) * 0.9, target!);
      if (ammo <= 0.01) {
        ammo = 0;
        wait = A.load * (1 - (have[arm] - 1) * 0.07);
        sound.play("empty", { gain: 0.5 });
      }
    }
    for (let i = shots.length - 1; i >= 0; i--) {
      const q = shots[i]!;
      q.t += dt;
      if (q.a && !aloft(q.a)) {
        const ex = q.a.x - q.x,
          ey = q.a.y + 1 - q.y,
          ez = q.a.z - q.z,
          l = Math.hypot(ex, ey, ez) || 1,
          k = 1 - Math.exp(-5 * dt);
        q.vx += ((ex / l) * 30 - q.vx) * k;
        q.vy += ((ey / l) * 30 - q.vy) * k;
        q.vz += ((ez / l) * 30 - q.vz) * k;
      }
      const v = Math.hypot(q.vx, q.vz) || 1,
        go2 = v * dt,
        wall = ray(q.x, q.z, q.vx / v, q.vz / v, go2 + 0.3, 2) < go2 + 0.2;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.z += q.vz * dt;
      spark(q.x, q.y, q.z, 0.4, 2.6, 1.3, 0.4, 0.05);
      fx.dust(q.x, q.y, q.z, 0.16, 0.5, 0.4, 0.45);
      let near = wall || q.t > 2.4 || q.y < top(q.x, q.z) + 0.1;
      if (!near)
        for (const o of horde.list)
          if (!aloft(o) && Math.abs(o.y + 1 - q.y) < 1.6 && Math.hypot(o.x - q.x, o.z - q.z) < 1) {
            near = true;
            break;
          }
      if (near) {
        shots.splice(i, 1);
        burstAt(q.x, q.y, q.z);
      }
    }
  };

  // ---- camera: follows the way the car really moves, so slides can be seen
  let haul = 0,
    camYaw = Math.PI,
    camY = 0,
    camD = 7,
    fov = 60;
  const eye = new THREE.Vector3(),
    at = new THREE.Vector3();
  let freeEye: THREE.Vector3[] | null = null;
  const view = (dt: number) => {
    if (mode === "menu") {
      const a = time * 0.16 + 0.6,
        tall = car.S.roof > 2 ? 1 : 0;
      time += dt;
      const r = 6.1 + tall * 0.9;
      eye.set(car.pos.x + Math.sin(a) * r, car.pos.y + 1.0 + tall * 0.4, car.pos.z + Math.cos(a) * r);
      at.set(car.pos.x, car.pos.y + 0.35 + tall * 0.25, car.pos.z);
      const wide = cam.aspect > 1.2 ? 1.75 : 0;
      at.x -= Math.cos(a) * wide * -1;
      at.z -= Math.sin(a) * wide;
      at.x = car.pos.x - Math.cos(a) * wide;
      at.z = car.pos.z + Math.sin(a) * wide;
      cam.fov = 52;
      fx.light(car.pos.x + Math.sin(a - 0.5) * 5, car.pos.y + 3.2, car.pos.z + Math.cos(a - 0.5) * 5, 2.4, 1, 0.86, 0.68);
    } else {
      const sp = car.speed,
        v = Math.hypot(car.v.x, car.v.z),
        mv = v > 4 && sp > 0 ? Math.atan2(car.v.x, car.v.z) : car.yaw,
        want = car.yaw + clamp(angDiff(mv, car.yaw), -0.7, 0.7) * 0.5;
      camYaw += angDiff(want, camYaw) * (1 - Math.exp(-(3.4 + v * 0.06) * dt));
      if (!look.on && v > 3) {
        look.x = damp(look.x, 0, 2.5, dt);
        look.y = damp(look.y, 0, 2.5, dt);
      }
      haul = damp(haul, tied ? 1 : 0, 2.5, dt);
      const big = car.S.roof > 2 ? 1 : 0,
        near = camMode === 1;
      const a = camYaw + look.x,
        D = (near ? 4.9 : camMode === 2 ? 11 : 6.9) + big * 0.9 + v * 0.045 + haul * 5.5,
        H = (near ? 1.5 : camMode === 2 ? 6 : 2.5) + big * 0.75 + look.y * 5 + haul * 1.7;
      const px = car.pos.x,
        pz = car.pos.z,
        free = ray(px, pz, -Math.sin(a), -Math.cos(a), D + 0.5, 2.6) - 0.5;
      camD = free < camD ? Math.max(1.8, free) : damp(camD, Math.min(D, Math.max(1.8, free)), 5, dt);
      camY = damp(camY, car.pos.y, 11, dt);
      eye.set(px - Math.sin(a) * camD, Math.max(camY + H, top(px - Math.sin(a) * camD, pz - Math.cos(a) * camD) + 0.7), pz - Math.cos(a) * camD);
      at.set(px + Math.sin(a) * 4.2, camY + 0.85 + big * 0.5, pz + Math.cos(a) * 4.2);
      fov = damp(fov, 60 + clamp(v - 8, 0, 26) * 0.55, 4, dt);
      cam.fov = cam.aspect < 1 ? fov + 14 : fov;
      const s = shake * shake * 0.28;
      eye.x += (Math.random() - 0.5) * s;
      eye.y += (Math.random() - 0.5) * s;
      eye.z += (Math.random() - 0.5) * s;
    }
    if (freeEye) {
      eye.copy(freeEye[0]!);
      at.copy(freeEye[1]!);
    }
    shake = damp(shake, 0, 6, dt);
    cam.position.copy(eye);
    cam.lookAt(at);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    U.uEye.value.copy(eye);
  };

  // ---- paper map
  const paper = drawPaper(city),
    small = document.createElement("canvas");
  small.width = small.height = MAP;
  small.getContext("2d")!.drawImage(paper, 0, 0);
  $("#paper").append(small);
  $("#big div").append(paper);
  const dots = $<HTMLCanvasElement>("#dots").getContext("2d")!,
    box = $("#map");
  let bw = 200;
  const ZM = 0.62;
  /** Diamond with an exclamation mark: a job. */
  const pin = (g: CanvasRenderingContext2D, x: number, y: number, r: number, c: string) => {
    g.fillStyle = c;
    g.strokeStyle = "#2b2420";
    g.lineWidth = r * 0.25;
    g.beginPath();
    g.moveTo(x, y - r);
    g.lineTo(x + r, y);
    g.lineTo(x, y + r);
    g.lineTo(x - r, y);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = "#2b2420";
    g.fillRect(x - r * 0.12, y - r * 0.5, r * 0.24, r * 0.58);
    g.fillRect(x - r * 0.12, y + r * 0.22, r * 0.24, r * 0.24);
  };
  // the big map shows the same marks
  const over = document.createElement("canvas");
  over.width = over.height = MAP;
  over.className = "over";
  $("#big div").append(over);
  const og = over.getContext("2d")!,
    chart = () => {
      const X = (v: number) => (v + HALF) * PS,
        disc = (x: number, z: number, c: string) => {
          og.fillStyle = c;
          og.strokeStyle = "#fff";
          og.lineWidth = 5;
          og.beginPath();
          og.arc(X(x), X(z), 15, 0, 7);
          og.fill();
          og.stroke();
        };
      og.clearRect(0, 0, MAP, MAP);
      if (jobs.pumpWait <= 0) disc(jobs.pump.x, jobs.pump.z, "#2458c9");
      for (const q of job.spots) disc(q.x, q.z, "#e0301e");
      if (job.aboard) disc(job.evac.x, job.evac.z, "#1f8f45");
      if (news.drop) disc(news.drop.x, news.drop.z, "#5fd06f");
      const g = og;
      for (const q of jobs.now ? (jobs.target(car.pos) ? [jobs.target(car.pos)!] : []) : jobs.spots) {
        pin(g, X(q.x), X(q.z), 27, jobs.now ? "#1f9fd0" : "#f0a818");
        if (!jobs.now) {
          const t = title((q as unknown as { id: Job }).id);
          g.font = "600 25px Oswald,sans-serif";
          g.textAlign = "center";
          g.lineWidth = 7;
          g.strokeStyle = "#fbf7ee";
          g.lineJoin = "round";
          const x = clamp(X(q.x), 110, MAP - 110);
          g.strokeText(t, x, X(q.z) + 52);
          g.fillStyle = "#2b2420";
          g.fillText(t, x, X(q.z) + 52);
        }
      }
      g.save();
      g.translate(X(car.pos.x), X(car.pos.z));
      g.rotate(Math.PI - car.yaw);
      g.fillStyle = "#c3261b";
      g.strokeStyle = "#fff";
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(0, -28);
      g.lineTo(19, 22);
      g.lineTo(0, 11);
      g.lineTo(-19, 22);
      g.closePath();
      g.fill();
      g.stroke();
      g.restore();
    };
  atlas = () => {
    const b = $("#big");
    b.hidden = !b.hidden;
    if (!b.hidden) chart();
  };
  $("#map").onclick = $("#big").onclick = () => atlas();
  $("#arm").onclick = () => swap();
  $("#hook").onclick = () => hook();
  const num = (e: HTMLElement, v: string) => {
    if (e.textContent !== v) e.textContent = v;
  };
  let hudT = 0,
    held = 0;
  const hud = (dt: number) => {
    if (sayT > 0 && (sayT -= dt) <= 0) $("#say").style.opacity = "0";
    const k = PS * ZM;
    $("#paper").style.transform = `translate(${-(car.pos.x + HALF) * k}px,${-(car.pos.z + HALF) * k}px) scale(${ZM})`;
    $("#me").style.transform = `rotate(${180 - (car.yaw * 180) / Math.PI}deg)`;
    if ((hudT += dt) < 0.05) return;
    hudT = 0;
    {
      const p = $("#power");
      p.hidden = !news.power;
      if (news.power) {
        num(p.firstElementChild as HTMLElement, T(news.power));
        (p.lastElementChild!.firstElementChild as HTMLElement).style.transform = `scaleX(${clamp(news.left / (news.power === "nitro" ? 9 : 14), 0, 1)})`;
      }
    }
    num($("#kmh"), String(Math.round(Math.hypot(car.v.x, car.v.z) * 3.6)));
    num($("#score b"), score.toLocaleString(lang));
    num($("#score span"), `${kills} ${T("kills")} · ${T("saved")}: ${job.saved}`);
    {
      const jn = jobs.now,
        jt = jobs.target(car.pos),
        o = jt ? { ...jt, evac: false } : job.goal(car.pos.x, car.pos.z),
        dx = o.x - car.pos.x,
        dz = o.z - car.pos.z,
        d = Math.hypot(dx, dz);
      $("#goal svg").style.transform = `rotate(${(-angDiff(Math.atan2(dx, dz), camYaw) * 180) / Math.PI}deg)`;
      $("#goal").classList.toggle("evac", o.evac);
      num($("#goal b"), `${Math.round(d)} m`);
      $("#goal").classList.toggle("job", !!jt);
      num($("#goal span"), jt ? title(jn!.id) : `${T(o.evac ? "bring" : "find")} · ${T("seats")} ${job.aboard}/${job.seats}`);
      {
        const e = $("#task");
        e.hidden = !jn;
        if (jn) {
          num(e.querySelector("b")!, title(jn.id));
          num(e.querySelector("span")!, `${jn.need > 1 ? `${Math.floor(jn.n)}/${jn.need} · ` : ""}${Math.ceil(jn.t)} ${lang === "uk" ? "с" : "s"} · +${jn.pay}`);
          const i = e.querySelector("i")!;
          i.style.transform = `scaleX(${clamp(jn.t / jn.max, 0, 1)})`;
          e.classList.toggle("late", jn.t < 8);
        }
        num($("#cash b"), String(parts));
        num($("#arm"), armName(arm));
        {
          const h = $("#hook"),
            on = !!(tied || near);
          h.hidden = !on;
          if (on) num(h, `${phone ? "" : "E · "}${T(tied ? "unhook" : "hook")}`);
          h.classList.toggle("on", !!tied);
        }
      }
      $("#hold").style.opacity = held > 0.02 ? "1" : "0";
      $("#hold i").style.transform = `scaleX(${clamp(held, 0, 1)})`;
    }
    $("#hp i").style.transform = `scaleX(${Math.max(0, car.hp / full())})`;
    $("#ammo i").style.transform = `scaleX(${wait > 0 ? clamp(1 - wait / ARMS[arm].load, 0, 1) : ammo / 100})`;
    $("#ammo").classList.toggle("wait", wait > 0);
    const c = $("#combo");
    if (combo > 2 && comboT > 0) {
      num(c, `×${combo}`);
      c.style.opacity = "1";
    } else c.style.opacity = "0";
    $("#hurt").style.opacity = String(Math.min(1, hurt + (car.hp < full() * 0.25 ? 0.35 : 0)));
    bw = box.clientWidth;
    const w = 200 / bw;
    dots.clearRect(0, 0, 200, 200);
    dots.fillStyle = "#a3231a";
    for (const a of horde.list) {
      if (a.st === "down" || a.st === "fly") continue;
      const x = 100 + (a.x - car.pos.x) * k * w,
        y = 100 + (a.z - car.pos.z) * k * w;
      if (x > 0 && y > 0 && x < 200 && y < 200) {
        dots.beginPath();
        dots.arc(x, y, a.kind === 3 ? 5 : 2.4, 0, 7);
        dots.fill();
      }
    }
    for (const q of [...job.spots, ...(job.aboard ? [job.evac] : [])]) {
      const x = clamp(100 + (q.x - car.pos.x) * k * w, 12, 188),
        y = clamp(100 + (q.z - car.pos.z) * k * w, 12, 188);
      dots.fillStyle = q === job.evac ? "#1f8f45" : "#e0301e";
      dots.strokeStyle = "#fff";
      dots.lineWidth = 2.5;
      dots.beginPath();
      dots.arc(x, y, 8, 0, 7);
      dots.fill();
      dots.stroke();
    }
    for (const q of jobs.now ? (jobs.target(car.pos) ? [jobs.target(car.pos)!] : []) : jobs.spots)
      pin(dots, clamp(100 + (q.x - car.pos.x) * k * w, 13, 187), clamp(100 + (q.z - car.pos.z) * k * w, 13, 187), 9, jobs.now ? "#1f9fd0" : "#f0a818");
    if (jobs.pumpWait <= 0) {
      const x = 100 + (jobs.pump.x - car.pos.x) * k * w,
        y = 100 + (jobs.pump.z - car.pos.z) * k * w;
      if (x > 0 && y > 0 && x < 200 && y < 200) {
        dots.fillStyle = "#2458c9";
        dots.beginPath();
        dots.arc(x, y, 7, 0, 7);
        dots.fill();
      }
    }
    if (!$("#big").hidden) chart();
    dots.fillStyle = "#2c8a3c";
    for (const q of news.drop ? [...crates, news.drop] : crates) {
      const x = clamp(100 + (q.x - car.pos.x) * k * w, 8, 192),
        y = clamp(100 + (q.z - car.pos.z) * k * w, 8, 192);
      dots.fillRect(x - 2, y - 6, 4, 12);
      dots.fillRect(x - 6, y - 2, 12, 4);
    }
  };

  // ---- one frame
  const frustum = new THREE.Frustum(),
    sph = new THREE.Sphere(new THREE.Vector3(), 3),
    lampP = new THREE.Vector3();
  let steamT = 0,
    spawnT = 0;
  const crateMesh = (() => {
    const o = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.9, 0.9),
      new THREE.ShaderMaterial({
        vertexShader: "varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
        fragmentShader:
          "varying vec2 v; void main(){ vec2 a=abs(v-.5); float c=step(a.x,.1)*step(a.y,.32)+step(a.y,.1)*step(a.x,.32); gl_FragColor=vec4(mix(vec3(.10,.42,.20),vec3(.95,1.,.9),min(1.,c)),1.); }",
      }),
    );
    return [0, 1, 2].map(() => {
      const c = o.clone();
      c.visible = false;
      scene.add(c);
      return c;
    });
  })();
  const tick = (dt: number) => {
    U.uTime.value += dt;
    weather.update(dt, mode === "drive");
    read();
    const dead = mode === "over";
    if (dead) {
      inp.gas = 0;
      inp.brake = 0.4;
      inp.steer = 0;
      slow = damp(slow, 0.35, 3, dt);
      fuseT -= dt;
      if (fuseT < 0 && fuseT > -50) {
        fuseT = -99;
        boom(car.pos.x, car.pos.z);
        car.v.y += 7;
        car.w.x += 2;
        car.w.z += 1.5;
        setTimeout(() => {
          if (mode !== "over") return;
          menu();
          mode = "menu";
          $("#go").textContent = T("again");
        }, 2600);
        say(`${T("over")}: ${score.toLocaleString(lang)}`, 2.6);
      }
    } else slow = 1;
    const g = dt * slow;
    if (mode === "menu") {
      inp.gas = inp.brake = inp.steer = 0;
      inp.hand = true;
    }
    car.update(g, inp);
    if (mode === "drive") {
      time += dt;
      held = Math.max(job.update(dt, car.pos.x, car.pos.z, Math.hypot(car.v.x, car.v.z), fx), jobs.update(dt, car, loose, tied));
      wreck(g);
      news.update(dt, car, U.uTime.value);
      horde.rage = Math.min(1, time / 300 + job.saved * 0.025 + (news.wave > 0 ? 0.35 : 0));
      if (news.wave > 0) horde.rush = Math.max(horde.rush, 0.5);
      car.boost = news.power === "nitro" ? 1.45 : 1;
      car.stick = (1 + lv.tyre * 0.045) * (1 - 0.06 * U.uWet.value);
      comboT -= dt;
      if (comboT < 0) combo = 0;
      shove(loose, car, g, (v, x, z, c) => {
        shake = Math.max(shake, Math.min(0.9, v * 0.06));
        sound.play(v > 6 ? "crash" : "metal", { x, z, gain: clamp(v * 0.08, 0.2, 1), gap: 0.12 });
        fx.sparks(x, car.pos.y, z, Math.min(16, Math.round(v)), 5);
        if (v > 6) {
          damage((v - 5) * 0.5);
          add(15);
        }
        if (v > 2.5) jobs.bumped(c);
        if (v > 15 && !c.burn && !c.led) {
          c.burn = true;
          c.tint.set(0x241d19);
          c.rust = 0.85;
          boom(c.x, c.z);
        }
      });
      if (inPond(car.pos.x, car.pos.z)) car.v.multiplyScalar(Math.exp(-1.6 * g));
      if (car.pos.y < ground(car.pos.x, car.pos.z) - 2 || (water(car.pos.x, car.pos.z) < -1 && road(car.pos.x, car.pos.z) > 4.5)) {
        rescue();
        damage(10);
        say(T("water"));
      }
      if ((spawnT -= dt) < 0) {
        spawnT = 0.35;
        horde.max = Math.round(Q.max * lerp(0.6, 1, horde.rage));
        horde.spawn(car, news.wave > 0 ? 7 : 3, eye);
      }
    } else if (!dead) {
      shove(loose, car, g, () => {});
      if (tied) untie();
    } else if (tied) untie();
    things.update(g, car);
    horde.update(g, car, mode === "drive");
    if (mode !== "menu") gun(g);
    else {
      aim = damp(aim, Math.sin(time * 0.5) * 0.7, 3, dt);
      turret.rotation.y = aim;
      head.rotation.x = 0;
    }
    crateMesh.forEach((m, i) => {
      const q = crates[i];
      m.visible = !!q;
      if (!q) return;
      m.position.set(q.x, top(q.x, q.z) + 1 + Math.sin(U.uTime.value * 3) * 0.15, q.z);
      m.rotation.y = U.uTime.value * 1.5;
    });
    for (let i = crates.length - 1; i >= 0; i--) {
      const q = crates[i]!;
      q.t -= dt;
      if (Math.hypot(q.x - car.pos.x, q.z - car.pos.z) < 3.2) {
        car.hp = Math.min(full(), car.hp + full() * 0.35);
        say(T("fixed"), 1.5);
        sound.play("repair", { gain: 0.6 });
        q.t = -1;
      }
      if (q.t < 0) crates.splice(i, 1);
    }
    // dust, smoke, steam
    const sp = car.speed;
    car.wh.forEach((w, i) => {
      const soft = road(w.x, w.z) > 3.6;
      fx.skid(i, w.x, w.z, w.on && !soft ? w.slide : 0);
      if (w.on && Math.random() < g * (w.slide * 16 + (soft && Math.abs(sp) > 5 ? 7 : 0)))
        fx.dust(w.x, w.y + 0.15, w.z, 0.35, soft ? 0.35 : 0.22, 1.2, soft ? 0.25 : 0.5);
    });
    const hurtK = 1 - car.hp / car.S.hp;
    if (hurtK > 0.5 && Math.random() < g * 12 * hurtK) {
      tmp
        .set(0, car.S.nose - car.cy + 0.1, car.S.len * 0.7)
        .applyQuaternion(car.q)
        .add(car.pos);
      fx.dust(tmp.x, tmp.y, tmp.z, 0.4, 0.5, 1, hurtK > 0.8 ? 0.06 : 0.3);
    }
    for (let i = geyser.length - 1; i >= 0; i--) {
      const q = geyser[i]!;
      q.t -= dt;
      if (q.t < 0) {
        geyser.splice(i, 1);
        continue;
      }
      if (Math.random() < dt * 40)
        fx.add({
          x: q.x,
          y: top(q.x, q.z) + 0.3,
          z: q.z,
          vx: (Math.random() - 0.5) * 2,
          vy: 9,
          vz: (Math.random() - 0.5) * 2,
          g: 13,
          s: 0.22,
          grow: 0.5,
          life: 1.3,
          r: 0.5,
          c: 0.6,
          b: 0.7,
          a: 0.4,
        });
    }
    if ((steamT -= dt) < 0) {
      steamT = 0.14;
      const q = city.steam[Math.floor(Math.random() * city.steam.length)];
      if (q && Math.hypot(q[0] - eye.x, q[1] - eye.z) < 70) for (let i = 0; i < 3; i++) fx.dust(q[0], ground(...q) + 0.2 + i * 0.5, q[1], 0.7, 0.22, 0.5, 0.55);
    }
    fx.extra = horde.list
      .filter((a) => (a.kind === 7 || a.burn > 0) && !(a.st === "down" && a.t > 3))
      .slice(0, 12)
      .map((a) => ({ x: a.x, y: a.y + (a.st === "fly" || a.st === "down" ? -0.3 : 0.25), z: a.z, s: 0.62 }));
    flames();
    for (let i = blaze.length - 1; i >= 0; i--) {
      const q = blaze[i]!;
      if ((q.t -= dt) < 0) blaze.splice(i, 1);
      else fx.extra.push(q);
    }
    if (news.power === "nitro" && inp.gas > 0 && Math.random() < dt * 50) {
      tmp
        .set(0.4, car.S.sill - car.cy, -car.S.len - 0.2)
        .applyQuaternion(car.q)
        .add(car.pos);
      fx.add({ x: tmp.x, y: tmp.y, z: tmp.z, vx: car.v.x * 0.6, vz: car.v.z * 0.6, s: 0.35, grow: -0.8, life: 0.25, kind: 1, r: 0.5, c: 1, b: 2.6 });
    }
    fx.update(g, eye);
    hurt = damp(hurt, 0, 2.5, dt);
    sound.listener(car.pos.x, car.pos.z, camYaw);
    const rv = clamp(Math.abs(sp) / car.S.top, 0, 1),
      gear = Math.min(3, Math.floor(rv * 4));
    let near = 0;
    for (const a of horde.list) {
      if (a.st === "hunt" || a.st === "grab") near++;
    }
    hear(dt);
    radio.update(dt, 1 - Math.min(1, shake) * 0.2);
    sound.frame({
      rpm: clamp(0.12 + (rv * 4 - gear) * 0.55 + inp.gas * 0.14 + gear * 0.05, 0, 1),
      gas: inp.gas,
      speed: sp,
      slip: car.slip * 6,
      rain: weather.rain,
      wind: weather.wind,
      panic: 0,
      alive: mode === "drive" ? 1 : 0,
      menu: mode === "menu",
      danger: clamp(near / 30, 0, 1),
      tone: car.S.roof > 2 ? 0.82 : 1,
    });
    // ---- picture
    rig.position.copy(car.pos);
    rig.quaternion.copy(car.q);
    tyres.forEach((t, i) => {
      const w = car.wh[i]!,
        e = i % 2 ? -1 : 1;
      tmp
        .set(e * TRACK(car.S), car.S.r - car.cy + w.c - 0.07, car.S.axles[i < 2 ? 0 : 1]!)
        .applyQuaternion(car.q)
        .add(car.pos);
      t.position.copy(tmp);
      t.quaternion
        .copy(car.q)
        .multiply(quat.setFromEuler(eul.set(0, (i < 2 ? car.steer : 0) + (e < 0 ? Math.PI : 0), 0)))
        .multiply(quat.setFromEuler(eul.set(w.spin * e, 0, 0)));
    });
    mat.uniforms.uStop!.value = damp(mat.uniforms.uStop!.value as number, car.braking ? 1 : 0, 14, dt);
    mat.uniforms.uHurt!.value = hurtK;
    lampP
      .set(0, car.S.nose * 0.82 - car.cy, car.S.len - 0.5)
      .applyQuaternion(car.q)
      .add(car.pos);
    U.uLamp.value.copy(lampP);
    U.uDir.value.copy(car.fwd);
    U.uDir.value.y -= 0.075;
    U.uDir.value.normalize();
    tmp
      .set(0, car.S.tail * 0.7 - car.cy, -car.S.len - 0.35)
      .applyQuaternion(car.q)
      .add(car.pos);
    U.uBrake.value.set(tmp.x, tmp.y, tmp.z, 0.08 + (mat.uniforms.uStop!.value as number) * 0.42);
    view(dt);
    cam.updateMatrixWorld();
    frustum.setFromProjectionMatrix(m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    let sh = 0;
    const blot = (x: number, z: number, y: number, w: number, l: number, yaw: number) => {
      if (sh >= SH) return;
      nv.set(x, y, z);
      m4.compose(nv, quat.setFromEuler(eul.set(0, yaw, 0)), one.set(w, 1, l));
      shade.setMatrixAt(sh++, m4);
    };
    blot(car.pos.x, car.pos.z, top(car.pos.x, car.pos.z) + 0.03, car.S.w * 3.1, car.S.len * 2.75, car.yaw);
    for (const q of parked) {
      let n = 0;
      for (const c of q.list) {
        sph.center.set(c.x, c.y + 1, c.z);
        const far = sph.center.distanceTo(eye);
        const mid = far > Q.full && far < Q.full + 6;
        if (far > Q.far || (!mid && far <= Q.full !== q.hi)) continue;
        sph.radius = c.hd + 0.6;
        if (!frustum.intersectsSphere(sph)) continue;
        m4.compose(nv.set(c.x, c.y, c.z), quat.setFromEuler(eul.set(-c.pitch * -1, c.yaw, c.roll)), one.set(1, 1, 1));
        q.o.setMatrixAt(n, m4);
        q.t.setXYZW(n, c.tint.r, c.tint.g, c.tint.b, clamp(c.rust, 0.002, 0.98) + (mid ? clamp(Math.round(((far - Q.full) / 6) * 16), 1, 15) + (q.hi ? 16 : 0) : 0));
        n++;
        if (mid && !q.hi) continue;
        blot(c.x, c.z, c.y + 0.03, c.hw * 3.1, c.hd * 2.75, c.yaw);
      }
      q.o.count = n;
      q.o.visible = n > 0;
      q.o.instanceMatrix.needsUpdate = q.t.needsUpdate = true;
    }
    for (const a of horde.list)
      if (a.st === "down" || !aloft(a)) {
        const d = Math.hypot(a.x - eye.x, a.z - eye.z),
          w = 1.15 * a.scale * clamp((48 - d) / 14, 0, 1) * Math.min(1, a.age);
        if (w > 0.05) blot(a.x, a.z, top(a.x, a.z) + 0.03, w, w, 0);
      }
    shade.count = sh;
    shade.instanceMatrix.needsUpdate = true;
    horde.draw(frustum, eye, Q.lod, Q.far);
    lights.flush();
    if (mode !== "menu") hud(dt);
    gl.info.reset();
    post.render(scene, cam, U.uTime.value);
  };
  // ---- pace: when frames come late the picture gets coarser, when there is room it gets sharper
  let last = performance.now(),
    acc = 0,
    cpu = 0,
    frames = 0,
    work = 0,
    good = 0;
  const stat = $("#stat");
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    const real = (now - last) / 1000;
    last = now;
    if (document.hidden) return;
    const t0 = performance.now();
    tick(Math.min(0.05, Math.max(0.001, real)));
    cpu += performance.now() - t0;
    frames++;
    acc += real;
    if (acc < 0.8) return;
    const fps = frames / acc;
    work = cpu / frames;
    stat.textContent = `${Math.round(fps)} FPS  ${work.toFixed(1)} ms  ${gl.info.render.calls} draws  ${Math.round(gl.info.render.triangles / 1000)}k tris  ${Math.round(scale * 100)}%`;
    if (acc < 2) {
      if (fps < 50 && scale > 0.55) {
        scale = Math.max(0.55, scale * (fps < 35 ? 0.82 : 0.91));
        good = 0;
        size();
      } else if (fps > 57 && scale < sharp() && ++good > 7) {
        good = 0;
        scale = Math.min(sharp(), scale * 1.08);
        size();
      }
    }
    acc = cpu = frames = 0;
  };
  document.addEventListener("visibilitychange", () => {
    sound.suspend(document.hidden);
    radio.hold(document.hidden);
    last = performance.now();
  });
  car.use(PLAYER.includes(load("ur_car") as CarId) ? (load("ur_car") as CarId) : "rat");
  words();
  options();
  tuned();
  menu();
  await bar(100);
  tick(0.016);
  $("#load").style.opacity = "0";
  setTimeout(() => $("#load").remove(), 500);
  sound.spatial = true;
  sound.cheap = weak;
  sound.mix = MIX;
  sound.set("sfx", 0.36);
  sound.set("amb", 0.42);
  sound.skip.add("music").add("panic").add("chase");
  sound.preload();
  if (TEST)
    Object.assign(window, {
      G: {
        radio,
        sound,
        car,
        horde,
        jobs,
        hook,
        get tied() {
          return tied;
        },
        get near() {
          return near;
        },
        sites: SITES,
        have,
        wield,
        swap,
        shots,
        blaze,
        setParts: (n: number) => {
          parts = n;
          shop();
        },
        weather,
        news,
        post,
        damage,
        parked,
        job,
        loose2: loose,
        ground,
        things,
        fx,
        tick,
        begin,
        choose,
        menu,
        loose,
        city,
        gl,
        cam,
        keys,
        U,
        Q,
        loader: push,
        free: (...v: number[]) => {
          freeEye = v.length ? [new THREE.Vector3(v[0], v[1], v[2]), new THREE.Vector3(v[3], v[4], v[5])] : null;
        },
        eye,
        at,
        get score() {
          return score;
        },
        get kills() {
          return kills;
        },
        get hp() {
          return car.hp;
        },
        scene,
        leaf,
      },
    });
  else
    requestAnimationFrame((t) => {
      last = t;
      loop(t);
    });
}
boot().catch((e) => {
  console.error(e);
  $("#load i").outerHTML = `<p>${/webgl/i.test(String(e)) ? "WebGL2 is not available here." : String(e)}</p>`;
});
