// Проверка документа покупателя: фото удостоверения шифруется (AES-256-GCM, ключ DATA_KEY из .env)
// и лежит в <dataDir>/private вне веб-корня. После решения владельца файл удаляется — остаётся только результат.
// Нерассмотренные заявки удаляются через 30 дней (PIPEDA: не хранить дольше, чем нужно).
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const uploadsPerDay = 3;
// Общий потолок нерассмотренных заявок: много аккаунтов не забьют диск файлами по 5 МБ
export const maxPendingChecks = 200;
export const pendingLifetimeMs = 30 * 24 * 60 * 60 * 1000;

export class StorageNotConfigured extends Error {}

export function parseDataKey(value) {
  const key = Buffer.from(String(value ?? ''), 'base64');
  return key.length === 32 ? key : null;
}

export function createAgeChecks({ database, customers, dataDir, getDataKey }) {
  const { db } = database;
  const privateDir = join(dataDir, 'private');
  const filePath = (id) => join(privateDir, `${id}.bin`);

  function key() {
    const parsed = parseDataKey(getDataKey());
    if (!parsed) throw new StorageNotConfigured('DATA_KEY не задан: документы негде безопасно хранить');
    return parsed;
  }

  // Удаление файла документа; сбой не должен откатывать уже принятое решение — файл добьёт purgeExpired
  function removeFile(id) {
    try {
      const path = filePath(id);
      if (existsSync(path)) rmSync(path, { force: true });
    } catch {
      // Файл занят (антивирус, Windows) — останется сиротой и удалится при следующей очистке
    }
  }

  const checks = {
    ready: () => Boolean(parseDataKey(getDataKey())),

    uploadsToday(telegramId, now = Date.now()) {
      return db.prepare('SELECT COUNT(*) AS count FROM age_checks WHERE telegram_id = ? AND created_at > ?').get(telegramId, now - 24 * 60 * 60 * 1000).count;
    },

    // Новая заявка; прежняя нерассмотренная заменяется (её файл удаляется)
    submit(telegramId, buffer, mime, now = Date.now()) {
      const secret = key();
      if (checks.uploadsToday(telegramId, now) >= uploadsPerDay) return { ok: false, reason: 'limit' };
      const pendingTotal = db.prepare("SELECT COUNT(*) AS count FROM age_checks WHERE status = 'pending' AND telegram_id != ?").get(telegramId).count;
      if (pendingTotal >= maxPendingChecks) return { ok: false, reason: 'queue-full' };
      const id = randomBytes(12).toString('hex');
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', secret, iv);
      cipher.setAAD(Buffer.from(id));
      const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
      mkdirSync(privateDir, { recursive: true, mode: 0o700 });
      writeFileSync(filePath(id), Buffer.concat([iv, cipher.getAuthTag(), encrypted]), { flag: 'wx', mode: 0o600 });
      database.transaction(() => {
        for (const old of db.prepare("SELECT id FROM age_checks WHERE telegram_id = ? AND status = 'pending'").all(telegramId)) {
          db.prepare("UPDATE age_checks SET status = 'superseded', decided_at = ? WHERE id = ?").run(now, old.id);
          removeFile(old.id);
        }
        db.prepare("INSERT INTO age_checks (id, telegram_id, file_name, mime, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)").run(id, telegramId, `${id}.bin`, mime, now);
        customers.setAgeStatus(telegramId, 'pending', '', now);
        database.audit(telegramId, 'age-check:submitted', id, now);
      });
      return { ok: true, id };
    },

    get: (id) => db.prepare('SELECT * FROM age_checks WHERE id = ?').get(String(id)) ?? null,

    // Заявки для владельца: имя и ник покупателя из Telegram, без контактов
    pending() {
      return db.prepare(`SELECT a.id, a.telegram_id, a.created_at, c.first_name, c.username, c.province
        FROM age_checks a LEFT JOIN customers c ON c.telegram_id = a.telegram_id
        WHERE a.status = 'pending' ORDER BY a.created_at`).all()
        .map((row) => ({ id: row.id, telegramId: row.telegram_id, createdAt: row.created_at, firstName: row.first_name ?? '', username: row.username ?? null, province: row.province ?? null }));
    },

    // Расшифрованное фото — только для показа владельцу
    readImage(id) {
      const row = checks.get(id);
      if (!row || row.status !== 'pending' || !existsSync(filePath(row.id))) return null;
      const content = readFileSync(filePath(row.id));
      const decipher = createDecipheriv('aes-256-gcm', key(), content.subarray(0, 12));
      decipher.setAAD(Buffer.from(row.id));
      decipher.setAuthTag(content.subarray(12, 28));
      return { buffer: Buffer.concat([decipher.update(content.subarray(28)), decipher.final()]), mime: row.mime };
    },

    // Решение владельца: verified / rejected; файл удаляется сразу
    decide(id, status, reason, actor, now = Date.now()) {
      if (status !== 'verified' && status !== 'rejected') return { ok: false, reason: 'bad-status' };
      const row = checks.get(id);
      if (!row) return { ok: false, reason: 'not-found' };
      if (row.status !== 'pending') return { ok: false, reason: 'already-decided' };
      database.transaction(() => {
        db.prepare('UPDATE age_checks SET status = ?, reason = ?, decided_by = ?, decided_at = ? WHERE id = ?').run(status, String(reason ?? '').slice(0, 200), actor, now, row.id);
        customers.setAgeStatus(row.telegram_id, status, status === 'rejected' ? reason : '', now);
        database.audit(actor, `age-check:${status}`, row.id, now);
      });
      removeFile(row.id);
      return { ok: true, telegramId: row.telegram_id, status };
    },

    // Заявки старше 30 дней без решения: файл удаляется, покупатель снова «не проверен»;
    // onExpired(telegramId) — отменить его заказы, ждавшие проверки, и сообщить ему.
    // Заодно удаляются файлы-сироты без заявки «на проверке» (сбой удаления после решения)
    purgeExpired(now = Date.now(), { onExpired = null } = {}) {
      const expired = db.prepare("SELECT id, telegram_id FROM age_checks WHERE status = 'pending' AND created_at < ?").all(now - pendingLifetimeMs);
      for (const row of expired) {
        database.transaction(() => {
          db.prepare("UPDATE age_checks SET status = 'expired', decided_at = ? WHERE id = ?").run(now, row.id);
          customers.setAgeStatus(row.telegram_id, 'unverified', '', now);
          database.audit(null, 'age-check:expired', row.id, now);
        });
        removeFile(row.id);
        onExpired?.(row.telegram_id);
      }
      if (existsSync(privateDir)) {
        const pending = new Set(db.prepare("SELECT id FROM age_checks WHERE status = 'pending'").all().map((row) => row.id));
        for (const name of readdirSync(privateDir)) {
          const match = name.match(/^([0-9a-f]{24})\.bin$/);
          if (match && !pending.has(match[1])) removeFile(match[1]);
        }
      }
      return expired.length;
    },
  };
  return checks;
}
