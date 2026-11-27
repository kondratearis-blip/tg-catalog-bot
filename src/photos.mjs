// Фото экранов: кандидаты по порядку (товар → раздел → обложка) и кэш file_id Telegram,
// чтобы каждый файл загружался с диска только один раз. Кэш — <dataDir>/photo-cache.json.
// Фото, которое Telegram не принял, на 10 минут исключается — экран берёт следующего кандидата.
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { readJsonFile, writeFileAtomic } from './config.mjs';

const urlPattern = /^https:\/\//i;
const badPhotoPauseMs = 10 * 60 * 1000;

// persist: false — кэш только в памяти (эмулятор: его «Telegram» после перезапуска выдаёт file_id заново)
export function createPhotos({ store, dataDir, persist = true }) {
  const path = join(dataDir, 'photo-cache.json');
  const cache = persist ? readJsonFile(path, { botId: null, entries: {} }) : { botId: null, entries: {} };
  if (!cache.entries || typeof cache.entries !== 'object') cache.entries = {};
  const save = () => {
    if (persist) writeFileAtomic(path, JSON.stringify(cache));
  };
  const badSources = new Map();

  function resolveOne(source) {
    if (!source) return null;
    const badUntil = badSources.get(source);
    if (badUntil && badUntil > Date.now()) return null;
    if (urlPattern.test(source)) {
      const cached = cache.entries[source];
      return { source, key: source, ref: cached ? { fileId: cached.fileId } : { url: source }, uniqueId: cached?.uniqueId ?? null };
    }
    const absolute = store.photoPath(source);
    if (!absolute) return null;
    const stats = statSync(absolute);
    // Ключ меняется при замене файла — тогда фото загрузится заново
    const key = `${source}|${stats.size}|${Math.round(stats.mtimeMs)}`;
    const cached = cache.entries[key];
    return { source, key, ref: cached ? { fileId: cached.fileId } : { path: absolute }, uniqueId: cached?.uniqueId ?? null, path: absolute };
  }

  return {
    // Все доступные фото из списка, без повторов
    candidates(sources) {
      const seen = new Set();
      const result = [];
      for (const source of sources ?? []) {
        if (!source || seen.has(source)) continue;
        seen.add(source);
        const resolved = resolveOne(source);
        if (resolved) result.push(resolved);
      }
      return result;
    },

    // После отправки запоминаем file_id самого большого размера
    remember(photo, message) {
      const sizes = message?.photo;
      if (!photo || !Array.isArray(sizes) || !sizes.length) return;
      const largest = sizes.at(-1);
      const entry = cache.entries[photo.key];
      if (entry?.fileId === largest.file_id) return;
      cache.entries[photo.key] = { fileId: largest.file_id, uniqueId: largest.file_unique_id };
      save();
    },

    // file_id не подошёл (например, сменили бота) — забываем и шлём файл заново
    forget(photo) {
      if (!photo || !cache.entries[photo.key]) return null;
      delete cache.entries[photo.key];
      save();
      return photo.path ? { ...photo, ref: { path: photo.path }, uniqueId: null } : { ...photo, ref: { url: photo.source }, uniqueId: null };
    },

    // Telegram не принял сам файл или ссылку — на время пропускаем этот источник
    markBad(photo) {
      if (photo?.source) badSources.set(photo.source, Date.now() + badPhotoPauseMs);
    },

    // file_id принадлежат конкретному боту: другой бот — чистый кэш
    useBot(botId) {
      if (cache.botId === botId) return;
      cache.botId = botId;
      cache.entries = {};
      save();
    },
  };
}
