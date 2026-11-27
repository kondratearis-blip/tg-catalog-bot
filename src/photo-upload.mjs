// Загрузка картинок: проверка по первым байтам (только настоящие JPEG/PNG/WebP), размеры без библиотек,
// ограничения Telegram для фото, безопасное имя файла. Общее для локальной страницы настройки и админки Mini App.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

// Проверка по первым байтам: принимаем только настоящие JPEG/PNG/WebP
export function imageKind(buffer) {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

// Размеры картинки из заголовка файла (без библиотек); null — файл повреждён
export function imageSize(buffer, kind) {
  try {
    if (kind === 'image/png') return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
    if (kind === 'image/jpeg') {
      let offset = 2;
      while (offset + 9 < buffer.length) {
        if (buffer[offset] !== 0xff) {
          offset += 1;
          continue;
        }
        const marker = buffer[offset + 1];
        if (marker === 0xd8 || marker === 0x01 || marker === 0xff || (marker >= 0xd0 && marker <= 0xd7)) {
          offset += marker === 0xff ? 1 : 2;
          continue;
        }
        // SOF-маркеры (кроме DHT/JPG/DAC) содержат высоту и ширину
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
          return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };
        }
        offset += 2 + buffer.readUInt16BE(offset + 2);
      }
      return null;
    }
    if (kind === 'image/webp') {
      const chunk = buffer.toString('ascii', 12, 16);
      if (chunk === 'VP8X') return { width: 1 + buffer.readUIntLE(24, 3), height: 1 + buffer.readUIntLE(27, 3) };
      if (chunk === 'VP8 ') return { width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff };
      if (chunk === 'VP8L') {
        const bits = buffer.readUInt32LE(21);
        return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
      }
    }
  } catch {
    // Обрезанный файл — размеров нет
  }
  return null;
}

// Ограничения Telegram для фото: ширина + высота ≤ 10000, стороны не больше чем 1:20
export function photoProblem(size) {
  if (!size || !size.width || !size.height) return 'Не удалось прочитать картинку — возможно, файл повреждён';
  if (size.width + size.height > 10000) return `Картинка ${size.width}×${size.height} слишком большая для Telegram — уменьшите до 2000 px по длинной стороне`;
  if (Math.max(size.width, size.height) / Math.min(size.width, size.height) > 20) return 'Картинка слишком вытянутая — Telegram такие не принимает';
  if (Math.min(size.width, size.height) < 200) return `Картинка ${size.width}×${size.height} слишком маленькая — нужно хотя бы 600 px по ширине`;
  return null;
}

// Имя файла из названия: латиница, цифры, дефис; кириллица транслитерируется
const translit = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', ң: 'n', ө: 'o', ү: 'u' };
export function slugify(text, fallback = 'photo') {
  const slug = String(text ?? '')
    .toLowerCase()
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .split('')
    .map((char) => translit[char] ?? char)
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || fallback;
}

// Фото каталога: проверка и сохранение в photosDir под свободным именем; результат { ok, path } или { ok: false, message }
export function savePhoto(photosDir, buffer, name) {
  const kind = imageKind(buffer);
  if (!kind) return { ok: false, message: 'Нужна картинка JPG, PNG или WebP' };
  const problem = photoProblem(imageSize(buffer, kind));
  if (problem) return { ok: false, message: problem };
  mkdirSync(photosDir, { recursive: true });
  const base = slugify(name);
  const extension = extensions[kind];
  let fileName = `${base}.${extension}`;
  for (let index = 2; existsSync(join(photosDir, fileName)); index += 1) fileName = `${base}-${index}.${extension}`;
  writeFileSync(join(photosDir, fileName), buffer, { flag: 'wx' });
  return { ok: true, path: `photos/${fileName}`, fileName, bytes: buffer.length };
}
