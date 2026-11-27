// Генератор демо-иллюстраций каталога «Зерно» (кофейная лавка, Бишкек).
// Иллюстрации нарисованы кодом (SVG: градиенты, мягкие тени, шум) в tools/demo-photos.js,
// этот скрипт открывает tools/demo-photos.html в headless Chrome через CDP и снимает каждую сцену:
//   catalog/photos/*.jpg — 1200×900, JPEG ~85, каждый не больше 250 КБ;
//   assets/avatar.png    — 640×640, аватар бота.
//
// Запуск из корня проекта:
//   node tools/make-demo-photos.mjs                       — пересоздать все файлы
//   node tools/make-demo-photos.mjs --only cover,cat-tea  — только выбранные сцены
//   node tools/make-demo-photos.mjs --sheet C:\temp\sheet.jpg — дополнительно собрать контакт-лист для проверки
//
// Зависимостей нет: Node 24 (встроенные fetch и WebSocket) и установленный Google Chrome
// (или Edge; путь можно задать переменной окружения CHROME_PATH).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_BYTES = 250 * 1024;       // предел веса одной картинки
const START_QUALITY = 85;           // стартовое качество JPEG
const MIN_QUALITY = 60;             // ниже не опускаемся

const args = process.argv.slice(2);
const option = (name) => { const index = args.indexOf(name); return index > -1 ? args[index + 1] : null; };
// --page tools/ontario-demo-photos.html — другой набор сцен (демо-магазин Онтарио); по умолчанию «Зерно»
const pageUrl = pathToFileURL(resolve(projectRoot, option('--page') ?? join('tools', 'demo-photos.html'))).href;
const onlyScenes = option('--only')?.split(',').map((name) => name.trim()).filter(Boolean) ?? null;
const sheetPath = option('--sheet');

const chromePath = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
].filter(Boolean).find((candidate) => existsSync(candidate));
if (!chromePath) {
  console.error('Не найден Chrome или Edge. Укажите путь в переменной окружения CHROME_PATH.');
  process.exit(2);
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// Временный профиль Chrome — в системной temp-папке; после работы удаляется только он.
const profileDir = mkdtempSync(join(tmpdir(), 'zerno-demo-photos-'));
const chrome = spawn(chromePath, [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profileDir}`,
  '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio',
  '--force-color-profile=srgb', '--font-render-hinting=none', 'about:blank',
], { stdio: 'ignore' });
const chromeExited = new Promise((done) => chrome.once('exit', done));

// Порт отладки Chrome пишет в файл DevToolsActivePort внутри профиля
async function waitForPort() {
  const portFile = join(profileDir, 'DevToolsActivePort');
  for (let attempt = 0; attempt < 100; attempt++) {
    if (existsSync(portFile)) {
      try {
        const [port] = readFileSync(portFile, 'utf8').split('\n');
        if (port) return Number(port);
      } catch { /* файл ещё пишется (EBUSY) — пробуем снова */ }
    }
    await sleep(100);
  }
  throw new Error('Chrome не запустился');
}

// Минимальный клиент CDP: команды по id и подписка на события
function connect(wsUrl) {
  const socket = new WebSocket(wsUrl);
  let nextId = 0;
  const pending = new Map();
  const listeners = [];
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve: ok, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message)); else ok(message.result);
    } else if (message.method) {
      for (const listener of listeners) listener(message);
    }
  });
  return {
    opened: new Promise((done, fail) => { socket.addEventListener('open', done); socket.addEventListener('error', fail); }),
    send: (method, params = {}) => new Promise((ok, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve: ok, reject });
      socket.send(JSON.stringify({ id, method, params }));
    }),
    on: (listener) => listeners.push(listener),
    close: () => { try { socket.close(); } catch { /* уже закрыт */ } },
  };
}

const pageErrors = [];
let page, browser;
const report = [];
try {
  const port = await waitForPort();
  let pageTarget;
  for (let attempt = 0; attempt < 50 && !pageTarget; attempt++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      pageTarget = targets.find((target) => target.type === 'page');
    } catch { /* Chrome ещё поднимается */ }
    if (!pageTarget) await sleep(150);
  }
  if (!pageTarget) throw new Error('Не нашли вкладку Chrome');
  const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  browser = connect(version.webSocketDebuggerUrl);
  page = connect(pageTarget.webSocketDebuggerUrl);
  await Promise.all([browser.opened, page.opened]);

  page.on((message) => {
    if (message.method === 'Runtime.exceptionThrown') {
      const details = message.params.exceptionDetails;
      pageErrors.push(details.exception?.description || details.text);
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      pageErrors.push(message.params.args.map((arg) => arg.value ?? arg.description).join(' '));
    }
  });
  await page.send('Runtime.enable');
  await page.send('Page.enable');

  const loaded = new Promise((done) => page.on((message) => { if (message.method === 'Page.loadEventFired') done(); }));
  await page.send('Page.navigate', { url: pageUrl });
  await loaded;

  const evaluate = async (expression) => {
    const result = await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };

  const scenes = (await evaluate('listScenes()')).filter((scene) => !onlyScenes || onlyScenes.includes(scene.name));
  if (!scenes.length) throw new Error('Нет сцен для отрисовки (проверьте --only)');

  for (const scene of scenes) {
    const started = Date.now();
    await page.send('Emulation.setDeviceMetricsOverride', { width: scene.w, height: scene.h, deviceScaleFactor: 1, mobile: false });
    await evaluate(`renderScene(${JSON.stringify(scene.name)})`);
    const clip = { x: 0, y: 0, width: scene.w, height: scene.h, scale: 1 };
    let quality = START_QUALITY;
    let buffer;
    if (scene.format === 'png') {
      buffer = Buffer.from((await page.send('Page.captureScreenshot', { format: 'png', clip })).data, 'base64');
    } else {
      // Снижаем качество, пока файл не уложится в 250 КБ
      for (;;) {
        buffer = Buffer.from((await page.send('Page.captureScreenshot', { format: 'jpeg', quality, clip })).data, 'base64');
        if (buffer.length <= MAX_BYTES || quality <= MIN_QUALITY) break;
        quality -= 4;
      }
    }
    const outFile = join(projectRoot, scene.file);
    mkdirSync(dirname(outFile), { recursive: true });
    writeFileSync(outFile, buffer);
    const sizeKb = Math.round(buffer.length / 1024);
    report.push({ scene: scene.name, file: scene.file, kb: sizeKb, quality: scene.format === 'png' ? 'png' : quality, ms: Date.now() - started });
    console.log(`${scene.file.padEnd(34)} ${String(sizeKb).padStart(4)} КБ  ${scene.format === 'png' ? 'png' : 'q' + quality}`);
    if (buffer.length > MAX_BYTES && scene.format !== 'png') console.warn(`  внимание: больше 250 КБ даже при качестве ${quality}`);
  }

  // Контакт-лист: все картинки сеткой, чтобы окинуть взглядом единство стиля
  if (sheetPath) {
    const items = (await evaluate('listScenes()')).map((scene) => ({
      src: pathToFileURL(join(projectRoot, scene.file)).href + '?v=' + Date.now(),
      label: scene.file.split('/').pop(),
      square: scene.w === scene.h,
    })).filter((item) => existsSync(fileURLToPath(item.src.split('?')[0])));
    const size = await evaluate(`renderSheet(${JSON.stringify(items)})`);
    await page.send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: 1, mobile: false });
    await sleep(300);
    const shot = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 82, captureBeyondViewport: true, clip: { x: 0, y: 0, width: size.width, height: size.height, scale: 1 } });
    mkdirSync(dirname(resolve(sheetPath)), { recursive: true });
    writeFileSync(resolve(sheetPath), Buffer.from(shot.data, 'base64'));
    console.log(`Контакт-лист: ${resolve(sheetPath)}`);
  }
} catch (error) {
  console.error('Ошибка:', error.message);
  process.exitCode = 1;
} finally {
  if (pageErrors.length) {
    console.error('Ошибки на странице:\n  ' + pageErrors.join('\n  '));
    process.exitCode = 1;
  }
  // Закрываем Chrome штатно, затем удаляем только наш временный профиль
  try { await Promise.race([browser?.send('Browser.close'), sleep(1500)]); } catch { /* уже закрыт */ }
  page?.close();
  browser?.close();
  await Promise.race([chromeExited, sleep(3000)]);
  if (chrome.exitCode === null) chrome.kill();
  for (let attempt = 0; attempt < 10; attempt++) {
    try { rmSync(profileDir, { recursive: true, force: true }); break; } catch { await sleep(300); }
  }
}
