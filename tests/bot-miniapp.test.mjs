// Бот и Mini App: в режиме регулируемых товаров чат-каталога нет — приветствие, предупреждение и кнопка магазина;
// профиль бота ставит кнопку меню web_app при публичном адресе
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { silentLog } from '../src/log.mjs';
import { applyProfile, commandsFor, profileTexts } from '../src/profile.mjs';
import { buyer, makeMiniAppEnvironment, owner } from './miniapp-helpers.mjs';

let env;
before(async () => {
  env = await makeMiniAppEnvironment();
});
after(async () => {
  await env.close();
});

const send = (user, text) => env.bot.handleUpdate(env.api.userMessage(user, { text }));

test('покупатель: /start — приветствие 19+, предупреждение Health Canada и кнопка Mini App, без каталога', async () => {
  await send(buyer, '/start');
  const messages = env.api.visible(buyer.id).filter((message) => !message.outgoing);
  assert.equal(messages.length, 1, 'одно сообщение, без карточек каталога');
  const [greeting] = messages;
  assert.match(greeting.text, /Adults 19\+ only/);
  assert.match(greeting.text, /WARNING: Vaping products contain nicotine/);
  const button = greeting.reply_markup.inline_keyboard[0][0];
  assert.equal(button.web_app.url, 'https://shop.example.test/app/');
  assert.equal(button.text, '🛍 Open store');
});

test('покупатель: поиск текстом, команды каталога и старые кнопки не открывают товары', async () => {
  for (const text of ['mint pods', '/catalog', '/cart']) {
    await send(buyer, text);
    assert.match(env.api.lastBotMessage(buyer.id).text, /The store works in the app/, text);
  }
  const product = env.api.userMessage(buyer, { text: 'x' });
  await env.bot.handleUpdate(product);
  const lastId = env.api.lastBotMessage(buyer.id).message_id;
  await env.bot.handleUpdate(env.api.userCallback(buyer, lastId, 'p:pods-tobacco:0:1'));
  assert.equal(env.api.visible(buyer.id).some((message) => message.photo), false, 'фото товаров в чат не попадают');
});

test('владелец: /admin работает как раньше', async () => {
  await send(owner, '/admin');
  assert.match(env.api.lastBotMessage(owner.id).text, /Панель владельца/);
});

test('профиль регулируемого магазина: без продающих строк, кнопка меню — web_app', async () => {
  const shop = env.store.shop();
  const texts = profileTexts(shop);
  assert.match(texts.description, /Adults 19\+ only/);
  assert.doesNotMatch(texts.description, /Каталог с фото/);
  assert.deepEqual(commandsFor(shop).map((item) => item.command), ['shop', 'orders', 'help']);
  const state = { ownerId: owner.id, botId: 1, profileAppliedFor: null };
  env.api.calls.length = 0;
  assert.equal(await applyProfile(env.api, state, shop, silentLog, { publicUrl: 'https://shop.example.test' }), true);
  const menu = env.api.calls.find((call) => call.method === 'setChatMenuButton').params.menu_button;
  assert.deepEqual(menu, { type: 'web_app', text: 'Store', web_app: { url: 'https://shop.example.test/app/' } });
  assert.equal(await applyProfile(env.api, state, shop, silentLog, { publicUrl: 'https://shop.example.test' }), false, 'повторно не применяется');
  const plain = await applyProfile(env.api, { ...state, profileAppliedFor: null }, shop, silentLog, { publicUrl: 'http://localhost:8806' });
  assert.equal(plain, true);
  assert.deepEqual(env.api.calls.filter((call) => call.method === 'setChatMenuButton').at(-1).params.menu_button, { type: 'commands' }, 'без https — обычное меню команд');
});

test('обычный магазин с Mini App: команда /shop в меню', () => {
  const shop = { ...env.store.shop(), regulated: null, locale: 'ru' };
  assert.equal(commandsFor(shop, { publicUrl: 'https://shop.example.test' })[0].command, 'shop');
  assert.equal(commandsFor(shop, { publicUrl: '' })[0].command, 'catalog');
});
