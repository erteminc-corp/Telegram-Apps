import "@fontsource-variable/unbounded/index.css";
import "./style.css";
import { haptic as hap, insideTelegram, tg } from "../../shared/telegram";
import { Painter, col } from "./draw";
import { cardName, cardWhat, lang, ruleHow, ruleName, setLang, t, type Key } from "./i18n";
import * as music from "./music";
import { GOAL_PRIZE, applyGoals, load, nextVoice, save, store, thumb, today, unlocked, type Goal } from "./save";
import { RULES, Sim, W, type Card, type Ghost, type Rule } from "./sim";
import { RUN_SONGS, TRACKS, VOICES, loopTicks, type Song } from "./tracks";

type Sdk = { setHeaderColor?(c: string): void; setBackgroundColor?(c: string): void; disableVerticalSwipes?(): void; openTelegramLink?(u: string): void; BackButton?: { show(): void; hide(): void; onClick(f: () => void): void } };
const app = tg() as (NonNullable<ReturnType<typeof tg>> & Sdk) | undefined;
const at = (v: string, f: () => void) => { try { if (app?.isVersionAtLeast(v)) f(); } catch { /* unsupported client */ } };

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const stage = $<HTMLCanvasElement>("#stage"), ui = $("#ui"), hud = $("#hud"), hintEl = $("#hint");
const paint = new Painter(stage);
paint.calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

type Mode = { kind: "run" } | { kind: "daily" } | { kind: "track"; i: number };
let mode: Mode = { kind: "run" };
let song: Song = RUN_SONGS[0];
let sim: Sim;
let phase: "home" | "play" | "wait" | "pause" | "cards" | "result" = "home";
let clean = 0, cleanBest = 0;

const haptic = {
  impact: (s: "light" | "medium" | "heavy" | "rigid" | "soft") => { if (save.haptic) hap.impact(s); },
  notify: (s: "success" | "warning" | "error") => { if (save.haptic) hap.notify(s); },
};
const voiceOf = (id: string) => VOICES.find((v) => v.id === id) ?? VOICES[0];

// ---------- Layout ----------

let H = 620;
function insets() {
  const s = getComputedStyle(hud);
  return { top: parseFloat(s.paddingTop) || 0, bottom: parseFloat(s.paddingBottom) || 0 };
}
function layout(fresh = false) {
  const cw = innerWidth, ch = innerHeight, { top, bottom } = insets();
  const head = top + 78, foot = phase === "result" ? (ui.querySelector<HTMLElement>(".result")?.offsetHeight ?? ch * 0.52) + 8 : phase === "home" ? ch * 0.16 : bottom + 10;
  if (fresh) H = Math.round(Math.max(500, Math.min(700, ((ch - top - bottom - 88) / (cw - 16)) * W)));
  paint.ratio = save.eco ? 1 : quality;
  paint.fit(cw, ch, phase === "result" ? top + 26 : phase === "home" ? top + 20 : head, foot, H);
}
let quality = 2;
addEventListener("resize", () => layout());

// ---------- Frame loop ----------

let last = 0, acc = 0, slow = 0, seen = 0, skip = false;
function loop(now: number) {
  requestAnimationFrame(loop);
  let dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (dt <= 0 || document.hidden) return;
  // Snapping to the display's rhythm avoids frames with zero or two steps.
  if (Math.abs(dt - 1 / 60) < 0.004) dt = 1 / 60;
  watchSpeed(dt);
  acc += dt;
  let n = 0;
  while (acc >= 1 / 60 - 1e-6) { acc -= 1 / 60; n++; tick(); }
  if (!n) return;
  if (save.eco && (skip = !skip)) return;
  if (phase === "play") music.follow(sim, acc * 60);
  else if (phase === "result") music.follow(sim, acc * 60, true);
  const q = ((sim.t / sim.L) * 16) % 1, beat = (1 - q) * (1 - q);
  paint.frame(sim, n / 60 * (save.eco ? 2 : 1), beat, phase === "home" ? "home" : phase === "result" ? "replay" : phase === "play" ? "play" : "wait");
}

/** A phone that keeps missing frames gets fewer pixels, not fewer effects. */
function watchSpeed(dt: number) {
  if (phase !== "play" || save.eco) return;
  slow += dt > 0.021 ? 1 : 0;
  if (++seen < 120) return;
  if (slow > 40 && quality > 1) { quality -= 0.5; layout(); }
  slow = seen = 0;
}

function tick() {
  if (phase === "play") { sim.step(); if (sim.events.length) react(); return; }
  if (phase === "home" || phase === "result") if (++sim.t >= sim.L) { sim.t = 0; sim.loop++; }
}

// ---------- What the rules report ----------

function react() {
  for (const e of sim.events.splice(0)) {
    const h = paint.hue(sim.loop);
    if (e.e === "note") {
      music.sfx.note(sim, e.step, e.deg, e.gold);
      haptic.impact("light");
      paint.burst(e.x, e.y, e.gold ? 48 : h, e.gold ? 16 : 9); paint.pop(e.x, e.y, e.gold ? 48 : h, 34);
      paint.word(e.x, e.y, `+${e.gain}`, e.gold ? 48 : h);
    } else if (e.e === "near") {
      music.sfx.near(); paint.burst(e.x, e.y, 48, 5, 90);
    } else if (e.e === "hit") {
      music.sfx.hit(); haptic.notify("error"); clean = 0;
      paint.shake = 1; paint.hurtGlow = 1; paint.burst(e.x, e.y, 350, 24, 220); paint.pop(e.x, e.y, 350, 90, 0.6);
    } else if (e.e === "ready") {
      music.sfx.ready(); haptic.impact("soft");
      if (save.flashes < 3) hint(t("h3"), 4200);
    } else if (e.e === "flash") {
      save.flashes++; music.sfx.flash(); haptic.impact("heavy"); paint.pop(e.x, e.y, 48, 260, 0.7); paint.burst(e.x, e.y, 48, 26, 260); hint("");
    } else if (e.e === "erase") {
      const eh = paint.hue(e.loop);
      music.sfx.erase(); haptic.impact("medium"); paint.burst(e.x, e.y, eh, 22, 190); paint.pop(e.x, e.y, eh, 60); paint.word(e.x, e.y, `+${e.gain}`, eh);
    } else if (e.e === "loop") {
      const g = sim.all[sim.all.length - 1];
      paint.expose(g, 0, g.len);
      cleanBest = Math.max(cleanBest, ++clean);
      music.sfx.loop();
      if (save.runs < 2 && e.loop === 1) hint(t("h2"), 3800);
      else if (save.runs < 3 && e.loop === 2) hint(t("h4"), 3200);
    } else if (e.e === "cards") showCards(e.cards, e.rule);
    else if (e.e === "over" || e.e === "win") finish(e.e === "win");
  }
  drawHud();
}

let hintT = 0;
function hint(s: string, ms = 3000) {
  clearTimeout(hintT);
  if (s) hintEl.textContent = s;
  hintEl.classList.toggle("on", !!s);
  if (s) hintT = window.setTimeout(() => hintEl.classList.remove("on"), ms);
}

let hudKey = "";
function drawHud() {
  const target = sim.setup.target;
  const key = `${sim.hearts}|${sim.score}|${sim.notes}|${sim.ghosts.length}`;
  if (key === hudKey) return;
  hudKey = key;
  $("#hearts").innerHTML = Array.from({ length: Math.max(3, sim.hearts) }, (_, i) => `<i class="${i < sim.hearts ? "on" : ""}"></i>`).join("");
  $("#score b").textContent = target ? `${sim.notes}/${target}` : String(sim.score);
  $("#score i").textContent = target ? "" : `×${sim.ghosts.length + 1}`;
}

// ---------- Starting and ending ----------

function begin(m: Mode) {
  mode = m;
  music.unlock();
  const day = today();
  const track = m.kind === "track" ? TRACKS[m.i] : null;
  song = track ?? RUN_SONGS[m.kind === "daily" ? day % RUN_SONGS.length : save.runs % RUN_SONGS.length];
  const starters = RULES.filter((r) => r !== "rings");
  phase = "play";
  layout(true);
  sim = new Sim({
    height: H, loopTicks: loopTicks(song.bpm), target: track?.target ?? 0,
    rules: track ? track.rules : m.kind === "daily" ? [starters[day % starters.length]] : [],
    seed: m.kind === "daily" ? day : (Math.random() * 2 ** 32) >>> 0,
  });
  sim.safe = 80;
  paint.hues = song.hues; paint.voice = voiceOf(save.voice);
  paint.wipe();
  clean = cleanBest = 0; hudKey = ""; acc = 0; finger = null;
  music.setVoice(save.voice);
  music.start(song);
  ui.replaceChildren(); ui.className = "";
  hud.hidden = false; drawHud(); back();
  if (save.runs === 0) hint(t("h1"), 4500);
  else if (sim.rules.length) hint(sim.rules.map(ruleHow).join(". "), 3600);
  else hint("");
}

function finish(won: boolean) {
  phase = "result";
  const s = sim, laps = s.loop;
  const last_ = s.all[s.all.length - 1];
  paint.expose(last_, 0, last_.len);
  hud.hidden = true; hint("");
  const oldTotal = save.total, oldBest = mode.kind === "daily" ? (save.day.d === today() ? save.day.best : 0) : save.best;
  const goals = applyGoals({ notes: s.notes, laps, erased: s.erased, nears: s.nears, score: s.score, clean: cleanBest });
  save.total += s.notes + goals.length * GOAL_PRIZE;
  save.runs++;
  let stars = 0;
  if (mode.kind === "track") {
    const tr = TRACKS[mode.i];
    if (won) {
      stars = 1 + (laps + 1 <= tr.par ? 1 : 0) + (s.hits === 0 ? 1 : 0);
      const o = save.tracks[mode.i];
      save.tracks[mode.i] = { s: Math.max(stars, o?.s ?? 0), l: Math.min(laps + 1, o?.l ?? 99) };
      thumb.set(mode.i, smallPicture());
    }
  } else if (mode.kind === "daily") save.day = { d: today(), best: Math.max(oldBest, s.score) };
  else save.best = Math.max(save.best, s.score);
  store();

  // From here the run plays itself back: the last phantoms carry the tune.
  s.rules = []; s.ghosts = s.all.slice(-10); s.rec = { ...s.rec, notes: [], len: 0 };
  s.t = 0; s.loop++;
  if (won) { music.open_(); music.sfx.win(); haptic.notify("success"); } else { music.muffle(700); window.setTimeout(() => { if (phase === "result") music.open_(0.8); }, 700); }
  showResult(won, stars, oldTotal, oldBest, goals);
  layout();
  back();
}

function smallPicture(): string {
  const c = document.createElement("canvas"); c.width = 150; c.height = 150;
  const g = c.getContext("2d")!, p = paint.plate, side = p.width;
  g.fillStyle = "#000"; g.fillRect(0, 0, 150, 150);
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < 2; i++) g.drawImage(p, 0, (p.height - side) / 2, side, side, 0, 0, 150, 150);
  return c.toDataURL("image/jpeg", 0.8);
}

function pause() {
  if (phase !== "play") return;
  phase = "pause"; music.muffle(); hint("");
  sheet(`<h2>${t("pause")}</h2>
    <button class="big" data-do="resume">${t("resume")}</button>
    <button class="line" data-do="restart">${t("restart")}</button>
    <button class="line" data-do="home">${t("quit")}</button>${toggles()}`);
}
function resume() {
  // Waits for a finger, so nobody dies while reaching for the screen.
  ui.replaceChildren(); ui.className = ""; phase = "wait"; hint(t("touch"), 60000);
}

// ---------- Input ----------

type Finger = { id: number; x: number; y: number; at: number; moved: number };
let finger: Finger | null = null;
function go() {
  if (phase === "wait") { phase = "play"; sim.safe = Math.max(sim.safe, 50); music.open_(); hint(""); }
}
stage.addEventListener("pointerdown", (e) => {
  e.preventDefault(); music.unlock(); go();
  if (phase !== "play") return;
  if (finger && finger.id !== e.pointerId) { sim.useFlash(); return; }
  finger = { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now(), moved: 0 };
  try { stage.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
});
stage.addEventListener("pointermove", (e) => {
  if (!finger || finger.id !== e.pointerId || phase !== "play") return;
  const dx = e.clientX - finger.x, dy = e.clientY - finger.y, d = Math.hypot(dx, dy);
  finger.moved = Math.max(finger.moved, d);
  if (d < 7) return;
  sim.want = Math.atan2(dy, dx);
  // The anchor trails the finger, so turning back never needs a long swipe.
  const keep = 26;
  if (d > keep) { finger.x = e.clientX - (dx / d) * keep; finger.y = e.clientY - (dy / d) * keep; }
});
const lift = (e: PointerEvent) => {
  if (!finger || finger.id !== e.pointerId) return;
  if (e.type === "pointerup" && phase === "play" && performance.now() - finger.at < 230 && finger.moved < 10) sim.useFlash();
  finger = null;
};
stage.addEventListener("pointerup", lift);
stage.addEventListener("pointercancel", lift);
document.addEventListener("contextmenu", (e) => { if (!(e.target as HTMLElement).closest(".poster")) e.preventDefault(); });

const keys = new Set<string>();
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0], ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1] };
addEventListener("keydown", (e) => {
  if (e.code === "Escape") return goBack();
  if (phase !== "play" && phase !== "wait") return;
  if (e.code === "Space") { e.preventDefault(); go(); sim.useFlash(); }
  if (ARROWS[e.code]) { e.preventDefault(); go(); keys.add(e.code); steer(); }
});
addEventListener("keyup", (e) => { if (keys.delete(e.code)) steer(); });
function steer() {
  let x = 0, y = 0;
  for (const k of keys) { x += ARROWS[k][0]; y += ARROWS[k][1]; }
  if (x || y) sim.want = Math.atan2(y, x);
}

document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); music.hide(document.hidden); last = performance.now(); });

// ---------- Screens ----------

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const ico = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON = {
  gear: "M4 7h10M18 7h2M4 17h2M10 17h10M14 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M6 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  back: "M15 5l-7 7 7 7", image: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4", share: "M12 15V4M8 8l4-4 4 4M5 13v6h14v-6", home: "M4 11l8-7 8 7v9H4z", lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
};
const CARD_ICON: Record<Card, string> = {
  heart: "M12 20C5 15 3 11 3 8.500A4.500 4.500 0 0 1 12 7a4.500 4.500 0 0 1 9 1.500C21 11 19 15 12 20z",
  forget: "M4 12a8 8 0 0 1 8-8M12 20a8 8 0 0 0 8-8M9 9l6 6M15 9l-6 6",
  magnet: "M5 4v8a7 7 0 0 0 14 0V4h-4v8a3 3 0 0 1-6 0V4zM5 8h4M15 8h4",
  small: "M12 3v18M12 3l-2 5h4z",
  swift: "M3 8h11a3 3 0 1 0-3-3M3 12h16M3 16h9a3 3 0 1 1-3 3",
  charge: "M13 3L5 14h6l-1 7 8-11h-6z",
  long: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2 2M16 16l2 2M18 6l-2 2M8 16l-2 2",
  extra: "M12 3l5 9-5 9-5-9zM19 5v4M17 7h4",
  gold: "M12 3l6 9-6 9-6-9zM12 8l2.500 4-2.500 4-2.500-4z",
  soft: "M3 17c4 0 5-10 9-10s5 10 9 10",
};

function open(html: string, cls: string) { ui.className = cls; ui.innerHTML = html; ui.scrollTop = 0; }
const sheet = (html: string) => open(`<div class="sheet">${html}</div>`, "dim");
const top_ = (k: Key) => `<header><button class="icon" data-do="home" aria-label="${t("home")}">${ico(ICON.back)}</button><h1>${t(k)}</h1></header>`;
const stars = (n: number) => `<span class="stars">${[1, 2, 3].map((i) => `<i class="${i <= n ? "on" : ""}"></i>`).join("")}</span>`;
const goalText = (g: Goal) => t(`q_${g.k}` as Key, { n: g.n });

function toggles() {
  const b = (id: string, k: Key, on: boolean) => `<button class="switch${on ? " on" : ""}" data-do="${id}" role="switch" aria-checked="${on}"><span>${t(k)}</span><i></i></button>`;
  return `<div class="switches">${b("sound", "sound", save.sound)}${b("haptic", "haptic", save.haptic)}${b("eco", "eco", save.eco)}</div>`;
}

/** Home and results share one trick: the picture behind the buttons is a real run. */
function dream() {
  const L = 576, s = new Sim({ height: H, loopTicks: L, rules: [], target: 1, seed: 1 });
  s.all = Array.from({ length: 5 }, (_, k): Ghost => {
    const path = new Float32Array(L * 2);
    for (let i = 0; i < L; i++) {
      const a = (i / L) * Math.PI * 2, f = k + 2;
      path[i * 2] = W / 2 + (62 + k * 21) * Math.sin(a * (k % 2 ? 2 : 1) + k) + 26 * Math.sin(a * f + k * 2);
      path[i * 2 + 1] = H * 0.36 + (60 + k * 26) * Math.cos(a * (k % 2 ? 1 : 2) + k * 0.6) + 30 * Math.cos(a * (f + 1));
    }
    return { path, len: L, notes: [], loop: k, dead: false, near: 0 };
  });
  s.lights = [];
  return s;
}

let dreaming = false;
function home() {
  const keepRun = phase === "result";
  phase = "home"; hud.hidden = true; hint(""); music.muffle(200);
  if (!keepRun && !dreaming) {
    layout(true); sim = dream(); paint.hues = RUN_SONGS[0].hues; paint.voice = voiceOf(save.voice); paint.repaint(sim.all); dreaming = true;
  }
  if (keepRun) dreaming = false;
  layout();
  const v = nextVoice(), prev = [...VOICES].reverse().find((x) => x.at <= save.total)!;
  const day = save.day.d === today() ? `${t("today")}: ${save.day.best}` : t("dailyNew");
  const got = Object.values(save.tracks).reduce((a, x) => a + x.s, 0);
  open(`<header><button class="icon end" data-do="settings" aria-label="${t("settings")}">${ico(ICON.gear)}</button></header>
    <div class="foot">
      <h1 class="logo">${t("title")}</h1>
      <p class="tag">${save.best ? `${t("best")}: <b>${save.best}</b>` : t("tag")}</p>
      <button class="big" data-do="run">${t("play")}</button>
      <div class="pair">
        <button class="tile" data-do="daily"><b>${t("daily")}</b><span>${day}</span></button>
        <button class="tile" data-do="tracks"><b>${t("tracks")}</b><span>${got}/${TRACKS.length * 3} ★</span></button>
      </div>
      <button class="bar" data-do="voices"><span>${v ? t("toNext", { v: v.name[lang], n: v.at - save.total }) : t("allVoices")}</span>
        <i style="--p:${v ? (save.total - prev.at) / (v.at - prev.at) : 1};--h:${(v ?? prev).hue}"></i></button>
    </div>`, "home");
  back();
}

function tracks() {
  dreaming = false;
  const done = Object.keys(save.tracks).length;
  open(`${top_("tracks")}<p class="lead">${t("tracksSub")}</p><div class="tracks">${TRACKS.map((tr, i) => {
    const lock = i > done + 1, s = save.tracks[i], art = thumb.get(i);
    return `<button class="track${lock ? " lock" : ""}" data-do="track" data-i="${i}" ${lock ? "disabled" : ""} style="--h:${tr.hues[0]};--h2:${tr.hues[1]}">
      <span class="art">${art ? `<img src="${esc(art)}" alt="">` : lock ? ico(ICON.lock) : `<em>${i + 1}</em>`}</span>
      <span class="txt"><b>${esc(tr.name[lang])}</b><small>${lock ? t("lockedTrack") : tr.rules.length ? tr.rules.map(ruleHow).join(". ") : t("h1")}</small></span>
      ${lock ? "" : stars(s?.s ?? 0)}</button>`;
  }).join("")}</div>`, "page");
}

function voices() {
  open(`${top_("voices")}<p class="lead">${t("voicesSub")}</p><div class="voices">${VOICES.map((v) => {
    const ok = unlocked(v.at), cur = save.voice === v.id;
    return `<button class="voice${ok ? "" : " lock"}${cur ? " cur" : ""}" data-do="voice" data-id="${v.id}" style="--h:${v.hue}">
      <svg class="wave w-${v.trail}" viewBox="0 0 120 40" aria-hidden="true"><path d="M4 26C20 2 34 2 46 20S74 38 86 20S106 8 116 14"/></svg>
      <b>${v.name[lang]}</b><small>${cur ? t("inUse") : ok ? t("use") : `${save.total}/${v.at}`}</small></button>`;
  }).join("")}</div>`, "page");
}

function settings() {
  sheet(`<h2>${t("settings")}</h2>${toggles()}
    <button class="switch" data-do="lang"><span>${t("lang")}</span><b>${lang === "uk" ? "Українська" : "English"}</b></button>
    <p class="note">${t("silent")}</p><button class="line" data-do="home">${t("close")}</button>`);
}

function showCards(cards: Card[], rule: Rule) {
  phase = "cards"; music.muffle(600); hint(""); finger = null; haptic.impact("medium");
  open(`<div class="deal"><h2>${t("choose")}</h2>${cards.map((c, i) => `<button class="card" data-do="card" data-c="${c}" style="--h:${paint.hues[i]};--i:${i}">${ico(CARD_ICON[c])}<span><b>${cardName(c)}</b><small>${cardWhat(c)}</small></span></button>`).join("")}
    <p class="ahead"><b>${t("ahead", { r: ruleName(rule) })}</b>${ruleHow(rule)}</p></div>`, "dim");
  // Guards against a thumb that was still steering.
  ui.classList.add("hold"); window.setTimeout(() => ui.classList.remove("hold"), 450);
}
function takeCard(c: Card) {
  sim.take(c);
  // The key rises a little each time, like a last chorus.
  music.setKey((Math.floor(sim.loop / 3) * 2) % 7); music.open_(); music.sfx.tap(); haptic.impact("light");
  ui.replaceChildren(); ui.className = "";
  if (sim.lights.length === 0) sim.safe = 90;
  phase = "play"; hudKey = ""; drawHud();
  hint(ruleHow(sim.rules[sim.rules.length - 1]), 2800);
}

function showResult(won: boolean, st: number, oldTotal: number, oldBest: number, goals: Goal[]) {
  const s = sim, tr = mode.kind === "track" ? TRACKS[mode.i] : null;
  const isBest = !tr && s.score > oldBest, first = save.runs === 1;
  const head = tr ? (won ? t("done") : t("failed", { a: s.notes, b: tr.target })) : first ? t("firstRun") : isBest ? t("record") : t("toBest", { n: oldBest - s.score + 1 });
  const fresh = VOICES.filter((v) => v.at > oldTotal && v.at <= save.total).pop();
  const v = nextVoice(), prev = [...VOICES].reverse().find((x) => x.at <= save.total)!;
  const from = v ? Math.max(0, (oldTotal - prev.at) / (v.at - prev.at)) : 1, to = v ? (save.total - prev.at) / (v.at - prev.at) : 1;
  const more = won && mode.kind === "track" && mode.i + 1 < TRACKS.length;
  // The closest unfinished goal is the best reason for one more run.
  const goal = [...save.goals].sort((a, b) => b.p / b.n - a.p / a.n)[0];
  open(`<div class="foot result${isBest || won ? " hot" : ""}">
      <p class="tag">${head}</p>
      ${tr ? (won ? stars(st) : "") : `<div class="num">${s.score}</div>`}
      <dl><div><dt>${t("notes")}</dt><dd>${s.notes}</dd></div><div><dt>${t("laps")}</dt><dd>${lapsOf()}</dd></div><div><dt>${t("erased")}</dt><dd>${s.erased}</dd></div></dl>
      ${fresh ? `<button class="gift" data-do="equip" data-id="${fresh.id}" style="--h:${fresh.hue}"><b>${t("newVoice", { v: fresh.name[lang] })}</b><span>${t("use")}</span></button>`
        : `<div class="bar"><span>${v ? t("toNext", { v: v.name[lang], n: v.at - save.total }) : t("allVoices")}</span><i id="fill" style="--p:${from};--h:${(v ?? prev).hue}"></i></div>`}
      ${goals.length ? `<p class="goal ok">${goals.map((g) => goalText(g)).join(" · ")}<b>${t("goalDone", { n: goals.length * GOAL_PRIZE })}</b></p>`
        : `<p class="goal">${goalText(goal)}<b>${goal.p}/${goal.n}</b></p>`}
      <button class="big" data-do="${more ? "nextTrack" : "restart"}">${more ? t("next") : t("again")}</button>
      <div class="row"><button class="icon" data-do="home" aria-label="${t("home")}">${ico(ICON.home)}</button>
        ${more ? `<button class="chip" data-do="restart">${t("again")}</button>` : ""}
        <button class="chip" data-do="picture">${ico(ICON.image)}${t("picture")}</button>
        <button class="chip" data-do="share">${ico(ICON.share)}${t("share")}</button></div>
    </div>`, "home");
  ui.classList.add("hold"); window.setTimeout(() => ui.classList.remove("hold"), 350);
  requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById("fill")?.style.setProperty("--p", String(to))));
  if (won || isBest) for (let i = 0; i < 4; i++) paint.burst(W * (0.2 + 0.2 * i), H * 0.4, paint.hues[i % paint.hues.length], 18, 240);
}

/** Whole laps; the winning one counts even though it was cut short. */
const lapsOf = () => sim.all.length - (sim.state === "win" ? 0 : 1);
let posterUrl = "";
const runTitle = () => (mode.kind === "track" ? TRACKS[mode.i].name[lang] : mode.kind === "daily" ? t("daily") : String(sim.score));
function picture() {
  posterUrl = paint.poster(sim.all, runTitle(), `${t("notes")} ${sim.notes} · ${t("laps")} ${lapsOf()}`, t("title"));
  const box = document.createElement("div");
  box.className = "poster";
  box.innerHTML = `<img src="${posterUrl}" alt="${t("picture")}"><p>${t("hold")}</p><button class="line" data-do="closePoster">${t("close")}</button>`;
  ui.append(box);
}

function share() {
  const url = location.href.split(/[?#]/)[0], text = t("shareText", { n: mode.kind === "track" ? `«${runTitle()}»` : sim.score });
  const link = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  if (insideTelegram() && app?.openTelegramLink) app.openTelegramLink(link);
  else if (navigator.share) navigator.share({ url, text }).catch(() => {});
  else window.open(link, "_blank", "noopener");
}

function back() {
  at("6.1", () => { if (phase === "home" && ui.classList.contains("home")) app?.BackButton?.hide(); else app?.BackButton?.show(); });
}
function goBack() {
  const p = ui.querySelector(".poster");
  if (p) return p.remove();
  if (phase === "play") return pause();
  if (phase === "pause") return resume();
  if (phase === "cards" || phase === "wait") return;
  home();
}

function flip(k: "sound" | "haptic" | "eco", b: HTMLElement) {
  save[k] = !save[k];
  b.classList.toggle("on", save[k]); b.setAttribute("aria-checked", String(save[k]));
  if (k === "sound") music.setOn(save.sound);
  if (k === "eco") layout();
  store();
}

ui.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-do]");
  if (!b || ui.classList.contains("hold")) return;
  music.unlock();
  const d = b.dataset.do!;
  if (!["voice", "card", "equip"].includes(d)) music.sfx.tap();
  switch (d) {
    case "run": return begin({ kind: "run" });
    case "daily": return begin({ kind: "daily" });
    case "track": return begin({ kind: "track", i: Number(b.dataset.i) });
    case "restart": return begin(mode);
    case "nextTrack": return begin({ kind: "track", i: (mode as { i: number }).i + 1 });
    case "resume": return resume();
    case "home": if (phase === "pause") dreaming = false; return home();
    case "tracks": tracks(); return back();
    case "voices": voices(); return back();
    case "settings": settings(); return back();
    case "picture": return picture();
    case "closePoster": return b.parentElement!.remove();
    case "share": return share();
    case "card": return takeCard(b.dataset.c as Card);
    case "sound": case "haptic": case "eco": return flip(d, b);
    case "lang": setLang(lang === "uk" ? "en" : "uk"); save.lang = lang; document.title = t("title"); store(); return settings();
    case "voice": case "equip": {
      const v = voiceOf(b.dataset.id!);
      music.open_(0.01); music.sfx.demo(v.id);
      if (!unlocked(v.at)) return;
      save.voice = v.id; paint.voice = v; music.setVoice(v.id); store(); haptic.impact("light");
      if (d === "voice") { const y = ui.scrollTop; voices(); ui.scrollTop = y; } else b.querySelector("span")!.textContent = t("inUse");
    }
  }
});
$("#pause").addEventListener("click", pause);

// ---------- Boot ----------

async function boot() {
  if (app) { app.ready(); app.expand(); }
  at("6.1", () => { app!.setHeaderColor?.("#000000"); app!.setBackgroundColor?.("#000000"); app!.BackButton?.onClick(goBack); });
  at("7.7", () => app!.disableVerticalSwipes?.());
  await load();
  const code = app?.initDataUnsafe.user?.language_code ?? navigator.language;
  setLang(save.lang ?? (/^(uk|ru|be)/.test(code) ? "uk" : "en"));
  document.title = t("title");
  music.setOn(save.sound); music.setVoice(save.voice);
  document.documentElement.style.setProperty("--accent", col(190));
  home();
  requestAnimationFrame((n) => { last = n; loop(n); });
  if (import.meta.env.DEV) (window as unknown as { refrain: unknown }).refrain = { get sim() { return sim; }, get phase() { return phase; }, save, paint, begin, react };
}
void boot();
