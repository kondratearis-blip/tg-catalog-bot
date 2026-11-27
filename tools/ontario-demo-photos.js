'use strict';
// Демо-фото каталога Northline (вейп-магазин, Онтарио) — «предметная съёмка» в векторе.
// Сдержанный стиль упаковки без образов «стиля жизни»: студийный серо-голубой фон, товар по центру,
// мягкие тени. На упаковках с никотином — предупреждение на английском и французском, как требует VPLPR.
// Шрифты только системные. Снимает tools/make-demo-photos.mjs --page tools/ontario-demo-photos.html

const FONT = "'Segoe UI', Arial, sans-serif";
const FONT_BRAND = "Bahnschrift, 'Segoe UI', Arial, sans-serif";
const OUT = 'examples/ontario-vape/catalog/photos/';
const W = 1200;
const H = 900;
const FLOOR = 640;

const f = (n) => Math.round(n * 100) / 100;
let idCounter = 0;
const uid = (prefix = 'g') => `${prefix}${++idCounter}`;

function rgb(color) { const h = color.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); }
function hex(c) { return '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join(''); }
function mix(a, b, t) { const A = rgb(a), B = rgb(b); return hex(A.map((v, i) => v + (B[i] - v) * t)); }
const lighter = (c, t) => mix(c, '#ffffff', t);
const darker = (c, t) => mix(c, '#0b0e12', t);
const esc = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// Холст сцены: defs (градиенты, фильтры) + слои
function canvas(w = W, h = H) {
  const defs = [];
  // Слои: фон (без масштаба), товар (крупный план zoom вокруг точки cx, floor), зерно поверх
  const layers = { back: [], mid: [], top: [] };
  let target = 'back';
  const S = {
    zoom: { k: 1, cx: w / 2, cy: h * (FLOOR / H) + 20 },
    layer(name) { target = name; return S; },
    w, h,
    lin(stops, x1 = 0, y1 = 0, x2 = 0, y2 = 1) {
      const id = uid('l');
      defs.push(`<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}"${a === 1 ? '' : ` stop-opacity="${a}"`}/>`).join('')}</linearGradient>`);
      return `url(#${id})`;
    },
    rad(stops, cx = 0.5, cy = 0.5, r = 0.5) {
      const id = uid('r');
      defs.push(`<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${stops.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}"${a === 1 ? '' : ` stop-opacity="${a}"`}/>`).join('')}</radialGradient>`);
      return `url(#${id})`;
    },
    add(markup) { layers[target].push(markup); return S; },
    svg() {
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
<defs>
<filter id="blur6" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6"/></filter>
<filter id="blur18" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="18"/></filter>
<filter id="blur40" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="40"/></filter>
<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .55 0"/></filter>
${defs.join('\n')}
</defs>
${layers.back.join('\n')}
<g transform="translate(${f(w / 2)} ${f(S.zoom.cy)}) scale(${S.zoom.k}) translate(${f(-S.zoom.cx)} ${f(-S.zoom.cy)})">
${layers.mid.join('\n')}
</g>
${layers.top.join('\n')}
</svg>`;
    },
  };
  return S;
}

// Студийный фон: стена, мягкий свет слева, пол с плавным переходом
function studio(S, tone = '#dfe5ec') {
  S.add(`<rect width="${S.w}" height="${S.h}" fill="${S.lin([[0, lighter(tone, 0.45)], [0.68, tone], [1, darker(tone, 0.12)]])}"/>`);
  S.add(`<ellipse cx="${S.w * 0.32}" cy="${S.h * 0.28}" rx="${S.w * 0.55}" ry="${S.h * 0.45}" fill="#ffffff" opacity=".55" filter="url(#blur40)"/>`);
  const floorY = S.h * (FLOOR / H);
  S.add(`<rect y="${f(floorY)}" width="${S.w}" height="${f(S.h - floorY)}" fill="${S.lin([[0, darker(tone, 0.04)], [1, darker(tone, 0.16)]])}"/>`);
  S.add(`<rect y="${f(floorY - 40)}" width="${S.w}" height="80" fill="${S.lin([[0, darker(tone, 0.02), 0], [0.5, darker(tone, 0.05), 0.6], [1, darker(tone, 0.04), 0]])}"/>`);
  S.layer('mid');
}

function grain(S) {
  S.layer('top');
  S.add(`<rect width="${S.w}" height="${S.h}" filter="url(#grain)" opacity=".10" style="mix-blend-mode:overlay"/>`);
}

function shadow(S, cx, cy, rx, ry, opacity = 0.32) {
  S.add(`<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}" fill="#141a22" opacity="${opacity}" filter="url(#blur18)"/>`);
  S.add(`<ellipse cx="${f(cx)}" cy="${f(cy - 2)}" rx="${f(rx * 0.75)}" ry="${f(ry * 0.35)}" fill="#0c1016" opacity="${opacity * 0.9}" filter="url(#blur6)"/>`);
}

// Предупреждение на упаковке (VPLPR): чёрный текст на белом, рамка; английский и французский
function packWarning(x, y, w, h, nicotine = true) {
  const en = nicotine ? ['WARNING: Nicotine is', 'highly addictive.'] : ['WARNING: Vaping products', 'release chemicals.'];
  const fr = nicotine ? ['AVERTISSEMENT : La nicotine', 'crée une forte dépendance.'] : ['AVERTISSEMENT : Le vapotage', 'libère des produits chimiques.'];
  const size = Math.max(10, h * (nicotine ? 0.13 : 0.112));
  return `<g>
<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="#fff" stroke="#000" stroke-width="${f(Math.max(2, h * 0.025))}"/>
<text x="${f(x + w / 2)}" y="${f(y + h * 0.26)}" font-family="${FONT}" font-weight="800" font-size="${f(size)}" text-anchor="middle" fill="#000">${esc(en[0])}</text>
<text x="${f(x + w / 2)}" y="${f(y + h * 0.43)}" font-family="${FONT}" font-weight="800" font-size="${f(size)}" text-anchor="middle" fill="#000">${esc(en[1])}</text>
<text x="${f(x + w / 2)}" y="${f(y + h * 0.66)}" font-family="${FONT}" font-weight="700" font-size="${f(size * 0.8)}" text-anchor="middle" fill="#000">${esc(fr[0])}</text>
<text x="${f(x + w / 2)}" y="${f(y + h * 0.81)}" font-family="${FONT}" font-weight="700" font-size="${f(size * 0.8)}" text-anchor="middle" fill="#000">${esc(fr[1])}</text>
</g>`;
}

// Картонная коробка в лёгкой перспективе: лицевая грань, правая боковая, верх
function box(S, { x, y, w, h, d, face = '#f4f5f7', band = '#1f2a37', title = '', subtitle = '', strength = '', nicotine = true, warning = true, stamp = true }) {
  const dx = d * 0.62, dy = d * 0.36;
  const side = darker(face, 0.18), top = lighter(face, 0.2);
  let m = '<g>';
  m += `<path d="M${f(x + w)} ${f(y)} l${f(dx)} ${f(-dy)} v${f(h)} l${f(-dx)} ${f(dy)}z" fill="${S.lin([[0, side], [1, darker(side, 0.1)]], 0, 0, 1, 0)}"/>`;
  m += `<path d="M${f(x)} ${f(y)} l${f(dx)} ${f(-dy)} h${f(w)} l${f(-dx)} ${f(dy)}z" fill="${top}"/>`;
  m += `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${S.lin([[0, lighter(face, 0.35)], [1, face]], 0, 0, 1, 1)}"/>`;
  // Фирменная полоса сверху
  m += `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h * 0.2)}" fill="${band}"/>`;
  m += `<path d="M${f(x + w)} ${f(y)} l${f(dx)} ${f(-dy)} v${f(h * 0.2)} l${f(-dx)} ${f(dy)}z" fill="${darker(band, 0.25)}"/>`;
  m += `<text x="${f(x + w / 2)}" y="${f(y + h * 0.13)}" font-family="${FONT_BRAND}" font-weight="700" font-size="${f(h * 0.075)}" letter-spacing="${f(h * 0.012)}" text-anchor="middle" fill="#fff">NORTHLINE</text>`;
  if (title) m += `<text x="${f(x + w / 2)}" y="${f(y + h * 0.31)}" font-family="${FONT_BRAND}" font-weight="700" font-size="${f(h * 0.068)}" text-anchor="middle" fill="${darker(band, 0.1)}">${esc(title)}</text>`;
  if (subtitle) m += `<text x="${f(x + w / 2)}" y="${f(y + h * 0.39)}" font-family="${FONT}" font-weight="600" font-size="${f(h * 0.042)}" text-anchor="middle" fill="#4a5361">${esc(subtitle)}</text>`;
  if (strength) m += `<text x="${f(x + w / 2)}" y="${f(y + h * 0.47)}" font-family="${FONT}" font-weight="700" font-size="${f(h * 0.045)}" text-anchor="middle" fill="#1f2a37">${esc(strength)}</text>`;
  if (warning) m += packWarning(x + w * 0.08, y + h * 0.53, w * 0.84, h * 0.3, nicotine);
  if (stamp) {
    // Акцизная марка Онтарио поперёк верхней грани
    const sx = x + w * 0.62, sy = y + h * 0.88;
    m += `<rect x="${f(sx)}" y="${f(sy)}" width="${f(w * 0.3)}" height="${f(h * 0.075)}" rx="3" fill="${S.lin([[0, '#a9c7e8'], [1, '#7ea6d1']], 0, 0, 1, 0)}" stroke="#5f86b3" stroke-width="1"/>`;
    m += `<text x="${f(sx + w * 0.15)}" y="${f(sy + h * 0.052)}" font-family="${FONT}" font-weight="700" font-size="${f(h * 0.034)}" text-anchor="middle" fill="#1d3a5c">DUTY PAID ON</text>`;
  }
  return m + '</g>';
}

// Под-устройство: вертикальный корпус со скруглением, мундштук, индикатор
function device(S, { x, y, w, h, body = '#3a4049', accent = '#9aa3ad', mini = false }) {
  const r = w * 0.45;
  let m = '<g>';
  const mouth = h * 0.16;
  m += `<path d="M${f(x + w * 0.2)} ${f(y + mouth)} q0 ${f(-mouth)} ${f(w * 0.3)} ${f(-mouth)} q${f(w * 0.3)} 0 ${f(w * 0.3)} ${f(mouth)}z" fill="${S.lin([[0, '#2a2f36'], [0.5, '#4a515b'], [1, '#22262c']], 0, 0, 1, 0)}"/>`;
  m += `<rect x="${f(x)}" y="${f(y + mouth * 0.9)}" width="${f(w)}" height="${f(h - mouth * 0.9)}" rx="${f(r)}" fill="${S.lin([[0, darker(body, 0.25)], [0.18, lighter(body, 0.18)], [0.42, body], [0.85, darker(body, 0.2)], [1, darker(body, 0.35)]], 0, 0, 1, 0)}"/>`;
  // Окошко пода
  m += `<rect x="${f(x + w * 0.22)}" y="${f(y + mouth * 1.25)}" width="${f(w * 0.56)}" height="${f(h * (mini ? 0.16 : 0.2))}" rx="${f(w * 0.12)}" fill="${S.lin([[0, '#c9a46a', 0.9], [1, '#8a6a3c', 0.95]])}" opacity=".85"/>`;
  m += `<rect x="${f(x + w * 0.24)}" y="${f(y + mouth * 1.3)}" width="${f(w * 0.12)}" height="${f(h * (mini ? 0.14 : 0.18))}" rx="${f(w * 0.05)}" fill="#fff" opacity=".35"/>`;
  // Индикатор и логотип
  m += `<circle cx="${f(x + w / 2)}" cy="${f(y + h * 0.62)}" r="${f(w * 0.05)}" fill="${accent}"/>`;
  m += `<text x="${f(x + w / 2)}" y="${f(y + h * 0.8)}" font-family="${FONT_BRAND}" font-weight="700" font-size="${f(w * 0.13)}" letter-spacing="2" text-anchor="middle" fill="${lighter(body, 0.55)}" opacity=".85" transform="rotate(-90 ${f(x + w / 2)} ${f(y + h * 0.8)})">NORTHLINE</text>`;
  // Блик
  m += `<rect x="${f(x + w * 0.12)}" y="${f(y + mouth * 1.2)}" width="${f(w * 0.08)}" height="${f(h * 0.62)}" rx="${f(w * 0.04)}" fill="#fff" opacity=".22"/>`;
  return m + '</g>';
}

// Под: прозрачный картридж с жидкостью цвета вкуса
function pod(S, { x, y, w, h, liquid = '#c9a46a' }) {
  let m = '<g>';
  m += `<path d="M${f(x + w * 0.25)} ${f(y + h * 0.2)} q0 ${f(-h * 0.2)} ${f(w * 0.25)} ${f(-h * 0.2)} q${f(w * 0.25)} 0 ${f(w * 0.25)} ${f(h * 0.2)}z" fill="#2c3138"/>`;
  m += `<rect x="${f(x)}" y="${f(y + h * 0.18)}" width="${f(w)}" height="${f(h * 0.82)}" rx="${f(w * 0.2)}" fill="${S.lin([[0, '#e8edf2', 0.85], [0.5, '#ffffff', 0.55], [1, '#cfd6de', 0.85]], 0, 0, 1, 0)}" stroke="#b9c2cc" stroke-width="1.5"/>`;
  m += `<rect x="${f(x + w * 0.1)}" y="${f(y + h * 0.42)}" width="${f(w * 0.8)}" height="${f(h * 0.52)}" rx="${f(w * 0.14)}" fill="${S.lin([[0, lighter(liquid, 0.25)], [1, darker(liquid, 0.15)]])}" opacity=".9"/>`;
  m += `<rect x="${f(x + w * 0.16)}" y="${f(y + h * 0.26)}" width="${f(w * 0.1)}" height="${f(h * 0.64)}" rx="${f(w * 0.05)}" fill="#fff" opacity=".6"/>`;
  return m + '</g>';
}

// Флакон 30 мл с крышкой с защитой от детей и этикеткой
function bottle(S, { x, y, w, h, label = '#1f2a37', liquid = '#c9a46a', title = '', strength = '', nicotine = true }) {
  let m = '<g>';
  const neck = h * 0.18;
  m += `<rect x="${f(x + w * 0.3)}" y="${f(y)}" width="${f(w * 0.4)}" height="${f(neck)}" rx="${f(w * 0.06)}" fill="${S.lin([[0, '#1c2026'], [0.4, '#3b424c'], [1, '#15181d']], 0, 0, 1, 0)}"/>`;
  for (let i = 0; i < 6; i += 1) m += `<rect x="${f(x + w * 0.31)}" y="${f(y + neck * (0.12 + i * 0.13))}" width="${f(w * 0.38)}" height="${f(neck * 0.04)}" fill="#000" opacity=".35"/>`;
  m += `<path d="M${f(x + w * 0.34)} ${f(y + neck)} h${f(w * 0.32)} q${f(w * 0.34)} ${f(h * 0.05)} ${f(w * 0.34)} ${f(h * 0.17)} v${f(h * 0.62)} q0 ${f(h * 0.03)} ${f(-w * 0.06)} ${f(h * 0.03)} h${f(-w * 0.88)} q${f(-w * 0.06)} 0 ${f(-w * 0.06)} ${f(-h * 0.03)} v${f(-h * 0.62)} q0 ${f(-h * 0.12)} ${f(w * 0.34)} ${f(-h * 0.17)}z" transform="translate(0 0)" fill="${S.lin([[0, darker(liquid, 0.25)], [0.3, lighter(liquid, 0.15)], [1, darker(liquid, 0.3)]], 0, 0, 1, 0)}" opacity=".95"/>`;
  const ly = y + neck + h * 0.24;
  m += `<rect x="${f(x)}" y="${f(ly)}" width="${f(w)}" height="${f(h * 0.5)}" fill="#fff"/>`;
  m += `<rect x="${f(x)}" y="${f(ly)}" width="${f(w)}" height="${f(h * 0.11)}" fill="${label}"/>`;
  m += `<text x="${f(x + w / 2)}" y="${f(ly + h * 0.078)}" font-family="${FONT_BRAND}" font-weight="700" font-size="${f(h * 0.052)}" letter-spacing="2" text-anchor="middle" fill="#fff">NORTHLINE</text>`;
  if (title) m += `<text x="${f(x + w / 2)}" y="${f(ly + h * 0.17)}" font-family="${FONT_BRAND}" font-weight="700" font-size="${f(h * 0.045)}" text-anchor="middle" fill="${label}">${esc(title)}</text>`;
  if (strength) m += `<text x="${f(x + w / 2)}" y="${f(ly + h * 0.225)}" font-family="${FONT}" font-weight="700" font-size="${f(h * 0.034)}" text-anchor="middle" fill="#333">${esc(strength)}</text>`;
  m += packWarning(x + w * 0.06, ly + h * 0.255, w * 0.88, h * 0.21, nicotine);
  m += `<rect x="${f(x + w * 0.07)}" y="${f(ly - h * 0.2)}" width="${f(w * 0.08)}" height="${f(h * 0.78)}" rx="${f(w * 0.04)}" fill="#fff" opacity=".28"/>`;
  return m + '</g>';
}

// Испаритель (койл): металлический цилиндр с сеткой
function coil(S, { x, y, w, h }) {
  let m = '<g>';
  m += `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${f(w * 0.12)}" fill="${S.lin([[0, '#7d858f'], [0.25, '#e9edf1'], [0.55, '#a7afb8'], [1, '#5f666f']], 0, 0, 1, 0)}"/>`;
  for (let i = 0; i < 5; i += 1) m += `<rect x="${f(x)}" y="${f(y + h * (0.2 + i * 0.12))}" width="${f(w)}" height="${f(h * 0.035)}" fill="#4b525b" opacity=".45"/>`;
  m += `<ellipse cx="${f(x + w / 2)}" cy="${f(y)}" rx="${f(w / 2)}" ry="${f(w * 0.14)}" fill="#c7cdd3" stroke="#6d747c" stroke-width="1.5"/>`;
  m += `<ellipse cx="${f(x + w / 2)}" cy="${f(y)}" rx="${f(w * 0.2)}" ry="${f(w * 0.06)}" fill="#3a3f45"/>`;
  return m + '</g>';
}

// Свёрнутый кабель USB-C
function cable(S, { cx, cy, r }) {
  let m = '<g fill="none" stroke-linecap="round">';
  for (let i = 0; i < 4; i += 1) {
    const rr = r - i * 9;
    m += `<ellipse cx="${f(cx + i * 3)}" cy="${f(cy + i * 2)}" rx="${f(rr)}" ry="${f(rr * 0.42)}" stroke="#2a2f36" stroke-width="13"/>`;
    m += `<ellipse cx="${f(cx + i * 3)}" cy="${f(cy + i * 2 - 2)}" rx="${f(rr)}" ry="${f(rr * 0.42)}" stroke="#5b636d" stroke-width="4" opacity=".7"/>`;
  }
  m += '</g>';
  // Разъёмы
  m += `<rect x="${f(cx + r * 0.75)}" y="${f(cy - 18)}" width="70" height="26" rx="8" fill="${S.lin([[0, '#c9cfd5'], [1, '#7f878f']])}"/>`;
  m += `<rect x="${f(cx + r * 0.75 + 66)}" y="${f(cy - 11)}" width="26" height="12" rx="4" fill="#9aa2aa"/>`;
  m += `<rect x="${f(cx - r * 1.05)}" y="${f(cy + 20)}" width="70" height="26" rx="8" fill="${S.lin([[0, '#c9cfd5'], [1, '#7f878f']])}"/>`;
  return m;
}

const flavours = {
  tobacco: { band: '#5a3b24', liquid: '#b98a4e', tone: '#e4e1dc' },
  mint: { band: '#1f6b5c', liquid: '#7cc7b2', tone: '#dfe7e6' },
  menthol: { band: '#1f4f7a', liquid: '#9cc8ea', tone: '#dde5ee' },
  mango: { band: '#a8541a', liquid: '#f0a43a', tone: '#ece3d8' },
  base: { band: '#3d4652', liquid: '#e8e6df', tone: '#e2e5e9' },
};

/* ===================== Сцены ===================== */
const SCENES = {};
// Крупность плана по сценам: k — увеличение товара, cx — центр композиции до увеличения
const framing = {
  'pods-tobacco': [1.34, 690], 'pods-mint': [1.34, 690], 'pods-menthol': [1.34, 690], 'pods-mango': [1.34, 690],
  'liquid-tobacco': [1.32, 620], 'liquid-menthol': [1.32, 620], 'liquid-base': [1.32, 620],
  'pod-kit': [1.36, 620], 'mini-kit': [1.5, 685], coils: [1.36, 600], cable: [1.3, 640],
  'cat-devices': [1.22, 622], 'cat-pods': [1.16, 588], 'cat-liquids': [1.2, 600], 'cat-parts': [1.24, 590], cover: [1.2, 628],
};

function scene(name, draw, extra = {}) {
  const [k, cx] = framing[name] ?? [1, W / 2];
  const framed = () => {
    const S = draw();
    S.zoom.k = k;
    S.zoom.cx = cx;
    return S;
  };
  SCENES[name] = { name, file: `${OUT}${name}.jpg`, draw: framed, w: extra.w ?? W, h: extra.h ?? H, format: 'jpeg' };
}

function podsPack(S, key, title, strength, x = 420, y = 230) {
  const tone = flavours[key];
  shadow(S, x + 210, 668, 260, 34);
  S.add(box(S, { x, y, w: 300, h: 430, d: 90, band: tone.band, title, subtitle: '2 PODS · 2 mL EACH', strength }));
  shadow(S, x + 400, 676, 70, 14, 0.4);
  S.add(pod(S, { x: x + 350, y: 470, w: 92, h: 196, liquid: tone.liquid }));
  shadow(S, x + 520, 682, 64, 12, 0.36);
  S.add(pod(S, { x: x + 475, y: 492, w: 84, h: 178, liquid: tone.liquid }));
}

scene('pods-tobacco', () => { const S = canvas(); studio(S, flavours.tobacco.tone); podsPack(S, 'tobacco', 'CLASSIC TOBACCO', '12 · 20 mg/mL NICOTINE'); grain(S); return S; });
scene('pods-mint', () => { const S = canvas(); studio(S, flavours.mint.tone); podsPack(S, 'mint', 'COOL MINT', '12 · 20 mg/mL NICOTINE'); grain(S); return S; });
scene('pods-menthol', () => { const S = canvas(); studio(S, flavours.menthol.tone); podsPack(S, 'menthol', 'MENTHOL', '20 mg/mL NICOTINE'); grain(S); return S; });
scene('pods-mango', () => { const S = canvas(); studio(S, flavours.mango.tone); podsPack(S, 'mango', 'MANGO', '20 mg/mL NICOTINE'); grain(S); return S; });

function liquidScene(key, title, strength, nicotine = true) {
  return () => {
    const S = canvas();
    const tone = flavours[key];
    studio(S, tone.tone);
    shadow(S, 520, 668, 240, 32);
    S.add(box(S, { x: 360, y: 200, w: 270, h: 460, d: 80, band: tone.band, title, subtitle: '30 mL · 50/50 PG/VG', strength, nicotine }));
    shadow(S, 790, 676, 110, 18, 0.4);
    S.add(bottle(S, { x: 700, y: 330, w: 180, h: 345, label: tone.band, liquid: tone.liquid, title, strength, nicotine }));
    grain(S);
    return S;
  };
}
scene('liquid-tobacco', liquidScene('tobacco', 'VIRGINIA TOBACCO', '3 · 6 · 12 mg/mL NICOTINE'));
scene('liquid-menthol', liquidScene('menthol', 'ARCTIC MENTHOL', '3 · 6 · 12 mg/mL NICOTINE'));
scene('liquid-base', liquidScene('base', 'UNFLAVOURED BASE', 'NICOTINE-FREE', false));

scene('pod-kit', () => {
  const S = canvas();
  studio(S, '#dfe4ea');
  shadow(S, 520, 672, 110, 20);
  S.add(device(S, { x: 455, y: 200, w: 130, h: 470, body: '#3a4049' }));
  shadow(S, 720, 672, 110, 20);
  S.add(device(S, { x: 655, y: 220, w: 130, h: 450, body: '#b7bec7', accent: '#5f8fbf' }));
  grain(S);
  return S;
});

scene('mini-kit', () => {
  const S = canvas();
  studio(S, '#e1e4e8');
  shadow(S, 600, 672, 120, 20);
  S.add(device(S, { x: 540, y: 330, w: 120, h: 340, body: '#4a3f5c', accent: '#c4b3e0', mini: true }));
  shadow(S, 790, 680, 60, 12, 0.36);
  S.add(pod(S, { x: 745, y: 520, w: 84, h: 160, liquid: '#d9dde2' }));
  grain(S);
  return S;
});

scene('coils', () => {
  const S = canvas();
  studio(S, '#e0e4e9');
  shadow(S, 470, 668, 200, 28);
  S.add(box(S, { x: 320, y: 300, w: 260, h: 360, d: 70, band: '#3d4652', title: 'MESH COILS 0.8 Ω', subtitle: '5 PACK', warning: false, stamp: false }));
  for (let i = 0; i < 3; i += 1) {
    shadow(S, 700 + i * 105, 680, 46, 9, 0.38);
    S.add(coil(S, { x: 668 + i * 105, y: 520 - (i % 2) * 18, w: 64, h: 150 + (i % 2) * 18 }));
  }
  grain(S);
  return S;
});

scene('cable', () => {
  const S = canvas();
  studio(S, '#e2e5ea');
  shadow(S, 600, 640, 300, 40, 0.28);
  S.add(cable(S, { cx: 600, cy: 560, r: 220 }));
  grain(S);
  return S;
});

scene('cat-devices', () => {
  const S = canvas();
  studio(S, '#dde3ea');
  [[300, '#3a4049'], [470, '#b7bec7'], [640, '#4a3f5c']].forEach(([x, body], i) => {
    shadow(S, x + 65, 672, 100, 18);
    S.add(device(S, { x, y: 220 + i * 40, w: 130, h: 450 - i * 40, body, mini: i === 2 }));
  });
  shadow(S, 900, 680, 60, 12, 0.36);
  S.add(pod(S, { x: 855, y: 500, w: 90, h: 180, liquid: '#c9a46a' }));
  grain(S);
  return S;
});

scene('cat-pods', () => {
  const S = canvas();
  studio(S, '#e1e5ea');
  const list = [['tobacco', 'CLASSIC TOBACCO'], ['mint', 'COOL MINT'], ['menthol', 'MENTHOL']];
  list.forEach(([key, title], i) => {
    const x = 170 + i * 300;
    shadow(S, x + 130, 668, 170, 26);
    S.add(box(S, { x, y: 260 + (i % 2) * 30, w: 230, h: 380 - (i % 2) * 30, d: 70, band: flavours[key].band, title, subtitle: '2 PODS · 2 mL', strength: '20 mg/mL' }));
  });
  grain(S);
  return S;
});

scene('cat-liquids', () => {
  const S = canvas();
  studio(S, '#e1e4e8');
  const list = [['tobacco', 'VIRGINIA TOBACCO', true], ['menthol', 'ARCTIC MENTHOL', true], ['base', 'UNFLAVOURED', false]];
  list.forEach(([key, title, nicotine], i) => {
    const x = 240 + i * 270;
    shadow(S, x + 90, 676, 120, 18, 0.4);
    S.add(bottle(S, { x, y: 300 - (i % 2) * 20, w: 180, h: 370 + (i % 2) * 20, label: flavours[key].band, liquid: flavours[key].liquid, title, strength: nicotine ? '12 mg/mL' : 'NICOTINE-FREE', nicotine }));
  });
  grain(S);
  return S;
});

scene('cat-parts', () => {
  const S = canvas();
  studio(S, '#e0e4e9');
  shadow(S, 760, 640, 240, 34, 0.26);
  S.add(cable(S, { cx: 760, cy: 570, r: 170 }));
  for (let i = 0; i < 4; i += 1) {
    shadow(S, 270 + i * 95, 680, 44, 9, 0.38);
    S.add(coil(S, { x: 240 + i * 95, y: 500 - (i % 2) * 22, w: 62, h: 168 + (i % 2) * 22 }));
  }
  grain(S);
  return S;
});

scene('cover', () => {
  const S = canvas();
  studio(S, '#d9e0e8');
  shadow(S, 330, 672, 100, 18);
  S.add(device(S, { x: 265, y: 230, w: 130, h: 440, body: '#3a4049' }));
  shadow(S, 600, 668, 200, 28);
  S.add(box(S, { x: 470, y: 250, w: 250, h: 410, d: 75, band: flavours.tobacco.band, title: 'CLASSIC TOBACCO', subtitle: '2 PODS · 2 mL EACH', strength: '20 mg/mL NICOTINE' }));
  shadow(S, 900, 676, 100, 16, 0.4);
  S.add(bottle(S, { x: 820, y: 340, w: 170, h: 330, label: flavours.menthol.band, liquid: flavours.menthol.liquid, title: 'ARCTIC MENTHOL', strength: '12 mg/mL' }));
  grain(S);
  return S;
});

/* ===================== API страницы для генератора ===================== */
const stage = document.getElementById('stage');
const nextFrame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
window.listScenes = () => Object.values(SCENES).map(({ name, file, w, h, format }) => ({ name, file, w, h, format }));
window.renderScene = async (name) => {
  const item = SCENES[name];
  if (!item) throw new Error(`Нет сцены ${name}`);
  idCounter = 0;
  const S = item.draw();
  stage.style.width = `${item.w}px`;
  stage.style.height = `${item.h}px`;
  stage.innerHTML = S.svg();
  await document.fonts.ready;
  await nextFrame();
  return true;
};
window.renderSheet = async (items, columns = 4) => {
  const thumbWidth = 360, gap = 14;
  stage.style.width = 'auto';
  stage.style.height = 'auto';
  stage.innerHTML = `<div class="sheet" style="grid-template-columns:repeat(${columns},${thumbWidth}px)">${items.map((item) => `<figure><img src="${item.src}" width="${thumbWidth}" height="${item.square ? thumbWidth : thumbWidth * 0.75}" alt=""><figcaption>${item.label}</figcaption></figure>`).join('')}</div>`;
  await Promise.all([...stage.querySelectorAll('img')].map((img) => img.decode().catch(() => null)));
  await nextFrame();
  const box = stage.firstElementChild.getBoundingClientRect();
  return { width: Math.ceil(box.width), height: Math.ceil(box.height) + gap };
};
if (location.hash.length > 1) window.renderScene(decodeURIComponent(location.hash.slice(1)));
