# Бот Luma (Telegram Serverless)

Код бота живе прямо в Telegram, сервер не потрібен. Файл `handlers/message.js`
відповідає на `/start` і `/play` обкладинкою з кнопкою «🎮 Грати» по центру чату,
а на `/help` правилами гри.

## Як увімкнути з iPhone
1. @BotFather → ваш бот → **Serverless** → увімкнути.
2. **Handlers** → створити хендлер `message` → вставити весь вміст `handlers/message.js` → Save.
3. Написати боту `/start`.

Пізніше, з комп'ютера: `npx tgcloud pull` / `npx tgcloud push` (токен у Serverless → CLI Access).
