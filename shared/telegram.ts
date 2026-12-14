// Shared helpers for every app and game in this repo.
// Each page must load https://telegram.org/js/telegram-web-app.js in <head>
// before its module script. Everything here is a safe no-op in a plain
// browser, so `npm run dev` works without Telegram.
import type { WebApp } from "./telegram-webapp";

export type { WebApp } from "./telegram-webapp";

/** The Telegram WebApp object, or undefined if the SDK script didn't load. */
export function tg(): WebApp | undefined {
  return window.Telegram?.WebApp;
}

/** True when actually opened inside a Telegram client (not a plain browser). */
export function insideTelegram(): boolean {
  const app = tg();
  return !!app && app.platform !== "unknown" && app.initData !== "";
}

function supports(version: string): boolean {
  const app = tg();
  return !!app && insideTelegram() && app.isVersionAtLeast(version);
}

/** Call once at startup: tells Telegram the app is ready, expands it, applies theme. */
export function initApp(): void {
  applyTheme();
  const app = tg();
  if (!app) return;
  app.ready();
  app.expand();
  app.onEvent("themeChanged", applyTheme);
}

// ---------- Theme ----------

const THEME_VARS: Record<string, string> = {
  bg_color: "--tg-bg",
  text_color: "--tg-text",
  hint_color: "--tg-hint",
  link_color: "--tg-link",
  button_color: "--tg-button",
  button_text_color: "--tg-button-text",
  secondary_bg_color: "--tg-secondary-bg",
};

/** Copies Telegram's theme colours into CSS variables on <html>. */
export function applyTheme(): void {
  const app = tg();
  const root = document.documentElement;
  const params = (app?.themeParams ?? {}) as Record<string, string | undefined>;
  for (const [key, cssVar] of Object.entries(THEME_VARS)) {
    const value = params[key];
    if (value) root.style.setProperty(cssVar, value);
  }
  root.dataset.scheme = app?.colorScheme ?? "light";
}

// ---------- Main button ----------

let currentHandler: (() => void) | null = null;
let devButton: HTMLButtonElement | null = null;

function getDevButton(): HTMLButtonElement {
  if (!devButton) {
    devButton = document.createElement("button");
    devButton.className = "dev-main-button";
    devButton.addEventListener("click", () => currentHandler?.());
    document.body.appendChild(devButton);
  }
  return devButton;
}

/**
 * Telegram's big bottom button. Outside Telegram a stand-in button is drawn
 * at the bottom of the page so you can test in a normal browser.
 */
export const mainButton = {
  show(text: string, onClick: () => void): void {
    const app = tg();
    if (insideTelegram() && app) {
      if (currentHandler) app.MainButton.offClick(currentHandler);
      app.MainButton.setText(text).onClick(onClick).enable().show();
    } else {
      const b = getDevButton();
      b.textContent = text;
      b.hidden = false;
      b.disabled = false;
    }
    currentHandler = onClick;
  },
  hide(): void {
    const app = tg();
    if (insideTelegram() && app) {
      if (currentHandler) app.MainButton.offClick(currentHandler);
      app.MainButton.hide();
    } else if (devButton) {
      devButton.hidden = true;
    }
    currentHandler = null;
  },
  setLoading(loading: boolean): void {
    const app = tg();
    if (insideTelegram() && app) {
      if (loading) app.MainButton.showProgress(false);
      else app.MainButton.hideProgress();
    } else if (devButton) {
      devButton.disabled = loading;
    }
  },
};

// ---------- Haptics ----------

/** Haptic feedback; silently does nothing where unsupported. */
export const haptic = {
  impact(style: "light" | "medium" | "heavy" | "rigid" | "soft" = "light"): void {
    if (supports("6.1")) tg()!.HapticFeedback.impactOccurred(style);
  },
  notify(type: "success" | "warning" | "error"): void {
    if (supports("6.1")) tg()!.HapticFeedback.notificationOccurred(type);
  },
  select(): void {
    if (supports("6.1")) tg()!.HapticFeedback.selectionChanged();
  },
};

// ---------- Storage ----------

/**
 * Per-user key/value storage. Uses Telegram CloudStorage (synced across the
 * user's devices) when available, otherwise localStorage.
 * Telegram limits: keys 1-128 chars [A-Za-z0-9_-], values up to 4096 chars.
 */
export const storage = {
  get(key: string): Promise<string | null> {
    if (!supports("6.9")) return Promise.resolve(localStorage.getItem(key));
    return new Promise((resolve, reject) => {
      tg()!.CloudStorage.getItem(key, (err, value) =>
        err ? reject(new Error(err)) : resolve(value ? value : null),
      );
    });
  },
  set(key: string, value: string): Promise<void> {
    if (!supports("6.9")) {
      localStorage.setItem(key, value);
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      tg()!.CloudStorage.setItem(key, value, (err) =>
        err ? reject(new Error(err)) : resolve(),
      );
    });
  },
};
