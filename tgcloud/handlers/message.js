// Luma bot on Telegram Serverless (BotFather > your bot > Serverless > Handlers).
// Answers /start and /play with the cover picture and a big "🎮 Грати" button
// that opens the game right in the chat, and /help with the rules.
import { api } from 'sdk';

const GAME_URL = 'https://erteminc-corp.github.io/Telegram-Apps/games/luma/';
const COVER_URL = 'https://erteminc-corp.github.io/Telegram-Apps/media/luma-cover.png';

const playButton = {
  inline_keyboard: [[{ text: '🎮 Грати', web_app: { url: GAME_URL } }]],
};

const escapeHtml = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

function welcome(name) {
  return (
    `<b>Привіт${name ? ', ' + escapeHtml(name) : ''}! Це Luma</b> 🃏\n\n` +
    'Гра на пам’ять: відкривай картки та знаходь однакові пари.\n' +
    '⭐ Збирай до трьох зірок за рівень\n' +
    '♾ Рівні нескінченні: кожен генерується заново\n\n' +
    'Натискай кнопку нижче 👇'
  );
}

const HELP =
  '<b>Як грати</b>\n' +
  '1. Відкривай по дві картки.\n' +
  '2. Знайдені пари тьмяніють і отримують ✓.\n' +
  '3. Знайди всі пари за найменшу кількість ходів, щоб отримати ⭐⭐⭐.\n\n' +
  '<b>Правила рівнів</b>\n' +
  '👀 Підглядання: на старті все видно на мить\n' +
  '⏱ На час: встигни до кінця таймера\n' +
  '🔀 Перемішування: кожні 3 помилки картки міняються місцями\n' +
  '🎭 Схожі пари: розрізняй за кольором\n' +
  '🔄 Оберти: фігури повернуті\n\n' +
  '🔈 На iPhone вимкни беззвучний режим, щоб чути звуки.';

export default async function (message) {
  if (!message.text || message.chat.type !== 'private') return;
  const chat_id = message.chat.id;
  const cmd = message.text.trim().split(/[\s@]/)[0].toLowerCase();

  if (cmd === '/help') {
    await api.sendMessage({ chat_id, text: HELP, parse_mode: 'HTML', reply_markup: playButton });
    return;
  }

  // /start, /play and any other text all lead to the game.
  const caption = welcome(cmd === '/start' ? message.from?.first_name : '');
  try {
    await api.sendPhoto({ chat_id, photo: COVER_URL, caption, parse_mode: 'HTML', reply_markup: playButton });
  } catch (e) {
    // If the picture can't be fetched, still send the button.
    await api.sendMessage({ chat_id, text: caption, parse_mode: 'HTML', reply_markup: playButton });
  }
}
