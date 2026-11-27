// Журнал работы бота: консоль + <dataDir>/logs/ГГГГ-ММ-ДД.log, токен маскируется
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const secrets = new Set();

export function registerSecret(value) {
  if (value && value.length >= 12) secrets.add(value);
}

export function maskSecrets(text) {
  let masked = String(text);
  for (const secret of secrets) masked = masked.split(secret).join('***');
  return masked.replace(/\d{6,}:[A-Za-z0-9_-]{30,}/g, '***');
}

function localDate(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// silent — без вывода в консоль (тесты)
export function createLog(dataDir, { silent = false } = {}) {
  const logsDir = join(dataDir, 'logs');
  const write = (level, message, details) => {
    const now = new Date();
    const suffix = details === undefined ? '' : ` ${details instanceof Error ? details.stack || details.message : JSON.stringify(details)}`;
    const line = maskSecrets(`${now.toISOString()} ${level} ${message}${suffix}`);
    if (!silent) {
      if (level === 'ERROR') console.error(line);
      else console.log(line);
    }
    try {
      mkdirSync(logsDir, { recursive: true });
      appendFileSync(join(logsDir, `${localDate(now)}.log`), line + '\n', 'utf8');
    } catch {
      // Журнал не должен ронять бота
    }
  };
  return {
    info: (message, details) => write('INFO', message, details),
    warn: (message, details) => write('WARN', message, details),
    error: (message, details) => write('ERROR', message, details),
  };
}

export const silentLog = { info() {}, warn() {}, error() {} };
