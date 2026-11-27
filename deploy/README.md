# Размещение бота и Mini App на сервере (HTTPS)

Telegram открывает Mini App только по `https://`. Схема: VPS → Caddy (сертификат сам) → бот на `127.0.0.1:8806`. Бот работает long polling — вебхук и открытые порты кроме 80/443 не нужны.

## Что понадобится
- VPS с Ubuntu 22.04+ и Node.js 22.13 или новее (`node:sqlite`). Хватит самого дешёвого тарифа: 1 vCPU, 1 ГБ RAM.
- Домен или поддомен с A-записью на IP сервера (подойдёт бесплатный DuckDNS).
- Токен бота из @BotFather и ключ шифрования документов `DATA_KEY`.

## Шаги

1. **Сборка Mini App на своём компьютере** (на сервере npm не нужен):
   ```bash
   npm --prefix webapp install
   npm --prefix webapp run build
   ```
2. **Копирование на сервер** папки бота без `node_modules`, `webapp/node_modules` и `data/` (данные заводятся на сервере заново или переносятся отдельно):
   ```bash
   rsync -av --exclude node_modules --exclude data --exclude .env ./ user@server:/opt/tg-shop/
   ```
3. **Пользователь и права**:
   ```bash
   sudo useradd --system --home /opt/tg-shop tgshop
   sudo chown -R tgshop:tgshop /opt/tg-shop
   ```
4. **`.env` на сервере** (`/opt/tg-shop/.env`, права 600):
   ```
   BOT_TOKEN=…из @BotFather…
   PUBLIC_URL=https://shop.example.ca
   PUBLIC_PORT=8806
   DATA_KEY=…32 случайных байта в base64…
   SHOP_DIR=examples/ontario-vape
   ```
   Ключ: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. Потерянный ключ = нечитаемые заявки на проверку документа; храните копию отдельно от сервера. `DEV_INIT_DATA_TOKEN` на сервере не задавайте.
5. **Caddy**: установить по инструкции caddyserver.com, заменить домен в `deploy/Caddyfile`, положить в `/etc/caddy/Caddyfile`, `sudo systemctl reload caddy`.
6. **Служба**: `deploy/tg-shop.service` → `/etc/systemd/system/`, затем `sudo systemctl enable --now tg-shop`.
7. **Владелец**: страница настройки слушает только сервер — откройте её через SSH-туннель `ssh -L 8805:localhost:8805 user@server` и http://localhost:8805, нажмите «Открыть бота и стать владельцем».
8. **Telegram**: кнопку меню «Магазин» бот ставит сам. Прямая ссылка `t.me/<бот>/shop` — в @BotFather: `/newapp` → бот → название, описание, картинка 640×360 → URL `https://shop.example.ca/app/` → короткое имя `shop`.

## Проверка с телефона до сервера
Временный HTTPS-адрес к своему компьютеру — Cloudflare Quick Tunnel (бесплатно, без аккаунта):
```bash
cloudflared tunnel --url http://localhost:8806
```
Адрес вида `https://…trycloudflare.com` вписать в `PUBLIC_URL` и перезапустить бота. Адрес меняется при каждом запуске туннеля.

## Резервные копии
Ежедневно копировать `data/` (база `shop.db`, корзины, журналы) и `catalog/`. Пример cron:
```bash
0 4 * * * tar czf /var/backups/tg-shop-$(date +\%F).tgz -C /opt/tg-shop data catalog .env
```
Папка `data/private` — зашифрованные документы на проверке; они живут не дольше 30 дней.

## Журналы и защита от флуда
- Бот пишет журнал по дням в `data/logs/ГГГГ-ММ-ДД.log`. Старые удалять раз в сутки:
  ```bash
  0 5 * * * find /opt/tg-shop/data/logs -name '*.log' -mtime +30 -delete
  ```
- Запросы без подписи Telegram отклоняются до чтения тела, лимит с подписью — 60 в минуту на пользователя. Ограничения по IP в базовом Caddy нет: при флуде поставить модуль `caddy-ratelimit` (сборка `xcaddy`) или fail2ban по журналу Caddy.
- `DEV_INIT_DATA_TOKEN` на сервере не задавать: при заданном `PUBLIC_URL` бот его всё равно не принимает и пишет предупреждение.

## Обновление
Собрать `webapp/dist` локально, скопировать изменённые файлы, `sudo systemctl restart tg-shop`.
