// Поддельный Telegram для эмулятора и тестов: тот же набор методов, что у TelegramApi,
// сообщения хранятся в памяти по чатам, ошибки — как у настоящего Bot API.
import { createHash } from 'node:crypto';
import { TelegramError } from './telegram.mjs';

const fail = (method, description) => {
  throw new TelegramError(method, 400, `Bad Request: ${description}`);
};

const sameMarkup = (a, b) => JSON.stringify(a?.inline_keyboard ?? []) === JSON.stringify(b?.inline_keyboard ?? []);

export class FakeTelegram {
  constructor({ botId = 900000001, botUsername = 'demo_catalog_bot', botName = 'Демо-бот' } = {}) {
    this.bot = { id: botId, is_bot: true, first_name: botName, username: botUsername };
    this.chats = new Map();
    this.files = new Map();
    this.nextMessageId = 1;
    this.nextFileId = 1;
    this.nextUpdateId = 1;
    this.nextCallbackId = 1;
    this.version = 0;
    this.listeners = new Set();
    this.calls = [];
  }

  chat(chatId) {
    if (!this.chats.has(chatId)) this.chats.set(chatId, { messages: [], replyKeyboard: null, keyboardCollapsed: false, toast: null });
    return this.chats.get(chatId);
  }

  changed() {
    this.version += 1;
    for (const listener of this.listeners) listener(this.version);
  }

  findMessage(method, chatId, messageId) {
    const message = this.chat(chatId).messages.find((item) => item.message_id === messageId);
    if (!message || message.deleted) fail(method, 'message to edit not found');
    return message;
  }

  // Фото: путь к файлу или ссылка → file_id; повторная отправка того же файла даёт тот же unique id
  storePhoto(method, photo) {
    if (photo.fileId) {
      const file = this.files.get(photo.fileId);
      if (!file) fail(method, 'wrong file identifier/HTTP URL specified');
      return [{ file_id: photo.fileId, file_unique_id: file.uniqueId, width: 1200, height: 900 }];
    }
    const source = photo.path ?? photo.url;
    if (!source) fail(method, 'there is no photo in the request');
    const fileId = `F${this.nextFileId++}`;
    const uniqueId = createHash('sha1').update(source).digest('hex').slice(0, 12);
    this.files.set(fileId, { path: photo.path ?? null, url: photo.url ?? null, uniqueId });
    return [{ file_id: fileId, file_unique_id: uniqueId, width: 1200, height: 900 }];
  }

  applyReplyMarkup(chatId, markup) {
    if (!markup || markup.inline_keyboard) return markup?.inline_keyboard ? markup : null;
    const chat = this.chat(chatId);
    if (markup.keyboard) {
      chat.replyKeyboard = markup;
      chat.keyboardCollapsed = false;
    } else if (markup.remove_keyboard) {
      chat.replyKeyboard = null;
    }
    return null;
  }

  pushBotMessage(chatId, fields, markup) {
    const message = {
      message_id: this.nextMessageId++,
      date: Math.floor(Date.now() / 1000),
      chat: { id: chatId, type: 'private' },
      from: this.bot,
      outgoing: false,
      ...fields,
    };
    const inline = this.applyReplyMarkup(chatId, markup);
    if (inline) message.reply_markup = inline;
    this.chat(chatId).messages.push(message);
    this.changed();
    return structuredClone(message);
  }

  async call(method, params = {}) {
    this.calls.push({ method, params });
    switch (method) {
      case 'getMe': return this.bot;
      case 'sendMessage': return this.sendMessage(params.chat_id, params.text, params);
      case 'sendPhoto': return this.sendPhoto(params.chat_id, { fileId: params.photo }, params);
      default: return true;
    }
  }

  async getMe() {
    return this.bot;
  }

  async sendMessage(chatId, text, extra = {}) {
    this.calls.push({ method: 'sendMessage', params: { chat_id: chatId, text, ...extra } });
    if (!String(text ?? '').trim()) fail('sendMessage', 'message text is empty');
    return this.pushBotMessage(chatId, { text, parse_mode: extra.parse_mode }, extra.reply_markup);
  }

  async sendPhoto(chatId, photo, extra = {}) {
    this.calls.push({ method: 'sendPhoto', params: { chat_id: chatId, photo, ...extra } });
    const sizes = this.storePhoto('sendPhoto', photo);
    return this.pushBotMessage(chatId, { photo: sizes, caption: extra.caption, parse_mode: extra.parse_mode }, extra.reply_markup);
  }

  async editMessageText(chatId, messageId, text, extra = {}) {
    this.calls.push({ method: 'editMessageText', params: { chat_id: chatId, message_id: messageId, text, ...extra } });
    const message = this.findMessage('editMessageText', chatId, messageId);
    if (message.photo) fail('editMessageText', 'there is no text in the message to edit');
    const markup = extra.reply_markup?.inline_keyboard?.length ? extra.reply_markup : undefined;
    if (message.text === text && sameMarkup(message.reply_markup, markup)) fail('editMessageText', 'message is not modified');
    Object.assign(message, { text, parse_mode: extra.parse_mode, reply_markup: markup, edited: true });
    this.changed();
    return structuredClone(message);
  }

  async editMessageCaption(chatId, messageId, caption, extra = {}) {
    this.calls.push({ method: 'editMessageCaption', params: { chat_id: chatId, message_id: messageId, caption, ...extra } });
    const message = this.findMessage('editMessageCaption', chatId, messageId);
    if (!message.photo) fail('editMessageCaption', 'there is no caption in the message to edit');
    const markup = extra.reply_markup?.inline_keyboard?.length ? extra.reply_markup : undefined;
    if (message.caption === caption && sameMarkup(message.reply_markup, markup)) fail('editMessageCaption', 'message is not modified');
    Object.assign(message, { caption, parse_mode: extra.parse_mode, reply_markup: markup, edited: true });
    this.changed();
    return structuredClone(message);
  }

  async editMessageMedia(chatId, messageId, photo, { caption, parse_mode, reply_markup } = {}) {
    this.calls.push({ method: 'editMessageMedia', params: { chat_id: chatId, message_id: messageId, photo, caption, reply_markup } });
    const message = this.findMessage('editMessageMedia', chatId, messageId);
    if (!message.photo) fail('editMessageMedia', 'there is no media in the message to edit');
    const sizes = this.storePhoto('editMessageMedia', photo);
    const markup = reply_markup?.inline_keyboard?.length ? reply_markup : undefined;
    if (message.photo.at(-1).file_unique_id === sizes.at(-1).file_unique_id && message.caption === caption && sameMarkup(message.reply_markup, markup)) {
      fail('editMessageMedia', 'message is not modified');
    }
    Object.assign(message, { photo: sizes, caption, parse_mode, reply_markup: markup, edited: true });
    this.changed();
    return structuredClone(message);
  }

  async editMessageReplyMarkup(chatId, messageId, replyMarkup) {
    this.calls.push({ method: 'editMessageReplyMarkup', params: { chat_id: chatId, message_id: messageId, reply_markup: replyMarkup } });
    const message = this.findMessage('editMessageReplyMarkup', chatId, messageId);
    const markup = replyMarkup?.inline_keyboard?.length ? replyMarkup : undefined;
    if (sameMarkup(message.reply_markup, markup)) fail('editMessageReplyMarkup', 'message is not modified');
    message.reply_markup = markup;
    this.changed();
    return structuredClone(message);
  }

  async deleteMessage(chatId, messageId) {
    this.calls.push({ method: 'deleteMessage', params: { chat_id: chatId, message_id: messageId } });
    const message = this.chat(chatId).messages.find((item) => item.message_id === messageId);
    if (!message || message.deleted) fail('deleteMessage', 'message to delete not found');
    message.deleted = true;
    this.changed();
    return true;
  }

  async answerCallbackQuery(callbackQueryId, text, showAlert = false) {
    this.calls.push({ method: 'answerCallbackQuery', params: { callback_query_id: callbackQueryId, text, show_alert: showAlert } });
    const pending = this.pendingCallbacks?.get(callbackQueryId);
    if (pending !== undefined) {
      this.pendingCallbacks.delete(callbackQueryId);
      if (text) {
        this.chat(pending).toast = { text, alert: showAlert, at: Date.now() };
        this.changed();
      }
    }
    return true;
  }

  // --- Действия «пользователя» (эмулятор и тесты) ---

  // fields: { text } | { contact: { phone_number } } | { location: { latitude, longitude } }
  userMessage(user, fields) {
    const chat = this.chat(user.id);
    const message = {
      message_id: this.nextMessageId++,
      date: Math.floor(Date.now() / 1000),
      chat: { id: user.id, type: 'private', first_name: user.first_name },
      from: { is_bot: false, ...user },
      outgoing: true,
      ...fields,
    };
    if (chat.replyKeyboard?.one_time_keyboard) chat.keyboardCollapsed = true;
    chat.messages.push(message);
    this.changed();
    return { update_id: this.nextUpdateId++, message: structuredClone(message) };
  }

  userCallback(user, messageId, data) {
    const message = this.chat(user.id).messages.find((item) => item.message_id === messageId && !item.deleted);
    if (!message) return null;
    const id = String(this.nextCallbackId++);
    if (!this.pendingCallbacks) this.pendingCallbacks = new Map();
    this.pendingCallbacks.set(id, user.id);
    return {
      update_id: this.nextUpdateId++,
      callback_query: { id, from: { is_bot: false, ...user }, message: structuredClone(message), chat_instance: '1', data },
    };
  }

  // Видимые сообщения чата (для эмулятора и проверок)
  visible(chatId) {
    return this.chat(chatId).messages.filter((message) => !message.deleted);
  }

  lastBotMessage(chatId) {
    return this.visible(chatId).filter((message) => !message.outgoing).at(-1) ?? null;
  }

  photoFile(fileId) {
    return this.files.get(fileId) ?? null;
  }

  reset() {
    this.chats.clear();
    this.changed();
  }
}
