// The game portal it runs on. Only CrazyGames is known; everywhere else every call here does nothing.
// Ads come only from the portal's own kit, only between runs, and a failed or blocked ad never stops the game.
import { moveTo, type Shelf } from "./store";

interface AdCalls {
  adStarted: () => void;
  adFinished: () => void;
  adError: (e: unknown) => void;
}
interface Settings {
  muteAudio?: boolean;
}
interface Kit {
  init(): Promise<void>;
  environment: string;
  game: {
    gameplayStart(): void;
    gameplayStop(): void;
    loadingStart(): void;
    loadingStop(): void;
    happytime(): void;
    settings?: Settings;
    addSettingsChangeListener?(f: (s: Settings) => void): void;
  };
  ad: { requestAd(kind: "midgame" | "rewarded", calls: AdCalls): void; hasAdblock?(): Promise<boolean> };
  data: Shelf;
  user?: { systemInfo?: { locale?: string; countryCode?: string; device?: { type?: string } } };
}
const SCRIPT = "https://sdk.crazygames.com/crazygames-sdk-v3.js",
  HERE = /(^|\.)crazygames\.[a-z.]+$/.test(location.hostname) || (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /[?&]useLocalSdk=true/.test(location.search));
const late = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error("timeout")), ms))]);

class Portal {
  /** running on a portal and its kit answered */
  on = false;
  /** an ad is on the way or on the screen */
  busy = false;
  /** the portal asks for silence */
  silent = false;
  /** language of the site, and what the player holds: desktop, tablet or mobile */
  locale = "";
  device = "";
  /** false once the player's browser is known to block ads */
  rewards = false;
  onSilence: () => void = () => {};
  private kit: Kit | null = null;
  private playing = false;
  private quiet = false;
  private asked = false;

  async start() {
    if (!HERE) return;
    try {
      await late(
        new Promise<void>((ok, no) => {
          const s = document.createElement("script");
          s.src = SCRIPT;
          s.onload = () => ok();
          s.onerror = () => no(new Error("kit blocked"));
          document.head.append(s);
        }),
        6000,
      );
      const kit = (window as unknown as { CrazyGames?: { SDK: Kit } }).CrazyGames?.SDK;
      if (!kit) return;
      await late(kit.init(), 8000);
      if (kit.environment === "disabled") return;
      this.kit = kit;
      this.on = true;
      this.safe(() => kit.game.loadingStart());
      this.safe(() => moveTo(kit.data));
      this.safe(() => {
        const i = kit.user?.systemInfo;
        this.locale = i?.locale ?? "";
        this.device = i?.device?.type ?? "";
      });
      this.safe(() => {
        this.asked = !!kit.game.settings?.muteAudio;
        kit.game.addSettingsChangeListener?.((s) => {
          this.asked = !!s.muteAudio;
          this.hush();
        });
        this.hush();
      });
      this.rewards = true;
      kit.ad.hasAdblock?.().then(
        (v) => (this.rewards = !v),
        () => {},
      );
    } catch (e) {
      console.warn("portal", e);
    }
  }
  private safe(f: () => void) {
    if (!this.on) return;
    try {
      f();
    } catch (e) {
      console.warn("portal", e);
    }
  }
  private hush() {
    const v = this.asked || this.quiet;
    if (v === this.silent) return;
    this.silent = v;
    this.onSilence();
  }
  loaded() {
    this.safe(() => this.kit!.game.loadingStop());
  }
  /** The player is driving. */
  play() {
    if (this.playing) return;
    this.playing = true;
    this.safe(() => this.kit!.game.gameplayStart());
  }
  /** A menu, the pause or the end of a run. */
  rest() {
    if (!this.playing) return;
    this.playing = false;
    this.safe(() => this.kit!.game.gameplayStop());
  }
  happy() {
    this.safe(() => this.kit!.game.happytime());
  }
  /** Shows an ad if the portal has one. Always comes back: true only when it was watched to the end. */
  ad(kind: "midgame" | "rewarded"): Promise<boolean> {
    if (!this.on || this.busy) return Promise.resolve(false);
    this.busy = true;
    return new Promise<boolean>((done) => {
      let over = false,
        begun = false;
      const end = (v: boolean) => {
        if (over) return;
        over = true;
        this.busy = this.quiet = false;
        this.hush();
        done(v);
      };
      // no answer at all: play on
      setTimeout(() => begun || end(false), 8000);
      try {
        this.kit!.ad.requestAd(kind, {
          adStarted: () => {
            begun = this.quiet = true;
            this.hush();
          },
          adFinished: () => end(true),
          adError: () => end(false),
        });
      } catch {
        end(false);
      }
    });
  }
}
export const portal = new Portal();
