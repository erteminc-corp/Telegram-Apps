# Бот Luma

Маленька програма бота на Cloudflare Workers (безкоштовно). Вона відповідає на
`/start` і `/play` обкладинкою з великою кнопкою «🎮 Грати», а на `/help`
коротким поясненням. Ще вона один раз налаштовує команди, кнопку меню та опис бота.

## Налаштування з iPhone (один раз)
1. **Cloudflare.** Зареєструйтесь на dash.cloudflare.com. Далі: My Profile → API Tokens →
   Create Token → шаблон «Edit Cloudflare Workers» → Create. Скопіюйте токен.
   Account ID видно на сторінці Workers & Pages (праворуч).
2. **GitHub.** Репозиторій → Settings → Secrets and variables → Actions → New repository secret.
   Додайте три секрети:
   - `BOT_TOKEN`: токен бота з @BotFather
   - `CLOUDFLARE_API_TOKEN`: токен з кроку 1
   - `CLOUDFLARE_ACCOUNT_ID`: Account ID з кроку 1
3. **Запуск.** Actions → «Deploy Telegram bot» → Run workflow.
   Коли з'явиться зелена галочка, напишіть боту `/start`.

Після кожної зміни в папці `bot/` бот оновлюється сам.
