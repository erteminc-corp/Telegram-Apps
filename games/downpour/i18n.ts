const UK = {
  tag: "Дезматч у нічному порту під дощем", friend: "Грати з другом", code: "Маю код", bots: "Бій з ботами", settings: "Налаштування", loading: "Завантаження", failed: "Не вдалося завантажити гру", retry: "Ще раз", back: "Назад",
  room: "Кімната", roomHint: "Надішли другу посилання або скажи код", send: "Надіслати другу", copy: "Скопіювати посилання", copied: "Скопійовано", waiting: "Чекаємо на друга", linking: "З'єднуємося", noNet: "Немає зв'язку. Перевір інтернет", withBots: "Боти в кімнаті", none: "без ботів",
  enter: "Код кімнати", join: "Увійти", looking: "Шукаємо кімнату", noRoom: "Кімнати поки не видно. Нехай друг не закриває гру", full: "У кімнаті вже двоє", invite: "Виходь на бій у «Зливі». Код кімнати:",
  botsN: "Скільки ботів", skill: "Складність", s0: "легко", s1: "звичайно", s2: "важко", start: "У бій",
  name: "Ім'я", gfx: "Графіка", auto: "авто", low: "мінімум", medium: "середня", high: "висока", sound: "Звуки", musicV: "Музика", haptic: "Вібрація", assist: "Допомога з прицілом", on: "є", off: "немає", showFps: "Показувати FPS",
  move: "рух", aim: "приціл і вогонь", take: "Взяти", you: "Ти", friendN: "Друг", bot: "Бот", respawn: "Повернешся за", killedBy: "Тебе збив", self: "Власна вибухівка", youKilled: "Збито", lost: "Друг не на зв'язку", lostHint: "Чекаємо, поки повернеться", left: "Друг вийшов з гри", direct: "напряму", relay: "через ретранслятор",
  pause: "Пауза", resume: "Продовжити", quit: "Вийти", win: "Перемога", lose: "Поразка", draw: "Нічия", again: "Реванш", home: "У меню", waitAgain: "Чекаємо на друга", kills: "збито", deaths: "смертей", firstTo: "Гра до", secs: "с", s_2: "Подвійне", s_3: "Потрійне", s_5: "Злива", go: "Бій",
  w_pistol: "Пістолет", w_smg: "Пістолет-кулемет", w_shotgun: "Дробовик", w_rifle: "Автомат", w_sniper: "Снайперська", w_launcher: "Гранатомет", w_medkit: "Аптечка", w_armour: "Броня", w_grenades: "Гранати", w_grenade: "Граната", w_barrel: "Бочка",
};
const EN: typeof UK = {
  tag: "Deathmatch in a port at night, in the rain", friend: "Play with a friend", code: "I have a code", bots: "Fight bots", settings: "Settings", loading: "Loading", failed: "The game did not load", retry: "Try again", back: "Back",
  room: "Room", roomHint: "Send your friend the link or tell them the code", send: "Send to a friend", copy: "Copy link", copied: "Copied", waiting: "Waiting for your friend", linking: "Connecting", noNet: "No connection. Check your internet", withBots: "Bots in the room", none: "no bots",
  enter: "Room code", join: "Join", looking: "Looking for the room", noRoom: "The room is not visible yet. Your friend should keep the game open", full: "The room already has two players", invite: "Fight me in Zlyva. Room code:",
  botsN: "How many bots", skill: "Difficulty", s0: "easy", s1: "normal", s2: "hard", start: "Fight",
  name: "Name", gfx: "Graphics", auto: "auto", low: "minimum", medium: "medium", high: "high", sound: "Sounds", musicV: "Music", haptic: "Vibration", assist: "Aim help", on: "on", off: "off", showFps: "Show FPS",
  move: "move", aim: "aim and fire", take: "Take", you: "You", friendN: "Friend", bot: "Bot", respawn: "Back in", killedBy: "Taken down by", self: "Your own explosive", youKilled: "Down", lost: "Your friend lost connection", lostHint: "Waiting for them to return", left: "Your friend left the game", direct: "direct", relay: "through a relay",
  pause: "Paused", resume: "Resume", quit: "Leave", win: "Victory", lose: "Defeat", draw: "Draw", again: "Rematch", home: "To menu", waitAgain: "Waiting for your friend", kills: "kills", deaths: "deaths", firstTo: "First to", secs: "s", s_2: "Double", s_3: "Triple", s_5: "Downpour", go: "Fight",
  w_pistol: "Pistol", w_smg: "Submachine gun", w_shotgun: "Shotgun", w_rifle: "Rifle", w_sniper: "Sniper rifle", w_launcher: "Launcher", w_medkit: "First aid kit", w_armour: "Armour", w_grenades: "Grenades", w_grenade: "Grenade", w_barrel: "Barrel",
};
export type Key = keyof typeof UK;
let cur = UK; export let lang: "uk" | "en" = "uk";
export function setLang(l: "uk" | "en"): void { lang = l; cur = l === "uk" ? UK : EN; document.documentElement.lang = l; }
export const t = (k: Key): string => cur[k];
