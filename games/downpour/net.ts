// Two phones, no server of our own. They find each other through free public message brokers (MQTT), then try to
// talk directly (WebRTC). If the mobile networks do not let them, the match goes on through the broker.
// Everything sent is encrypted with a key made from the room code.
import type { Ev } from "./game";

const BROKERS = ["wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt", "wss://test.mosquitto.org:8081/mqtt"];
const ICE: RTCIceServer[] = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];
const ABC = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), (v) => ABC[v % 32]).join("");
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^2-9A-HJ-NP-Z]/g, "").slice(0, 5);

const enc = new TextEncoder(), dec = new TextDecoder();
const str = (s: string) => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
function frame(head: number, body: ArrayLike<number>): Uint8Array<ArrayBuffer> { const l: number[] = []; let n = body.length; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; l.push(b); } while (n); const o = new Uint8Array(1 + l.length + body.length); o[0] = head; o.set(l, 1); o.set(body, 1 + l.length); return o; }

/** Just enough MQTT 3.1.1: connect, one subscription, publish without confirmation. */
class Broker {
  ws: WebSocket | null = null; ready = false; heard = 0; wins = 0; private wait = 1000; private ping = 0; private dead = false; private buf: Uint8Array = new Uint8Array(0); private timer = 0;
  constructor(private url: string, private sub: string, private pub: string, private got: (b: Uint8Array<ArrayBuffer>, from: Broker) => void, private change: () => void) { this.open(); }
  private open(): void {
    if (this.dead) return; this.ready = false; let ws: WebSocket; try { ws = new WebSocket(this.url, "mqtt"); } catch { return; }
    this.ws = ws; ws.binaryType = "arraybuffer"; this.buf = new Uint8Array(0); const slow = window.setTimeout(() => { if (!this.ready) ws.close(); }, 9000);
    ws.onopen = () => ws.send(frame(0x10, [...str("MQTT"), 4, 2, 0, 40, ...str("z" + Math.random().toString(36).slice(2, 14))]));
    ws.onmessage = (e) => { const a = new Uint8Array(e.data as ArrayBuffer), j = new Uint8Array(this.buf.length + a.length); j.set(this.buf); j.set(a, this.buf.length); this.buf = j; this.parse(ws); };
    ws.onclose = () => { clearTimeout(slow); clearInterval(this.ping); if (this.ws !== ws) return; this.ready = false; this.change(); if (!this.dead) { this.timer = window.setTimeout(() => this.open(), this.wait); this.wait = Math.min(12000, this.wait * 1.7); } };
  }
  private parse(ws: WebSocket): void {
    for (;;) {
      const b = this.buf; if (b.length < 2) return; let n = 0, m = 1, i = 1, c: number; do { if (i >= b.length) return; c = b[i++]; n += (c & 127) * m; m *= 128; } while (c & 128); if (b.length < i + n) return;
      const body = b.slice(i, i + n), type = b[0] >> 4; this.buf = b.slice(i + n);
      if (type === 2) { if (body[1] !== 0) { ws.close(); return; } ws.send(frame(0x82, [0, 1, ...str(this.sub), 0])); this.ping = window.setInterval(() => { if (ws.readyState === 1) ws.send(new Uint8Array([0xc0, 0])); }, 25000); }
      else if (type === 9) { this.ready = true; this.wait = 1000; this.change(); }
      else if (type === 3) { const t = (body[0] << 8) | body[1]; this.got(body.slice(2 + t), this); }
    }
  }
  send(p: Uint8Array): void { if (!this.ready || this.ws?.readyState !== 1 || this.ws.bufferedAmount > 60000) return; const t = str(this.pub), b = new Uint8Array(t.length + p.length); b.set(t); b.set(p, t.length); this.ws.send(frame(0x30, b)); }
  /** A phone that was asleep may hold a dead socket. */
  revive(): void { if (this.dead) return; clearTimeout(this.timer); this.wait = 1000; if (!this.ready || this.ws?.readyState !== 1) { const w = this.ws; this.ws = null; w?.close(); this.open(); } }
  close(): void { this.dead = true; clearTimeout(this.timer); clearInterval(this.ping); this.ws?.close(); }
}

interface Msg { s: string; to?: string; m: number; t: "hi" | "sdp" | "ice" | "d" | "full" | "bye"; n?: string; x?: unknown; g?: number; q?: number; a?: number; e?: [number, Ev][]; p?: number[][]; c?: number; T?: number; R?: number; D?: number }
export interface LinkEvents {
  /** fresh: a new friend, or the same one after reloading the page. */
  join(name: string, fresh: boolean): void; event(e: Ev): void; state(rows: number[][], clock: number, gap: number): void; status(): void; full(): void; bye(): void;
}
export type Way = "none" | "direct" | "relay";

export class Link {
  readonly me = Math.random().toString(36).slice(2, 10); peer = ""; rtt = 0.15; online = false; brokersUp = 0;
  private brokers: Broker[] = []; private key!: CryptoKey; private pc: RTCPeerConnection | null = null; private dc: RTCDataChannel | null = null; private gen = 0; private tries = 0; private lastDirect = -9; private lastHeard = 0; private ice: RTCIceCandidateInit[] = [];
  private n = 0; private seen = new Map<string, number>(); private out: [number, Ev][] = []; private outN = 0; private inN = 0; private echo = 0; private echoAt = 0; private lastState = 0; private timer = 0; private closed = false; private newest = 0; private queue: Promise<void> = Promise.resolve();
  constructor(readonly code: string, readonly host: boolean, public name: string, private on: LinkEvents) { void this.begin(); }
  private now(): number { return performance.now() / 1000; }

  private async begin(): Promise<void> {
    const base = await crypto.subtle.importKey("raw", enc.encode(this.code), "PBKDF2", false, ["deriveBits"]);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode("zlyva-room-1"), iterations: 120000 }, base, 384));
    this.key = await crypto.subtle.importKey("raw", bits.slice(0, 32), "AES-GCM", false, ["encrypt", "decrypt"]); if (this.closed) return;
    const room = "zlyva/" + Array.from(bits.slice(32), (b) => b.toString(16).padStart(2, "0")).join("") + "/", mine = this.host ? "h" : "g", other = this.host ? "g" : "h";
    const test = import.meta.env.DEV ? new URLSearchParams(location.search).get("broker") : null;
    for (const u of test ? [test] : BROKERS) this.brokers.push(new Broker(u, room + other, room + mine, (b, from) => { this.queue = this.queue.then(() => this.open(b, from)).catch(() => {}); }, () => { this.brokersUp = this.brokers.filter((b) => b.ready).length; this.on.status(); if (this.brokersUp) this.hello(); }));
    let k = 0; this.timer = window.setInterval(() => this.tick(k++), 1000);
  }
  get way(): Way { return !this.online ? "none" : this.direct ? "direct" : "relay"; }
  private get direct(): boolean { return this.dc?.readyState === "open" && this.now() - this.lastDirect < 2.5; }

  private tick(k: number): void {
    const quiet = this.now() - this.lastHeard, was = this.online; this.online = !!this.peer && quiet < 3.5; if (was !== this.online) this.on.status();
    if (!this.online || k % 3 === 0) this.hello();
    if (this.host && this.online && !this.direct && this.tries < 4 && (!this.pc || this.now() - this.pcAt > 11)) void this.offer();
  }
  private pcAt = 0;
  private hello(): void { void this.relay({ s: this.me, to: this.peer || undefined, m: ++this.n, t: "hi", n: this.name }, true); }

  private async relay(m: Msg, all: boolean): Promise<void> {
    if (!this.key) return; const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, this.key, enc.encode(JSON.stringify(m)))), p = new Uint8Array(12 + c.length); p.set(iv); p.set(c, 12);
    const up = this.brokers.filter((b) => b.ready); if (all) { for (const b of up) b.send(p); return; }
    const t = this.now(), fresh = up.filter((b) => t - b.heard < 6); (fresh.length ? fresh : up).sort((a, b) => b.wins - a.wins)[0]?.send(p);
  }
  private async open(b: Uint8Array<ArrayBuffer>, from: Broker): Promise<void> {
    if (b.length < 29) return; const t = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, this.key, b.slice(12)); const m = JSON.parse(dec.decode(t)) as Msg;
    from.heard = this.now(); const id = m.s + m.m; if (this.seen.has(id)) return; this.seen.set(id, 1); if (this.seen.size > 400) this.seen = new Map([...this.seen].slice(-200));
    for (const q of this.brokers) q.wins *= 0.97; from.wins++; this.take(m, false);
  }
  private take(m: Msg, direct: boolean): void {
    if (this.closed || m.s === this.me || (m.to && m.to !== this.me)) return;
    if (m.t === "full") { if (!this.peer) this.on.full(); return; }
    if (m.s !== this.peer) {
      if (m.t !== "hi") return;
      if (this.peer && this.online) { if (this.host) void this.relay({ s: this.me, to: m.s, m: ++this.n, t: "full" }, true); return; }
      const fresh = true; this.peer = m.s; this.out = []; this.outN = this.inN = this.newest = 0; this.tries = 0; this.drop(); this.lastHeard = this.now(); this.online = true; this.hello(); this.on.join(m.n ?? "", fresh); this.on.status();
    }
    this.lastHeard = this.now(); if (direct) this.lastDirect = this.lastHeard; if (!this.online) { this.online = true; this.on.status(); }
    if (m.t === "bye") { this.online = false; this.peer = ""; this.drop(); this.on.bye(); }
    else if (m.t === "sdp") void this.sdp(m); else if (m.t === "ice") { if (m.g === this.gen) { if (this.pc?.remoteDescription) void this.pc.addIceCandidate(m.x as RTCIceCandidateInit).catch(() => {}); else this.ice.push(m.x as RTCIceCandidateInit); } }
    else if (m.t === "d") this.data(m);
  }
  private data(m: Msg): void {
    const t = this.now(); this.echo = m.T ?? 0; this.echoAt = t;
    if (m.R) { const r = t - m.R - (m.D ?? 0); if (r > 0 && r < 5) this.rtt += (r - this.rtt) * 0.1; }
    if (m.a !== undefined) while (this.out.length && this.out[0][0] <= m.a) this.out.shift();
    // positions first, so that the events act on people who are already in place
    if (m.q! > this.newest) { const gap = this.lastState ? t - this.lastState : 0.05; this.lastState = t; this.newest = m.q!; if (m.p) this.on.state(m.p, m.c ?? 0, gap); }
    for (const [n, e] of m.e ?? []) if (n === this.inN + 1) { this.inN = n; this.on.event(e); }
  }
  /** Delivered once and in order: repeated in every packet until the other side confirms it. */
  event(e: Ev): void { if (this.peer) this.out.push([++this.outN, e]); }
  private lastSend = 0; private q = 0;
  /** Call every frame; it decides itself when to send. */
  flush(rows: (() => number[][]) | null, clock: number): void {
    if (!this.peer) return; const t = this.now(), d = this.direct, gap = d ? 1 / 30 : this.out.length ? 1 / 16 : 1 / 13; if (t - this.lastSend < gap) return; this.lastSend = t;
    let size = 0; const e: [number, Ev][] = []; for (const o of this.out) { size += JSON.stringify(o).length; if (size > 3500 && e.length) break; e.push(o); }
    const m: Msg = { s: this.me, to: this.peer, m: ++this.n, t: "d", q: ++this.q, a: this.inN, e: e.length ? e : undefined, p: rows?.(), c: Math.round(clock * 100) / 100, T: Math.round(t * 1000) / 1000, R: this.echo || undefined, D: this.echo ? Math.round((t - this.echoAt) * 1000) / 1000 : undefined };
    if (this.dc?.readyState === "open") { try { this.dc.send(JSON.stringify(m)); } catch { /* closing */ } if (d) return; }
    void this.relay(m, false);
  }

  // ---------- the direct line ----------
  private drop(): void { const p = this.pc; this.pc = null; this.dc = null; this.ice = []; p?.close(); }
  private make(): RTCPeerConnection {
    this.drop(); const pc = new RTCPeerConnection({ iceServers: ICE }), g = this.gen; this.pc = pc; this.pcAt = this.now();
    pc.onicecandidate = (e) => { if (e.candidate && this.pc === pc) void this.relay({ s: this.me, to: this.peer, m: ++this.n, t: "ice", g, x: e.candidate.toJSON() }, true); }; return pc;
  }
  private wire(dc: RTCDataChannel): void { this.dc = dc; dc.onopen = () => { this.lastDirect = this.now(); this.on.status(); }; dc.onclose = () => this.on.status(); dc.onmessage = (e) => { let m: Msg; try { m = JSON.parse(e.data as string) as Msg; } catch { return; } this.take(m, true); }; }
  private async offer(): Promise<void> {
    if (typeof RTCPeerConnection === "undefined") return; this.tries++; this.gen++; const pc = this.make(); this.wire(pc.createDataChannel("z", { ordered: false, maxRetransmits: 0 }));
    try { await pc.setLocalDescription(await pc.createOffer()); if (this.pc === pc) await this.relay({ s: this.me, to: this.peer, m: ++this.n, t: "sdp", g: this.gen, x: { type: "offer", sdp: pc.localDescription!.sdp } }, true); } catch { this.drop(); }
  }
  private async sdp(m: Msg): Promise<void> {
    const d = m.x as RTCSessionDescriptionInit; if (typeof RTCPeerConnection === "undefined") return;
    try {
      if (d.type === "offer") { if (this.host) return; const early = m.g === this.gen ? this.ice : []; this.gen = m.g!; const pc = this.make(); this.ice = early; pc.ondatachannel = (e) => this.wire(e.channel); await pc.setRemoteDescription(d); await pc.setLocalDescription(await pc.createAnswer()); if (this.pc === pc) await this.relay({ s: this.me, to: this.peer, m: ++this.n, t: "sdp", g: this.gen, x: { type: "answer", sdp: pc.localDescription!.sdp } }, true); }
      else if (m.g === this.gen && this.pc) await this.pc.setRemoteDescription(d);
      const w = this.ice; this.ice = []; for (const c of w) await this.pc?.addIceCandidate(c).catch(() => {});
    } catch { /* stays on the relay */ }
  }
  wake(): void { for (const b of this.brokers) b.revive(); this.hello(); }
  close(): void { if (this.closed) return; const m: Msg = { s: this.me, to: this.peer || undefined, m: ++this.n, t: "bye" }; if (this.peer) { try { if (this.dc?.readyState === "open") this.dc.send(JSON.stringify(m)); } catch { /* gone */ } void this.relay(m, true); } this.closed = true; clearInterval(this.timer); setTimeout(() => { this.drop(); for (const b of this.brokers) b.close(); }, 400); }
}
