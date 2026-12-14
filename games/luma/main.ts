import '../../shared/base.css';
import './style.css';
import { initApp, tg as baseTg, insideTelegram, haptic, storage } from '../../shared/telegram';
import { generateLevel, starsFor, makeRng, shuffle, THEMES, COLORS, type Level, type Modifier } from './levels';
import { shapeSvg } from './shapes';
import { sfx, unlock, setEnabled } from './sound';

const SAVE_KEY = 'luma_progress_v1';

// SDK features this game uses beyond the shared typings.
interface Extras {
  BackButton: { show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void };
  viewportStableHeight: number;
  setHeaderColor(c: string): void;
  setBackgroundColor(c: string): void;
  setBottomBarColor(c: string): void;
  disableVerticalSwipes(): void;
  isVersionAtLeast(v: string): boolean;
}
const tg = () => (insideTelegram() ? (baseTg() as unknown as Extras) : undefined);

interface Progress { unlocked: number; stars: Record<number, number>; sound: boolean }
let progress: Progress = { unlocked: 1, stars: {}, sound: true };

const app = document.getElementById('app')!;
const root = document.documentElement;

const MOD_LABEL: Record<Modifier, string> = {
  peek: '👀 Підглядання',
  timer: '⏱ На час',
  shuffle: '🔀 Перемішування',
  twins: '🎭 Схожі пари',
  spin: '🔄 Оберти',
};

const MOD_HINT: Record<Modifier, string> = {
  peek: 'На старті всі картки відкриються на мить',
  timer: 'Встигни знайти всі пари до кінця часу',
  shuffle: 'Кожні 3 помилки закриті картки міняються місцями',
  twins: 'Пари схожі між собою: дивись уважно на колір',
  spin: 'Символи повернуті по-різному',
};

// ---------- helpers ----------
const h = (html: string) => {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function setTheme(i: number) {
  root.style.setProperty('--theme-a', THEMES[i].a);
  root.style.setProperty('--theme-b', THEMES[i].b);
}

function save() {
  // CloudStorage can fail offline; the game keeps going either way.
  localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
  storage.set(SAVE_KEY, JSON.stringify(progress)).catch(() => {});
}

function burst(x: number, y: number, colors: string[], count = 14, spread = 70) {
  for (let i = 0; i < count; i++) {
    const s = document.createElement('div');
    s.className = 'spark';
    s.style.left = `${x - 4}px`;
    s.style.top = `${y - 4}px`;
    s.style.background = colors[i % colors.length];
    document.body.appendChild(s);
    const a = (Math.PI * 2 * i) / count + Math.random() * 0.5;
    const d = spread * (0.5 + Math.random() * 0.7);
    s.animate(
      [
        { transform: 'translate(0,0) scale(1)', opacity: 1 },
        { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d + 20}px) scale(0.2)`, opacity: 0 },
      ],
      { duration: 600 + Math.random() * 300, easing: 'cubic-bezier(.2,.8,.3,1)' },
    ).onfinish = () => s.remove();
  }
}

function confetti() {
  const w = window.innerWidth;
  const colors = COLORS.slice(0, 9);
  for (let i = 0; i < 70; i++) {
    const s = document.createElement('div');
    s.className = 'spark';
    s.style.left = `${Math.random() * w}px`;
    s.style.top = `-10px`;
    s.style.borderRadius = i % 3 ? '2px' : '50%';
    s.style.width = `${6 + Math.random() * 6}px`;
    s.style.height = `${8 + Math.random() * 8}px`;
    s.style.background = colors[i % colors.length];
    document.body.appendChild(s);
    s.animate(
      [
        { transform: 'translateY(0) rotate(0)', opacity: 1 },
        { transform: `translate(${(Math.random() - 0.5) * 120}px, ${window.innerHeight + 40}px) rotate(${Math.random() * 720}deg)`, opacity: 0.9 },
      ],
      { duration: 1800 + Math.random() * 1400, delay: Math.random() * 400, easing: 'cubic-bezier(.3,.6,.5,1)' },
    ).onfinish = () => s.remove();
  }
}

// Telegram's back button in the header, with an in-page fallback.
let backHandler: (() => void) | null = null;
function setBack(fn: (() => void) | null) {
  const bb = tg()?.isVersionAtLeast('6.1') ? tg()!.BackButton : undefined;
  if (bb) {
    if (backHandler) bb.offClick(backHandler);
    if (fn) { bb.onClick(fn); bb.show(); } else bb.hide();
  }
  backHandler = fn;
}

// ---------- home ----------
const BATCH = 40;
let homeObserver: IntersectionObserver | null = null;

function levelTile(n: number) {
  const th = THEMES[generateLevel(n).theme];
  const locked = n > progress.unlocked;
  const st = progress.stars[n] || 0;
  const stars = locked ? '' : '★'.repeat(st) + `<span class="off">${'★'.repeat(3 - st)}</span>`;
  const b = h(`<button class="lvl ${locked ? 'locked' : ''} ${n === progress.unlocked ? 'next' : ''}">
    <span class="num">${locked ? '🔒' : n}</span><span class="st">${stars}</span></button>`);
  b.style.setProperty('--a', th.a);
  b.style.setProperty('--b', th.b);
  if (!locked) b.addEventListener('click', () => { unlock(); sfx.tap(); haptic.select(); startLevel(n); });
  return b;
}

function showHome() {
  stopGame();
  setBack(null);
  setTheme(0);
  const total = Object.values(progress.stars).reduce((a, b) => a + b, 0);

  app.innerHTML = '';
  const view = h(`
    <div>
      <div class="home-head">
        <div class="logo grad-text">Luma</div>
        <button class="icon-btn" id="snd" aria-label="Звук">${progress.sound ? '🔊' : '🔈'}</button>
      </div>
      <p class="sub">Відкривай картки та знаходь пари. Рівні нескінченні: кожен генерується заново.</p>
      <div class="summary">
        <div class="pill"><b>${progress.unlocked}</b><span>рівень</span></div>
        <div class="pill"><b>${total}</b><span>зірок ★</span></div>
        <div class="pill"><b>∞</b><span>рівнів</span></div>
      </div>
      <button class="btn continue" id="go">Грати<small>Рівень ${progress.unlocked}</small></button>
      <div class="section">Усі рівні</div>
      <div class="levels"></div>
      <div class="more"></div>
    </div>`);
  const grid = view.querySelector('.levels')!;
  let shown = 0;
  const addBatch = () => {
    const upto = Math.max(shown + BATCH, Math.ceil((progress.unlocked + 8) / 4) * 4);
    for (let n = shown + 1; n <= upto; n++) grid.appendChild(levelTile(n));
    shown = upto;
  };
  addBatch();
  // Endless list: more levels are generated whenever you scroll near the end.
  homeObserver?.disconnect();
  homeObserver = new IntersectionObserver((e) => { if (e[0].isIntersecting) addBatch(); }, { rootMargin: '600px' });
  homeObserver.observe(view.querySelector('.more')!);

  view.querySelector('#go')!.addEventListener('click', () => { unlock(); sfx.tap(); haptic.impact('light'); startLevel(progress.unlocked); });
  view.querySelector('#snd')!.addEventListener('click', (e) => {
    unlock();
    progress.sound = !progress.sound;
    setEnabled(progress.sound);
    (e.currentTarget as HTMLElement).textContent = progress.sound ? '🔊' : '🔈';
    sfx.tap();
    save();
  });
  app.appendChild(view);
  window.scrollTo(0, 0);
}

// ---------- game ----------
interface CardState { el: HTMLElement; key: number; done: boolean; up: boolean }

let timers: number[] = [];
let active = false;

function stopGame() {
  active = false;
  homeObserver?.disconnect();
  homeObserver = null;
  timers.forEach((t) => clearInterval(t));
  timers = [];
  document.querySelector('.modal')?.remove();
}

function sizeBoard(board: HTMLElement, lvl: Level) {
  const gap = lvl.cols >= 5 || lvl.rows >= 6 ? 6 : 8;
  board.style.setProperty('--gap', `${gap}px`);
  const top = board.getBoundingClientRect().top + window.scrollY;
  const vh = tg()?.viewportStableHeight || window.innerHeight;
  const availH = Math.max(260, vh - top - 18);
  const availW = app.clientWidth - 28;
  let cw = (availW - gap * (lvl.cols - 1)) / lvl.cols;
  const ch = (availH - gap * (lvl.rows - 1)) / lvl.rows;
  cw = Math.min(cw, (ch * 3) / 4, 110);
  board.style.gridTemplateColumns = `repeat(${lvl.cols}, ${cw}px)`;
  board.style.width = `${cw * lvl.cols + gap * (lvl.cols - 1)}px`;
}

function startLevel(n: number) {
  stopGame();
  active = true;
  const lvl = generateLevel(n);
  setTheme(lvl.theme);
  setBack(showHome);

  const has = (m: Modifier) => lvl.modifiers.includes(m);
  let moves = 0;
  let misses = 0;
  let combo = 0;
  let found = 0;
  let timeLeft = lvl.seconds;
  let busy = true;
  let open: CardState[] = [];

  app.innerHTML = '';
  const view = h(`
    <div>
      <div class="bar">
        <button class="icon-btn" id="back" aria-label="Назад">‹</button>
        <div class="title">Рівень ${n}<small>${THEMES[lvl.theme].name} · ${lvl.pairs} пар</small></div>
        ${has('timer') ? '<div class="stat" id="time"><small>час</small><span></span></div>' : ''}
        <div class="stat"><small>ходи</small><span id="moves">0</span></div>
      </div>
      ${has('timer') ? '<div class="timebar"><i></i></div>' : ''}
      <div class="progress">${'<i></i>'.repeat(lvl.pairs)}</div>
      <div class="chips">${lvl.modifiers.map((m) => `<span class="chip" title="${MOD_HINT[m]}">${MOD_LABEL[m]}</span>`).join('')}</div>
      <div class="board"></div>
    </div>`);
  app.appendChild(view);
  view.querySelector('#back')!.addEventListener('click', showHome);
  const board = view.querySelector('.board') as HTMLElement;
  const movesEl = view.querySelector('#moves')!;
  sizeBoard(board, lvl);

  // Deal: two cards per pair, shuffled with a fresh random order each play.
  const r = makeRng((Date.now() ^ (n * 2654435761)) >>> 0);
  const deck = shuffle(r, [...lvl.cards.keys(), ...lvl.cards.keys()]);
  const cards: CardState[] = [];
  const cells: HTMLElement[] = [];
  let k = 0;
  for (let i = 0; i < lvl.cols * lvl.rows; i++) {
    const cell = h('<div class="cell"></div>');
    board.appendChild(cell);
    if (lvl.holes.has(i) || k >= deck.length) continue;
    const key = deck[k++];
    const c = lvl.cards[key];
    const rot = has('spin') ? ` class="r${Math.floor(r() * 4)}"` : '';
    const el = h(`<button class="card" aria-label="Картка"><div class="side back"><span class="gem"></span></div><div class="side front">${shapeSvg(c.shape, COLORS[c.color]).replace('<svg', `<svg${rot}`)}</div></button>`);
    el.style.setProperty('--c', COLORS[c.color]);
    (el.querySelector('.gem') as HTMLElement).style.setProperty('--d', `${(i % 7) * 0.4}s`);
    cell.classList.add('in');
    cell.style.setProperty('--d', `${i * 0.03}s`);
    cell.appendChild(el);
    cells.push(cell);
    const st: CardState = { el, key, done: false, up: false };
    cards.push(st);
    el.addEventListener('click', () => onCard(st));
  }

  const flip = (s: CardState, up: boolean) => { s.up = up; s.el.classList.toggle('up', up); };

  async function intro() {
    await sleep(500 + cards.length * 30);
    if (!active) return;
    if (has('peek')) {
      cards.forEach((c) => flip(c, true));
      sfx.shuffle();
      await sleep(1100 + lvl.pairs * 120);
      if (!active) return;
      cards.forEach((c) => flip(c, false));
      await sleep(420);
    }
    busy = false;
    if (has('timer')) startTimer();
  }

  function startTimer() {
    const el = view.querySelector('#time span')!;
    const box = view.querySelector('#time')!;
    const bar = view.querySelector('.timebar i') as HTMLElement;
    const draw = () => {
      el.textContent = String(timeLeft);
      bar.style.transform = `scaleX(${timeLeft / lvl.seconds})`;
      box.classList.toggle('warn', timeLeft <= 5);
    };
    draw();
    timers.push(
      window.setInterval(() => {
        if (!active) return;
        timeLeft--;
        draw();
        if (timeLeft <= 5 && timeLeft > 0) sfx.tick();
        if (timeLeft <= 0) finish(false);
      }, 1000),
    );
  }

  async function onCard(s: CardState) {
    if (busy || !active || s.up || s.done) return;
    unlock();
    flip(s, true);
    sfx.flip();
    haptic.select();
    open.push(s);
    if (open.length < 2) return;

    busy = true;
    moves++;
    movesEl.textContent = String(moves);
    const [a, b] = open;
    open = [];
    await sleep(380);
    if (a.key === b.key) {
      a.done = b.done = true;
      a.el.classList.add('done');
      b.el.classList.add('done');
      combo++;
      found++;
      view.querySelectorAll('.progress i')[found - 1]?.classList.add('on');
      sfx.match(combo - 1);
      haptic.impact(combo > 1 ? 'medium' : 'light');
      const color = COLORS[lvl.cards[a.key].color];
      for (const c of [a, b]) {
        const rc = c.el.getBoundingClientRect();
        burst(rc.left + rc.width / 2, rc.top + rc.height / 2, [color, '#ffffff', THEMES[lvl.theme].b], 12, 50 + combo * 8);
      }
      if (combo >= 2) {
        const tag = h(`<div class="combo grad-text">Комбо ×${combo}</div>`);
        document.body.appendChild(tag);
        setTimeout(() => tag.remove(), 900);
      }
      busy = false;
      if (found === lvl.pairs) finish(true);
    } else {
      combo = 0;
      misses++;
      sfx.miss();
      haptic.notify('error');
      a.el.classList.add('bad');
      b.el.classList.add('bad');
      await sleep(520);
      a.el.classList.remove('bad');
      b.el.classList.remove('bad');
      flip(a, false);
      flip(b, false);
      await sleep(300);
      if (has('shuffle') && misses % 3 === 0 && active) await reshuffle();
      busy = false;
    }
  }

  // Swap the hidden cards between their cells, animated with FLIP.
  async function reshuffle() {
    const hidden = cards.filter((c) => !c.done);
    if (hidden.length < 3) return;
    const before = new Map(hidden.map((c) => [c, c.el.getBoundingClientRect()]));
    const slots = hidden.map((c) => c.el.parentElement!);
    const order = shuffle(Math.random, [...hidden]);
    order.forEach((c, i) => slots[i].appendChild(c.el));
    sfx.shuffle();
    haptic.impact('soft');
    for (const c of hidden) {
      const a = before.get(c)!;
      const b = c.el.getBoundingClientRect();
      c.el.animate(
        [{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'translate(0,0)' }],
        { duration: 520, easing: 'cubic-bezier(.3,.7,.2,1.1)' },
      );
    }
    await sleep(540);
  }

  async function finish(won: boolean) {
    if (!active) return;
    active = false;
    timers.forEach((t) => clearInterval(t));
    timers = [];
    await sleep(won ? 450 : 200);
    const stars = won ? starsFor(lvl.pairs, moves) : 0;
    if (won) {
      sfx.win();
      haptic.notify('success');
      confetti();
      progress.stars[n] = Math.max(progress.stars[n] || 0, stars);
      progress.unlocked = Math.max(progress.unlocked, n + 1);
      save();
    } else {
      sfx.lose();
      haptic.notify('warning');
    }
    const modal = h(`
      <div class="modal"><div class="sheet">
        <h2>${won ? (stars === 3 ? 'Бездоганно!' : 'Рівень пройдено!') : 'Час вийшов'}</h2>
        ${won ? `<div class="stars">${[1, 2, 3].map((i) => `<span class="${i <= stars ? 'on' : ''}" style="--d:${0.15 + i * 0.18}s">★</span>`).join('')}</div>` : ''}
        <p>${won ? `${moves} ходів · ${lvl.pairs} пар${stars < 3 ? ` · для ★★★ треба ≤ ${Math.ceil(lvl.pairs * 1.5)} ходів` : ''}` : `Знайдено ${found} з ${lvl.pairs} пар. Спробуй ще раз!`}</p>
        ${won ? '<button class="btn" id="next">Далі →</button>' : ''}
        <button class="btn ${won ? 'ghost' : ''}" id="again">Ще раз</button>
        <button class="btn ghost" id="menu">До рівнів</button>
      </div></div>`);
    document.body.appendChild(modal);
    const go = (fn: () => void) => () => { unlock(); sfx.tap(); modal.remove(); fn(); };
    modal.querySelector('#next')?.addEventListener('click', go(() => startLevel(n + 1)));
    modal.querySelector('#again')!.addEventListener('click', go(() => startLevel(n)));
    modal.querySelector('#menu')!.addEventListener('click', go(showHome));
  }

  intro();
}

// ---------- boot ----------
async function boot() {
  history.scrollRestoration = 'manual';
  initApp();
  const t = tg();
  try {
    // Pure black everywhere, including Telegram's header and bottom bar (OLED).
    if (t?.isVersionAtLeast('6.9')) { t.setHeaderColor('#000000'); t.setBackgroundColor('#000000'); }
    if (t?.isVersionAtLeast('7.10')) t.setBottomBarColor('#000000');
    // Stops the iOS swipe-down gesture from closing the game mid-level.
    if (t?.isVersionAtLeast('7.7')) t.disableVerticalSwipes();
  } catch { /* older clients */ }
  try {
    const raw = (await storage.get(SAVE_KEY).catch(() => null)) ?? localStorage.getItem(SAVE_KEY);
    if (raw) progress = { ...progress, ...JSON.parse(raw) };
  } catch { /* corrupt save: start fresh */ }
  setEnabled(progress.sound);
  showHome();
}

boot();
