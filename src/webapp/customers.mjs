// Покупатели Mini App (таблица customers): шлюз возраста и провинции, статус проверки документа, контакты.
// Дата рождения со шлюза не хранится — только факт и время подтверждения.

export const ageStatuses = ['unverified', 'pending', 'verified', 'rejected'];
export const gateDenialMs = 24 * 60 * 60 * 1000;

const toCustomer = (row) => (row ? {
  telegramId: row.telegram_id,
  firstName: row.first_name ?? '',
  username: row.username ?? null,
  language: row.language ?? null,
  province: row.province ?? null,
  gateConfirmedAt: row.gate_confirmed_at ?? null,
  gateDeniedUntil: row.gate_denied_until ?? null,
  ageStatus: row.age_status,
  ageReason: row.age_reason ?? '',
  ageVerifiedAt: row.age_verified_at ?? null,
  name: row.name ?? '',
  phone: row.phone ?? '',
  address: row.address ?? '',
  city: row.city ?? '',
  postalCode: row.postal_code ?? '',
  deletedAt: row.deleted_at ?? null,
} : null);

// Полных лет на дату now по строке YYYY-MM-DD; null — дата неверная
export function ageOn(birthDate, now = Date.now()) {
  const match = String(birthDate ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const birth = new Date(Date.UTC(year, month - 1, day));
  if (birth.getUTCFullYear() !== year || birth.getUTCMonth() !== month - 1 || birth.getUTCDate() !== day) return null;
  const today = new Date(now);
  let age = today.getUTCFullYear() - year;
  if (today.getUTCMonth() + 1 < month || (today.getUTCMonth() + 1 === month && today.getUTCDate() < day)) age -= 1;
  return age >= 0 && age < 130 ? age : null;
}

export function createCustomers(database) {
  const { db } = database;
  const select = db.prepare('SELECT * FROM customers WHERE telegram_id = ?');

  const customers = {
    get: (telegramId) => toCustomer(select.get(Number(telegramId))),

    // Первое обращение создаёт запись; имя, ник и язык обновляются при каждом входе
    touch(user, now = Date.now()) {
      db.prepare(`INSERT INTO customers (telegram_id, first_name, username, language, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(telegram_id) DO UPDATE SET first_name = excluded.first_name, username = excluded.username, language = excluded.language, updated_at = excluded.updated_at`)
        .run(user.id, String(user.first_name ?? '').slice(0, 64), user.username ? String(user.username).slice(0, 32) : null, user.language_code ? String(user.language_code).slice(0, 8) : null, now, now);
      return customers.get(user.id);
    },

    confirmGate(telegramId, province, now = Date.now()) {
      db.prepare('UPDATE customers SET province = ?, gate_confirmed_at = ?, gate_denied_until = NULL, updated_at = ? WHERE telegram_id = ?').run(province, now, now, telegramId);
      return customers.get(telegramId);
    },

    // Сменил провинцию или вышел из шлюза — подтверждать заново
    resetGate(telegramId, province, now = Date.now()) {
      db.prepare('UPDATE customers SET province = ?, gate_confirmed_at = NULL, updated_at = ? WHERE telegram_id = ?').run(province, now, telegramId);
      return customers.get(telegramId);
    },

    denyGate(telegramId, province, now = Date.now()) {
      db.prepare('UPDATE customers SET province = ?, gate_confirmed_at = NULL, gate_denied_until = ?, updated_at = ? WHERE telegram_id = ?').run(province, now + gateDenialMs, now, telegramId);
      return customers.get(telegramId);
    },

    setAgeStatus(telegramId, status, reason = '', now = Date.now()) {
      if (!ageStatuses.includes(status)) throw new Error(`Неизвестный статус возраста: ${status}`);
      db.prepare('UPDATE customers SET age_status = ?, age_reason = ?, age_verified_at = ?, updated_at = ? WHERE telegram_id = ?')
        .run(status, String(reason ?? '').slice(0, 200), status === 'verified' ? now : null, now, telegramId);
      return customers.get(telegramId);
    },

    saveContacts(telegramId, { name = '', phone = '', address = '', city = '', postalCode = '' }, now = Date.now()) {
      db.prepare('UPDATE customers SET name = ?, phone = ?, address = ?, city = ?, postal_code = ?, updated_at = ? WHERE telegram_id = ?')
        .run(name, phone, address, city, postalCode, now, telegramId);
      return customers.get(telegramId);
    },

    // Запрос на удаление данных: контакты стираются, статус возраста и шлюз сбрасываются
    anonymize(telegramId, now = Date.now()) {
      db.prepare(`UPDATE customers SET first_name = '', username = NULL, name = '', phone = '', address = '', city = '', postal_code = '',
        province = NULL, gate_confirmed_at = NULL, age_status = 'unverified', age_reason = '', age_verified_at = NULL, deleted_at = ?, updated_at = ? WHERE telegram_id = ?`)
        .run(now, now, telegramId);
      return customers.get(telegramId);
    },
  };
  return customers;
}
