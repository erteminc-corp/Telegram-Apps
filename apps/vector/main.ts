import "./style.css";
import { initApp, haptic, storage, tg } from "../../shared/telegram";
import { ALL_LESSONS, CHEATS, MODULES, type Exercise, type Lesson } from "./content";
import { esc, kbd, keyParts, type Platform } from "./keys";
import { renderExercise } from "./sims";
import { sfx, setSound, unlock } from "./sound";

// ---------- Progress ----------

interface Progress {
  v: 1;
  stars: Record<string, number>;      // lesson id -> best stars 1..3
  practice: Record<string, number[]>; // lesson id -> checked step indexes
  practiceDone: Record<string, true>;
  xp: number;
  streak: number;
  lastDay: string;
  bestDrill: number;
  platform: Platform;
  sound: boolean;
}

const KEY = "vector_progress_v1";
const app = document.getElementById("app")!;

function defaultPlatform(): Platform {
  const p = tg()?.platform ?? "";
  if (p === "tdesktop" || p === "android" || /Win/.test(navigator.userAgent)) return "win";
  return "mac";
}

let P: Progress = {
  v: 1, stars: {}, practice: {}, practiceDone: {}, xp: 0, streak: 0, lastDay: "",
  bestDrill: 0, platform: defaultPlatform(), sound: true,
};

async function load() {
  try {
    const raw = await storage.get(KEY);
    if (raw) P = { ...P, ...JSON.parse(raw) };
  } catch { /* first run */ }
  setSound(P.sound);
}
function save() { void storage.set(KEY, JSON.stringify(P)).catch(() => {}); }

function today(d = new Date()) { return d.toISOString().slice(0, 10); }
function markActiveDay() {
  const t = today();
  if (P.lastDay === t) return;
  const y = new Date(); y.setDate(y.getDate() - 1);
  P.streak = P.lastDay === today(y) ? P.streak + 1 : 1;
  P.lastDay = t;
}
function liveStreak() {
  const y = new Date(); y.setDate(y.getDate() - 1);
  return P.lastDay === today() || P.lastDay === today(y) ? P.streak : 0;
}

const RANKS = ["Новачок", "Учень", "Кресляр", "Ілюстратор", "Дизайнер", "Майстер Пера", "Векторний гуру"];
function level() {
  const lv = Math.floor(P.xp / 120) + 1;
  return { lv, rank: RANKS[Math.min(lv - 1, RANKS.length - 1)], pct: (P.xp % 120) / 120 * 100 };
}

function unlocked(i: number) { return i === 0 || !!P.stars[ALL_LESSONS[i - 1].id]; }
function nextLessonIndex() {
  const i = ALL_LESSONS.findIndex((l) => !P.stars[l.id]);
  return i === -1 ? ALL_LESSONS.length - 1 : i;
}

// ---------- Helpers ----------

function stars(n: number, size = "") {
  return `<span class="stars ${size}">${[1, 2, 3].map((i) => `<i class="${i <= n ? "on" : ""}">★</i>`).join("")}</span>`;
}
function plat() { return P.platform; }

/** Turns "Mod+G"-style shortcuts inside a lesson text into keycaps. */
function cardKeys(keys: [string, string][]) {
  return `<div class="card-keys">${keys.map(([k, d]) => `<div class="krow">${kbd(k, plat())}<span>${esc(d)}</span></div>`).join("")}</div>`;
}

function scrollTop() { window.scrollTo({ top: 0 }); }

// ---------- Home ----------

type Tab = "course" | "drill" | "cheats";
let tab: Tab = "course";

function header() {
  const { lv, rank, pct } = level();
  return `<header class="top">
    <div class="brand"><svg viewBox="0 0 32 32" class="logo-mark"><path d="M5 26C9 8 23 8 27 26" fill="none" stroke="url(#lg)" stroke-width="3" stroke-linecap="round"/><path d="M5 26L16 6L27 26" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="1.2" stroke-dasharray="2 2"/><rect x="2.5" y="23.5" width="5" height="5" fill="#000" stroke="#ffb347" stroke-width="1.5"/><rect x="24.5" y="23.5" width="5" height="5" fill="#000" stroke="#ffb347" stroke-width="1.5"/><circle cx="16" cy="6" r="2.6" fill="#ff5e62"/><defs><linearGradient id="lg" x1="0" x2="1"><stop stop-color="#ffb347"/><stop offset="1" stop-color="#ff5e62"/></linearGradient></defs></svg>
      <div><div class="brand-name">Вектор</div><div class="brand-sub">школа Illustrator</div></div></div>
    <div class="stats">
      <span class="stat" title="Днів поспіль">🔥 ${liveStreak()}</span>
      <span class="stat lvl"><b>${lv}</b> ${rank}<i style="width:${pct}%"></i></span>
    </div>
  </header>`;
}

function tabs() {
  const t = (id: Tab, icon: string, label: string) =>
    `<button class="tab${tab === id ? " on" : ""}" data-tab="${id}"><span>${icon}</span>${label}</button>`;
  return `<nav class="tabs">${t("course", "◆", "Курс")}${t("drill", "⌘", "Тренажер")}${t("cheats", "☰", "Шпаргалка")}</nav>`;
}

function home() {
  let body = "";
  if (tab === "course") body = courseView();
  if (tab === "drill") body = drillHome();
  if (tab === "cheats") body = cheatsView("");
  app.innerHTML = `${header()}<main class="home">${body}</main>${tabs()}`;
  app.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((b) => {
    b.onclick = () => { tab = b.dataset.tab as Tab; sfx.tap(); haptic.select(); home(); scrollTop(); };
  });
  bindHome();
}

function courseView() {
  const done = ALL_LESSONS.filter((l) => P.stars[l.id]).length;
  const ni = nextLessonIndex();
  const next = ALL_LESSONS[ni];
  const allDone = done === ALL_LESSONS.length;
  let idx = 0;
  const modules = MODULES.map((m, mi) => {
    const rows = m.lessons.map((l) => {
      const i = idx++;
      const open = unlocked(i);
      const s = P.stars[l.id] ?? 0;
      const pr = P.practiceDone[l.id];
      return `<button class="lesson${open ? "" : " locked"}${i === ni && !allDone ? " current" : ""}" data-lesson="${i}" ${open ? "" : "disabled"}>
        <span class="badge">${open ? l.emoji : "🔒"}</span>
        <span class="lmain"><b>${l.title}</b><small>${s ? stars(s) : open ? "Почати" : "Пройди попередній урок"}${pr ? ` <em class="ptag">практика ✓</em>` : ""}</small></span>
        <span class="chev">›</span>
      </button>`;
    }).join("");
    return `<section class="module"><h3><span>Модуль ${mi + 1}</span>${m.title}</h3>${rows}</section>`;
  }).join("");
  return `
    <section class="hero">
      <div class="hero-top"><span class="eyebrow">${allDone ? "Курс пройдено" : `Урок ${ni + 1} / ${ALL_LESSONS.length}`}</span><span class="pct">${Math.round(done / ALL_LESSONS.length * 100)}%</span></div>
      <h2>${allDone ? "Ти пройшов увесь курс 🎉" : next.title}</h2>
      <p>${allDone ? "Повторюй уроки на 3 зірки і тренуй клавіші." : next.goal}</p>
      <div class="bar"><i style="width:${done / ALL_LESSONS.length * 100}%"></i></div>
      <button class="cta" data-lesson="${ni}">${done === 0 ? "Почати навчання" : allDone ? "Повторити" : "Продовжити"}</button>
    </section>
    ${modules}
    <p class="foot">Порада: тримай Illustrator відкритим поруч і виконуй «Практику» після кожного уроку. Так вивчене запам'ятовується.</p>`;
}

function bindHome() {
  app.querySelectorAll<HTMLButtonElement>("[data-lesson]").forEach((b) => {
    b.onclick = () => { unlock(); sfx.tap(); haptic.impact("light"); startLesson(ALL_LESSONS[Number(b.dataset.lesson)]); };
  });
  const startDrill = app.querySelector<HTMLButtonElement>("[data-drill]");
  if (startDrill) startDrill.onclick = () => { unlock(); sfx.tap(); drill(); };
  const search = app.querySelector<HTMLInputElement>(".search");
  if (search) {
    search.oninput = () => {
      app.querySelector(".cheat-list")!.innerHTML = cheatsList(search.value);
    };
  }
  app.querySelectorAll<HTMLButtonElement>("[data-plat]").forEach((b) => {
    b.onclick = () => { P.platform = b.dataset.plat as Platform; save(); sfx.tap(); home(); };
  });
  const snd = app.querySelector<HTMLButtonElement>("[data-sound]");
  if (snd) snd.onclick = () => { P.sound = !P.sound; setSound(P.sound); save(); unlock(); sfx.tap(); home(); };
}

// ---------- Cheat sheet ----------

function platToggle() {
  return `<div class="seg">
    <button data-plat="mac" class="${plat() === "mac" ? "on" : ""}">Mac ⌘</button>
    <button data-plat="win" class="${plat() === "win" ? "on" : ""}">Windows</button>
  </div>`;
}

function cheatsList(q: string) {
  const s = q.trim().toLowerCase();
  const html = CHEATS.map((g) => {
    const items = g.items.filter(([k, d]) => !s || d.toLowerCase().includes(s) || keyParts(k, plat()).join("").toLowerCase().includes(s));
    if (!items.length) return "";
    return `<section class="cgroup"><h4>${g.group}</h4>${items.map(([k, d]) =>
      `<div class="crow"><span>${esc(d)}</span>${kbd(k, plat())}</div>`).join("")}</section>`;
  }).join("");
  return html || `<p class="empty">Нічого не знайдено</p>`;
}

function cheatsView(q: string) {
  return `<div class="cheats">
    <div class="cheat-head">${platToggle()}<button class="sound-btn" data-sound>${P.sound ? "🔊" : "🔇"}</button></div>
    <input class="search" type="search" placeholder="Пошук: група, маска, Pen…" value="${esc(q)}" />
    <div class="cheat-list">${cheatsList(q)}</div>
  </div>`;
}

// ---------- Shortcut drill ----------

function drillHome() {
  return `<section class="hero drill-hero">
      <span class="eyebrow">Тренажер гарячих клавіш</span>
      <h2>10 питань на швидкість</h2>
      <p>Професіонали в Illustrator майже не користуються меню. Тренуй клавіші щодня по хвилині.</p>
      <div class="drill-best">Рекорд: <b>${P.bestDrill}/10</b></div>
      <button class="cta" data-drill>Почати тренування</button>
    </section>
    <div class="cheat-head">${platToggle()}<button class="sound-btn" data-sound>${P.sound ? "🔊" : "🔇"}</button></div>
    <p class="foot">Клавіші показано для ${plat() === "mac" ? "Mac. На Windows замість ⌘ натискай Ctrl, замість ⌥ натискай Alt" : "Windows. На Mac замість Ctrl натискай ⌘, замість Alt натискай ⌥ Option"}.</p>`;
}

function shuffle<T>(a: T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

function makeDrill(): Exercise[] {
  const pool = CHEATS.flatMap((g) => g.items);
  return shuffle(pool).slice(0, 10).map(([k, d], n) => {
    const others = shuffle(pool.filter(([k2, d2]) => k2 !== k && d2 !== d)).slice(0, 3);
    if (n % 2 === 0) {
      const opts = shuffle([k, ...others.map((o) => o[0])]);
      return { t: "keys", q: `${d[0].toUpperCase()}${d.slice(1)}:`, opts, a: opts.indexOf(k), why: "" } as Exercise;
    }
    const opts = shuffle([d, ...others.map((o) => o[1])]);
    return { t: "quiz", q: `Що робить ${kbd(k, plat())}?`, opts, a: opts.indexOf(d), why: "" } as Exercise;
  });
}

function drill() {
  runExercises({
    title: "Тренажер клавіш",
    list: makeDrill(),
    repeatWrong: false,
    onFinish: (mistakes, total) => {
      const score = total - mistakes;
      const best = score > P.bestDrill;
      if (best) P.bestDrill = score;
      P.xp += score;
      markActiveDay();
      save();
      sfx.done();
      haptic.notify("success");
      app.innerHTML = `<main class="result">
        <div class="big">${score}/${total}</div>
        <h2>${best ? "Новий рекорд!" : score >= 8 ? "Чудово!" : "Тренуйся ще"}</h2>
        <p class="muted">+${score} XP</p>
        <button class="cta" data-again>Ще раз</button>
        <button class="ghost-btn" data-home>На головну</button>
      </main>`;
      app.querySelector<HTMLButtonElement>("[data-again]")!.onclick = drill;
      app.querySelector<HTMLButtonElement>("[data-home]")!.onclick = () => { tab = "drill"; home(); };
    },
  });
}

// ---------- Lesson: theory cards ----------

function startLesson(lesson: Lesson) {
  let i = 0;
  const show = () => {
    const c = lesson.cards[i];
    const last = i === lesson.cards.length - 1;
    app.innerHTML = `
      <div class="lbar"><button class="x" data-home aria-label="Закрити">✕</button>
        <div class="dots">${lesson.cards.map((_, j) => `<i class="${j <= i ? "on" : ""}"></i>`).join("")}</div>
        <span class="lbl">Теорія</span></div>
      <main class="card-view">
        <div class="card-eyebrow">${lesson.emoji} ${lesson.title}</div>
        <article class="tcard">
          <h2>${c.title}</h2>
          <p>${c.text}</p>
          ${c.keys ? cardKeys(c.keys) : ""}
        </article>
      </main>
      <footer class="actions">
        ${i > 0 ? `<button class="ghost-btn" data-prev>Назад</button>` : ""}
        <button class="cta" data-next>${last ? "До завдань →" : "Далі"}</button>
      </footer>`;
    app.querySelector<HTMLButtonElement>("[data-home]")!.onclick = () => home();
    app.querySelector<HTMLButtonElement>("[data-prev]")?.addEventListener("click", () => { i--; sfx.tap(); show(); });
    app.querySelector<HTMLButtonElement>("[data-next]")!.onclick = () => {
      sfx.tap(); haptic.impact("light");
      if (last) lessonExercises(lesson); else { i++; show(); }
    };
    scrollTop();
  };
  show();
}

// ---------- Exercises runner ----------

interface RunOpts {
  title: string;
  list: Exercise[];
  repeatWrong: boolean;
  onFinish: (mistakes: number, total: number) => void;
}

function runExercises(o: RunOpts) {
  const queue = [...o.list];
  const total = o.list.length;
  const retried = new Set<Exercise>();
  let solved = 0;
  let mistakes = 0;

  const next = () => {
    const ex = queue.shift();
    if (!ex) { o.onFinish(mistakes, total); return; }
    const kindLabel: Record<Exercise["t"], string> = {
      quiz: "Питання", keys: "Гаряча клавіша", tool: "Знайди інструмент", pen: "Інструмент Перо",
      curve: "Напрямні кривої", pathfinder: "Pathfinder", fill: "Заливка й обведення", arrange: "Порядок об'єктів", align: "Вирівнювання",
    };
    app.innerHTML = `
      <div class="lbar"><button class="x" data-home aria-label="Закрити">✕</button>
        <div class="progress"><i style="width:${solved / total * 100}%"></i></div>
        <span class="lbl">${solved}/${total}</span></div>
      <main class="ex-view">
        <div class="ex-kind">${kindLabel[ex.t]}${retried.has(ex) ? " · повтор" : ""}</div>
        <h2 class="ex-q">${ex.q}</h2>
        <div class="ex-body"></div>
      </main>
      <div class="sheet"></div>`;
    app.querySelector<HTMLButtonElement>("[data-home]")!.onclick = () => home();
    scrollTop();
    const sheet = app.querySelector<HTMLElement>(".sheet")!;
    renderExercise(app.querySelector<HTMLElement>(".ex-body")!, ex, (ok, retry, note) => {
      if (!ok) mistakes++;
      const requeue = retry && o.repeatWrong && !retried.has(ex);
      if (requeue) { retried.add(ex); queue.push(ex); } else solved++;
      if (ok) { sfx.good(); haptic.notify("success"); } else { sfx.bad(); haptic.notify("error"); }
      const finishedWithSlips = !ok && !retry;
      const title = ok ? pick(["Правильно!", "Так тримати!", "Точно!", "Чудово!"]) : finishedWithSlips ? "Готово, але з помилками" : "Не зовсім";
      sheet.className = `sheet show ${ok ? "good" : finishedWithSlips ? "meh" : "bad"}`;
      sheet.innerHTML = `
        <div class="sheet-title">${ok ? "✓" : finishedWithSlips ? "◐" : "✕"} ${title}</div>
        ${note ? `<p class="sheet-note">${note}</p>` : ""}
        ${ex.why ? `<p>${ex.why}</p>` : ""}
        ${requeue ? `<p class="sheet-small">Це завдання повториться в кінці уроку.</p>` : ""}
        <button class="cta" data-cont>Далі</button>`;
      sheet.querySelector<HTMLButtonElement>("[data-cont]")!.onclick = () => { sfx.tap(); next(); };
      setTimeout(() => sheet.scrollIntoView({ behavior: "smooth", block: "end" }), 60);
    }, plat());
  };
  next();
}

function pick<T>(a: T[]): T { return a[Math.floor(Math.random() * a.length)]; }

function lessonExercises(lesson: Lesson) {
  runExercises({
    title: lesson.title,
    list: lesson.ex,
    repeatWrong: true,
    onFinish: (mistakes, total) => lessonResult(lesson, mistakes, total),
  });
}

// ---------- Lesson result & practice ----------

function lessonResult(lesson: Lesson, mistakes: number, total: number) {
  const s = mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1;
  const prev = P.stars[lesson.id] ?? 0;
  const first = !prev;
  const gain = (first ? 30 : 5) + Math.max(0, s - prev) * 10;
  P.stars[lesson.id] = Math.max(prev, s);
  P.xp += gain;
  markActiveDay();
  save();
  sfx.done();
  haptic.notify("success");
  app.innerHTML = `<main class="result">
    <div class="burst">${lesson.emoji}</div>
    ${stars(s, "big")}
    <h2>${s === 3 ? "Бездоганно!" : s === 2 ? "Добра робота!" : "Урок пройдено"}</h2>
    <p class="muted">${total} завдань · помилок: ${mistakes} · <b class="xp">+${gain} XP</b></p>
    <div class="practice-teaser">
      <div class="pt-label">🖥 Тепер у справжньому Illustrator</div>
      <b>${lesson.practice.title}</b>
      <p>${lesson.practice.steps.length} кроків · +20 XP</p>
    </div>
    <button class="cta" data-practice>Відкрити практику</button>
    <button class="ghost-btn" data-home>Пізніше</button>
  </main>`;
  app.querySelector<HTMLButtonElement>("[data-practice]")!.onclick = () => practice(lesson);
  app.querySelector<HTMLButtonElement>("[data-home]")!.onclick = () => { tab = "course"; home(); };
  scrollTop();
}

function practice(lesson: Lesson) {
  const checked = new Set(P.practice[lesson.id] ?? []);
  const draw = () => {
    const all = checked.size === lesson.practice.steps.length;
    app.innerHTML = `
      <div class="lbar"><button class="x" data-home aria-label="Закрити">✕</button><span class="lbl">Практика</span></div>
      <main class="practice">
        <div class="card-eyebrow">${lesson.emoji} ${lesson.title}</div>
        <h2>${lesson.practice.title}</h2>
        <p class="muted">Виконай у Illustrator на комп'ютері або iPad і відмічай кроки.</p>
        <ol class="steps">${lesson.practice.steps.map((st, i) =>
          `<li><button class="step${checked.has(i) ? " on" : ""}" data-step="${i}"><span class="cb">${checked.has(i) ? "✓" : i + 1}</span><span>${esc(st)}</span></button></li>`).join("")}</ol>
        ${lesson.practice.tip ? `<div class="tip">💡 ${esc(lesson.practice.tip)}</div>` : ""}
      </main>
      <footer class="actions"><button class="cta" data-finish ${all || P.practiceDone[lesson.id] ? "" : "disabled"}>${P.practiceDone[lesson.id] ? "Повернутись до курсу" : all ? "Готово! +20 XP" : `Виконано ${checked.size} з ${lesson.practice.steps.length}`}</button></footer>`;
    app.querySelector<HTMLButtonElement>("[data-home]")!.onclick = () => home();
    app.querySelectorAll<HTMLButtonElement>("[data-step]").forEach((b) => {
      b.onclick = () => {
        const i = Number(b.dataset.step);
        if (checked.has(i)) checked.delete(i); else checked.add(i);
        P.practice[lesson.id] = [...checked];
        save();
        sfx.point(); haptic.select();
        draw();
      };
    });
    app.querySelector<HTMLButtonElement>("[data-finish]")!.onclick = () => {
      if (!P.practiceDone[lesson.id]) {
        P.practiceDone[lesson.id] = true;
        P.xp += 20;
        markActiveDay();
        save();
        sfx.done(); haptic.notify("success");
      }
      tab = "course";
      home();
    };
  };
  draw();
  scrollTop();
}

// ---------- Boot ----------

initApp();
document.addEventListener("pointerdown", unlock, { once: true });
void load().then(home);
