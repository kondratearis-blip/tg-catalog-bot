// Сценарии покупки целиком: каталог → карточка → корзина → оформление → заказ у владельца → статус покупателю
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { customer, makeEnvironment, owner } from './helpers.mjs';

async function addEthiopiaTwice(env) {
  await env.send(customer, '/start');
  const catalogMessage = env.last(customer);
  await env.press(customer, catalogMessage.message_id, 'c:coffee:0');
  await env.press(customer, catalogMessage.message_id, 'p:coffee-ethiopia:0:1');
  await env.press(customer, catalogMessage.message_id, 'p:coffee-ethiopia:0:2');
  await env.press(customer, catalogMessage.message_id, 'a:coffee-ethiopia:0:2');
  return catalogMessage.message_id;
}

test('/start: приветствие с меню и каталог с обложкой и разделами', async () => {
  const env = makeEnvironment();
  await env.send(customer, '/start');
  const messages = env.api.visible(customer.id).filter((message) => !message.outgoing);
  assert.equal(messages.length, 2);
  assert.match(messages[0].text, /Зерно/);
  assert.ok(env.api.chat(customer.id).replyKeyboard.keyboard.flat().some((button) => button.text === '🛍 Каталог'));
  assert.ok(messages[1].photo, 'каталог — сообщение с фото');
  assert.match(messages[1].caption, /Выберите раздел/);
  assert.equal(env.buttons(messages[1]).filter((button) => button.callback_data.startsWith('c:')).length, 5);
  assert.deepEqual(env.errors, []);
});

test('навигация правит одно и то же сообщение; количество меняет только подпись', async () => {
  const env = makeEnvironment();
  await env.send(customer, '/start');
  const message = env.last(customer);
  await env.press(customer, message.message_id, 'c:coffee:0');
  await env.press(customer, message.message_id, 'p:coffee-ethiopia:0:1');
  let card = env.last(customer);
  assert.equal(card.message_id, message.message_id);
  assert.match(card.caption, /Эфиопия Иргачефф/);
  assert.match(card.caption, /950/);
  const before = env.api.calls.length;
  await env.press(customer, message.message_id, 'p:coffee-ethiopia:0:2');
  const methods = env.api.calls.slice(before).map((call) => call.method);
  assert.ok(methods.includes('editMessageCaption'), `ожидал правку подписи, было: ${methods}`);
  assert.ok(!methods.includes('editMessageMedia'));
  card = env.last(customer);
  assert.ok(env.findButton(card, '2 шт.'));
  assert.ok(env.findButton(card, 'В корзину · 1 900'));
  // Вариант 1 кг
  await env.press(customer, message.message_id, 'p:coffee-ethiopia:1:1');
  assert.match(env.last(customer).caption, /3 400/);
  assert.ok(env.findButton(env.last(customer), '✓ 1 кг'));
  assert.equal(env.api.visible(customer.id).filter((item) => !item.outgoing).length, 2, 'новых сообщений не появилось');
  assert.deepEqual(env.errors, []);
});

test('добавление в корзину: всплывашка, счётчик, корзина с суммой', async () => {
  const env = makeEnvironment();
  const messageId = await addEthiopiaTwice(env);
  assert.match(env.toast(customer).text, /Эфиопия Иргачефф, 250 г × 2/);
  const card = env.last(customer);
  assert.match(card.caption, /В корзине: 2 шт\./);
  assert.ok(env.findButton(card, '🛒 Корзина · 2'));
  await env.press(customer, messageId, 'k');
  const cart = env.last(customer);
  assert.match(cart.caption, /2 × 950 сом = 1 900 сом/);
  assert.match(cart.caption, /бесплатно от 3 000 сом \(ещё 1 100 сом\)/);
  assert.ok(env.findButton(cart, 'Оформить · 1 900'));
  await env.press(customer, messageId, 'q:coffee-ethiopia:250:+');
  assert.match(env.last(customer).caption, /3 × 950/);
  await env.press(customer, messageId, 'kx');
  assert.match(env.last(customer).caption, /Корзина пуста/);
  assert.deepEqual(env.errors, []);
});

test('полное оформление: заказ сохранён, владелец уведомлён, статус дошёл до покупателя', async () => {
  const env = makeEnvironment();
  const messageId = await addEthiopiaTwice(env);
  await env.press(customer, messageId, 'k');
  await env.press(customer, messageId, 'o');

  let question = env.last(customer);
  assert.match(question.text, /Как получить заказ/);
  await env.press(customer, question.message_id, 'od:0');
  question = env.last(customer);
  assert.match(question.text, /Как удобнее оплатить/);
  await env.press(customer, question.message_id, 'op:1');
  assert.match(env.last(customer).text, /Как к вам обращаться/);
  assert.ok(env.api.chat(customer.id).replyKeyboard.keyboard.flat().some((button) => button.text === 'Айгерим'));
  await env.send(customer, 'Айгерим');
  assert.match(env.last(customer).text, /номер телефона/);
  await env.send(customer, 'позвоните мне');
  assert.match(env.last(customer).text, /Не похоже на номер/);
  await env.send(customer, { contact: { phone_number: '996555123456', user_id: customer.id, first_name: 'Айгерим' } });
  assert.match(env.last(customer).text, /Адрес доставки/);
  await env.send(customer, 'ул. Токтогула, 1, кв. 5');
  assert.match(env.last(customer).text, /Комментарий/);
  await env.send(customer, 'Без комментария');

  const summary = env.last(customer);
  assert.match(summary.text, /Проверьте заказ/);
  assert.match(summary.text, /Итого: 2 100 сом/, 'товары 1 900 + доставка 200');
  await env.press(customer, summary.message_id, 'ok');

  const order = env.orders.byNumber(1001);
  assert.ok(order, 'заказ №1001 сохранён');
  assert.equal(order.total, 2100);
  assert.equal(order.phone, '+996 555 123 456');
  assert.equal(order.payment.id, 'transfer');
  assert.equal(env.sessions.get(customer.id).cart.length, 0, 'корзина очищена');
  assert.match(env.last(customer).text, /Заказ <b>№1001<\/b> получен/);
  assert.match(env.last(customer).text, /MBank или О!Деньги/);
  assert.match(env.api.visible(customer.id).find((item) => item.message_id === summary.message_id).text, /Заказ №1001 оформлен/);

  const ownerCard = env.last(owner);
  assert.match(ownerCard.text, /Заказ №1001/);
  assert.match(ownerCard.text, /tg:\/\/user\?id=501/);
  assert.match(ownerCard.text, /Токтогула/);

  // Чужой не может менять статус
  const forged = env.api.userCallback(customer, summary.message_id, 's:1001:accepted');
  await env.bot.handleUpdate(forged);
  assert.equal(env.toast(customer).text, 'Недоступно');
  assert.equal(env.orders.byNumber(1001).status, 'new');

  await env.press(owner, ownerCard.message_id, 's:1001:accepted');
  assert.equal(env.orders.byNumber(1001).status, 'accepted');
  assert.match(env.last(customer).text, /Заказ №1001 подтверждён/);
  assert.match(env.last(customer).text, /MBank или О!Деньги/, "реквизиты приходят вместе с подтверждением");
  assert.ok(env.findButton(env.last(owner), '🚚 Передан курьеру'));
  await env.press(owner, ownerCard.message_id, 's:1001:delivering');
  await env.press(owner, ownerCard.message_id, 's:1001:done');
  assert.match(env.last(customer).text, /выполнен/);
  assert.equal(env.buttons(env.last(owner)).length, 0, 'у выполненного заказа кнопок нет');

  // Мои заказы
  await env.send(customer, '📦 Мои заказы');
  assert.match(env.last(customer).text, /№1001/);
  assert.match(env.last(customer).text, /Выполнен/);
  assert.deepEqual(env.errors, []);
});

test('отмена оформления сохраняет корзину и возвращает меню', async () => {
  const env = makeEnvironment();
  const messageId = await addEthiopiaTwice(env);
  await env.press(customer, messageId, 'o');
  await env.press(customer, env.last(customer).message_id, 'od:1');
  await env.press(customer, env.last(customer).message_id, 'op:0');
  await env.send(customer, '✖ Отменить');
  assert.match(env.last(customer).text, /Оформление отменено/);
  assert.equal(env.sessions.get(customer.id).checkout, null);
  assert.equal(env.sessions.get(customer.id).cart.length, 1);
  assert.deepEqual(env.errors, []);
});

test('самовывоз: без шага адреса и без платы за доставку', async () => {
  const env = makeEnvironment();
  const messageId = await addEthiopiaTwice(env);
  await env.press(customer, messageId, 'o');
  await env.press(customer, env.last(customer).message_id, 'od:1');
  await env.press(customer, env.last(customer).message_id, 'op:0');
  await env.send(customer, 'Айгерим');
  await env.send(customer, '+996 700 11 22 33');
  assert.match(env.last(customer).text, /Комментарий/, 'шаг адреса пропущен');
  await env.send(customer, 'Заберу вечером');
  const summary = env.last(customer);
  assert.match(summary.text, /Итого: 1 900 сом/);
  assert.match(summary.text, /Заберу вечером/);
  await env.press(customer, summary.message_id, 'ok');
  assert.equal(env.orders.byNumber(1001).deliveryPrice, 0);
  assert.ok(env.findButton(env.last(owner), 'Принять'));
  await env.press(owner, env.last(owner).message_id, 's:1001:accepted');
  assert.ok(env.findButton(env.last(owner), '📦 Готов к выдаче'));
  assert.deepEqual(env.errors, []);
});

test('минимальная сумма и товар без наличия', async () => {
  const env = makeEnvironment();
  await env.send(customer, '/start');
  const messageId = env.last(customer).message_id;
  await env.press(customer, messageId, 'p:sweets-honey:0:1');
  assert.match(env.last(customer).caption, /Нет в наличии/);
  await env.press(customer, messageId, 'a:sweets-honey:0:1');
  assert.equal(env.toast(customer).text, 'Товара сейчас нет в наличии.');
  await env.press(customer, messageId, 'a:sweets-brownie:0:1');
  await env.press(customer, messageId, 'o');
  assert.match(env.toast(customer).text, /Минимальный заказ — 500/);
  assert.equal(env.sessions.get(customer.id).checkout, null);
  assert.deepEqual(env.errors, []);
});

test('поиск по тексту и по описанию, ё = е', async () => {
  const env = makeEnvironment();
  await env.send(customer, 'эспрессо');
  const result = env.last(customer);
  assert.match(result.text, /Нашлось/);
  assert.equal(env.buttons(result)[0].callback_data, 'p:coffee-espresso:0:1');
  await env.send(customer, 'зеленый');
  assert.ok(env.findButton(env.last(customer), 'Сенча'));
  await env.send(customer, 'пицца');
  assert.match(env.last(customer).text, /ничего не нашлось/);
  // Карточка из результатов поиска приходит новым сообщением, список остаётся
  await env.press(customer, result.message_id, 'p:coffee-espresso:0:1');
  assert.ok(env.last(customer).photo);
  assert.ok(env.api.visible(customer.id).some((item) => item.message_id === result.message_id));
  assert.deepEqual(env.errors, []);
});

test('владелец: снять с продажи из карточки, /admin со статистикой', async () => {
  const env = makeEnvironment();
  await env.send(owner, '/start');
  const messageId = env.last(owner).message_id;
  await env.press(owner, messageId, 'p:gear-mug:0:1');
  await env.press(owner, messageId, 'av:gear-mug:0:1');
  assert.equal(env.store.catalog().productsById.get('gear-mug').available, false);
  assert.match(env.last(owner).caption, /Нет в наличии/);
  assert.ok(env.findButton(env.last(owner), 'Вернуть в продажу'));
  // У покупателя кнопки владельца нет
  await env.send(customer, '/start');
  await env.press(customer, env.last(customer).message_id, 'p:gear-mug:0:1');
  assert.ok(!env.findButton(env.last(customer), '🔧'));
  await env.send(owner, '/admin');
  assert.match(env.last(owner).text, /Панель владельца/);
  await env.send(customer, '/admin');
  assert.match(env.last(customer).text, /Такой команды нет/);
  assert.deepEqual(env.errors, []);
});

test('привязка владельца по коду из страницы настройки', async () => {
  const env = makeEnvironment({ withOwner: false });
  env.state.pairingCode = 'code_123';
  env.state.pairingCodeCreatedAt = Date.now();
  const stranger = { id: 999, first_name: 'Чужой' };
  await env.send(stranger, '/start wrong');
  assert.equal(env.state.ownerId, null);
  await env.send(owner, '/start code_123');
  assert.equal(env.state.ownerId, owner.id);
  assert.match(env.last(owner).text, /Вы — владелец магазина/);
  assert.deepEqual(env.errors, []);
});

test('группы и каналы игнорируются', async () => {
  const env = makeEnvironment();
  const update = env.api.userMessage(customer, { text: '/start' });
  update.message.chat.type = 'group';
  await env.bot.handleUpdate(update);
  assert.equal(env.api.visible(customer.id).filter((item) => !item.outgoing).length, 0);
});

test('фото после смены бота загружается заново (file_id другого бота не подходит)', async () => {
  const env = makeEnvironment();
  await env.send(customer, '/start');
  // Новый поддельный Telegram ничего не знает о старых file_id — рендерер должен отправить файл с диска
  env.api.files.clear();
  await env.send(customer, '/catalog');
  assert.ok(env.last(customer).photo);
  assert.deepEqual(env.errors, []);
});
