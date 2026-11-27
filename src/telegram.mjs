// Клиент Telegram Bot API на встроенных fetch и FormData.
// Фото передаётся как { fileId } (уже в Telegram), { url } (https-ссылка) или { path } (файл с диска — multipart).
import { readFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';

export class TelegramError extends Error {
  constructor(method, code, description, parameters = {}) {
    super(`Telegram ${method}: ${code} ${description}`);
    this.code = code;
    this.description = description;
    this.parameters = parameters;
  }
}

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

const imageTypes = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

// Значение поля для media / photo: строка (file_id, url) или ссылка на вложение multipart
function mediaValue(photo, attachName) {
  if (photo.fileId) return photo.fileId;
  if (photo.url) return photo.url;
  return `attach://${attachName}`;
}

export class TelegramApi {
  constructor(token) {
    this.token = token;
    this.baseUrl = `https://api.telegram.org/bot${token}`;
    this.pollController = null;
  }

  // files: { имяПоля: путь к файлу } — тогда запрос уходит multipart/form-data
  async call(method, params = {}, { timeoutMs = 30_000, signal, files } = {}) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const signals = [AbortSignal.timeout(timeoutMs)];
      if (signal) signals.push(signal);
      const request = { method: 'POST', signal: AbortSignal.any(signals) };
      if (files && Object.keys(files).length) {
        const form = new FormData();
        for (const [key, value] of Object.entries(params)) {
          if (value === undefined || value === null) continue;
          form.append(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
        }
        for (const [field, path] of Object.entries(files)) {
          const type = imageTypes[extname(path).toLowerCase()] || 'application/octet-stream';
          form.append(field, new Blob([await readFile(path)], { type }), basename(path));
        }
        request.body = form;
      } else {
        request.headers = { 'content-type': 'application/json' };
        request.body = JSON.stringify(params);
      }
      const response = await fetch(`${this.baseUrl}/${method}`, request);
      const data = await response.json();
      if (data.ok) return data.result;
      const retryAfter = data.parameters?.retry_after;
      // Короткие паузы ждём, длинные (например, у setMyName) — сразу ошибка
      if (data.error_code === 429 && retryAfter && retryAfter <= 30 && attempt < 2) {
        await sleep((retryAfter + 1) * 1000);
        continue;
      }
      throw new TelegramError(method, data.error_code, data.description, data.parameters);
    }
    throw new TelegramError(method, 429, 'Too Many Requests');
  }

  getMe() {
    return this.call('getMe');
  }

  // Долгий опрос; abortPolling() прерывает ожидание при смене токена или остановке
  async getUpdates(offset, timeoutSeconds = 50) {
    this.pollController = new AbortController();
    try {
      return await this.call(
        'getUpdates',
        { offset, timeout: timeoutSeconds, allowed_updates: ['message', 'callback_query'] },
        { timeoutMs: (timeoutSeconds + 15) * 1000, signal: this.pollController.signal },
      );
    } finally {
      this.pollController = null;
    }
  }

  abortPolling() {
    this.pollController?.abort();
  }

  sendMessage(chatId, text, extra = {}) {
    return this.call('sendMessage', { chat_id: chatId, text, link_preview_options: { is_disabled: true }, ...extra });
  }

  sendPhoto(chatId, photo, extra = {}) {
    const files = photo.path ? { photo: photo.path } : undefined;
    return this.call('sendPhoto', { chat_id: chatId, photo: photo.path ? undefined : mediaValue(photo), ...extra }, { files, timeoutMs: 60_000 });
  }

  editMessageText(chatId, messageId, text, extra = {}) {
    return this.call('editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text,
      link_preview_options: { is_disabled: true },
      ...extra,
    });
  }

  // Меняет фото и подпись у сообщения с фото; caption/parse_mode живут внутри media
  editMessageMedia(chatId, messageId, photo, { caption, parse_mode, reply_markup } = {}) {
    const media = { type: 'photo', media: mediaValue(photo, 'photo'), caption, parse_mode };
    const files = photo.path ? { photo: photo.path } : undefined;
    return this.call('editMessageMedia', { chat_id: chatId, message_id: messageId, media, reply_markup }, { files, timeoutMs: 60_000 });
  }

  editMessageCaption(chatId, messageId, caption, extra = {}) {
    return this.call('editMessageCaption', { chat_id: chatId, message_id: messageId, caption, ...extra });
  }

  editMessageReplyMarkup(chatId, messageId, replyMarkup) {
    return this.call('editMessageReplyMarkup', { chat_id: chatId, message_id: messageId, reply_markup: replyMarkup });
  }

  deleteMessage(chatId, messageId) {
    return this.call('deleteMessage', { chat_id: chatId, message_id: messageId });
  }

  answerCallbackQuery(callbackQueryId, text, showAlert = false) {
    return this.call('answerCallbackQuery', {
      callback_query_id: callbackQueryId,
      ...(text ? { text } : {}),
      ...(showAlert ? { show_alert: true } : {}),
    });
  }
}

// Ошибки, после которых экран надо показать новым сообщением (старое удалено, слишком старое или другого типа)
export function isMessageGone(error) {
  const description = String(error?.description || '').toLowerCase();
  return error?.code === 400 && (
    description.includes('message to edit not found')
    || description.includes("message can't be edited")
    || description.includes('there is no media in the message')
    || description.includes('there is no text in the message')
    || description.includes('message to delete not found')
  );
}

export function isNotModified(error) {
  return error?.code === 400 && String(error.description || '').toLowerCase().includes('message is not modified');
}
