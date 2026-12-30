import "@fontsource/oswald/400.css";
import "@fontsource/oswald/700.css";
import "./style.css";
import { haptic, insideTelegram, storage, tg } from "../../shared/telegram";
import { loadKit, silhouette, type Kit } from "./assets";
import { DASH, TEAM_CSS, WEAPONS, WEAPON_IDS, type LootKind, type WeaponId } from "./conf";
import { Game, type Ev, type Fighter, type Fx, type Input } from "./game";
import { lang, setLang, t, type Key } from "./i18n";
import * as input from "./input";
import { Link, cleanCode, newCode } from "./net";
import * as snd from "./sound";
import { View, type Level } from "./view";
import { sees } from "./world";

/** Address of the bot's mini app, such as "https://t.me/SomeBot/zlyva". Empty until a bot is linked: then friends open the plain page. */
const BOT_APP = "";

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const text = (el: Element, s: string) => { if (el.textContent !== s) el.textContent = s; };
type Sdk = { setHeaderColor?(c: string): void; setBackgroundColor?(c: string): void; disableVerticalSwipes?(): void; requestFullscreen?(): void; openTelegramLink?(u: string): void; enableClosingConfirmation?(): void; disableClosingConfirmation?(): void; BackButton?: { show(): void; hide(): void; onClick(f: () => void): void } };
const app = tg() as (NonNullable<ReturnType<typeof tg>> & Sdk) | undefined, inTg = insideTelegram();
const at = (v: string, f: () => void) => { try { if (inTg && app?.isVersionAtLeast(v)) f(); } catch { /* older Telegram */ } };
if (app) { app.ready(); app.expand(); at("6.1", () => { app.setHeaderColor?.("#080c13"); app.setBackgroundColor?.("#080c13"); }); at("7.7", () => app.disableVerticalSwipes?.()); at("8.0", () => { if (/ios|android/.test(app.platform)) app.requestFullscreen?.(); }); }

const save = { name: "", gfx: "auto" as "auto" | Level, fx: 0.9, music: 0.5, haptic: true, assist: true, fps: false, lang: "" as "" | "uk" | "en", known: 0, solo: 2, skill: 1, bots: 0 };
const KEY = "downpour_v1"; try { const s = await Promise.race([storage.get(KEY), new Promise<null>((r) => setTimeout(() => r(null), 1500))]); if (s) Object.assign(save, JSON.parse(s)); } catch { /* first run */ }
const store = () => void storage.set(KEY, JSON.stringify(save)).catch(() => {});
const user = app?.initDataUnsafe?.user; setLang(save.lang || (/^(uk|ru)/.test(user?.language_code ?? navigator.language) ? "uk" : "en"));
const myName = () => save.name.trim() || user?.first_name?.slice(0, 14) || "";
const buzz = { hit: () => save.haptic && haptic.impact("light"), hurt: () => save.haptic && haptic.impact("medium"), big: () => save.haptic && haptic.impact("heavy"), kill: () => save.haptic && haptic.notify("success"), die: () => save.haptic && haptic.notify("error") };

let kit: Kit, view: View, game: Game | null = null, link: Link | null = null, mode: "solo" | "net" = "solo", me: Fighter | null = null, paused = false, lost = false, count = 0, overAt = 0;
const icon: Partial<Record<WeaponId | LootKind | "grenade", string>> = {};
const el = { hud: $("#hud"), score: $("#score"), clock: $("#clock"), hp: $("#hp"), ar: $("#ar i"), gun: $("#gun"), mag: $("#mag"), rest: $("#rest"), nade: $("#nade"), dash: $("#dash"), trade: $("#trade"), dead: $("#dead"), hurt: $("#hurt"), tags: $("#tags"), banner: $("#banner"), feed: $("#feed"), fps: $("#fps") };

// ---------- pages ----------
const PAGES = ["menu", "room", "enter", "solo", "settings", "pause", "over"]; let page = "", behind = "menu";
function show(p: string): void { if (p === "settings") behind = page || "menu"; page = p; for (const q of PAGES) $("#" + q).hidden = q !== p; el.hud.hidden = !game || (!!p && p !== "pause" && p !== "settings"); if (p === "settings" && game) el.hud.hidden = false; at("6.1", () => (p && p !== "menu" ? app?.BackButton?.show() : app?.BackButton?.hide())); if (p) input.reset(); }
function back(): void { snd.play("tap"); if (page === "settings") show(behind); else if (page === "pause") resume(); else if (page === "over") home(); else { leave(); show("menu"); } }
at("6.1", () => app?.BackButton?.onClick(back)); for (const b of document.querySelectorAll(".back")) b.addEventListener("click", back);
function words(): void {
  for (const e of document.querySelectorAll<HTMLElement>("[data-t]")) text(e, t(e.dataset.t as Key)); $<HTMLInputElement>("#iName").placeholder = user?.first_name ?? t("you");
  opts("oBots", "withBots", [[0, t("none")], [1, "1"], [2, "2"], [3, "3"]], () => save.bots, (v) => save.bots = v); opts("sN", "botsN", [1, 2, 3, 4].map((n) => [n, String(n)]), () => save.solo, (v) => save.solo = v);
  opts("sSkill", "skill", [[0, t("s0")], [1, t("s1")], [2, t("s2")]], () => save.skill, (v) => save.skill = v); opts("oGfx", "gfx", (["auto", "low", "medium", "high"] as const).map((k) => [k, t(k)]), () => save.gfx, (v) => { save.gfx = v; view.scale = 1; view.setLevel(v === "auto" ? "medium" : v); });
  const yn: [boolean, string][] = [[true, t("on")], [false, t("off")]]; opts("oAssist", "assist", yn, () => save.assist, (v) => save.assist = v); opts("oHap", "haptic", yn, () => save.haptic, (v) => save.haptic = v); opts("oFps", "showFps", yn, () => save.fps, (v) => { save.fps = v; el.fps.hidden = !v; });
  opts<"uk" | "en">("oLang", "", [["uk", "Українська"], ["en", "English"]], () => lang, (v) => { save.lang = v; setLang(v); words(); });
}
function opts<T>(id: string, label: Key | "", list: [T, string][], get: () => T, set: (v: T) => void): void {
  const box = $("#" + id); box.replaceChildren(); const s = document.createElement("span"), d = document.createElement("div"); s.textContent = label ? t(label) : lang === "uk" ? "Мова" : "Language"; box.append(s, d); d.setAttribute("role", "group"); d.setAttribute("aria-label", s.textContent);
  for (const [v, name] of list) { const b = document.createElement("button"); b.textContent = name; b.setAttribute("aria-pressed", String(get() === v)); b.onclick = () => { snd.play("tap"); set(v); [...d.children].forEach((c) => c.setAttribute("aria-pressed", String(c === b))); store(); }; d.append(b); }
}

// ---------- what the match shows and plays ----------
const boomNear = (x: number, z: number) => me && Math.hypot(me.x - x, me.z - z) < 7;
const fx: Fx = {
  shot(f, w, x, z, a) { const own = f === me; view.shot(f, w, a, own); snd.play(w, own ? 0.75 : 0.95, 1, own ? undefined : { x, z }, 40); if (w === "shotgun" || w === "launcher") setTimeout(() => snd.play("pump", 0.5, 1, own ? undefined : { x, z }, 12), 260); if (w === "sniper") setTimeout(() => snd.play("bolt", 0.55, 1, own ? undefined : { x, z }, 12), 420); if (own && WEAPONS[w].kick > 0.5) buzz.big(); },
  wall(x, z, nx, nz, w) { view.wall(x, z, nx, nz, w); if (Math.random() < (w === "shotgun" ? 0.3 : 0.7)) snd.play("steel", 0.35, 1, { x, z }, 18); },
  hit(f, d, by, dx, dz) {
    if (f.prot > 0) return; view.hurt(f, dx, dz); view.blood(f, dx, dz); snd.play("hit", f === me ? 0.8 : 0.5, 1, f === me ? undefined : f, 20);
    if (f === me) { hurtK = Math.min(1, hurtK + d / 45); buzz.hurt(); view.bump(Math.min(0.5, d / 60)); } else if (by === me?.id) { snd.play("mark", 0.5); buzz.hit(); damageTag(f, d); }
  },
  kill(f, by, w) {
    snd.play("death", 0.7, 1, f === me ? undefined : f, 26); const k = game!.get(by); feed(k, f, w);
    if (f === me) { buzz.die(); killer = k && k !== me ? k : null; text(el.dead.querySelector("p")!, killer ? `${t("killedBy")} ${nameOf(killer)}` : t("self")); }
    else if (by === me?.id) { snd.play("kill", 0.7); buzz.kill(); const s = me.streak; banner(s >= 5 ? t("s_5") : s === 3 || s === 4 ? t("s_3") : s === 2 ? t("s_2") : t("youKilled")); }
  },
  boom(x, z, big) { view.boom(x, z, big); snd.play("boom", 1, 1, { x, z }, 46); if (boomNear(x, z)) buzz.big(); },
  pick(f, k) { view.pick(f, k); const o = f === me ? undefined : f; snd.play(k === "medkit" ? "heal" : k === "armour" ? "armour" : "pick", 0.6, 1, o, 14); if (f === me) { buzz.hit(); if (k in WEAPONS || k === "grenades") note(t(`w_${k}` as Key)); } },
  empty(f) { if (f === me) snd.play("dry", 0.6); }, reload(f) { snd.play("reload", f === me ? 0.6 : 0.4, 1, f === me ? undefined : f, 14); }, swap(f) { if (f === me) snd.play("swap", 0.5); },
  dash(f) { view.dash(f); snd.play("dash", 0.6, 1, f === me ? undefined : f, 16); }, spawn(f) { view.spawn(f); if (f === me) { snd.play("spawn", 0.6); killer = null; } }, throwNade(f) { snd.play("throw", 0.6, 1, f === me ? undefined : f, 16); }, bounce(x, z) { snd.play("bounce", 0.6, 1, { x, z }, 18); },
  over() { overAt = 1.6; input.reset(); buzz.big(); },
};
let hurtK = 0, killer: Fighter | null = null;
const nameOf = (f: Fighter) => f === me ? t("you") : f.name || (f.bot ? t("bot") : t("friendN"));
function banner(s: string): void { el.banner.textContent = s; el.banner.classList.remove("on"); void el.banner.offsetWidth; el.banner.classList.add("on"); }
function note(s: string): void { const li = document.createElement("li"); li.textContent = "+ " + s; el.feed.append(li); trim(li, 2200); }
function trim(li: HTMLElement, ms: number): void { while (el.feed.children.length > 4) el.feed.firstChild!.remove(); setTimeout(() => li.remove(), ms); }
function feed(k: Fighter | undefined, f: Fighter, w: string): void { const li = document.createElement("li"), s = (q: Fighter) => { const e = document.createElement("span"); e.textContent = nameOf(q); e.style.color = TEAM_CSS[q.id % TEAM_CSS.length]; return e; }; if (k && k !== f) li.append(s(k)); const i = icon[w as WeaponId]; if (i) { const im = new Image(); im.src = i; im.alt = ""; li.append(im); } else { const e = document.createElement("i"); e.textContent = t(`w_${w}` as Key); li.append(e); } li.append(s(f)); el.feed.append(li); trim(li, 4200); }
const dmg: { e: HTMLElement; id: number; v: number; t: number; x: number; z: number }[] = [];
function damageTag(f: Fighter, d: number): void { let q = dmg.find((v) => v.id === f.id && v.t < 0.35); if (!q) { const e = document.createElement("span"); e.className = "dmg"; el.tags.append(e); q = { e, id: f.id, v: 0, t: 0, x: f.x, z: f.z }; dmg.push(q); } q.v += d; q.t = 0; q.x = f.x; q.z = f.z; q.e.textContent = String(q.v); q.e.style.fontSize = Math.min(34, 17 + q.v / 5) + "px"; }

// ---------- start and end of a match ----------
const BOT_NAMES = { uk: ["Чайка", "Якір", "Кранівник", "Бурун"], en: ["Gull", "Anchor", "Craner", "Breaker"] };
function begin(g: Game): void { game = g; me = g.my; view.clear(); view.focus = null; view.laser = true; dmg.splice(0).forEach((d) => d.e.remove()); for (const n of tags.values()) n.remove(); tags.clear(); el.feed.replaceChildren(); scoreKey = ""; hurtK = 0; paused = false; overAt = 0; killer = null; el.hud.classList.toggle("known", save.known > 1); save.known++; store(); show(""); snd.music("battle"); snd.play("go", 0.6); banner(t("go")); at("6.2", () => app?.enableClosingConfirmation?.()); }
function solo(): void { mode = "solo"; const g = new Game(0, true, () => {}, fx); g.add(0, myName(), false); game = g; me = g.my; for (let i = 0; i < save.solo; i++) g.add(2 + i, BOT_NAMES[lang][i], true, save.skill); view.clear(); g.start(); begin(g); }
const send = (e: Ev) => link?.event(e);
function hostStart(): void { if (!link) return; mode = "net"; const g = new Game(0, true, send, fx), n = save.bots; g.add(0, myName(), false); g.add(1, friend, false); for (let i = 0; i < n; i++) g.add(2 + i, BOT_NAMES[lang][i], true, 1); send(["s", myName(), n, ...BOT_NAMES[lang].slice(0, n)]); game = g; me = g.my; view.clear(); g.start(); begin(g); }
function guestStart(e: Ev): void { mode = "net"; const g = new Game(1, false, send, fx); g.add(0, String(e[1] ?? ""), false); g.add(1, myName(), false); for (let i = 0; i < Number(e[2]); i++) g.add(2 + i, String(e[3 + i] ?? ""), true).brain = undefined; game = g; me = g.my; view.clear(); g.start(); begin(g); }
function leave(): void { link?.close(); link = null; friend = ""; count = 0; game = null; me = null; lost = false; if (new URLSearchParams(location.search).has("r")) history.replaceState(null, "", location.pathname + location.hash); }
function home(): void { leave(); view.clear(); view.laser = false; show("menu"); snd.music("menu"); at("6.2", () => app?.disableClosingConfirmation?.()); }
function resume(): void { paused = false; show(""); }
function finish(): void {
  const g = game!, list = [...g.all].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths), top = list[0].kills, won = me!.kills === top, tie = won && list.filter((f) => f.kills === top).length > 1;
  text($("#ovT"), tie ? t("draw") : won ? t("win") : t("lose")); snd.play(won ? "win" : "lose", 0.8); snd.music("menu"); if (won) buzz.kill();
  const ol = $("#table"); ol.replaceChildren(); const row = (a: string, b: string, c: string, col: string, cls = "") => { const li = document.createElement("li"); li.className = cls; li.style.setProperty("--c", col); const s = document.createElement("span"), k = document.createElement("b"), d = document.createElement("i"); s.textContent = a; k.textContent = b; d.textContent = c; li.append(s, k, d); ol.append(li); };
  row("", t("kills"), t("deaths"), "var(--dim)", "h"); for (const f of list) row(nameOf(f), String(f.kills), String(f.deaths), TEAM_CSS[f.id % TEAM_CSS.length]); again = [false, false]; text($("#ovState"), ""); $<HTMLButtonElement>("#oAgain").disabled = false; view.focus = { x: list[0].x, z: list[0].z }; view.laser = false; show("over");
}
let again = [false, false];
function rematch(who: 0 | 1): void { again[who] = true; if (mode === "solo") { solo(); return; } if (again[0] && again[1]) { if (link!.host) hostStart(); } else if (who === 0) { text($("#ovState"), t("waitAgain")); $<HTMLButtonElement>("#oAgain").disabled = true; } else text($("#ovState"), `${friend || t("friendN")}: ${t("again").toLowerCase()}?`); }

// ---------- the friend ----------
let friend = "", fullAt = 0, tryAt = 0;
function connect(code: string, host: boolean): void {
  link?.close(); friend = ""; tryAt = performance.now(); fullAt = 0;
  link = new Link(code, host, myName(), {
    join(n) { friend = n; status(); if (host) { if (game && !game.over && mode === "net") send(["S", JSON.stringify(game.snapshot())]); else if (!game) { count = 3.4; snd.play("beep", 0.6); } } },
    event(e) {
      if (e[0] === "s") guestStart(e); else if (e[0] === "again") rematch(1); else if (e[0] === "S") { mode = "net"; const g = new Game(1, false, send, fx); g.add(1, myName(), false); game = g; me = g.my; view.clear(); g.restore(JSON.parse(String(e[1]))); begin(g); } else game?.apply(e);
    },
    state(rows, clock, gap) { const g = game; if (!g || mode !== "net") return; const t0 = performance.now() / 1000; g.unpack(rows, t0); jitter += (Math.min(0.4, gap) - jitter) * 0.06; if (!g.host) { if (Math.abs(g.left - clock) > 0.7) g.left = clock; } },
    status, full() { fullAt ||= performance.now(); status(); }, bye() { if (game) { text($("#ovState"), t("left")); if (page !== "over") { game.over = true; finish(); } text($("#ovState"), t("left")); $<HTMLButtonElement>("#oAgain").disabled = true; } count = 0; friend = ""; status(); },
  });
}
let jitter = 0.05;
function status(): void {
  if (!link) return; const e = $(link.host ? "#roomState" : "#joinState"), wait = performance.now() - tryAt; let s: string, bad = false;
  if (link.online) s = `${friend || t("friendN")}. ${link.way === "direct" ? t("direct") : t("linking")}`; else if (!link.brokersUp) { bad = wait > 9000; s = bad ? t("noNet") : t("linking") + "…"; } else if (!link.host && fullAt && performance.now() - fullAt > 7000) { s = t("full"); bad = true; } else if (link.host) s = t("waiting") + "…"; else { bad = wait > 12000; s = bad ? t("noRoom") : t("looking") + "…"; }
  if (count > 0) s = `${friend || t("friendN")}. ${t("go")}: ${Math.ceil(count - 0.4)}`; text(e, s); e.classList.toggle("bad", bad);
}
setInterval(status, 1000);
const address = (code: string) => BOT_APP ? `${BOT_APP}?startapp=${code}` : `${location.origin}${location.pathname}?r=${code}`;
function openRoom(): void { const code = newCode(); text($("#code"), code); show("room"); connect(code, true); status(); }
function enterRoom(code = ""): void { const i = $<HTMLInputElement>("#codeIn"); i.value = code; show("enter"); text($("#joinState"), ""); $<HTMLButtonElement>("#eJoin").disabled = code.length < 5; if (code.length === 5) { connect(code, false); status(); } else i.focus(); }
async function copy(): Promise<void> { const u = address(link!.code); try { await navigator.clipboard.writeText(u); } catch { const a = document.createElement("textarea"); a.value = u; document.body.append(a); a.select(); document.execCommand("copy"); a.remove(); } text($("#rCopy"), t("copied")); setTimeout(() => text($("#rCopy"), t("copy")), 1600); }
function share(): void { const u = address(link!.code), m = `${t("invite")} ${link!.code}`, tme = `https://t.me/share/url?url=${encodeURIComponent(u)}&text=${encodeURIComponent(m)}`; if (inTg && app?.openTelegramLink) app.openTelegramLink(tme); else if (navigator.share) navigator.share({ title: "Злива", text: m, url: u }).catch(() => {}); else if (!open(tme, "_blank")) void copy(); }

const click = (id: string, f: () => void) => $(id).addEventListener("click", () => { snd.unlock(); snd.play("tap", 0.7); f(); });
click("#mFriend", openRoom); click("#mBots", () => show("solo")); click("#mCode", () => enterRoom()); click("#mSet", () => show("settings")); click("#sGo", solo); click("#rSend", share); click("#rCopy", () => void copy()); click("#eJoin", () => enterRoom(cleanCode($<HTMLInputElement>("#codeIn").value)));
click("#pauseB", pause); click("#pGo", resume); click("#pSet", () => show("settings")); click("#pQuit", home); click("#oHome", home); click("#oAgain", () => { send(["again"]); rematch(0); });
$<HTMLInputElement>("#codeIn").addEventListener("input", (e) => { const i = e.target as HTMLInputElement; i.value = cleanCode(i.value); $<HTMLButtonElement>("#eJoin").disabled = i.value.length < 5; if (i.value.length === 5) { i.blur(); enterRoom(i.value); } });
const iN = $<HTMLInputElement>("#iName"), iF = $<HTMLInputElement>("#iFx"), iM = $<HTMLInputElement>("#iMu"); iN.value = save.name; iF.value = String(save.fx); iM.value = String(save.music); iN.onchange = () => { save.name = iN.value.trim(); store(); }; iF.oninput = () => { save.fx = snd.vol.fx = +iF.value; snd.setVolume(); }; iM.oninput = () => { save.music = snd.vol.music = +iM.value; snd.setVolume(); }; iF.onchange = () => { snd.play("pistol", 0.7); store(); }; iM.onchange = store;
snd.vol.fx = save.fx; snd.vol.music = save.music;
function pause(): void { if (!game || game.over) return; paused = mode === "solo"; show("pause"); }
addEventListener("pointerdown", () => snd.unlock(), true); addEventListener("touchend", () => snd.unlock(), true); addEventListener("keydown", () => snd.unlock(), true);
document.addEventListener("visibilitychange", () => { snd.sleep(document.hidden); if (document.hidden) { input.reset(); if (mode === "solo" && game && !page) pause(); } else { link?.wake(); last = performance.now(); } });
addEventListener("resize", () => view?.resize()); document.addEventListener("gesturestart", (e) => e.preventDefault());

// ---------- buttons of the match ----------
function act(a: input.Action): void {
  const g = game; if (!g || !me || page) return;
  if (a === "dash") { if (g.dashTo(me, input.pad.mx, input.pad.mz)) buzz.hit(); } else if (a === "nade") { const q = target(me.a, 9); g.lob(me, input.pad.aim ?? (q ? Math.atan2(q.x - me.x, q.z - me.z) : me.a), q ? Math.min(1, Math.hypot(q.x - me.x, q.z - me.z) / 9) : 0.8); } else if (a === "reload") g.refill(me); else if (a === "swap") g.toggle(me); else if (a === "trade") g.trade(me); else pause();
}
input.bind($("#zone"), $("#stickL"), $("#stickR"), act, () => !!game && !page);
const tap = (e: HTMLElement, f: (ev: PointerEvent) => void) => e.addEventListener("pointerdown", (ev) => { ev.preventDefault(); ev.stopPropagation(); snd.unlock(); f(ev); });
tap(el.dash, () => act("dash")); tap(el.trade, () => act("trade"));
tap(el.gun, () => { if (!me) return; if (me.main) act("swap"); else act("reload"); });
// a tap throws towards the nearest enemy, a drag chooses where
let nd: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
tap(el.nade, (e) => { nd = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; try { el.nade.setPointerCapture(e.pointerId); } catch { /* fine */ } });
el.nade.addEventListener("pointermove", (e) => { if (nd?.id === e.pointerId) { nd.dx = e.clientX - nd.x; nd.dy = e.clientY - nd.y; } });
el.nade.addEventListener("pointerup", (e) => { if (nd?.id !== e.pointerId) return; const d = Math.hypot(nd.dx, nd.dy); if (d > 22 && me && game && !page) game.lob(me, Math.atan2(nd.dx, nd.dy), Math.min(1, d / 90)); else act("nade"); nd = null; });

function target(a: number, far: number, cone = Math.PI): Fighter | null { let best: Fighter | null = null, bs = 1e9; if (!game || !me) return null; for (const f of game.all) { if (f === me || !f.alive || f.prot > 0) continue; const dx = f.x - me.x, dz = f.z - me.z, d = Math.hypot(dx, dz); if (d > far) continue; let q = Math.atan2(dx, dz) - a; q = Math.abs(Math.atan2(Math.sin(q), Math.cos(q))); if (q > cone || !sees(me.x, me.z, f.x, f.z)) continue; const s = d * 0.05 + q * 3; if (s < bs) { bs = s; best = f; } } return best; }
const inp: Input = { mx: 0, mz: 0, aim: null, fire: false };
function steer(): Input {
  input.poll(ground, me!); const p = input.pad; inp.mx = p.mx; inp.mz = p.mz; inp.aim = p.aim; inp.fire = p.fire; if (page || !me) { inp.mx = inp.mz = 0; inp.aim = null; inp.fire = false; return inp; }
  if (save.assist && inp.aim !== null && !p.mouse) { const w = WEAPONS[me.gun], q = target(inp.aim, w.range, 0.3); if (q) { const d = Math.hypot(q.x - me.x, q.z - me.z), l = d / w.speed * 0.8, want = Math.atan2(q.x + q.vx * l - me.x, q.z + q.vz * l - me.z); let k = want - inp.aim; k = Math.atan2(Math.sin(k), Math.cos(k)); inp.aim += k * 0.78; } }
  return inp;
}
function ground(x: number, y: number): { x: number; z: number } { const c = view.cam, v = c.position.clone().set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2, 0.5).unproject(c).sub(c.position), k = (1.2 - c.position.y) / v.y; return { x: c.position.x + v.x * k, z: c.position.z + v.z * k }; }

// ---------- frame ----------
const tags = new Map<string, HTMLElement>(); let scoreKey = "", last = performance.now(), fpsT = 0, fpsN = 0, slow = 0, gunIcon = "", heartT = 0;
const lead = { x: 0, z: 0 };
function tag(id: string, cls: string): HTMLElement { let e = tags.get(id); if (!e) { e = document.createElement("span"); e.className = cls; el.tags.append(e); tags.set(id, e); } return e; }
function hud(dt: number): void {
  const g = game!, f = me!, key = g.all.map((q) => q.kills).join() + friend + lang;
  if (key !== scoreKey) { scoreKey = key; el.score.replaceChildren(...[...g.all].sort((a, b) => b.kills - a.kills).slice(0, 5).map((q) => { const li = document.createElement("li"), b = document.createElement("b"), s = document.createElement("span"); li.style.setProperty("--c", TEAM_CSS[q.id % TEAM_CSS.length]); b.textContent = String(q.kills); s.textContent = nameOf(q); li.append(b, s); return li; })); }
  const s = Math.max(0, Math.ceil(g.left)); text(el.clock, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
  const hp = Math.max(0, f.hp) / 100; (el.hp.firstElementChild as HTMLElement).style.transform = `scaleX(${hp})`; text(el.hp.lastElementChild!, String(Math.ceil(Math.max(0, f.hp)))); el.hp.classList.toggle("lowhp", hp < 0.35); el.ar.style.transform = `scaleX(${f.ar / 50})`;
  if (gunIcon !== f.gun) { gunIcon = f.gun; const im = el.gun.querySelector("img")!; im.src = icon[f.gun]!; im.alt = t(`w_${f.gun}` as Key); }
  text(el.mag, String(f.mag)); text(el.rest, f.gun === "pistol" ? "∞" : String(f.mainRest)); (el.gun.lastElementChild as HTMLElement).style.transform = `scaleX(${f.reload > 0 ? 1 - f.reload / WEAPONS[f.gun].reload : 0})`;
  text(el.nade.querySelector("b")!, String(f.nades)); el.nade.classList.toggle("off", !f.nades); (el.dash.lastElementChild as HTMLElement).style.transform = `scaleY(${Math.max(0, f.dashCool / DASH.cool)})`;
  const o = g.offer(f); el.trade.hidden = !o; if (o) { const n = `${t("take")}: ${t(`w_${o.kind}` as Key)}`; text(el.trade.querySelector("span")!, n); const im = el.trade.querySelector("img")!; if (im.dataset.k !== o.kind) { im.dataset.k = o.kind; im.src = icon[o.kind]!; } }
  el.dead.hidden = f.alive || g.over; if (!f.alive) text(el.dead.querySelector("b")!, String(Math.max(1, Math.ceil(f.dead))));
  el.hud.classList.toggle("mouse", !!input.pad.mouse && !input.touched); hurtK *= Math.exp(-dt * 2.6); const weak = f.alive && hp < 0.3 ? 0.45 + 0.2 * Math.sin(g.time * 7) : 0; el.hurt.style.opacity = (f.alive ? Math.min(1, Math.max(hurtK, weak)) : 0.35).toFixed(2); if (weak && (heartT -= dt) < 0) { heartT = 0.9; snd.play("heart", 0.6); }
  const used = new Set<string>();
  for (const q of g.all) {
    if (q === f || !q.alive) continue; const p = view.project(q.x, 2.5, q.z), inside = p.x > 14 && p.x < innerWidth - 14 && p.y > 60 && p.y < innerHeight - 20;
    if (inside && view.visible(q.id)) { const e = tag("n" + q.id, ""); used.add("n" + q.id); text(e, nameOf(q)); e.style.color = TEAM_CSS[q.id % TEAM_CSS.length]; e.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(-50%,-100%)`; }
    // someone who shoots out of sight gives away the direction
    else if (!inside && f.alive && g.time - q.fired < 1.2) { const dx = q.x - f.x, dz = q.z - f.z, a = Math.atan2(dx, dz), cx = innerWidth / 2, cy = innerHeight * 0.46, k = Math.min((cx - 26) / (Math.abs(Math.sin(a)) + 1e-6), (innerHeight * 0.33) / (Math.abs(Math.cos(a)) + 1e-6)), e = tag("p" + q.id, "ping"); used.add("p" + q.id); e.style.setProperty("--c", TEAM_CSS[q.id % TEAM_CSS.length]); e.style.transform = `translate(${cx + Math.sin(a) * k}px,${cy + Math.cos(a) * k}px) rotate(${Math.PI - a}rad)`; }
  }
  for (const [k, e] of tags) if (!used.has(k)) { e.remove(); tags.delete(k); }
  for (let i = dmg.length; i--;) { const d = dmg[i]; d.t += dt; const p = view.project(d.x, 2.3 + d.t * 0.9, d.z); d.e.style.transform = `translate(${p.x + 16}px,${p.y}px)`; if (d.t > 0.5) d.e.style.opacity = "0"; if (d.t > 1) { d.e.remove(); dmg.splice(i, 1); } }
}
function frame(now: number): void {
  requestAnimationFrame(frame); const real = (now - last) / 1000, dt = Math.min(0.05, Math.max(0.001, real)); last = now; const g = game;
  if (count > 0 && link?.host) { const c = Math.ceil(count); count -= Math.min(0.2, real); if (!link.online) { count = 0; status(); } else if (count <= 0.4) { count = 0; hostStart(); } else if (Math.ceil(count) !== c) { snd.play("beep", 0.6); status(); } }
  const f = game && me; if (g && f && !paused) {
    lost = mode === "net" && !link?.online; $("#lost").hidden = !lost || g.over;
    if (mode === "net") g.glide(performance.now() / 1000 - Math.min(0.3, jitter * 1.5 + 0.035));
    if (!lost || g.over) g.step(dt, steer());
    if (mode === "net") link?.flush(() => g.pack(), g.left);
    snd.ear.x = f.x; snd.ear.z = f.z; const p = input.pad, a = f.a, k = p.aim !== null && !page ? (f.gun === "sniper" ? 4.4 : 2.6) : 0.9, q = 1 - Math.exp(-dt * 5); lead.x += (Math.sin(a) * k - lead.x) * q; lead.z += (Math.cos(a) * k + (innerWidth < innerHeight ? 1.1 : 0.4) - lead.z) * q;
    if (overAt > 0 && (overAt -= dt) <= 0) finish();
  } else if (link && !g) link.flush(null, 0);
  view.draw(paused ? 0 : dt, g, page === "over" ? null : g && killer?.alive && me && !me.alive && me.dead < 2.2 ? killer : me, lead);
  if (g && page !== "over") hud(dt); else { el.hurt.style.opacity = "0"; }
  // keeps the picture smooth: first fewer pixels, then a lighter level
  if (!document.hidden && real < 0.5) { fpsT += real; fpsN++; if (fpsT > 1) { const fps = fpsN / fpsT; if (save.fps) text(el.fps, `${Math.round(fps)} FPS, ${view.level} ${Math.round(view.scale * 100)}%${link?.online ? `, ${Math.round(link.rtt * 1000)} ms ${link.way}` : ""}`); fpsT = fpsN = 0; if (save.gfx === "auto" && now > calm) { slow = fps < 51 ? slow + 1 : Math.max(0, slow - 0.5); if (slow >= 3) { slow = 0; if (view.scale > 0.72) { view.scale *= 0.86; view.resize(); } else if (view.level !== "low") { view.scale = 1; view.setLevel(view.level === "high" ? "medium" : "low"); } } } } }
}
let calm = 0;

async function boot(): Promise<void> {
  const box = $("#load"), bar = box.querySelector("u")!, p = box.querySelector("p")!; p.textContent = t("loading");
  try {
    void snd.fetchSound().catch(() => {}); await document.fonts.load("700 20px Oswald").catch(() => {});
    kit = await loadKit((k) => bar.style.transform = `scaleX(${k})`);
  } catch (e) { console.error(e); p.textContent = t("failed"); const b = document.createElement("button"); b.className = "go"; b.textContent = t("retry"); b.onclick = () => location.reload(); box.append(b); return; }
  view = new View($<HTMLCanvasElement>("#view"), kit, save.gfx === "auto" ? "medium" : save.gfx); view.onStep = (x, z, w, own) => snd.play(w ? "wet" : "dry", own ? 0.17 : 0.4, 1, own ? undefined : { x, z }, 11); view.onShell = (x, z) => { if (Math.random() < 0.5) snd.play("shell", 0.4, 1, { x, z }, 7); };
  for (const w of WEAPON_IDS) icon[w] = silhouette(kit.part[w]); icon.grenade = silhouette(kit.part.grenade, 26, 30); words(); el.fps.hidden = !save.fps; snd.music("menu");
  view.canvasLost(() => location.reload()); calm = performance.now() + 4000; last = performance.now(); requestAnimationFrame(frame);
  const code = cleanCode(new URLSearchParams(location.search).get("r") ?? app?.initDataUnsafe?.start_param ?? ""); if (code.length === 5) enterRoom(code); else show("menu");
  box.classList.add("done"); setTimeout(() => box.remove(), 600);
  if (import.meta.env.DEV) Object.assign(window, { dev: { get g() { return game; }, get me() { return me; }, get link() { return link; }, view, input, save, solo } });
}
void boot();
