// Подписанный initData для проверки Mini App в обычном браузере (без Telegram).
// Сервер принимает такой initData только с этого компьютера (Host — localhost) и только если в .env задан DEV_INIT_DATA_TOKEN.
//
//   node tools/dev-init-data.mjs                 — покупатель (id 5001)
//   node tools/dev-init-data.mjs --owner         — владелец (id из data/state.json)
//   node tools/dev-init-data.mjs --id 42 --name Alex
//
// Печатает адрес вида http://localhost:5175/app/?initData=… — откройте его в браузере (Vite) или на порту 8806 (сборка).
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig, updateEnv } from '../src/config.mjs';
import { signInitData } from '../src/webapp/init-data.mjs';

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(name);
  return index > -1 ? args[index + 1] : null;
};

let config = loadConfig();
if (!config.devInitDataToken) {
  // Случайный «токен» только для подписи тестовых данных — не настоящий токен бота
  updateEnv({ DEV_INIT_DATA_TOKEN: `dev:${randomBytes(24).toString('base64url')}` });
  config = loadConfig();
  console.log('В .env добавлен DEV_INIT_DATA_TOKEN — перезапустите бота, чтобы он его увидел.');
}

let id = Number(option('--id')) || 5001;
if (args.includes('--owner')) {
  const statePath = join(config.dataDir, 'state.json');
  const ownerId = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')).ownerId : null;
  if (!ownerId) {
    console.error('Владелец не привязан (data/state.json): привяжите его на странице настройки или передайте --id.');
    process.exit(1);
  }
  id = ownerId;
}

const user = { id, first_name: option('--name') ?? (args.includes('--owner') ? 'Owner' : 'Test buyer'), language_code: option('--lang') ?? 'en' };
const initData = signInitData({ user, auth_date: Math.floor(Date.now() / 1000), query_id: `dev-${Date.now()}` }, config.devInitDataToken);
const port = Number(option('--port')) || 5175;
console.log(`\nhttp://localhost:${port}/app/?initData=${encodeURIComponent(initData)}\n`);
console.log('Действует 24 часа. Для собранного приложения: --port 8806');
