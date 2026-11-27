// База данных магазина: SQLite через встроенный node:sqlite (без зависимостей), файл <dataDir>/shop.db.
// Миграции — src/db/migrations/NNN-*.sql по порядку; применённая версия хранится в PRAGMA user_version.
// Одна папка данных — одно соединение на процесс (бот, эмулятор и Mini App его делят).
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), 'migrations');
const opened = new Map();

function migrations() {
  return readdirSync(migrationsDir)
    .filter((name) => /^\d{3}-[a-z0-9-]+\.sql$/.test(name))
    .sort()
    .map((name) => ({ version: Number(name.slice(0, 3)), name, sql: readFileSync(join(migrationsDir, name), 'utf8') }));
}

function migrate(db) {
  const current = db.prepare('PRAGMA user_version').get().user_version;
  for (const migration of migrations()) {
    if (migration.version <= current) continue;
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(migration.sql);
      db.exec(`PRAGMA user_version = ${migration.version}`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw new Error(`Миграция ${migration.name} не применилась: ${error.message}`);
    }
  }
}

export function openDatabase(dataDir) {
  const path = resolve(dataDir, 'shop.db');
  if (opened.has(path)) return opened.get(path);
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 3000; PRAGMA foreign_keys = ON;');
  migrate(db);
  let depth = 0;
  const database = {
    path,
    db,
    // Вложенный вызов выполняется внутри внешней транзакции
    transaction(fn) {
      if (depth > 0) return fn();
      // BEGIN может упасть (SQLITE_BUSY) — тогда транзакции нет и откатывать нечего, а счётчик не должен застрять
      db.exec('BEGIN IMMEDIATE');
      depth += 1;
      try {
        const result = fn();
        db.exec('COMMIT');
        return result;
      } catch (error) {
        if (db.isTransaction) db.exec('ROLLBACK');
        throw error;
      } finally {
        depth -= 1;
      }
    },
    getSetting(key, fallback = null) {
      const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
      if (!row) return structuredClone(fallback);
      try {
        return JSON.parse(row.value);
      } catch {
        return structuredClone(fallback);
      }
    },
    setSetting(key, value, now = Date.now()) {
      db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
        .run(key, JSON.stringify(value), now);
    },
    // Журнал действий: кто (Telegram-id), что сделал и с чем — без телефонов, адресов и документов
    audit(actor, action, subject = null, now = Date.now()) {
      db.prepare('INSERT INTO audit (actor, action, subject, at) VALUES (?, ?, ?, ?)').run(actor ?? null, action, subject === null ? null : String(subject), now);
    },
    close() {
      opened.delete(path);
      db.close();
    },
  };
  opened.set(path, database);
  return database;
}
