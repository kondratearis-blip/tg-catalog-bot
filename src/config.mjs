// Настройки бота: пути, файл .env, состояние и атомарная запись JSON
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const projectDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const defaultDataDir = join(projectDir, 'data');
const envPath = join(projectDir, '.env');

const defaultSetupPort = 8805;

// Разбор строк KEY=VALUE; комментарии и пустые строки пропускаются
export function parseEnv(text) {
  const values = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const separatorIndex = line.indexOf('=');
    if (separatorIndex === -1) continue;
    const key = line.slice(0, separatorIndex).trim();
    let value = line.slice(separatorIndex + 1).trim();
    if (value.length >= 2 && value[0] === value.at(-1) && (value[0] === '"' || value[0] === "'")) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

export function readEnv() {
  if (!existsSync(envPath)) return {};
  return parseEnv(readFileSync(envPath, 'utf8'));
}

// Меняет только переданные ключи, остальные строки .env сохраняются как были
export function updateEnv(changes) {
  const lines = existsSync(envPath) ? readFileSync(envPath, 'utf8').split(/\r?\n/) : [];
  const pending = new Map(Object.entries(changes));
  const updatedLines = lines.map((line) => {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (!match || !pending.has(match[1])) return line;
    const value = pending.get(match[1]);
    pending.delete(match[1]);
    return `${match[1]}=${value}`;
  });
  while (updatedLines.length && updatedLines.at(-1) === '') updatedLines.pop();
  for (const [key, value] of pending) updatedLines.push(`${key}=${value}`);
  writeFileAtomic(envPath, updatedLines.join('\n') + '\n');
}

const defaultPublicPort = 8806;

export function loadConfig() {
  const env = { ...process.env, ...readEnv() };
  // SHOP_DIR — папка с shop.json и catalog/ (по умолчанию папка бота); так один код обслуживает разные магазины
  const shopDir = env.SHOP_DIR ? resolve(projectDir, env.SHOP_DIR.trim()) : projectDir;
  const publicUrl = (env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
  return {
    botToken: (env.BOT_TOKEN || '').trim(),
    setupPort: Number(env.SETUP_PORT) || defaultSetupPort,
    shopDir,
    dataDir: join(shopDir, 'data'),
    // Mini App: публичный адрес (https, за обратным прокси) и порт публичного сервера
    publicUrl,
    publicPort: Number(env.PUBLIC_PORT) || defaultPublicPort,
    // Ключ шифрования документов покупателей (32 байта в base64); обязателен в режиме регулируемых товаров
    dataKey: (env.DATA_KEY || '').trim(),
    // Токен для подписи тестового initData в обычном браузере; действует только без PUBLIC_URL,
    // на localhost без заголовков прокси и при длине от 32 символов (src/webapp/auth.mjs)
    devInitDataToken: (env.DEV_INIT_DATA_TOKEN || '').trim(),
  };
}

const pause = (milliseconds) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);

// Запись через временный файл. На Windows файл бывает занят антивирусом, OneDrive или индексатором
// (EPERM/EBUSY) — повторяем несколько раз, в крайнем случае пишем напрямую.
export function writeFileAtomic(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  const temporaryPath = `${path}.tmp`;
  writeFileSync(temporaryPath, content, 'utf8');
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      renameSync(temporaryPath, path);
      return;
    } catch (error) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(error.code)) throw error;
      pause(50 * (attempt + 1));
    }
  }
  writeFileSync(path, content, 'utf8');
}

// Читает JSON; повреждённый файл не удаляется, а откладывается рядом с пометкой broken
export function readJsonFile(path, fallback) {
  if (!existsSync(path)) return structuredClone(fallback);
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    renameSync(path, `${path}.broken-${Date.now()}`);
    return structuredClone(fallback);
  }
}

const defaultState = {
  ownerId: null,
  ownerName: null,
  pairingCode: null,
  pairingCodeCreatedAt: null,
  botUsername: null,
  botId: null,
  profileAppliedFor: null,
  updateOffset: 0,
};

// Состояние бота (владелец, позиция в очереди Telegram) — <dataDir>/state.json
export function createStateStore(dataDir) {
  const statePath = join(dataDir, 'state.json');
  const state = { ...defaultState, ...readJsonFile(statePath, {}) };
  return {
    state,
    save: () => writeFileAtomic(statePath, JSON.stringify(state, null, 2)),
  };
}
