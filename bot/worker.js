// Luma bot: a tiny Telegram webhook on Cloudflare Workers (free plan).
// It answers /start and /play with the cover picture and a big "Play" button
// that opens the game, and /help with a short how-to.
//
// Secrets (set by .github/workflows/bot.yml): BOT_TOKEN.
// Vars (wrangler.toml): GAME_URL, COVER_URL.

const enc = new TextEncoder();

// Telegram sends this header on every webhook call; derived from the token so
// there is one less secret to manage.
async function webhookSecret(token) {
  const hash = await crypto.subtle.digest('SHA-256', enc.encode('luma-webhook:' + token));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 48);
}

async function tg(env, method, body) {
  const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return r.json();
}

const playButton = (env, text = '🎮 Грати') => ({
  inline_keyboard: [[{ text, web_app: { url: env.GAME_URL } }]],
});

async function sendWelcome(env, chatId, name) {
  const caption =
    `<b>Привіт${name ? ', ' + escapeHtml(name) : ''}! Це Luma</b> 🃏\n\n` +
    'Гра на пам’ять: відкривай картки та знаходь однакові пари.\n' +
    '⭐ Збирай до трьох зірок за рівень\n' +
    '♾ Рівні нескінченні: кожен генерується заново\n\n' +
    'Натискай кнопку нижче 👇';
  const res = await tg(env, 'sendPhoto', {
    chat_id: chatId,
    photo: env.COVER_URL,
    caption,
    parse_mode: 'HTML',
    reply_markup: playButton(env),
  });
  // If the picture can't be fetched, still send the button.
  if (!res.ok) {
    await tg(env, 'sendMessage', { chat_id: chatId, text: caption, parse_mode: 'HTML', reply_markup: playButton(env) });
  }
}

const HELP =
  '<b>Як грати</b>\n' +
  '1. Відкривай по дві картки.\n' +
  '2. Однакові залишаються відкритими і тьмяніють з ✓.\n' +
  '3. Знайди всі пари за найменшу кількість ходів, щоб отримати ⭐⭐⭐.\n\n' +
  '<b>Правила рівнів</b>\n' +
  '👀 Підглядання: на старті все видно на мить\n' +
  '⏱ На час: встигни до кінця таймера\n' +
  '🔀 Перемішування: кожні 3 помилки картки міняються місцями\n' +
  '🎭 Схожі пари: розрізняй за кольором\n' +
  '🔄 Оберти: фігури повернуті\n\n' +
  '🔈 На iPhone вимкни беззвучний режим, щоб чути звуки.';

function escapeHtml(s) {
  return s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
}

async function handleUpdate(env, update) {
  const msg = update.message;
  if (!msg || !msg.text || msg.chat.type !== 'private') return;
  const cmd = msg.text.trim().split(/[\s@]/)[0].toLowerCase();
  if (cmd === '/help') {
    await tg(env, 'sendMessage', { chat_id: msg.chat.id, text: HELP, parse_mode: 'HTML', reply_markup: playButton(env) });
  } else {
    // /start, /play and any other text all lead to the game.
    await sendWelcome(env, msg.chat.id, cmd === '/start' ? msg.from?.first_name : '');
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/webhook') {
      const expected = await webhookSecret(env.BOT_TOKEN);
      if (request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== expected) {
        return new Response('forbidden', { status: 403 });
      }
      const update = await request.json();
      try {
        await handleUpdate(env, update);
      } catch (e) {
        console.error(e);
      }
      return new Response('ok');
    }
    return new Response('Luma bot is running.');
  },
};

export { webhookSecret };
