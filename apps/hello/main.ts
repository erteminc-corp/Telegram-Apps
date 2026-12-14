// Example app: shows the user's name, a tap counter saved to CloudStorage,
// haptics on every tap, and the Telegram main button.
import "../../shared/base.css";
import "./style.css";
import { initApp, tg, insideTelegram, mainButton, haptic, storage } from "../../shared/telegram";

initApp();

const name = tg()?.initDataUnsafe.user?.first_name ?? "there";
const app = document.querySelector<HTMLElement>("#app")!;
app.innerHTML = `
  <h1>Hello, ${escapeHtml(name)}!</h1>
  <p class="hint">${insideTelegram() ? "Running inside Telegram." : "Running in a browser (dev mode)."}</p>
  <button id="tap" class="tap">Tap me</button>
  <p>Taps: <strong id="count">0</strong></p>
`;

const countEl = app.querySelector<HTMLElement>("#count")!;
let count = 0;
storage.get("hello_taps").then((saved) => {
  count = Number(saved ?? 0);
  countEl.textContent = String(count);
});

app.querySelector("#tap")!.addEventListener("click", () => {
  count++;
  countEl.textContent = String(count);
  haptic.impact("light");
  void storage.set("hello_taps", String(count));
});

mainButton.show("Reset", () => {
  count = 0;
  countEl.textContent = "0";
  haptic.notify("success");
  void storage.set("hello_taps", "0");
});

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
