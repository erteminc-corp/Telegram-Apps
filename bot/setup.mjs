// Points the bot's webhook at the worker and sets commands, menu button and
// descriptions. Run by .github/workflows/bot.yml; safe to run again.
import { webhookSecret } from './worker.js';
import { readFileSync } from 'node:fs';

const token = process.env.BOT_TOKEN;
const workerUrl = process.env.WORKER_URL;
const gameUrl = readFileSync(new URL('./wrangler.toml', import.meta.url), 'utf8').match(/GAME_URL\s*=\s*"([^"]+)"/)[1];

async function call(method, body) {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  console.log(method, j.ok ? 'ok' : j.description);
  if (!j.ok) process.exitCode = 1;
}

const commands = [
  { command: 'play', description: '🎮 Грати' },
  { command: 'help', description: '❓ Як грати' },
  { command: 'start', description: '🏠 Почати спочатку' },
];

await call('setWebhook', {
  url: `${workerUrl}/webhook`,
  secret_token: await webhookSecret(token),
  allowed_updates: ['message'],
  drop_pending_updates: true,
});
await call('setMyCommands', { commands });
await call('setMyCommands', { commands, language_code: 'uk' });
await call('setChatMenuButton', { menu_button: { type: 'web_app', text: '🎮 Грати', web_app: { url: gameUrl } } });
await call('setMyDescription', {
  description:
    'Luma: гра на пам’ять 🃏\n\nВідкривай картки, знаходь пари, збирай зірки ⭐\nРівні нескінченні: кожен генерується заново.\n\nНатисни «Почати», щоб грати!',
});
await call('setMyShortDescription', { short_description: 'Гра на пам’ять. Нескінченні рівні 🃏' });
