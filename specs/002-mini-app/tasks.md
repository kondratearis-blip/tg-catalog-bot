# Задачи: Mini App магазина с режимом регулируемых товаров (Онтарио)

**Вход**: [spec.md](spec.md), [plan.md](plan.md), [памятка по праву](../../docs/legal/canada-vaping.md), конституция v1.1.0

**Тесты**: нужны по спеке (ТР-09) — `node --test` для бэкенда, Vitest для фронтенда; тест пишется в той же задаче, что и модуль, или отдельной задачей перед интеграцией.

**Формат**: `- [ ] T### [P] [US#] описание с путём к файлу` · `[P]` — можно параллельно (разные файлы, нет зависимостей) · `[US#]` — история из спеки

## Фаза 1 — Подготовка

- [x] T001 Каркас `webapp/`: `webapp/package.json` (react 19, react-dom, react-router 7, typescript 5, vite 6, @vitejs/plugin-react, @twa-dev/types, vitest, @testing-library/react, jsdom), `webapp/vite.config.ts` (base `/app/`, dev-proxy `/api` → `http://localhost:8806`), `webapp/tsconfig.json`, `webapp/index.html` с `<script src="https://telegram.org/js/telegram-web-app.js?64">` в `<head>`
- [x] T002 [P] `.env.example` + `src/config.mjs`: переменные `PUBLIC_URL`, `PUBLIC_PORT` (по умолчанию 8806), `DATA_KEY` (32 байта base64); `loadConfig()` их читает
- [x] T003 [P] Корневой `package.json`: скрипты `webapp:dev`, `webapp:build`, `webapp:test`; `.gitignore`: `webapp/node_modules`, `webapp/dist`, `data/private/`
- [x] T004 [P] `shop.json` + `validateShop` в `src/store.mjs`: новые поля `locale` (`en`/`ru`), `publicUrl` (https), `regulated` `{ kind: 'vaping', country: 'CA', province: 'ON', sellerLegalName, businessNumber, specialtyVapeStore: false, phuConfirmedOnlineFlavours: false, shipProvinces: ['ON'], flags: { checkout, delivery, onlinePayment }, checklist: {} }`; старый формат без `regulated` остаётся валидным; `currency` для демо-магазина Онтарио — `CAD`
- [x] T005 [P] `catalog/catalog.json` + `validateCatalog` в `src/store.mjs`: поля товара `brand` (≤ 40), `regulated` `{ nicotineMgPerMl: 0–20, volumeMl: 0.1–100, flavourClass: 'tobacco' | 'mint-menthol' | 'other', exciseStamp: /^CA(-[A-Z]{2})?$/, hasLithiumBattery: boolean }` — обязательны, когда `shop.regulated` включён; иначе игнорируются

## Фаза 2 — Основа (блокирует все истории)

- [x] T006 `src/webapp/init-data.mjs`: `parseInitData(raw)`, `validateInitData(raw, botToken, { maxAgeSec = 86400, now })` по алгоритму Telegram (`secret = HMAC_SHA256(key 'WebAppData', token)`, `data_check_string` по отсортированным ключам через `\n`, сравнение `timingSafeEqual`, проверка `auth_date`); `signInitData(fields, token)` для тестов и dev-режима
- [x] T007 [P] `tests/init-data.test.mjs`: валидная подпись, подмена поля, чужой токен, просроченный `auth_date`, отсутствие `hash`, пользователь из `user` JSON
- [x] T008 [P] `tools/dev-init-data.mjs`: печатает подписанный `initData` для тестового пользователя (токен из `.env` или `DEV_BOT_TOKEN`), чтобы открыть Mini App в обычном браузере
- [x] T009 `src/webapp/auth.mjs`: заголовок `Authorization: tma <initData>` → `{ user, isOwner }` (владелец = `state.ownerId`); 401 без деталей; лимит 60 запросов/мин на пользователя (Map с окном)
- [x] T010 `src/webapp/public-server.mjs`: `node:http` на `PUBLIC_PORT` (все интерфейсы), статика `webapp/dist` под `/app/*` с SPA-fallback и кэшем, `/app/photos/<имя>` через `store.photoPath`, маршрутизация `/api/app/*` (JSON ≤ 512 КБ, бинарные маршруты ≤ 5 МБ), заголовки CSP (`frame-ancestors https://web.telegram.org https://*.telegram.org`, `script-src 'self' https://telegram.org`), `X-Content-Type-Options`, `Referrer-Policy: no-referrer`; 404 на всё остальное
- [x] T011 [P] `src/compliance/provinces.mjs`: таблица провинций; `ON` заполнена по разделу 6 памятки (`minAge: 19`, `onlineSales: 'allowed'`, `deliveryAgeCheck: true`, `flavourClasses: ['tobacco', 'mint-menthol']`, `nicotineMaxMgPerMl: 20`, `exciseStamp: 'CA-ON'`, `taxes: [{ code: 'HST', rate: 0.13, appliesToDelivery: true }]`, `verifiedAt: '2026-10-23'`); остальные — `onlineSales: 'closed'`, `QC/NB/PE` с причиной
- [x] T012 `src/compliance/rules.mjs`: `canSellTo(province, settings)`, `minAge(province)`, `allowedFlavourClasses(province, settings)` (`other` только при `specialtyVapeStore && phuConfirmedOnlineFlavours`), `productAllowed(product, province, settings)`, `taxLines(itemsTotal, deliveryPrice, province)` (целые центы, округление по строке), `deliveryOptions(shop, province)`; + `tests/compliance.test.mjs`
- [x] T013 [P] `src/compliance/catalog-check.mjs`: проверка товара в режиме regulated — никотин 0–20, марка соответствует провинции, вкусовой класс разрешён, в названии/описании нет слов Приложения 3 TVPA (confectionery/dessert/candy/cannabis/soft drink/energy drink и русские аналоги) и медицинских заявлений («helps quit», «healthy», «safe»); результат `{ ok, problems[] }`; подключить в `validateCatalog` (ошибки каталога) и в фильтр витрины; + тесты в `tests/compliance.test.mjs`
- [x] T014 [P] `src/compliance/health-warnings.mjs`: тексты предупреждений en/fr из списка Health Canada для экранов и для сообщений в чат
- [x] T015 `src/db/database.mjs` (`node:sqlite`: открытие `data/shop.db`, `PRAGMA journal_mode=WAL`, миграции из `src/db/migrations/*.sql` по номеру, `transaction(fn)`) + `src/db/migrations/001-orders.sql`, `002-customers.sql`, `003-age-checks.sql`, `004-settings-audit.sql` по разделу «Данные» плана; + `tests/db.test.mjs`
- [x] T016 `src/orders.mjs`: хранение в SQLite при том же интерфейсе (`create`, `setStatus`, `byNumber`, `forUser`, `active`, `all`, `stats`, `unnotified`, `setOwnerMessage`, `reset`), новые поля `source`, `province`, `taxLines`, `ageStatusAtOrder`, `deliveryAgeCheck`; `src/db/import-json.mjs` — разовый импорт `data/orders.json` (файл переименовывается в `orders.json.imported`); существующие тесты `tests/*.test.mjs` проходят без правок
- [x] T017 `src/webapp/i18n.mjs`: тексты сообщений в чат (подтверждение заказа, статусы, решение по документу) на `en` и `ru`, выбор по `language_code` и `shop.locale`
- [x] T018 `bot.mjs`: если задан `PUBLIC_URL` — поднять `public-server.mjs` с зависимостями (`store`, `sessions`, `orders`, `db`, `state`, `bot`, `api`, `log`); ошибка порта не роняет бота
- [x] T019 Каркас фронтенда: `webapp/src/main.tsx`, `App.tsx` (маршруты, провайдеры), `telegram/webapp.ts` (`ready`, `expand`, тема → CSS-переменные, `MainButton`, `BackButton`, `HapticFeedback`, `CloudStorage`), `telegram/mock.ts` (подмена `window.Telegram.WebApp` вне Telegram, initData из `?initData=`), `api/client.ts` (fetch с заголовком `tma`, ошибки 401/403/429), `api/types.ts`, `i18n/en.ts`, `i18n/ru.ts`, `i18n/index.ts`, `styles/tokens.css`, `styles/base.css` (safe-area, 320–430 px)

**Контрольная точка**: `node --test` зелёный, `GET /api/app/me` отвечает по подписанному initData, `npm run webapp:dev` открывает пустое приложение с темой Telegram.

## Фаза 3 — История 1: шлюз возраста и провинции (P1) 🎯 MVP

**Цель**: без подтверждения возраста и допустимой провинции ни один товар не виден.
**Самостоятельная проверка**: открыть приложение → шлюз; выбрать QC → экран «не доставляем»; выбрать ON и подтвердить 19+ → главная; `GET /api/app/catalog` без шлюза → 403.

- [x] T020 [US1] `src/webapp/app-routes.mjs`: `GET /me` (пользователь из initData, запись `customers`, `province`, `gateConfirmedAt`, `ageStatus`, `isOwner`, правила провинции: `minAge`), `POST /gate` `{ province, confirmed }` → `canSellTo`, сохранение в `customers`; все маршруты каталога требуют шлюз (403 `gate-required`)
- [x] T021 [P] [US1] `webapp/src/state/session.tsx` (загрузка `/me`, статус шлюза), `webapp/src/pages/Gate.tsx` (предупреждение Health Canada, выбор провинции, «Мне есть N», экран «не доставляем»), `webapp/src/components/HealthWarning.tsx`
- [x] T022 [US1] Защита маршрутов в `webapp/src/App.tsx`: без шлюза — только `/gate`; ответ 403 `gate-required` от API возвращает на шлюз
- [x] T023 [P] [US1] Тесты: `tests/app-api.test.mjs` (шлюз: QC → `allowed: false`, ON → ok, каталог без шлюза → 403), `webapp/src/test/gate.test.tsx` (текст возраста 19 для ON, 21 для PE, блок для QC)

## Фаза 4 — История 2: каталог, категории, поиск, карточка (P1)

**Цель**: витрина внутри Telegram с темой Telegram и фильтром по правилам провинции.
**Самостоятельная проверка**: товар с `nicotineMgPerMl: 25` или `flavourClass: 'other'` не виден; «нет в наличии» виден, но без кнопки; 375 px без горизонтальной прокрутки.

- [x] T024 [US2] `src/webapp/app-routes.mjs`: `GET /shop` (название, тексты, доставка, оплата, валюта, предупреждения), `GET /catalog` (разделы и товары через `productAllowed` + `catalog-check`, фото как `/app/photos/<имя>`), `GET /search?q=` (`normalizeSearch` по названию, описанию, бренду; ≤ 20 результатов)
- [x] T025 [P] [US2] Компоненты `webapp/src/components/ProductCard.tsx`, `CategoryChips.tsx`, `SearchBar.tsx`, `QuantityStepper.tsx`, `PriceTag.tsx` (CAD, `Intl.NumberFormat('en-CA')`), `Skeleton.tsx`, `EmptyState.tsx`, `BottomBar.tsx`
- [x] T026 [US2] Страницы `webapp/src/pages/Home.tsx` (обложка, категории, товары, поиск), `Category.tsx`, `Search.tsx`, `Product.tsx` (фото, бренд, описание, факты: никотин, объём, вкусовой класс, марка; варианты; количество; `MainButton` «Add to cart»; `BackButton`)
- [x] T027 [P] [US2] Тесты: `tests/app-api.test.mjs` — фильтрация каталога (никотин 25, вкус other, нет марки, нет в наличии), поиск; проверка в браузере 375/430 px, светлая и тёмная тема, консоль без ошибок

## Фаза 5 — История 3: корзина и оформление (P1)

**Цель**: заказ из Mini App с налогами Онтарио и доставкой с проверкой документа приходит владельцу в Telegram.
**Самостоятельная проверка**: заказ виден в `/admin` бота и в `data/shop.db`; статус из чата меняет «Мои заказы»; заказ в чужую провинцию отклонён.

- [x] T028 [US3] `src/webapp/app-routes.mjs`: `GET /cart`, `PUT /cart` `{ lines: [{ productId, variantId, quantity }] }` через `sessions.mjs` (`addToCart`, `changeQuantity`, `clearCart`, потолки 99/30), ответ — позиции с ценами из каталога, `itemsTotal`, `taxLines`, `deliveryOptions`
- [x] T029 [US3] `src/compliance/rules.mjs`: `deliveryOptions(shop, province)` — только `shop.delivery` с `ageCheck: true` и провинция из `shipProvinces` (`ageCheck` — новое поле способа доставки в `validateShop`); `paymentOptions(shop)` — только `kind: 'on-delivery' | 'e-transfer'` (поле `kind` в `validateShop`, `online` выключено)
- [x] T030 [US3] `src/webapp/app-routes.mjs`: `POST /orders` `{ deliveryId, paymentId, name, phone, address, comment, summarySignature }` → проверки: шлюз, `ageStatus !== 'rejected'`, провинция адреса = ON (поле `province` в адресе), состав и цены из каталога, наличие, `orderLimitReached`, подпись сводки; `orders.create({ source: 'miniapp', taxLines, deliveryAgeCheck: true, ageStatusAtOrder })`; `notifyOwner`; сообщение покупателю в чат (`i18n.mjs`); `GET /orders` — `forUser`
- [x] T031 [P] [US3] `webapp/src/state/cart.tsx` (сервер — источник правды, оптимистичные `±`), `webapp/src/pages/Cart.tsx`, `Checkout.tsx` (шаги: получение → оплата → контакты и адрес с провинцией ON → проверка; `MainButton` «Confirm · $…»), `OrderPlaced.tsx`, `components/TaxLines.tsx`, `StatusBadge.tsx`
- [x] T032 [US3] `src/screens.mjs` `ownerOrderScreen`: пометки «Mini App», статус проверки возраста, «вручить только 19+ с документом»; `src/orders.mjs` `customerStatusText` через `i18n.mjs` (en/ru)
- [x] T033 [P] [US3] Тесты: `tests/app-api.test.mjs` — создание заказа, чужая провинция, изменённые цены (устаревшая подпись), лимит 5/час, уведомление владельцу в FakeTelegram; `webapp/src/test/cart.test.tsx`, `webapp/src/test/taxes.test.ts` (HST 13 % на товары и доставку, округление)

## Фаза 6 — История 4: проверка документа до первого заказа (P2)

**Цель**: двухступенчатая проверка возраста: документ до первого заказа, решение владельца, удаление файла.
**Самостоятельная проверка**: заказ покупателя без статуса `verified` получает `awaiting-age-check`; после «Подтвердить» — `new` и владелец уведомлён; файла в `data/private/` нет.

- [x] T034 [US4] `src/compliance/age-verification.mjs`: `createCheck(telegramId, imageBuffer, kind)` → AES-256-GCM (`DATA_KEY`), файл `data/private/<random>.bin`, запись `age_checks`; `decide(id, status, reason, actor)` → обновление `customers.age_status`, удаление файла, запись `audit`; `readImage(id)` для админки; `purgeExpired(30 дней)` при старте и раз в сутки; + `tests/age-verification.test.mjs`
- [x] T035 [US4] `src/webapp/app-routes.mjs`: `POST /verify` (бинарный маршрут, JPEG/PNG/WebP по байтам через `src/photo-upload.mjs`, ≤ 5 МБ, не больше 3 заявок в сутки) → `ageStatus: 'pending'`; `GET /me` отдаёт статус и причину отказа
- [x] T036 [US4] `src/orders.mjs` + `src/webapp/app-routes.mjs`: статус `awaiting-age-check` для заказов покупателей без `verified` (переходы: → `new` при подтверждении, → `cancelled` при отказе); `nextStatuses` и `customerStatusText` учитывают новый статус
- [x] T037 [P] [US4] `webapp/src/pages/Verify.tsx` (камера/галерея `<input type="file" accept="image/*" capture>`, превью, отправка, статусы pending/rejected), переход в `Checkout.tsx` перед подтверждением, если `ageStatus` не `verified`
- [x] T038 [US4] Уведомления в чат о решении (`i18n.mjs`), владельцу — о новой заявке (кнопка «Открыть админку» web_app)

## Фаза 7 — История 5: админка в Mini App (P2)

**Цель**: владелец ведёт заказы, проверки, каталог и настройки режима с телефона.
**Самостоятельная проверка**: чужой пользователь → 403 на `/api/app/admin/*`; товар с никотином 25 не сохраняется; решение по заявке меняет статус заказа.

- [x] T039 Вынос в `src/photo-upload.mjs`: `imageKind`, `imageSize`, `photoProblem`, `slugify`, `savePhoto(photosDir, buffer, name)` из `src/admin-routes.mjs`; `admin-routes.mjs` использует их (поведение локальной страницы не меняется, `node --test` зелёный)
- [x] T040 [US5] `src/webapp/admin-routes.mjs` (только `isOwner`): `GET /admin/summary` (`orders.stats`, ожидающие проверки), `GET /admin/orders?status`, `POST /admin/orders/:n/status` (через `bot.setOrderStatus`), `GET /admin/age-checks`, `GET /admin/age-checks/:id/image` (расшифровка в ответ, `Cache-Control: no-store`), `POST /admin/age-checks/:id/decide`, `GET /admin/catalog`, `POST /admin/catalog` (`store.saveCatalog` с `version`, ошибки `catalog-check`), `POST /admin/photo` (бинарный), `GET/POST /admin/compliance` (настройки `regulated` в `shop.json` через `store.saveShop`; включить `flags.checkout` или `flags.delivery` можно только когда все пункты чек-листа отмечены «подтверждено» — иначе ответ с перечнем неподтверждённых пунктов, КУ-05), `GET/POST /admin/checklist` (таблица `settings`)
- [x] T041 [P] [US5] Страницы `webapp/src/pages/admin/Dashboard.tsx`, `Orders.tsx`, `OrderDetail.tsx` (кнопки статусов), `AgeChecks.tsx` (фото, подтвердить/отклонить с причиной), `Catalog.tsx` и `ProductEdit.tsx` (разделы, товары, варианты, фото, поля соответствия, наличие, порядок), `Compliance.tsx` (провинция, юрлицо, флаги функций, зоны, способы оплаты/доставки), `Checklist.tsx` (пункты раздела 5 памятки с отметками); вкладка «Админ» только при `me.isOwner`
- [x] T042 [P] [US5] `tests/admin-api.test.mjs`: 403 для покупателя; сохранение каталога с нарушением → список проблем; решение по заявке → статусы покупателя и заказа; чек-лист сохраняется

## Фаза 8 — История 6: мои заказы и профиль (P2)

- [x] T043 [US6] `webapp/src/pages/Orders.tsx` (список, статусы, «Повторить» → корзина), `Profile.tsx` (сохранённые имя/телефон/адрес из `customers`, статус возраста, ссылка на политику, «Удалить мои данные»)
- [x] T044 [US6] `src/webapp/app-routes.mjs`: `POST /me/delete` — обезличивание `customers` и контактов в заказах (заказы остаются для учёта), запись в `audit`; `docs/privacy-policy.md` (черновик для юриста) и его показ по `/app/privacy`

## Фаза 9 — История 7: запуск из бота (P3)

- [x] T045 [US7] `src/profile.mjs`: при `shop.publicUrl` — `setChatMenuButton { type: 'web_app', text, web_app: { url: publicUrl + '/app/' } }`, иначе `commands`; `profileVersion` → 2
- [x] T046 [US7] `src/handlers.mjs`: приветствие `/start` с инлайн-кнопкой `web_app` «Open store» при `publicUrl`; команда `/shop`; `customerCommands` в `profile.mjs` дополнены `shop`
- [x] T047 [P] [US7] `README.md`: раздел «Mini App» — `/newapp` в @BotFather, прямая ссылка `t.me/<бот>/shop`, туннель `cloudflared` для проверки, сборка `webapp/dist`
- [x] T048 [P] [US7] `tests/flow.test.mjs`: при `publicUrl` в приветствии есть кнопка `web_app`; без — нет

## Фаза 10 — Завершение

- [x] T049 [P] `deploy/Caddyfile` (`reverse_proxy localhost:8806`), `deploy/tg-shop.service` (systemd, `Restart=always`, `WorkingDirectory`), `deploy/README.md` (VPS, домен, `.env`, копирование `webapp/dist`, резервные копии `data/`, SSH-туннель к локальной странице)
- [x] T050 [P] `docs/legal/canada-vaping.md`: раздел 5 связан с экраном `Checklist.tsx` (одинаковые пункты и идентификаторы)
- [ ] T051 Проверка безопасности: CSP и заголовки в `tests/app-api.test.mjs`, лимит запросов, журнал без телефонов/адресов, `data/private` вне статики, `DATA_KEY` обязателен в режиме regulated
- [ ] T052 Проверка в браузере: 320/375/430 px, светлая и тёмная тема, `prefers-reduced-motion`, консоль без ошибок; затем на телефоне в Telegram через `cloudflared` (сценарий шлюз → товар → корзина → заказ → админка)
- [ ] T053 Ревью командой агентов (qa-reviewer, security): замечания исправлены, регрессионные тесты в `tests/review-fixes-002.test.mjs`
- [ ] T054 `/speckit-converge`; COD: `journal/`, `projects.md`, `lessons/telegram-mini-apps.md`, память

## Отклонения от плана при реализации (2026-10-23)

- **Навигация** — свой стек экранов (`webapp/src/nav.tsx`) вместо react-router: в Telegram нет адресной строки, «Назад» — нативная кнопка Telegram. Минус одна зависимость.
- **Проверка в браузере** — подписанный тестовый initData (`tools/dev-init-data.mjs`, принимается только с localhost) вместо отдельного `mock.ts`: вне Telegram SDK и так создаёт пустой объект, а нижняя кнопка рисуется на странице (`components/MainButton.tsx`).
- **Поиск** — на клиенте по уже загруженному каталогу (мгновенно), без `GET /search`. Разделы — лентой на главной вместо отдельного экрана `Category`.
- **Корзина** — `POST /cart/add|set|clear` и `POST /checkout/quote` вместо `PUT /cart`.
- **Публичный адрес** — `PUBLIC_URL` в `.env`, а не `shop.publicUrl`: это настройка размещения, а не магазина.
- **Факты о товаре** — добавлены тип (`e-liquid`, `prefilled`, `device`, `component`: акциз и вкус только у жидкостей), класс `unflavoured` (без ароматизатора — не «flavoured» по O. Reg. 268/18) и крепость по вариантам.
- **Заказы в SQLite** — весь заказ JSON-ом в колонке `data`, отдельные колонки только для выборок (номер, покупатель, статус, дата).
- **Новое (находка при реализации)**: в режиме regulated чат-каталог бота показывал бы товары без возрастного шлюза — для покупателей он выключен, бот отвечает предупреждением и кнопкой Mini App (`src/handlers.mjs`, `tests/bot-miniapp.test.mjs`).
- **Демо-магазин** — `examples/ontario-vape` (запуск `SHOP_DIR=examples/ontario-vape`), фото — `tools/ontario-demo-photos.*`.

## Зависимости и порядок

- Фаза 1 → Фаза 2 → истории. Внутри фазы 2: T006 → T007/T008/T009 → T010; T011 → T012 → T013; T015 → T016; T018 после T010 и T016; T019 независим.
- US1 (T020–T023) — первая, без неё каталог закрыт. US2 после US1. US3 после US2 и T016. US4 после US3 (статус заказа). US5 после T039 и US4 (очередь проверок). US6 после US3. US7 — в любой момент после T018.
- Параллельно: все `[P]` внутри фазы; фронтенд-страницы истории — параллельно с её API, если контракт из плана зафиксирован.

## Стратегия

1. **MVP** = Фазы 1–2 + US1 + US2: витрина за шлюзом, проверяется в браузере и через туннель на телефоне.
2. US3 — первый настоящий заказ владельцу. Остановиться, проверить с владельцем.
3. US4 + US5 — проверка возраста и админка (обязательны до запуска продаж по чек-листу).
4. US6, US7, Фаза 10 — сдача.

**Итого**: 54 задачи; по историям: US1 — 4, US2 — 4, US3 — 6, US4 — 5, US5 — 3 (+ T039), US6 — 2, US7 — 4; основа — 19; завершение — 6. Параллельных — 24.
