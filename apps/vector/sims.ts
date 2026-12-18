// Interactive mini-simulators of Illustrator actions, drawn in SVG.
// Each one renders into `root` and calls done(ok, retry) when finished:
//   ok    = solved without mistakes (affects stars)
//   retry = put the exercise again at the end of the lesson
import type { AlignOp, Color, Exercise, PathOp, ToolId } from "./content";
import { TOOLS } from "./content";
import { kbd, type Platform } from "./keys";
import { sfx } from "./sound";
import { haptic } from "../../shared/telegram";

export type Done = (ok: boolean, retry: boolean, note?: string) => void;

const NS = "http://www.w3.org/2000/svg";

/** Converts a pointer event to SVG viewBox coordinates. */
function svgPoint(svg: SVGSVGElement, e: PointerEvent): [number, number] {
  const pt = svg.createSVGPoint();
  pt.x = e.clientX;
  pt.y = e.clientY;
  const m = svg.getScreenCTM();
  if (!m) return [0, 0];
  const p = pt.matrixTransform(m.inverse());
  return [p.x, p.y];
}

function stage(inner: string, vb = "0 0 300 220"): string {
  return `<div class="stage"><svg class="art" viewBox="${vb}" xmlns="${NS}">${inner}</svg></div>`;
}

// ---------- Tool icons ----------

export const TOOL_ICONS: Record<ToolId, string> = {
  selection: `<path d="M6 3l12 8.5-5.6 1.2L9.5 19z" fill="currentColor"/>`,
  direct: `<path d="M6 3l12 8.5-5.6 1.2L9.5 19z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>`,
  pen: `<path d="M12 3l5 8-5 10-5-10z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><path d="M12 3v7.4" stroke="currentColor" stroke-width="1.2"/>`,
  curvature: `<path d="M3 19C6 6 18 6 21 19" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="3" cy="19" r="1.8" fill="currentColor"/><circle cx="12" cy="9.3" r="1.8" fill="currentColor"/><circle cx="21" cy="19" r="1.8" fill="currentColor"/>`,
  type: `<path d="M5 5h14M12 5v14M9 19h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
  line: `<path d="M5 19L19 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
  rect: `<rect x="4" y="6" width="16" height="12" rx="1" fill="none" stroke="currentColor" stroke-width="1.8"/>`,
  ellipse: `<ellipse cx="12" cy="12" rx="8.5" ry="7" fill="none" stroke="currentColor" stroke-width="1.8"/>`,
  brush: `<path d="M20 3c-4 2-8 6-10 10l2 2c4-2 8-6 10-10z" fill="currentColor"/><path d="M8.5 14.5c-2.5 0-3.5 2-3.5 5.5 3.5 0 5.5-1.2 5.5-3.5" fill="currentColor"/>`,
  pencil: `<path d="M4 20l1.2-4.8L16 4.4l3.6 3.6L8.8 18.8z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M13.6 6.8l3.6 3.6" stroke="currentColor" stroke-width="1.5"/>`,
  rotate: `<path d="M19.5 12a7.5 7.5 0 1 1-2.6-5.7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M18 2.5v4.5h-4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
  scale: `<rect x="3.5" y="10.5" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M9.5 3.5h11v11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2 2"/><path d="M11 13l8-8M14 5h5v5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`,
  shapebuilder: `<circle cx="9" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="15" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M19 2v5M16.5 4.5h5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`,
  gradient: `<defs><linearGradient id="ig" x1="0" x2="1"><stop offset="0" stop-color="currentColor"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs><rect x="3.5" y="5.5" width="17" height="13" rx="1.5" fill="url(#ig)" stroke="currentColor" stroke-width="1.4"/>`,
  eyedropper: `<path d="M14.5 4.5l5 5-2 2-5-5z" fill="currentColor"/><path d="M13 7.5L5 15.5V19h3.5l8-8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>`,
  artboard: `<path d="M7 3v18M17 3v18M3 7h18M3 17h18" stroke="currentColor" stroke-width="1.6"/>`,
  hand: `<path d="M8 13V6.5a1.5 1.5 0 013 0V11V4.5a1.5 1.5 0 013 0V11V6a1.5 1.5 0 013 0v8.5a6 6 0 01-6 6h-.6a6 6 0 01-5.1-2.9L3.7 13.8a1.5 1.5 0 012.6-1.5z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>`,
  zoom: `<circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M15 15l5 5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
};

const TOOL_ORDER: ToolId[] = [
  "selection", "direct", "pen", "curvature", "type", "line",
  "rect", "ellipse", "brush", "pencil", "rotate", "scale",
  "shapebuilder", "gradient", "eyedropper", "artboard", "hand", "zoom",
];

export function toolIcon(id: ToolId): string {
  return `<svg viewBox="0 0 24 24" class="ticon">${TOOL_ICONS[id]}</svg>`;
}

// ---------- Tool picker ----------

function toolSim(root: HTMLElement, ex: Extract<Exercise, { t: "tool" }>, done: Done, p: Platform) {
  root.innerHTML = `<div class="toolbar">${TOOL_ORDER.map((id) =>
    `<button class="tool" data-id="${id}" aria-label="${TOOLS[id].name}">${toolIcon(id)}</button>`).join("")}</div>
    <p class="sim-hint">Як у панелі інструментів Illustrator: лише іконки.</p>`;
  let answered = false;
  root.querySelectorAll<HTMLButtonElement>(".tool").forEach((b) => {
    b.onclick = () => {
      if (answered) return;
      answered = true;
      const id = b.dataset.id as ToolId;
      const ok = id === ex.a;
      b.classList.add(ok ? "right" : "wrong");
      if (!ok) root.querySelector(`[data-id="${ex.a}"]`)?.classList.add("right");
      const t = TOOLS[id];
      const a = TOOLS[ex.a];
      done(ok, !ok, ok ? `${a.name} · ${kbd(a.key, p)}` : `Ти вибрав ${t.name}. Правильно: ${a.name} · ${kbd(a.key, p)}`);
    };
  });
}

// ---------- Pen ----------

function penSim(root: HTMLElement, ex: Extract<Exercise, { t: "pen" }>, done: Done) {
  const pts = ex.pts;
  const ghost = `M${pts.map((q) => q.join(" ")).join("L")}${ex.closed ? "Z" : ""}`;
  root.innerHTML = stage(`
    <path d="${ghost}" class="ghost"/>
    ${pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" class="ghost-dot"/>`).join("")}
    <path class="drawn" d=""/>
    <g class="anchors"></g>
    <circle class="hint-ring" r="16" cx="-50" cy="-50"/>
  `) + `<p class="sim-hint pen-status">Тапни по першому куту</p>`;
  const svg = root.querySelector("svg")!;
  const drawn = root.querySelector<SVGPathElement>(".drawn")!;
  const anchors = root.querySelector<SVGGElement>(".anchors")!;
  const ring = root.querySelector<SVGCircleElement>(".hint-ring")!;
  const status = root.querySelector<HTMLElement>(".pen-status")!;
  const placed: [number, number][] = [];
  let misses = 0;
  let finished = false;
  const need = ex.closed ? pts.length + 1 : pts.length;

  function redraw() {
    let d = placed.length ? `M${placed.map((q) => q.join(" ")).join("L")}` : "";
    if (finished && ex.closed) d += "Z";
    drawn.setAttribute("d", d);
    anchors.innerHTML = placed.slice(0, pts.length).map(([x, y], i) =>
      `<rect x="${x - 4}" y="${y - 4}" width="8" height="8" class="anchor${i === placed.length - 1 && !finished ? " last" : ""}"/>`).join("");
  }

  svg.addEventListener("pointerdown", (e) => {
    if (finished) return;
    const [x, y] = svgPoint(svg, e);
    const i = placed.length;
    const target = pts[i % pts.length];
    if (Math.hypot(x - target[0], y - target[1]) < 26) {
      placed.push(target);
      ring.setAttribute("cx", "-50");
      sfx.point();
      haptic.impact("light");
      if (placed.length === need) {
        finished = true;
        if (ex.closed) placed.pop();
        redraw();
        drawn.classList.add("filled");
        status.textContent = ex.closed ? "Контур замкнено" : "Контур готовий";
        done(misses === 0, false);
        return;
      }
      status.textContent = placed.length === pts.length && ex.closed
        ? "Тепер тапни по першій точці, щоб замкнути"
        : `Точка ${placed.length + 1} з ${pts.length}`;
      redraw();
    } else {
      misses++;
      sfx.bad();
      haptic.notify("warning");
      ring.setAttribute("cx", String(target[0]));
      ring.setAttribute("cy", String(target[1]));
      ring.classList.remove("pulse");
      void ring.getBoundingClientRect();
      ring.classList.add("pulse");
      status.textContent = "Мимо. Наступна точка підсвічена";
    }
  });
}

// ---------- Curve handle ----------

function curveSim(root: HTMLElement, ex: Extract<Exercise, { t: "curve" }>, done: Done) {
  const A: [number, number] = [50, 160];
  const B: [number, number] = [250, 160];
  const T = ex.target;
  let C: [number, number] = [150, 160];
  root.innerHTML = stage(`
    <path class="ghost" d="M${A} Q${T} ${B}"/>
    <path class="handle-line" d=""/>
    <path class="drawn" d=""/>
    <rect class="anchor" x="${A[0] - 4}" y="${A[1] - 4}" width="8" height="8"/>
    <rect class="anchor" x="${B[0] - 4}" y="${B[1] - 4}" width="8" height="8"/>
    <circle class="handle-hit" r="26"/>
    <circle class="handle" r="7"/>
  `, "0 0 300 230") + `<p class="sim-hint curve-status">Тягни круглу ручку пальцем</p>`;
  const svg = root.querySelector("svg")!;
  const path = root.querySelector<SVGPathElement>(".drawn")!;
  const line = root.querySelector<SVGPathElement>(".handle-line")!;
  const handle = root.querySelector<SVGCircleElement>(".handle")!;
  const hit = root.querySelector<SVGCircleElement>(".handle-hit")!;
  const status = root.querySelector<HTMLElement>(".curve-status")!;
  let dragging = false;
  let finished = false;
  let moves = 0;

  function redraw() {
    path.setAttribute("d", `M${A} Q${C} ${B}`);
    line.setAttribute("d", `M${A} L${C} L${B}`);
    for (const c of [handle, hit]) { c.setAttribute("cx", String(C[0])); c.setAttribute("cy", String(C[1])); }
    const close = Math.hypot(C[0] - T[0], C[1] - T[1]) < 22;
    path.classList.toggle("close", close);
  }
  redraw();

  svg.addEventListener("pointerdown", (e) => {
    if (finished) return;
    const [x, y] = svgPoint(svg, e);
    if (Math.hypot(x - C[0], y - C[1]) < 40) {
      dragging = true;
      svg.setPointerCapture(e.pointerId);
      e.preventDefault();
    }
  });
  svg.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const [x, y] = svgPoint(svg, e);
    C = [Math.max(0, Math.min(300, x)), Math.max(0, Math.min(230, y))];
    redraw();
  });
  const up = () => {
    if (!dragging) return;
    dragging = false;
    moves++;
    if (Math.hypot(C[0] - T[0], C[1] - T[1]) < 22) {
      finished = true;
      C = [...T];
      redraw();
      path.classList.add("filled-line");
      status.textContent = "Збіглося!";
      done(moves <= 3, false);
    } else {
      sfx.tap();
      status.textContent = "Ще трохи. Крива тягнеться за ручкою";
    }
  };
  svg.addEventListener("pointerup", up);
  svg.addEventListener("pointercancel", up);
}

// ---------- Pathfinder ----------

const SQ = "M60 45H170V155H60Z";
const CI = "M115 135a60 60 0 1 1 120 0a60 60 0 1 1 -120 0Z";
let uid = 0;

export function pathfinderArt(op: PathOp | null, cls = ""): string {
  const id = `pf${uid++}`;
  if (op === null) {
    return `<g class="${cls}"><path d="${SQ}" class="pf-back"/><path d="${CI}" class="pf-front"/></g>`;
  }
  switch (op) {
    case "unite":
      return `<path d="${SQ}${CI}" class="pf-result ${cls}"/>`;
    case "exclude":
      return `<path d="${SQ}${CI}" fill-rule="evenodd" class="pf-result ${cls}"/>`;
    case "intersect":
      return `<defs><clipPath id="${id}"><path d="${CI}"/></clipPath></defs><path d="${SQ}" clip-path="url(#${id})" class="pf-result ${cls}"/>`;
    case "minus":
      return `<defs><mask id="${id}"><rect width="300" height="220" fill="#fff"/><path d="${CI}" fill="#000"/></mask></defs><path d="${SQ}" mask="url(#${id})" class="pf-result ${cls}"/>`;
  }
}

const PF_NAMES: [PathOp, string][] = [["unite", "Unite"], ["minus", "Minus Front"], ["intersect", "Intersect"], ["exclude", "Exclude"]];

function pathfinderSim(root: HTMLElement, ex: Extract<Exercise, { t: "pathfinder" }>, done: Done) {
  root.innerHTML = `
    <div class="sample"><span>Зразок</span><svg viewBox="40 30 210 175">${pathfinderArt(ex.op, "sample-fill")}</svg></div>
    ${stage(`<g class="pf-stage">${pathfinderArt(null)}</g>`)}
    <div class="panel-title">Pathfinder</div>
    <div class="pf-buttons">${PF_NAMES.map(([op, n]) => `<button class="pill" data-op="${op}">${n}</button>`).join("")}</div>`;
  const g = root.querySelector<SVGGElement>(".pf-stage")!;
  let answered = false;
  root.querySelectorAll<HTMLButtonElement>("[data-op]").forEach((b) => {
    b.onclick = () => {
      if (answered) return;
      answered = true;
      const op = b.dataset.op as PathOp;
      g.innerHTML = pathfinderArt(op, "pop");
      const ok = op === ex.op;
      b.classList.add(ok ? "right" : "wrong");
      if (!ok) root.querySelector(`[data-op="${ex.op}"]`)?.classList.add("right");
      done(ok, !ok, ok ? undefined : `Це був ${PF_NAMES.find((x) => x[0] === op)![1]}. Потрібен ${PF_NAMES.find((x) => x[0] === ex.op)![1]}.`);
    };
  });
}

// ---------- Fill & stroke ----------

const COLORS: Record<Color, string> = {
  none: "none", white: "#ffffff", black: "#1b1b1f", orange: "#ff8a1f", blue: "#3d7bff", pink: "#ff4f8b", green: "#1fbf75",
};
const STAR = "M150 30l26 56 61 7-45 42 12 60-54-30-54 30 12-60-45-42 61-7z";

function swatch(c: Color, stroke = false): string {
  if (c === "none") return `<span class="sw none${stroke ? " st" : ""}"></span>`;
  return `<span class="sw${stroke ? " st" : ""}" style="--c:${COLORS[c]}"></span>`;
}

function fillSim(root: HTMLElement, ex: Extract<Exercise, { t: "fill" }>, done: Done, p: Platform) {
  let [fill, stroke] = ex.start;
  let active: "fill" | "stroke" = "fill";
  let actions = 0;
  let finished = false;
  const palette: Color[] = ["white", "black", "orange", "blue", "pink", "green"];
  root.innerHTML = `
    <div class="sample"><span>Зразок</span><svg viewBox="20 10 260 210"><path d="${STAR}" class="fs-sample" stroke-width="10" stroke-linejoin="round"
      fill="${COLORS[ex.target[0]]}" stroke="${COLORS[ex.target[1]]}"/></svg></div>
    ${stage(`<path d="${STAR}" class="fs-obj" stroke-width="10" stroke-linejoin="round"/>`)}
    <div class="fs-row">
      <div class="fs-widget"><div class="fs-stroke"></div><div class="fs-fill"></div></div>
      <div class="fs-keys">
        <button class="pill" data-k="X">${kbd("X", p)}<small>перемкнути</small></button>
        <button class="pill" data-k="SX">${kbd("Shift+X", p)}<small>поміняти</small></button>
        <button class="pill" data-k="D">${kbd("D", p)}<small>стандарт</small></button>
        <button class="pill" data-k="/">${kbd("/", p)}<small>None</small></button>
      </div>
    </div>
    <div class="palette">${palette.map((c) => `<button class="pal" data-c="${c}" style="--c:${COLORS[c]}" aria-label="${c}"></button>`).join("")}</div>`;
  const obj = root.querySelector<SVGPathElement>(".fs-obj")!;
  const wFill = root.querySelector<HTMLElement>(".fs-fill")!;
  const wStroke = root.querySelector<HTMLElement>(".fs-stroke")!;

  function paint() {
    obj.setAttribute("fill", COLORS[fill]);
    obj.setAttribute("stroke", COLORS[stroke]);
    wFill.innerHTML = swatch(fill);
    wStroke.innerHTML = swatch(stroke, true);
    wFill.classList.toggle("front", active === "fill");
    wStroke.classList.toggle("front", active === "stroke");
  }
  paint();

  function act(fn: () => void) {
    if (finished) return;
    fn();
    actions++;
    sfx.tap();
    haptic.select();
    paint();
    if (fill === ex.target[0] && stroke === ex.target[1]) {
      finished = true;
      done(actions <= 3, false);
    }
  }
  root.querySelectorAll<HTMLButtonElement>("[data-k]").forEach((b) => {
    b.onclick = () => act(() => {
      switch (b.dataset.k) {
        case "X": active = active === "fill" ? "stroke" : "fill"; break;
        case "SX": [fill, stroke] = [stroke, fill]; break;
        case "D": fill = "white"; stroke = "black"; active = "fill"; break;
        case "/": if (active === "fill") fill = "none"; else stroke = "none"; break;
      }
    });
  });
  root.querySelectorAll<HTMLButtonElement>("[data-c]").forEach((b) => {
    b.onclick = () => act(() => {
      const c = b.dataset.c as Color;
      if (active === "fill") fill = c; else stroke = c;
    });
  });
  wFill.onclick = () => act(() => { active = "fill"; });
  wStroke.onclick = () => act(() => { active = "stroke"; });
}

// ---------- Arrange ----------

const SHAPES: Record<string, { svg: string; name: string }> = {
  square: { svg: `<rect x="70" y="40" width="110" height="110" rx="6" fill="#ff8a1f"/>`, name: "Квадрат" },
  circle: { svg: `<circle cx="175" cy="115" r="62" fill="#3d7bff"/>`, name: "Коло" },
  tri: { svg: `<path d="M120 80L190 195H50z" fill="#ff4f8b" stroke-linejoin="round"/>`, name: "Трикутник" },
};

function arrangeSim(root: HTMLElement, ex: Extract<Exercise, { t: "arrange" }>, done: Done, p: Platform) {
  let order = [...ex.start];
  let sel: string | null = null;
  let actions = 0;
  let finished = false;
  const art = (o: string[], interactive: boolean) => o.map((id) =>
    `<g data-s="${id}" class="${interactive ? "shape" : ""}${interactive && sel === id ? " sel" : ""}">${SHAPES[id].svg}</g>`).join("");
  root.innerHTML = `
    <div class="sample"><span>Зразок</span><svg viewBox="30 25 240 185">${art(ex.target, false)}</svg></div>
    ${stage(`<g class="ar"></g>`)}
    <div class="chips">${Object.keys(SHAPES).map((id) => `<button class="chip" data-pick="${id}">${SHAPES[id].name}</button>`).join("")}</div>
    <div class="ar-buttons">
      <button class="pill" data-a="front">${kbd("Mod+Shift+]", p)}<small>на передній план</small></button>
      <button class="pill" data-a="fwd">${kbd("Mod+]", p)}<small>вперед</small></button>
      <button class="pill" data-a="back">${kbd("Mod+[", p)}<small>назад</small></button>
      <button class="pill" data-a="bottom">${kbd("Mod+Shift+[", p)}<small>на задній план</small></button>
    </div>`;
  const g = root.querySelector<SVGGElement>(".ar")!;
  const draw = () => {
    g.innerHTML = art(order, true);
    root.querySelectorAll<HTMLElement>("[data-pick]").forEach((c) => c.classList.toggle("on", c.dataset.pick === sel));
    g.querySelectorAll<SVGGElement>("[data-s]").forEach((s) => {
      s.onpointerdown = (e) => { e.stopPropagation(); pick(s.dataset.s!); };
    });
  };
  const pick = (id: string) => { if (finished) return; sel = id; sfx.tap(); haptic.select(); draw(); };
  root.querySelectorAll<HTMLButtonElement>("[data-pick]").forEach((c) => { c.onclick = () => pick(c.dataset.pick!); });
  draw();
  root.querySelectorAll<HTMLButtonElement>("[data-a]").forEach((b) => {
    b.onclick = () => {
      if (finished) return;
      if (!sel) {
        sfx.bad();
        const st = root.querySelector(".stage")!;
        st.classList.remove("shake"); void (st as HTMLElement).offsetWidth; st.classList.add("shake");
        return;
      }
      const i = order.indexOf(sel);
      order.splice(i, 1);
      switch (b.dataset.a) {
        case "front": order.push(sel); break;
        case "bottom": order.unshift(sel); break;
        case "fwd": order.splice(Math.min(i + 1, order.length), 0, sel); break;
        case "back": order.splice(Math.max(i - 1, 0), 0, sel); break;
      }
      actions++;
      sfx.tap();
      haptic.impact("light");
      draw();
      if (order.join() === ex.target.join()) {
        finished = true;
        done(actions === 1, false);
      }
    };
  });
}

// ---------- Align ----------

interface Box { kind: "rect" | "circle" | "tri"; x: number; y: number; w: number; h: number; color: string }
const ALIGN_START: Box[] = [
  { kind: "rect", x: 30, y: 30, w: 70, h: 55, color: "#ff8a1f" },
  { kind: "circle", x: 120, y: 110, w: 70, h: 70, color: "#3d7bff" },
  { kind: "tri", x: 205, y: 60, w: 70, h: 62, color: "#ff4f8b" },
];

function boxSvg(b: Box): string {
  switch (b.kind) {
    case "rect": return `<rect width="${b.w}" height="${b.h}" rx="6" fill="${b.color}"/>`;
    case "circle": return `<circle cx="${b.w / 2}" cy="${b.h / 2}" r="${b.w / 2}" fill="${b.color}"/>`;
    case "tri": return `<path d="M${b.w / 2} 0L${b.w} ${b.h}H0z" fill="${b.color}"/>`;
  }
}

function aligned(op: AlignOp | null): Box[] {
  const bs = ALIGN_START.map((b) => ({ ...b }));
  if (!op) return bs;
  const minX = Math.min(...bs.map((b) => b.x));
  const maxX = Math.max(...bs.map((b) => b.x + b.w));
  const minY = Math.min(...bs.map((b) => b.y));
  const maxY = Math.max(...bs.map((b) => b.y + b.h));
  for (const b of bs) {
    if (op === "left") b.x = minX;
    if (op === "right") b.x = maxX - b.w;
    if (op === "hcenter") b.x = (minX + maxX) / 2 - b.w / 2;
    if (op === "top") b.y = minY;
    if (op === "bottom") b.y = maxY - b.h;
    if (op === "vcenter") b.y = (minY + maxY) / 2 - b.h / 2;
  }
  return bs;
}

const ALIGN_ICONS: Record<AlignOp, string> = {
  left: `<path d="M4 3v18"/><rect x="6" y="6" width="12" height="4"/><rect x="6" y="14" width="7" height="4"/>`,
  hcenter: `<path d="M12 3v18"/><rect x="5" y="6" width="14" height="4"/><rect x="8" y="14" width="8" height="4"/>`,
  right: `<path d="M20 3v18"/><rect x="6" y="6" width="12" height="4"/><rect x="11" y="14" width="7" height="4"/>`,
  top: `<path d="M3 4h18"/><rect x="6" y="6" width="4" height="12"/><rect x="14" y="6" width="4" height="7"/>`,
  vcenter: `<path d="M3 12h18"/><rect x="6" y="5" width="4" height="14"/><rect x="14" y="8" width="4" height="8"/>`,
  bottom: `<path d="M3 20h18"/><rect x="6" y="6" width="4" height="12"/><rect x="14" y="11" width="4" height="7"/>`,
};
const ALIGN_NAMES: Record<AlignOp, string> = {
  left: "Align Left", hcenter: "Horizontal Center", right: "Align Right", top: "Align Top", vcenter: "Vertical Center", bottom: "Align Bottom",
};

function alignSim(root: HTMLElement, ex: Extract<Exercise, { t: "align" }>, done: Done) {
  const art = (bs: Box[], anim: boolean) => bs.map((b, i) =>
    `<g data-i="${i}" ${anim ? 'class="mv"' : ""} style="transform:translate(${b.x}px,${b.y}px)">${boxSvg(b)}</g>`).join("");
  root.innerHTML = `
    <div class="sample"><span>Зразок</span><svg viewBox="0 0 300 220">${art(aligned(ex.op), false)}</svg></div>
    ${stage(`<g class="al">${art(aligned(null), true)}</g><rect class="sel-box" x="26" y="26" width="253" height="158"/>`)}
    <div class="panel-title">Align · виділено 3 об'єкти</div>
    <div class="al-buttons">${(Object.keys(ALIGN_ICONS) as AlignOp[]).map((op) =>
      `<button class="ibtn" data-op="${op}" aria-label="${ALIGN_NAMES[op]}"><svg viewBox="0 0 24 24">${ALIGN_ICONS[op]}</svg></button>`).join("")}</div>`;
  let answered = false;
  root.querySelectorAll<HTMLButtonElement>("[data-op]").forEach((btn) => {
    btn.onclick = () => {
      if (answered) return;
      answered = true;
      const op = btn.dataset.op as AlignOp;
      const res = aligned(op);
      root.querySelectorAll<SVGGElement>(".al g").forEach((g) => {
        const b = res[Number(g.dataset.i)];
        g.style.transform = `translate(${b.x}px,${b.y}px)`;
      });
      const ok = op === ex.op;
      btn.classList.add(ok ? "right" : "wrong");
      if (!ok) root.querySelector(`[data-op="${ex.op}"]`)?.classList.add("right");
      done(ok, !ok, ok ? undefined : `Це ${ALIGN_NAMES[op]}. Потрібна ${ALIGN_NAMES[ex.op]}.`);
    };
  });
}

// ---------- Choice questions ----------

function choiceSim(root: HTMLElement, ex: Extract<Exercise, { t: "quiz" | "keys" }>, done: Done, p: Platform) {
  root.innerHTML = `<div class="opts${ex.t === "keys" ? " key-opts" : ""}">${ex.opts.map((o, i) =>
    `<button class="opt" data-i="${i}">${ex.t === "keys" ? kbd(o, p) : o}</button>`).join("")}</div>`;
  let answered = false;
  root.querySelectorAll<HTMLButtonElement>(".opt").forEach((b) => {
    b.onclick = () => {
      if (answered) return;
      answered = true;
      const ok = Number(b.dataset.i) === ex.a;
      b.classList.add(ok ? "right" : "wrong");
      if (!ok) root.querySelectorAll(".opt")[ex.a].classList.add("right");
      done(ok, !ok);
    };
  });
}

export function renderExercise(root: HTMLElement, ex: Exercise, done: Done, p: Platform) {
  switch (ex.t) {
    case "quiz": case "keys": return choiceSim(root, ex, done, p);
    case "tool": return toolSim(root, ex, done, p);
    case "pen": return penSim(root, ex, done);
    case "curve": return curveSim(root, ex, done);
    case "pathfinder": return pathfinderSim(root, ex, done);
    case "fill": return fillSim(root, ex, done, p);
    case "arrange": return arrangeSim(root, ex, done, p);
    case "align": return alignSim(root, ex, done);
  }
}
