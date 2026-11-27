// Показ экрана: правит то же сообщение, если можно, иначе шлёт новое.
// Экран: { photos (кандидаты), text (HTML), keyboard (ряды инлайн-кнопок) }.
// Фото, которое Telegram не принял, заменяется следующим кандидатом, а без фото экран уходит текстом.
import { isMessageGone, isNotModified } from './telegram.mjs';

const isBadFileId = (error) => error?.code === 400 && /wrong file identifier|wrong remote file|file reference/i.test(String(error.description));
const isPhotoRejected = (error) => error?.code === 400
  && !isNotModified(error)
  && !isMessageGone(error)
  && /photo|image|file|http url|web page content|dimensions/i.test(String(error.description));

export function createRenderer({ api, photos, log }) {
  // Одна попытка с повтором загрузки файла, если устарел file_id
  async function withFreshFile(photo, action) {
    try {
      return { message: await action(photo.ref), photo };
    } catch (error) {
      if (!isBadFileId(error)) throw error;
      const fresh = photos.forget(photo);
      if (!fresh) throw error;
      return { message: await action(fresh.ref), photo: fresh };
    }
  }

  function sendText(chatId, screen) {
    return api.sendMessage(chatId, screen.text, { parse_mode: 'HTML', reply_markup: { inline_keyboard: screen.keyboard ?? [] } });
  }

  async function sendWithPhoto(chatId, screen, photo) {
    const extra = { caption: screen.text, parse_mode: 'HTML', reply_markup: { inline_keyboard: screen.keyboard ?? [] } };
    const result = await withFreshFile(photo, (ref) => api.sendPhoto(chatId, ref, extra));
    photos.remember(result.photo, result.message);
    return result.message;
  }

  async function editWithPhoto(chatId, message, screen, photo) {
    const markup = { inline_keyboard: screen.keyboard ?? [] };
    // То же фото — меняем только подпись и кнопки: быстрее и без мигания
    if (photo.uniqueId && photo.uniqueId === message.photo.at(-1).file_unique_id) {
      await api.editMessageCaption(chatId, message.message_id, screen.text, { parse_mode: 'HTML', reply_markup: markup });
      return message;
    }
    const options = { caption: screen.text, parse_mode: 'HTML', reply_markup: markup };
    const result = await withFreshFile(photo, (ref) => api.editMessageMedia(chatId, message.message_id, ref, options));
    photos.remember(result.photo, result.message);
    return result.message;
  }

  // Перебираем фото-кандидатов, пока Telegram не примет одно из них; null — ни одно не подошло
  async function tryPhotos(screen, attempt) {
    for (const photo of photos.candidates(screen.photos)) {
      try {
        return await attempt(photo);
      } catch (error) {
        if (!isPhotoRejected(error)) throw error;
        log.warn(`Telegram не принял фото ${photo.source} — беру следующее`, error.description);
        photos.markBad(photo);
      }
    }
    return null;
  }

  async function send(chatId, screen) {
    return (await tryPhotos(screen, (photo) => sendWithPhoto(chatId, screen, photo))) ?? sendText(chatId, screen);
  }

  return {
    send,

    // message — сообщение, на кнопку которого нажали (из callback_query); без него — новое сообщение
    async show(chatId, screen, message = null) {
      if (!message) return send(chatId, screen);
      const messageHasPhoto = Array.isArray(message.photo) && message.photo.length > 0;
      try {
        if (messageHasPhoto) {
          const edited = await tryPhotos(screen, (photo) => editWithPhoto(chatId, message, screen, photo));
          if (edited) return edited;
          // Ни одно фото не подошло — текстом, новым сообщением (фото в текст не превратить)
          return sendText(chatId, screen);
        }
        // Текст в фото Telegram превратить не даёт — экран с фото уходит новым сообщением, старое не трогаем
        if (photos.candidates(screen.photos).length) return send(chatId, screen);
        await api.editMessageText(chatId, message.message_id, screen.text, { parse_mode: 'HTML', reply_markup: { inline_keyboard: screen.keyboard ?? [] } });
        return message;
      } catch (error) {
        if (isNotModified(error)) return message;
        if (isMessageGone(error)) {
          log.info('Сообщение не редактируется — показываю экран новым', error.description);
          return send(chatId, screen);
        }
        throw error;
      }
    },
  };
}
