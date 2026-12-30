import type { Card, Rule } from "./sim";

export type Lang = "uk" | "en";
type Two = [uk: string, en: string];

const T = {
  title: ["Рефрен", "Refrain"],
  tag: ["Тікай від себе вчорашнього. З твого сліду складається музика.", "Outrun your own past. Your trail becomes the music."],
  play: ["Грати", "Play"],
  best: ["Рекорд", "Best"],
  daily: ["Трек дня", "Daily track"],
  dailyNew: ["Новий сьогодні", "New today"],
  today: ["Сьогодні", "Today"],
  tracks: ["Треки", "Tracks"],
  voices: ["Голоси", "Voices"],
  voicesSub: ["Кожен голос звучить і світиться по-своєму. Натисни, щоб послухати.", "Each voice sounds and glows its own way. Tap to listen."],
  tracksSub: ["Збери потрібну кількість нот. Зірки: пройти, вкластися в кола, жодного разу не зачепитися.", "Collect enough notes. Stars: finish, stay within the laps, never get hit."],
  toNext: ["До голосу «{v}» ще {n}", "{n} more to unlock {v}"],
  allVoices: ["Усі голоси твої", "Every voice is yours"],
  again: ["Ще раз", "Again"],
  next: ["Наступний трек", "Next track"],
  home: ["Меню", "Menu"],
  picture: ["Картинка", "Picture"],
  share: ["Поділитися", "Share"],
  hold: ["Затисни картинку, щоб зберегти", "Press and hold the picture to save it"],
  close: ["Закрити", "Close"],
  record: ["Новий рекорд!", "New best!"],
  toBest: ["До рекорду {n}", "{n} short of your best"],
  firstRun: ["Перша мелодія готова", "Your first tune is ready"],
  done: ["Трек пройдено", "Track complete"],
  failed: ["Зібрано {a} з {b}", "Collected {a} of {b}"],
  laps: ["Кола", "Laps"],
  notes: ["Ноти", "Notes"],
  erased: ["Стерто", "Erased"],
  newVoice: ["Новий голос: {v}", "New voice: {v}"],
  use: ["Увімкнути", "Use it"],
  inUse: ["Увімкнено", "In use"],
  pause: ["Пауза", "Paused"],
  resume: ["Далі", "Resume"],
  restart: ["Почати знову", "Restart"],
  quit: ["Вийти в меню", "Quit to menu"],
  touch: ["Торкнись, щоб продовжити", "Touch to continue"],
  sound: ["Звук", "Sound"],
  haptic: ["Вібрація", "Vibration"],
  eco: ["Економія батареї", "Battery saver"],
  lang: ["Мова", "Language"],
  settings: ["Налаштування", "Settings"],
  silent: ["Якщо на iPhone немає звуку, вимкни беззвучний режим.", "No sound on iPhone? Turn silent mode off."],
  choose: ["Обери одне", "Pick one"],
  ahead: ["Далі: {r}", "Up next: {r}"],
  h1: ["Веди пальцем по екрану та збирай вогники", "Drag anywhere and collect the lights"],
  h2: ["Це ти кілька секунд тому. Не торкайся!", "That's you, seconds ago. Don't touch!"],
  h3: ["Спалах готовий! Коротко торкнись і стирай фантомів", "Flash is ready! Tap once, then erase phantoms"],
  h4: ["Що більше фантомів, то дорожча нота", "More phantoms make every note worth more"],
  goals: ["Цілі", "Goals"],
  goalDone: ["Ціль виконано, +{n} нот", "Goal done, +{n} notes"],
  q_notes: ["Збери нот за забіг: {n}", "Collect {n} notes in one run"],
  q_laps: ["Протримайся кіл: {n}", "Last {n} laps"],
  q_erase: ["Зітри фантомів: {n}", "Erase {n} phantoms"],
  q_near: ["Пройди впритул, разів: {n}", "Slip past closely {n} times"],
  q_clean: ["Кіл без жодного дотику: {n}", "{n} laps without a hit"],
  q_score: ["Набери очок за забіг: {n}", "Score {n} in one run"],
  shareText: ["Мій результат у «Рефрені»: {n}. Побий, якщо зможеш!", "I scored {n} in Refrain. Can you beat it?"],
  lockedTrack: ["Спершу пройди попередні", "Finish the earlier ones first"],
} satisfies Record<string, Two>;

export type Key = keyof typeof T;
export let lang: Lang = "uk";
export function setLang(l: Lang) { lang = l; document.documentElement.lang = l; }
const pick = (t: Two) => t[lang === "uk" ? 0 : 1];
export function t(k: Key, v: Record<string, string | number> = {}): string {
  return pick(T[k]).replace(/\{(\w+)\}/g, (_, n) => String(v[n] ?? ""));
}

const RULE: Record<Rule, [name: Two, how: Two]> = {
  pillars: [["Стовпи", "Pillars"], ["Фантоми проходять крізь них, а ти ні", "Phantoms pass through them. You don't"]],
  bar: [["Маятник", "Pendulum"], ["Обходь червоний промінь", "Stay clear of the red beam"]],
  mirror: [["Близнюки", "Twins"], ["Кожен фантом має дзеркального двійника", "Every phantom has a mirrored twin"]],
  rings: [["Кола на воді", "Ripples"], ["Проходь крізь розриви в колах", "Slip through the gaps in the rings"]],
  well: [["Тяжіння", "Gravity"], ["Центр тягне до себе. Не впади", "The centre pulls you in. Don't fall"]],
  dark: [["Темрява", "Darkness"], ["Далеких фантомів видно лише в такт", "Far phantoms show only on the beat"]],
  wrap: [["Без стін", "No walls"], ["Вийди за край і з'явишся навпроти", "Leave one edge, enter the opposite one"]],
  reverse: [["Навпаки", "Backwards"], ["Щодругого кола минуле йде назад", "Every other lap the past runs backwards"]],
};
export const ruleName = (r: Rule) => pick(RULE[r][0]);
export const ruleHow = (r: Rule) => pick(RULE[r][1]);

const CARD: Record<Card, [name: Two, what: Two]> = {
  heart: [["Життя", "Life"], ["Плюс одне серце", "One more heart"]],
  forget: [["Забуття", "Forget"], ["Три найстаріші фантоми зникнуть", "The three oldest phantoms vanish"]],
  magnet: [["Магніт", "Magnet"], ["Вогники ловляться здалеку", "Catch lights from farther away"]],
  small: [["Голка", "Needle"], ["Тебе важче зачепити", "You are harder to hit"]],
  swift: [["Вітер", "Wind"], ["Швидкість більша на 12%", "Move 12% faster"]],
  charge: [["Іскра", "Spark"], ["Спалах заряджається швидше", "Flash charges faster"]],
  long: [["Довгий спалах", "Long flash"], ["Спалах триває на 1,5 с довше", "Flash lasts 1.5 s longer"]],
  extra: [["Ще вогник", "Extra light"], ["На полі більше вогників", "More lights on the field"]],
  gold: [["Золото", "Gold"], ["Деякі вогники дають утричі більше", "Some lights are worth triple"]],
  soft: [["М'який вхід", "Soft entry"], ["Фантоми довше безпечні на початку кола", "Phantoms stay harmless longer each lap"]],
};
export const cardName = (c: Card) => pick(CARD[c][0]);
export const cardWhat = (c: Card) => pick(CARD[c][1]);
