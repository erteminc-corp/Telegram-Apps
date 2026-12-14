# Telegram Apps

Telegram mini apps and games, built with Vite + TypeScript and Telegram's
[`telegram-web-app.js`](https://core.telegram.org/bots/webapps) SDK.

## Quick start

```sh
npm install
npm run dev        # http://localhost:5173 lists every app and game
npm run build      # type-check, then build everything to dist/
```

Outside Telegram the helpers fall back gracefully: a stand-in main button is
drawn at the bottom of the page, haptics do nothing, and storage uses
localStorage. So you can build most of an app in a normal browser.

## Layout

```
apps/<name>/       one folder per app   (index.html + main.ts + style.css)
games/<name>/      one folder per game
shared/telegram.ts helpers: theme, main button, haptics, storage
shared/base.css    base styles using Telegram theme colours
index.html         dev/home page listing all pages
```

Every `apps/*/index.html` and `games/*/index.html` is picked up automatically
by `vite.config.ts`; there is nothing to register.

Create a new one from the `apps/hello` template:

```sh
npm run new -- games my-game
```

Each page's `index.html` must load the SDK in `<head>` before its module script:

```html
<script src="https://telegram.org/js/telegram-web-app.js"></script>
```

## Shared helpers (`shared/telegram.ts`)

```ts
import "../../shared/base.css";
import { initApp, tg, insideTelegram, applyTheme, mainButton, haptic, storage } from "../../shared/telegram";

initApp();                               // ready() + expand() + theme, call once
mainButton.show("Play", () => start());  // also hide(), setLoading(true|false)
haptic.impact("light");                  // light | medium | heavy | rigid | soft
haptic.notify("success");                // success | warning | error
haptic.select();
await storage.set("best", "42");         // Telegram CloudStorage, localStorage fallback
await storage.get("best");               // string | null
tg()?.initDataUnsafe.user?.first_name;   // raw WebApp object when you need more
```

Theme colours are available as CSS variables: `--tg-bg`, `--tg-text`,
`--tg-hint`, `--tg-link`, `--tg-button`, `--tg-button-text`,
`--tg-secondary-bg`. They update live when the user switches theme.

Types for the SDK live in `shared/telegram-webapp.d.ts` and only cover what
the helpers use; extend them as needed.

## Testing in Telegram

Telegram needs an HTTPS URL. Build, host `dist/` (e.g. GitHub Pages), then in
[@BotFather](https://t.me/BotFather) set it as your bot's Mini App URL, e.g.
`https://<host>/apps/hello/`.
