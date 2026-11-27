# Задачи: Бот-каталог

**План**: [plan.md](plan.md) | `[P]` — можно параллельно

## Фаза 1 — Основа
- [x] Т01 `package.json`, `.gitignore`, `.env.example`, папки
- [x] Т02 [P] `src/config.mjs`, `src/log.mjs`, `src/owner.mjs` (по образцу COD Ассистента)
- [x] Т03 [P] `src/telegram.mjs` — call, getUpdates, sendMessage/sendPhoto (multipart), editMessageText/Media/ReplyMarkup, deleteMessage, answerCallbackQuery
- [x] Т04 [P] Демо-данные: `shop.json`, `catalog/catalog.json` (15 товаров), фото `catalog/photos/` + `tools/make-demo-photos.mjs`, `assets/avatar.png`

## Фаза 2 — Логика (тесты первыми)
- [x] Т05 [P] `src/format.mjs` + тесты: HTML-экранирование, деньги, обрезка подписи, поиск
- [x] Т06 [P] `src/store.mjs` + тесты: проверка shop/catalog (id, цены, варианты), перечитывание, запись с копией
- [x] Т07 [P] `src/sessions.mjs` + тесты: корзина (добавить, ±, потолки, очистка), сохранение
- [x] Т08 [P] `src/orders.mjs` + тесты: номер, суммы и доставка, переходы статусов, лимит 5/час, статистика
- [x] Т09 `src/screens.mjs` + тесты: все callback ≤ 64 байт, подписи ≤ 1024, «нет в наличии», страницы

## Фаза 3 — Бот
- [x] Т10 `src/photos.mjs`, `src/renderer.mjs` — фото с кэшем file_id, правка/замена сообщения
- [x] Т11 `src/checkout.mjs` — шаги оформления
- [x] Т12 `src/handlers.mjs` — команды, кнопки, поиск, владелец, очередь на пользователя
- [x] Т13 `src/profile.mjs` — имя, описания, команды (общие и для владельца)
- [x] Т14 `src/fake-telegram.mjs` + `tests/flow.test.mjs` — полная покупка и статусы на поддельном Telegram
- [x] Т15 `bot.mjs` — страница + опрос, перезапуск при смене токена, 409/401

## Фаза 4 — Страницы
- [x] Т16 `src/setup-server.mjs` + `setup/index.html` — подключение, магазин, каталог (фото), заказы
- [x] Т17 `src/emulator.mjs` + `emulator/index.html` — два телефона на /emulator того же сервера (отдельный порт не нужен)

## Фаза 5 — Сдача
- [x] Т18 `start-bot.cmd`, `start-bot-hidden.vbs`, `start-emulator.cmd`, `README.md`
- [x] Т19 Проверка: `node --test`, эмулятор и страница настройки в браузере (375 / 1440), консоль без ошибок
- [x] Т20 Ревью (qa-reviewer): 2 блокирующих, 11 важных, 15 мелких — исправлены, регрессионные тесты в `tests/review-fixes.test.mjs` (28/28)
- [ ] Т21 Живая проверка с токеном владельца — ждёт пользователя
- [ ] Т22 COD: журнал, projects.md, уроки, память
