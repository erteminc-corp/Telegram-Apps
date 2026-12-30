import "@fontsource-variable/unbounded";
import "./style.css";
import { haptic, insideTelegram, storage, tg } from "../../shared/telegram";
import { Garden, SPOT, COLOR } from "./garden";
import { KINDS, ROOM, WELLS, canMove, deal, full, kind, move, par, plan, type Step, type Wells } from "./puzzle";
import * as sound from "./sound";
import trayUrl from "./assets/tray.webp";

const pics = import.meta.glob<string>("./assets/p*.webp", { eager: true, query: "?url", import: "default" });
const look = (id: number) => pics[`./assets/p${kind(id)}${id < KINDS ? "a" : "b"}.webp`];
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
type Sdk = { setHeaderColor?(c: string): void; setBackgroundColor?(c: string): void; disableVerticalSwipes?(): void };
const app = tg() as (NonNullable<ReturnType<typeof tg>> & Sdk) | undefined;
const at = (v: string, f: () => void) => { if (insideTelegram() && app!.isVersionAtLeast(v)) f(); };

const uk = /^(uk|ru|be)/.test(app?.initDataUnsafe?.user?.language_code ?? navigator.language);
const T = uk ? {
  title: "Тихий сад", take: "Торкнись камінця", put: "Тепер торкнись жолоба, куди його покласти", same: "Збирай по чотири однакові. Помилитися тут неможливо",
  woke: ["Вода прокинулась", "Трава зазеленіла", "Дерево розцвіло", "Ліхтарі засвітились", "Гриби засяяли"],
  all: "Сад прокинувся", with: "Подихай разом із ним", inn: "Вдих", out: "Довгий видих", skip: "Пропустити", end: "На сьогодні досить. Торкайся саду, він відповість", again: "Розкласти ще раз",
  undo: "Повернути хід", sound: "Звук", well: "Жолоб", empty: "порожній", kinds: ["вода", "трава", "дерево", "ліхтар", "гриб"], fail: "Не вдалося завантажити сад. Відкрий гру ще раз",
} : {
  title: "Quiet Garden", take: "Tap a pebble", put: "Now tap the groove to put it in", same: "Gather four of a kind. There are no wrong moves",
  woke: ["The water woke up", "The grass turned green", "The tree is in bloom", "The lanterns are lit", "The mushrooms glow"],
  all: "The garden is awake", with: "Breathe with it", inn: "Breathe in", out: "Slowly breathe out", skip: "Skip", end: "That's enough for today. Touch the garden, it answers", again: "Sort again",
  undo: "Undo", sound: "Sound", well: "Groove", empty: "empty", kinds: ["water", "grass", "tree", "lantern", "mushroom"], fail: "The garden didn't load. Please open the game again",
};

// ---------- State ----------

const KEY = "quiet_garden_v1";
const save = { wells: null as Wells | null, awake: [false, false, false, false, false], done: 0, mix: 5, par: 0, moves: 0, sound: true };
let wells: Wells = [];
let phase: "play" | "end" = "play";
let sel = -1, past: Step[] = [], lastTouch = 0, route: Step[] = [], taught = false;
const busy = new Set<number>();
const garden = new Garden($("#stage"));

let saveIn = 0;
function store(now = false) {
  save.wells = wells;
  clearTimeout(saveIn);
  const go = () => { try { storage.set(KEY, JSON.stringify(save)).catch(() => {}); } catch { /* storage blocked */ } };
  if (now) go(); else saveIn = window.setTimeout(go, 1200);
}
async function load() {
  try {
    const raw = await Promise.race([storage.get(KEY), new Promise<null>((r) => setTimeout(() => r(null), 2500))]);
    if (raw) Object.assign(save, JSON.parse(raw));
  } catch { /* blocked or damaged: start fresh */ }
  const w = save.wells;
  // Each sleeping part needs exactly its four pebbles; anything else means a damaged save.
  const good = Array.isArray(w) && w.length === WELLS && w.every((s) => Array.isArray(s) && s.length <= ROOM) && save.awake.length === KINDS && save.awake.every((a, k) => w.flat().filter((p) => kind(p) === k).length === (a ? 0 : ROOM));
  if (!good) { save.awake = [false, false, false, false, false]; fresh(); } else wells = w!;
}
function fresh() { wells = deal(save.mix); save.par = par(wells); save.moves = 0; past = []; route = []; }

// ---------- Layout: the tray picture is 7.5 x 4.2 units, a pebble 1.1 ----------

const tray = $("#tray"), words = $("#words"), title = $("#title");
let U = 50, TW = 360, TH = 200, trayX = 0, trayY = 0;
const pos = (w: number, slot: number) => ({ x: (3.75 + (w - 3) - 0.55) * U, y: (2.1 + 0.03 + (1.32 - slot * 0.88) * 0.883 - 0.55) * U });
const place = (w: number, slot: number) => { const p = pos(w, slot); return `translate3d(${p.x}px,${p.y}px,0)`; };
// Two pebbles of a kind can look the same, so elements are kept by place.
const cells: HTMLElement[][] = Array.from({ length: WELLS }, () => []);
let rectFrom = { x: 0, y: 0, s: 1 }, rectTo = rectFrom, rectT = 1;

function inset(name: string) { return parseFloat(getComputedStyle(probe).getPropertyValue(name)) || 0; }
const probe = document.createElement("div");
probe.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;padding-top:var(--top);padding-bottom:var(--bot)";
document.body.append(probe);

function layout(jump = true) {
  const W = innerWidth, H = innerHeight, top = inset("padding-top"), bot = inset("padding-bottom");
  TW = Math.min(W - 10, 520, (H - top - bot) * 0.78); TH = TW * 0.56; U = TW / 7.5;
  trayX = (W - TW) / 2; trayY = H - bot - 62 - TH;
  Object.assign(tray.style, { left: trayX + "px", top: trayY + "px", width: TW + "px", height: TH + "px" });
  tray.querySelectorAll<HTMLElement>(".well").forEach((b, i) => { b.style.left = (3.25 + (i - 3)) * U + "px"; b.style.width = U + "px"; });
  tray.querySelectorAll<HTMLElement>(".peb").forEach((p) => { p.style.width = p.style.height = U * 1.1 + "px"; });
  cells.forEach((c, i) => c.forEach((e, s) => { e.style.transform = place(i, s); }));
  let to;
  if (phase === "play") {
    const room = trayY - top, s = Math.min(W * 1.1, room * 1.06, 620), free = Math.max(0, room - s);
    to = { x: (W - s) / 2, y: top + free * 0.55 - s * 0.02, s };
    words.style.top = Math.min(trayY - 30, to.y + s - 14) - (free > 70 ? 0 : 18) + "px";
  } else {
    const room = H - top - bot - 60, s = Math.min(W * 1.22, room * 0.8, 760);
    to = { x: (W - s) / 2, y: top + (room - s) * 0.42, s };
    words.style.top = Math.min(to.y + s + 4, H - bot - 230) + "px";
  }
  rectFrom = jump ? to : { ...garden.rect }; rectTo = to; rectT = jump ? 1 : 0;
  if (jump) garden.rect = to;
  garden.size(W, H, Math.min(devicePixelRatio || 1, cap));
}

// ---------- Pebbles on the page ----------


function pebble(id: number) {
  const e = document.createElement("div");
  e.className = "peb";
  e.style.width = e.style.height = U * 1.1 + "px";
  e.style.setProperty("--c", `rgb(${COLOR[kind(id)].map((v) => Math.round(v * 255)).join()})`);
  const im = new Image(); im.src = look(id); im.alt = ""; im.draggable = false;
  e.append(document.createElement("i"), im, document.createElement("u"));
  return e;
}
function build(drop: boolean) {
  tray.querySelectorAll(".peb").forEach((e) => e.remove());
  wells.forEach((w, i) => {
    cells[i] = w.map((id, s) => {
      const e = pebble(id);
      e.style.transform = place(i, s);
      tray.append(e);
      if (drop) {
        const wait = 500 + s * 170 + i * 55, p = pos(i, s);
        e.animate([{ transform: `translate3d(${p.x}px,${p.y - U * 1.6}px,0)`, opacity: 0 }, { opacity: 1, offset: 0.4 }, { transform: place(i, s), opacity: 1 }], { duration: 480, delay: wait, easing: "cubic-bezier(.4,0,.5,1)", fill: "backwards" });
        setTimeout(() => sound.sfx.pebble(i), wait + 440);
      }
      return e;
    });
  });
  label();
}
const buttons: HTMLButtonElement[] = [];
function label() {
  buttons.forEach((b, i) => {
    b.setAttribute("aria-label", `${T.well} ${i + 1}: ${wells[i].map((p) => T.kinds[kind(p)]).join(", ") || T.empty}`);
    b.classList.toggle("can", sel >= 0 && i !== sel && wells[i].length < ROOM && !busy.has(i));
  });
  $<HTMLButtonElement>("#undo").disabled = !past.length;
}

// ---------- Moves ----------

function pick(w: number) {
  drop();
  if (!wells[w].length || busy.has(w)) return;
  sel = w; calm();
  cells[w].at(-1)!.classList.add("up");
  sound.sfx.lift(w); haptic.select(); label();
}
/** Lets go without moving. */
function drop() { if (sel < 0) return; const e = cells[sel].at(-1); if (e) { e.classList.remove("up"); e.style.transform = place(sel, cells[sel].length - 1); } sel = -1; label(); }

function put(to: number, fromDrag = false, back = false) {
  const from = sel;
  if (from < 0 || !canMove(wells, from, to) || busy.has(to)) return false;
  const e = cells[from].pop()!, was = e.style.transform;
  move(wells, from, to);
  const slot = cells[to].push(e) - 1, id = wells[to][slot];
  sel = -1; save.moves++;
  if (!back) {
    past.push([from, to]);
    if (route.length && route[0][0] === from && route[0][1] === to) route.shift(); else route = [];
  }
  const end = place(to, slot), p = pos(to, slot), ms = fromDrag ? 170 : 330;
  e.style.transform = end;
  const start = fromDrag ? was : place(from, cells[from].length), q = pos(from, cells[from].length);
  e.style.zIndex = "6";
  e.animate(fromDrag ? [{ transform: start }, { transform: end }] : [{ transform: start }, { transform: `translate3d(${(q.x + p.x) / 2}px,${Math.min(q.y, p.y) - U * 0.35}px,0)` }, { transform: end }], { duration: ms, easing: "cubic-bezier(.45,.05,.4,1)" });
  const match = slot > 0 && kind(wells[to][slot - 1]) === kind(id), done = full(wells[to]);
  if (done) busy.add(to);
  setTimeout(() => { e.classList.remove("up"); }, ms - 90);
  setTimeout(() => {
    e.style.zIndex = "";
    sound.sfx.place(kind(id), slot, to, match); haptic.impact(match ? "light" : "soft");
    if (done) finish(to);
  }, ms);
  label(); store();
  if (!taught) { taught = true; say(T.same, 6); }
  return true;
}
function undo() {
  drop();
  const s = past.pop();
  if (!s) return;
  sel = s[1]; cells[s[1]].at(-1)!.classList.add("up");
  put(s[0], false, true); route = []; calm();
}

/** Four of a kind: the pebbles turn into light and wake a part of the garden. */
function finish(w: number) {
  const k = kind(wells[w][0]), gone = cells[w];
  wells[w] = []; cells[w] = []; past = []; route = [];
  save.awake[k] = true;
  if (sel === w) sel = -1;
  gone.forEach((e, i) => {
    e.style.setProperty("--d", i * 0.12 + "s"); e.classList.add("gone");
    const p = pos(w, i);
    garden.fly(k, trayX + p.x + U * 0.55, trayY + p.y + U * 0.5, 15, 0.15 + i * 0.12);
  });
  sound.sfx.rise(k); haptic.impact("medium");
  setTimeout(() => { gone.forEach((e) => e.remove()); busy.delete(w); label(); }, 1300);
  setTimeout(() => {
    garden.goal[k] = 1; sound.sfx.bloom(k); sound.wake(k); haptic.notify("success");
    if (save.awake.every(Boolean)) setTimeout(ending, 4200); else say(T.woke[k], 3.2);
  }, 1750);
  if (save.awake.every(Boolean)) {
    save.done++;
    // Next time a little longer or shorter, by how easily this one went.
    save.mix = Math.max(3, Math.min(20, save.mix + (save.moves < save.par * 1.5 ? 5 : save.moves > save.par * 2.2 ? -3 : 1)));
  }
  label(); store(true);
}

// ---------- Input ----------

let drag: { id: number; x: number; y: number; on: boolean; fresh: boolean } | null = null;
const wellAt = (x: number, y: number) => {
  if (y < trayY - 24 || y > trayY + TH + 14) return -1;
  const w = Math.floor((x - trayX) / U - 0.25);
  return w >= 0 && w < WELLS ? w : -1;
};
function down(e: PointerEvent) {
  if (drag || (e.target as HTMLElement).closest("#tools, #again")) return;
  touched();
  const w = phase === "play" ? wellAt(e.clientX, e.clientY) : -1;
  if (w < 0) { drop(); poke(e.clientX, e.clientY); return; }
  if (sel >= 0 && sel !== w && put(w)) return;
  if (sel === w) { drag = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, fresh: false }; return; }
  pick(w);
  if (sel === w) drag = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, fresh: true };
}
function moved(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id || sel < 0) return;
  if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 11) drag.on = true;
  if (drag.on) { const p = pos(sel, cells[sel].length - 1); cells[sel].at(-1)!.style.transform = `translate3d(${p.x + e.clientX - drag.x}px,${p.y + e.clientY - drag.y - U * 0.25}px,0)`; }
}
function up(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag; drag = null;
  if (sel < 0) return;
  if (d.on) { const w = wellAt(e.clientX, e.clientY - U * 0.25); if (e.type === "pointercancel" || w < 0 || w === sel || !put(w, true)) drop(); } else if (!d.fresh) drop();
}
addEventListener("pointerdown", down); addEventListener("pointermove", moved); addEventListener("pointerup", up); addEventListener("pointercancel", up);
document.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });
// iOS starts audio only when a touch ends or a click fires.
for (const t of ["touchend", "click"]) document.addEventListener(t, () => { sound.unlock(save.awake); setTimeout(sound.warm, 0); });

function touched() { lastTouch = performance.now(); if (title.classList.contains("on") && save.moves > 0) title.classList.remove("on"); }
let pokes = 0;
function poke(x: number, y: number) { const k = garden.part(x, y); if (k < 0) return; garden.poke(k, x, y); sound.sfx.touch(k, [5, 7, 9, 6, 8][pokes++ % 5]); haptic.impact("soft"); }

// ---------- Words and hints ----------

let wordsUntil = 0;
function say(s: string, sec = 0, big = false) { words.textContent = s; words.classList.toggle("big", big); words.classList.add("on"); wordsUntil = sec ? performance.now() + sec * 1000 : Infinity; }
function hush() { words.classList.remove("on"); wordsUntil = Infinity; }
/** Stops showing the hint. */
function calm() { hinted = -1; tray.querySelectorAll(".call, .hint").forEach((e) => e.classList.remove("call", "hint")); }
let hinted = -1;
function hint(now: number) {
  if (phase !== "play" || busy.size || drag) return;
  const first = !save.done && !taught, wait = first ? 1200 : 13000;
  if (now - lastTouch < wait || (hinted === (sel < 0 ? 0 : 1))) return;
  if (!route.length) route = plan(wells) ?? [];
  if (!route.length) return;
  if (sel >= 0 && sel !== route[0][0]) { if (first) route = [[sel, wells.findIndex((w, i) => i !== sel && !w.length)]]; else return; }
  calm(); hinted = sel < 0 ? 0 : 1;
  if (sel < 0) { cells[route[0][0]].at(-1)?.classList.add("call"); if (first) say(T.take); } else { buttons[route[0][1]].classList.add("hint"); if (first) say(T.put); }
}

// ---------- The quiet end ----------

let breathFrom = 0, breathSay = -1;
const IN = 4, OUT = 6, ROUNDS = 6;
function ending() {
  if (phase === "end") return;
  phase = "end"; title.classList.remove("on");
  tray.classList.add("away"); $("#undo").classList.add("away");
  layout(false); say(T.all, 3.4, true);
  setTimeout(() => { if (phase === "end") say(T.with, 0, true); }, 4200);
  setTimeout(() => { if (phase === "end" && $("#again").hidden) { breathFrom = performance.now(); breathSay = -1; $("#skip").hidden = false; } }, 7200);
}
function rest() {
  breathFrom = 0; $("#skip").hidden = true; $("#again").hidden = false;
  say(T.end);
}
function breathing(now: number) {
  if (!breathFrom) { garden.breath *= 0.97; return; }
  const t = (now - breathFrom) / 1000, i = Math.floor(t / (IN + OUT)), p = t - i * (IN + OUT), inn = p < IN;
  if (i >= ROUNDS) { rest(); return; }
  garden.breath = inn ? 0.5 - 0.5 * Math.cos((Math.PI * p) / IN) : 0.5 + 0.5 * Math.cos((Math.PI * (p - IN)) / OUT);
  const step = i * 2 + (inn ? 0 : 1);
  if (step !== breathSay) { breathSay = step; say(inn ? T.inn : T.out, 0, true); sound.sfx.breath(inn); haptic.impact("soft"); }
}
function again() {
  $("#again").hidden = true; hush();
  save.awake = [false, false, false, false, false]; garden.goal = [0, 0, 0, 0, 0]; sound.sleep();
  phase = "play"; fresh(); build(true); store(true);
  tray.classList.remove("away"); $("#undo").classList.remove("away"); layout(false); lastTouch = performance.now();
}

// ---------- Loop ----------

let cap = 2, last = 0, odd = false, slow = 0, count = 0;
function loop(now: number) {
  requestAnimationFrame(loop);
  const gap = now - last;
  // Nothing much is moving: every second frame is enough and saves battery.
  odd = !odd;
  if (odd && !garden.busy && rectT >= 1 && now - lastTouch > 1500 && gap < 30) return;
  last = now;
  const dt = Math.min(0.05, gap / 1000);
  if (rectT < 1) { rectT = Math.min(1, rectT + dt / 2.2); const e = rectT * rectT * (3 - 2 * rectT); garden.rect = { x: rectFrom.x + (rectTo.x - rectFrom.x) * e, y: rectFrom.y + (rectTo.y - rectFrom.y) * e, s: rectFrom.s + (rectTo.s - rectFrom.s) * e }; }
  if (phase === "end") breathing(now); else garden.breath *= 0.95;
  garden.frame(now / 1000, dt);
  sound.tick(); hint(now);
  if (now > wordsUntil) hush();
  // Too slow for this phone: draw fewer pixels.
  if (gap < 200) { slow += gap; if (++count === 90) { if (slow / count > 40 && cap > 1) { cap = Math.max(1, cap - 0.5); layout(rectT >= 1); } slow = count = 0; } }
}

async function boot() {
  if (app) { app.ready(); app.expand(); }
  at("6.1", () => { app!.setHeaderColor?.("#000000"); app!.setBackgroundColor?.("#000000"); });
  at("7.7", () => app!.disableVerticalSwipes?.());
  document.documentElement.lang = uk ? "uk" : "en";
  document.title = title.textContent = T.title;
  $("#skip").textContent = T.skip; $("#again").textContent = T.again;
  $("#undo").setAttribute("aria-label", T.undo); $("#sound").setAttribute("aria-label", T.sound);
  garden.still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  tray.style.backgroundImage = `url(${trayUrl})`;
  for (let i = 0; i < WELLS; i++) {
    const b = document.createElement("button"); b.className = "well";
    // Pointers are handled above; this is for keyboards and screen readers.
    b.addEventListener("click", (e) => { if (e.detail || e.clientX) return; touched(); if (sel < 0) pick(i); else if (sel === i || !put(i)) drop(); });
    buttons.push(b); tray.append(b);
  }
  try { await Promise.all([load(), garden.load()]); } catch { say(T.fail); return; }
  sound.setOn(save.sound); $("#sound").classList.toggle("mute", !save.sound);
  save.awake.forEach((a, i) => { if (a) garden.goal[i] = garden.k[i] = 1; });
  if (save.awake.every(Boolean)) { phase = "end"; tray.classList.add("away"); $("#undo").classList.add("away"); layout(); rest(); }
  else { layout(); build(!save.moves); title.classList.add("on"); if (save.done || save.moves) { taught = true; setTimeout(() => title.classList.remove("on"), 4500); } }
  lastTouch = performance.now();
  $("#undo").addEventListener("click", () => { touched(); undo(); });
  $("#skip").addEventListener("click", rest);
  $("#again").addEventListener("click", again);
  $("#sound").addEventListener("click", () => { save.sound = !save.sound; sound.setOn(save.sound); $("#sound").classList.toggle("mute", !save.sound); store(); });
  addEventListener("resize", () => layout());
  app?.onEvent("viewportChanged", () => layout()); app?.onEvent("safeAreaChanged", () => layout()); app?.onEvent("contentSafeAreaChanged", () => layout());
  document.addEventListener("visibilitychange", () => { sound.hide(document.hidden); if (document.hidden) store(true); last = performance.now(); });
  requestAnimationFrame((n) => { last = n; loop(n); });
  if (import.meta.env.DEV) (window as unknown as { qg: unknown }).qg = { garden, save, sound, SPOT, get wells() { return wells; }, get phase() { return phase; }, plan: () => plan(wells), ending, rest, xy: (w: number) => [trayX + (0.75 + w) * U, trayY + TH / 2] };
}
void boot();
