# План: Mini App магазина с режимом регулируемых товаров

**Спека**: [spec.md](spec.md) | **Дата**: 2026-10-22 | **Памятка по праву**: [docs/legal/canada-vaping.md](../../docs/legal/canada-vaping.md)

## Технический контекст
- **Backend**: существующий Node.js 24 (на машине 24.20, нужен ≥ 22.13 из-за `node:sqlite`), ES-модули, без npm-зависимостей — как и сейчас. Добавляются модули, существующие почти не трогаются.
- **Frontend (Mini App)**: Vite 6 + React 19 + TypeScript 5, `react-router` 7; SDK — официальный `telegram-web-app.js` с типами `@twa-dev/types`; тесты Vitest + Testing Library. Зависимости только в `webapp/` (dev), сборка `webapp/dist` раздаётся бэкендом.
- **Хранение**: каталог — `catalog/catalog.json` + фото (как сейчас); заказы, покупатели, проверки возраста, настройки режима, журнал — SQLite `data/shop.db` через `node:sqlite`.
- **Хостинг**: VPS (Ubuntu), Caddy (авто-HTTPS Let's Encrypt), systemd; бот — long polling, вебхук не нужен. Для проверки с телефона до VPS — `cloudflared tunnel --url http://localhost:8806` (бесплатно, без аккаунта).
- **Проверка**: `node --test`, Vitest, страница в браузере 375/430 px с подменой `window.Telegram.WebApp`, затем телефон через туннель.

## Провинция: Онтарио (подтверждено 2026-10-23)
Правила из раздела 6 памятки попадают в `src/compliance/provinces.mjs` записью `ON`: возраст 19, онлайн-продажа разрешена, проверка возраста при заказе (шлюз + документ) и при вручении (Canada Post Proof of Age 19 или курьер с проверкой), вкусовые классы `tobacco` и `mint-menthol` (класс `other` — только при `specialtyVapeStore: true` и отметке «PHU подтвердил онлайн»), никотин ≤ 20 мг/мл, акцизная марка `CA-ON`, HST 13 % на товары и доставку, зона доставки — только Онтарио. Остальные провинции — `onlineSales: 'closed'`.

## Проверка по конституции (v1.1.0 от 2026-10-23)
- I «Шаблон под любого клиента» — режим регулируемых товаров включается в `shop.json` (`regulated`), для обычных магазинов Mini App работает без шлюза и полей соответствия. ✔
- IV «Админка локально или по проверенному initData» — админка в Mini App доступна только владельцу по проверенному `initData`; локальная страница остаётся. ✔
- V «Без лишних зависимостей» — бэкенд без зависимостей (`node:sqlite` встроен); зависимости сборки только в `webapp/`. ✔
- VII «Проверяемость без токена» — Mini App открывается в обычном браузере с подменой SDK и подписанным dev-`initData` (`tools/dev-init-data.mjs`). ✔
- VIII «Регулируемые товары — только с подтверждением» — флаги функций и чек-лист в настройках, проверка товаров в `catalog-check.mjs`, шифрование документов. ✔

## Устройство

```
tg-catalog-bot/
├─ bot.mjs                         [правка] запуск публичного сервера, если задан PUBLIC_URL
├─ shop.json                       [расширение] currency CAD, locale, publicUrl, regulated {…}, taxes
├─ catalog/catalog.json            [расширение] поля соответствия у товаров (совместимо со старым форматом)
├─ src/
│  ├─ store.mjs                    [правка] проверка новых полей shop/catalog, если включён regulated
│  ├─ orders.mjs                   [правка] тот же интерфейс, хранение → SQLite; поля провинции и налогов
│  ├─ profile.mjs                  [правка] setChatMenuButton web_app при publicUrl
│  ├─ handlers.mjs                 [правка] /start: инлайн-кнопка «Открыть магазин» (web_app), команда /shop
│  ├─ photo-upload.mjs             [вынос] проверка картинок и сохранение фото — общее для локальной страницы и админки Mini App
│  ├─ admin-routes.mjs             [правка] использует photo-upload.mjs
│  ├─ db/
│  │  ├─ database.mjs              открытие node:sqlite, миграции, транзакции
│  │  ├─ migrations/001-orders.sql, 002-customers.sql, 003-age-checks.sql, 004-settings-audit.sql
│  │  └─ import-json.mjs           разовый перенос data/orders.json
│  ├─ compliance/
│  │  ├─ provinces.mjs             таблица провинций: возраст, доставка, вкусы, налоги, марка, статус проверки
│  │  ├─ rules.mjs                 canSellTo, minAge, productAllowed, taxLines, deliveryOptions
│  │  ├─ catalog-check.mjs         проверка товара: никотин ≤ 20, марка, вкус, слова Приложения 3, мед. заявления
│  │  ├─ age-verification.mjs      статусы, шифрование и удаление файлов, сроки хранения
│  │  └─ health-warnings.mjs       тексты предупреждений (en/fr) из списка Health Canada
│  └─ webapp/
│     ├─ init-data.mjs             parseInitData, validateInitData (HMAC-SHA256, auth_date, timingSafeEqual)
│     ├─ auth.mjs                  заголовок Authorization: tma → user; проверка владельца
│     ├─ public-server.mjs         node:http на PUBLIC_PORT: статика webapp/dist, /api/app/*, CSP, лимиты, rate limit
│     ├─ app-routes.mjs            покупатель: shop, catalog (по правилам провинции), me, gate, cart, orders, verify
│     ├─ admin-routes.mjs          владелец: заказы и статусы, очередь проверок, каталог и фото (reuse admin-routes), настройки, чек-лист
│     └─ i18n.mjs                  тексты сообщений в чат на en/ru
├─ webapp/                         Mini App (Vite + React + TypeScript)
│  ├─ package.json  vite.config.ts  tsconfig.json  index.html (telegram-web-app.js в <head>)
│  └─ src/
│     ├─ main.tsx  App.tsx          маршруты, провайдеры (Telegram, Session, Cart, i18n)
│     ├─ telegram/webapp.ts         обёртка SDK: ready/expand/theme/MainButton/BackButton/haptic/CloudStorage; mock.ts для браузера
│     ├─ api/client.ts  types.ts    fetch с initData, типы ответов (общие с сервером)
│     ├─ i18n/en.ts  ru.ts  index.ts
│     ├─ state/session.tsx  cart.tsx
│     ├─ pages/Gate  Home  Category  Product  Search  Cart  Checkout  OrderPlaced  Orders  Verify  Profile
│     ├─ pages/admin/Dashboard  Orders  OrderDetail  AgeChecks  Catalog  ProductEdit  Compliance  Checklist
│     ├─ components/ProductCard  CategoryChips  SearchBar  QuantityStepper  HealthWarning  PriceTag  TaxLines  StatusBadge  BottomBar  EmptyState  Skeleton
│     ├─ styles/tokens.css  base.css  (цвета из var(--tg-theme-*), safe-area)
│     └─ test/gate.test.tsx  cart.test.tsx  taxes.test.ts
├─ tools/dev-init-data.mjs         подписанный initData для проверки в обычном браузере (тем же алгоритмом)
├─ tests/init-data.test.mjs  compliance.test.mjs  app-api.test.mjs  admin-api.test.mjs  db.test.mjs  age-verification.test.mjs
├─ deploy/Caddyfile  tg-shop.service  README.md  (+ .env.example: PUBLIC_URL, PUBLIC_PORT, DATA_KEY)
├─ docs/legal/canada-vaping.md     памятка и чек-лист запуска
└─ docs/privacy-policy.md          политика конфиденциальности (черновик для юриста)
```

## API Mini App (`/api/app`, все запросы с `Authorization: tma <initData>`)
| Метод | Назначение |
|---|---|
| `GET /me` | пользователь, провинция, статус шлюза и проверки возраста, владелец ли |
| `POST /gate` | `{ province, confirmed }` → статус; провинция вне зоны → `allowed: false` |
| `GET /shop` | название, тексты, доставка, оплата, валюта, предупреждения |
| `GET /catalog?province=` | разделы и товары, прошедшие правила провинции (403 без шлюза) |
| `GET /search?q=` | поиск по названию, описанию, бренду |
| `GET /cart` · `PUT /cart` | корзина (общая с ботом) |
| `POST /orders` | создать заказ; ответ — номер или причина отказа (возраст, провинция, состав изменился, лимит) |
| `GET /orders` | мои заказы |
| `POST /verify` (бинарное тело) | фото документа → заявка |
| `POST /me/delete` | обезличить мои данные (заказы остаются для учёта) |
| `GET /admin/summary` · `GET /admin/orders` · `POST /admin/orders/:n/status` | владелец |
| `GET /admin/age-checks` · `GET /admin/age-checks/:id/image` · `POST /admin/age-checks/:id/decide` | владелец |
| `GET/POST /admin/catalog` · `POST /admin/photo` | владелец, та же проверка, что и локальная страница |
| `GET/POST /admin/compliance` · `GET/POST /admin/checklist` | владелец |

## Данные (SQLite)
- `customers(telegram_id PK, name, phone, address, province, age_status, gate_confirmed_at, created_at, updated_at)`
- `age_checks(id PK, telegram_id, file_name, status, reason, decided_by, created_at, decided_at)`
- `orders(number PK, telegram_id, chat_id, source, province, status, items_json, items_total, delivery_json, delivery_price, tax_lines_json, total, currency, payment_json, name, phone, address, comment, age_status_at_order, owner_message_id, created_at)`; `order_history(number, status, at)`
- `settings(key PK, value_json)` — чек-лист запуска и служебные флаги; сам режим `regulated` (провинция, юрлицо, флаги функций, зоны) живёт в `shop.json`, чтобы его видела и локальная страница настройки, а копии оставались в `data/backups/`
- `audit(id, actor, action, subject, at)` — кто менял статусы и решения

## Безопасность
- `initData`: HMAC по алгоритму Telegram, `auth_date` ≤ 24 ч, `timingSafeEqual`; при ошибке — 401 без деталей.
- Публичный сервер: только `/app/*` и `/api/app/*`; CSP (`frame-ancestors https://web.telegram.org https://*.telegram.org`, скрипты только свои и telegram.org); `X-Content-Type-Options`, `Referrer-Policy: no-referrer`; тело JSON ≤ 512 КБ, фото ≤ 5 МБ только JPEG/PNG/WebP (проверка по байтам, как сейчас); не больше 60 запросов в минуту на пользователя и 5 заказов в час.
- Документы: папка `data/private/` вне веб-корня, имена случайные, AES-256-GCM с ключом `DATA_KEY` из `.env`; удаление после решения, нерассмотренные — через 30 дней.
- Журнал без персональных данных; токен маскируется (как сейчас).

## Деплой
1. VPS с Ubuntu, Node 22+, домен (A-запись) — покупает владелец.
2. `deploy/Caddyfile`: `shop.example.ca { reverse_proxy localhost:8806 }` — сертификат Caddy получает сам.
3. `deploy/tg-shop.service` (systemd): `node bot.mjs --no-browser`, перезапуск при падении, `WorkingDirectory` — папка бота.
4. `.env`: `BOT_TOKEN`, `PUBLIC_URL=https://shop.example.ca`, `PUBLIC_PORT=8806`, `DATA_KEY`.
5. Сборка фронтенда на машине разработчика: `npm run build` в `webapp/` → `webapp/dist` копируется на сервер (на сервере npm не нужен).
6. Резервные копии `data/` (SQLite + фото) ежедневно; локальная страница настройки — через SSH-туннель.
7. BotFather: `/newapp` → прямая ссылка `t.me/<бот>/shop`; кнопка меню выставляется ботом сама.

## Фазы и шаги

| Фаза | Шаги | Готово, когда |
|---|---|---|
| 0. Право | Пользователь называет провинцию → заполняю её строку в памятке по первоисточникам (закон, регулятор, налоги), чек-лист запуска, черновик политики конфиденциальности | у каждой функции есть флаг и условие включения |
| 1. Spec Kit | `/speckit-clarify` (если нужно) → `/speckit-tasks` по этому плану → `/speckit-analyze`; поправки в конституцию | `tasks.md` принят |
| 2. Бэкенд-основа | `init-data.mjs` + тест по известному вектору; `public-server.mjs`; `app-routes.mjs` только чтение (`me`, `shop`, `catalog`); расширение `shop.json`/`store.mjs` | `node --test` зелёный, каталог отдаётся по подписанному `initData` |
| 3. Фронтенд-основа | Vite + React + TS, обёртка SDK и mock, тема Telegram, экраны Gate / Home / Category / Product / Search | в браузере на 375 px и в Telegram через туннель |
| 4. Соответствие | `provinces.mjs`, `rules.mjs`, `catalog-check.mjs`, `health-warnings.mjs`; фильтрация каталога; предупреждения на экранах | тесты правил; товар с нарушением не виден и не сохраняется |
| 5. Корзина и заказ | `cart`, `Checkout` с MainButton, налоги провинции, доставка с проверкой документа, оплата при получении / e-Transfer, `POST /orders` → `notifyOwner`, `Orders` | заказ из Mini App у владельца в Telegram и в `/admin` бота |
| 6. База и проверка возраста | `db/` + миграции + импорт `orders.json`; `age-verification.mjs`; экран `Verify`; очередь в админке | документ шифруется, после решения удалён; заказ ждёт проверки |
| 7. Админка | `admin-routes.mjs`, страницы admin/*: заказы, проверки, каталог и фото, настройки режима, чек-лист | владелец правит каталог с телефона; чужим — 403 |
| 8. Бот | кнопка меню, `/start` с web_app-кнопкой, тексты в чат en/ru, `/newapp` в BotFather | Mini App открывается тремя способами |
| 9. Деплой | Caddyfile, systemd, `.env.example`, README, резервные копии; прогон на VPS | HTTPS-адрес открывается в Telegram с телефона |
| 10. Проверка и сдача | `node --test`, Vitest, 375/430 px, тёмная/светлая тема, ревью командой агентов, `/speckit-converge`; COD: журнал, projects, уроки | все критерии успеха спеки |

Оценка: фазы 2–5 — одна длинная сессия, 6–9 — вторая, 10 — полдня. Реальный запуск продаж — только после фазы 0 и чек-листа.

## Риски
- Провинция окажется с запретом онлайн-продаж (QC, NB, PE) — тогда остаётся витрина с самовывозом или проект не стартует.
- Онлайн-оплата недоступна в принципе — покупатель платит при получении или переводом; это снижает конверсию, но законно.
- Федеральные правила онлайн-проверки возраста могут выйти во время работы — модуль проверки сделан заменяемым.
- Каталог клиента может содержать товары без канадской акцизной марки — витрина их не покажет, нужно объяснить владельцу заранее.
- Bot API 10.2 (июль 2026) по одному источнику ограничивает вызовы Mini App с чужих доменов — приложение и API живут на одном домене.
