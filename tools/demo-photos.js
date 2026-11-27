'use strict';
// Демо-иллюстрации каталога «Зерно» — «предметная съёмка» в векторе.
// Всё рисуется кодом: SVG-формы, градиенты, мягкие тени, шум. Никаких загрузок из сети,
// шрифты только системные (Georgia, Segoe UI, Bahnschrift).
// Единый стиль: камера сверху под 18°, свет слева-сверху, мягкий градиентный фон в тоне раздела,
// предмет по центру, контактная и падающая тени, лёгкое зерно поверх кадра.
// Сцены снимает tools/make-demo-photos.mjs; вручную: открыть demo-photos.html#имя-сцены.

/* ===================== Настройки и утилиты ===================== */
const PHI = 18 * Math.PI / 180;            // угол камеры — общий для всех сцен
const SINP = Math.sin(PHI);
const COSP = Math.cos(PHI);
const LIGHT = norm3([-0.55, 0.72, 0.45]);  // свет слева, сверху, чуть спереди
const INK = '#2b1b11';                     // тёмно-кофейный для надписей
const CREAM = '#f3ebdc';
const FONT_SERIF = "Georgia, 'Times New Roman', serif";
const FONT_SANS = "'Segoe UI', Arial, sans-serif";
const FONT_BRAND = "Bahnschrift, 'Segoe UI', Arial, sans-serif";

function norm3(v) { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; }
const f = (n) => Math.round(n * 100) / 100;
const f4 = (n) => Math.round(n * 10000) / 10000;
let idCounter = 0;
const uid = (prefix = 'i') => `${prefix}${++idCounter}`;

// Детерминированный генератор случайных чисел: картинки одинаковые при каждом запуске
function random(seed) {
  let state = (seed >>> 0) || 1;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}
const between = (rnd, a, b) => a + (b - a) * rnd();
const pick = (rnd, list) => list[Math.floor(rnd() * list.length)];

function rgb(color) { const h = color.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); }
function hex(c) { return '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join(''); }
function mix(a, b, t) { const A = rgb(a), B = rgb(b); return hex(A.map((v, i) => v + (B[i] - v) * t)); }
const lighter = (c, t) => mix(c, '#fffaf2', t);
const darker = (c, t) => mix(c, '#160b05', t);
function stopList(list) {
  return list.map(([offset, color, opacity = 1]) => `<stop offset="${offset}" stop-color="${color}"${opacity === 1 ? '' : ` stop-opacity="${f4(opacity)}"`}/>`).join('');
}

/* ===================== Общие фильтры и узоры ===================== */
const COMMON_DEFS = `
<filter id="b1" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.1"/></filter>
<filter id="b2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4"/></filter>
<filter id="b4" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4.5"/></filter>
<filter id="b8" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter>
<filter id="b16" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="18"/></filter>
<filter id="b32" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="34"/></filter>
<filter id="silhouette" x="-80%" y="-80%" width="260%" height="260%" color-interpolation-filters="sRGB">
  <feColorMatrix type="matrix" values="0 0 0 0 0.11  0 0 0 0 0.06  0 0 0 0 0.03  0 0 0 1 0"/>
  <feGaussianBlur stdDeviation="14 34"/>
</filter>
<filter id="grain" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency="0.72" numOctaves="2" seed="9" stitchTiles="stitch"/>
  <feColorMatrix type="saturate" values="0"/>
</filter>
<filter id="texDark" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="3" seed="3" result="n"/>
  <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.07  0 0 0 0 0.04  0 0 0 0 0.02  -3 0 0 0 1.62" result="a"/>
  <feComposite in="a" in2="SourceAlpha" operator="in"/>
</filter>
<filter id="texLight" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="3" seed="6" result="n"/>
  <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 0.97  0 0 0 0 0.92  3 0 0 0 -1.38" result="a"/>
  <feComposite in="a" in2="SourceAlpha" operator="in"/>
</filter>
<filter id="texCoarse" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency="0.016" numOctaves="4" seed="8" result="n"/>
  <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.1  0 0 0 0 0.05  0 0 0 0 0.02  -2.4 0 0 0 1.3" result="a"/>
  <feComposite in="a" in2="SourceAlpha" operator="in"/>
</filter>
<filter id="texWood" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency="0.006 0.16" numOctaves="3" seed="12" result="n"/>
  <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.12  0 0 0 0 0.06  0 0 0 0 0.02  -3.4 0 0 0 1.85" result="a"/>
  <feComposite in="a" in2="SourceAlpha" operator="in"/>
</filter>
<pattern id="ribs" width="5" height="10" patternUnits="userSpaceOnUse"><rect width="1.8" height="10" fill="#000" fill-opacity=".2"/><rect x="1.8" width="1" height="10" fill="#fff" fill-opacity=".16"/></pattern>
<pattern id="knurl" width="7" height="10" patternUnits="userSpaceOnUse"><rect width="2.6" height="10" fill="#000" fill-opacity=".34"/><rect x="2.6" width="1.4" height="10" fill="#fff" fill-opacity=".42"/></pattern>
<pattern id="waffle" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><path d="M0 0H8M0 0V8" stroke="#5e3d1c" stroke-opacity=".34" stroke-width="1.5"/></pattern>
`;

/* ===================== Сцена: сборщик SVG ===================== */
class Scene {
  constructor(w = 1200, h = 900) { this.w = w; this.h = h; this.defs = []; this.layers = []; this.cache = {}; }
  def(markup) { this.defs.push(markup); }
  add(...markup) { this.layers.push(...markup); return this; }
  lin(list, x1 = 0, y1 = 0, x2 = 0, y2 = 1) {
    const id = uid('lg');
    this.def(`<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stopList(list)}</linearGradient>`);
    return `url(#${id})`;
  }
  rad(list, cx = 0.5, cy = 0.5, r = 0.5, fx = cx, fy = cy) {
    const id = uid('rg');
    this.def(`<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}" fx="${fx}" fy="${fy}">${stopList(list)}</radialGradient>`);
    return `url(#${id})`;
  }
  clip(shape) {
    const id = uid('cp');
    this.def(`<clipPath id="${id}">${shape.startsWith('<') ? shape : `<path d="${shape}"/>`}</clipPath>`);
    return `url(#${id})`;
  }
  // «Наезд камеры»: всё, что добавлено после вызова, увеличивается вокруг точки (cx, cy); фон не меняется
  zoom(cx, cy, k) {
    this.zoomFrom = this.layers.length;
    this.zoomTransform = `translate(${cx} ${cy}) scale(${k}) translate(${-cx} ${-cy})`;
  }
  closeZoom() {
    if (this.zoomFrom == null) return;
    const inner = this.layers.splice(this.zoomFrom);
    this.layers.push(`<g transform="${this.zoomTransform}">${inner.join('')}</g>`);
    this.zoomFrom = null;
  }
  svg() {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}"><defs>${COMMON_DEFS}${this.defs.join('')}</defs>${this.layers.join('')}</svg>`;
  }
}

/* ===================== Геометрия: ортографическая камера ===================== */
// Предметная система: x вправо, y вверх, z к зрителю. Возвращает смещение на экране (y вниз).
function proj(x, y, z, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const X = x * c + z * s, Z = -x * s + z * c;
  return [X, -(y * COSP - Z * SINP)];
}
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const centroid = (list) => list.reduce((acc, p) => acc.map((v, i) => v + p[i] / list.length), new Array(list[0].length).fill(0));
const BOX_FACES = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [3, 2, 6, 7], [0, 3, 7, 4], [1, 2, 6, 5]];
function boxVerts(x0, x1, y0, y1, z0, z1) {
  return [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
}
// Видимые грани выпуклого тела с освещённостью 0..1
function solid(verts, faces, yaw = 0) {
  const center = centroid(verts);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const out = [];
  for (const idx of faces) {
    const p = idx.map((i) => verts[i]);
    let n = norm3(cross3(sub3(p[1], p[0]), sub3(p[2], p[0])));
    if (dot3(n, sub3(centroid(p), center)) < 0) n = mul3(n, -1);
    const N = [n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c];
    if (N[1] * SINP + N[2] * COSP <= 0.002) continue;
    out.push({ idx, n, light: Math.max(0, dot3(N, LIGHT)), p3: p, p2: p.map((q) => proj(q[0], q[1], q[2], yaw)) });
  }
  return out;
}
function faceLight(n, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return Math.max(0, dot3([n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c], LIGHT));
}
const shadeBy = (color, k, dark = 0.45, light = 0.2) => mix(darker(color, dark), lighter(color, light), k);
// Матрица, переносящая плоский рисунок (x вправо, y вниз) на грань в пространстве
function planeMatrix(origin, u, v, yaw) {
  const O = proj(origin[0], origin[1], origin[2], yaw);
  const U = proj(origin[0] + u[0], origin[1] + u[1], origin[2] + u[2], yaw);
  const V = proj(origin[0] + v[0], origin[1] + v[1], origin[2] + v[2], yaw);
  return `matrix(${f4(U[0] - O[0])} ${f4(U[1] - O[1])} ${f4(V[0] - O[0])} ${f4(V[1] - O[1])} ${f(O[0])} ${f(O[1])})`;
}
const pts = (list) => 'M ' + list.map((p) => `${f(p[0])} ${f(p[1])}`).join(' L ') + ' Z';
const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const quadPoint = (q, u, v) => lerp2(lerp2(q[0], q[1], u), lerp2(q[3], q[2], u), v);
function bbox(list) {
  const xs = list.map((p) => p[0]), ys = list.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x: f(x - 4), y: f(y - 4), w: f(Math.max(...xs) - x + 8), h: f(Math.max(...ys) - y + 8) };
}
const bboxAttrs = (b) => `x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}"`;
// Неровный край (выпечка, бумага): рёбра дробятся и чуть сдвигаются
function roughPath(poly, amp, step, rnd) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = Math.max(1, Math.round(len / step));
    const nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
    for (let j = 0; j < n; j++) {
      const t = j / n, jitter = (rnd() - 0.5) * 2 * amp * (j === 0 ? 0.4 : 1);
      out.push([a[0] + (b[0] - a[0]) * t + nx * jitter, a[1] + (b[1] - a[1]) * t + ny * jitter]);
    }
  }
  return pts(out);
}
// Полоса на цилиндре между двумя «передними» дугами
function bandPath(r, y0, y1) {
  const ry = r * SINP;
  return `M ${f(-r)} ${f(y0)} A ${f(r)} ${f(ry)} 0 0 0 ${f(r)} ${f(y0)} L ${f(r)} ${f(y1)} A ${f(r)} ${f(ry)} 0 0 1 ${f(-r)} ${f(y1)} Z`;
}
// Боковина цилиндра от y0 (верх) до y1 (низ) с видимым верхом-эллипсом
function cylinderPath(r, y0, y1) {
  const ry = r * SINP;
  return `M ${f(-r)} ${f(y0)} L ${f(-r)} ${f(y1)} A ${f(r)} ${f(ry)} 0 0 0 ${f(r)} ${f(y1)} L ${f(r)} ${f(y0)} A ${f(r)} ${f(ry)} 0 0 0 ${f(-r)} ${f(y0)} Z`;
}
// Объём цилиндра: свет слева, тень справа (накладывается поверх цвета)
const CYL = [[0, '#000', 0.36], [0.06, '#000', 0.12], [0.18, '#fff', 0.24], [0.3, '#fff', 0.06], [0.52, '#000', 0], [0.76, '#000', 0.14], [0.92, '#000', 0.36], [1, '#000', 0.5]];
const CYL_SOFT = [[0, '#000', 0.22], [0.08, '#000', 0.05], [0.2, '#fff', 0.3], [0.32, '#fff', 0.08], [0.55, '#000', 0], [0.8, '#000', 0.1], [0.94, '#000', 0.24], [1, '#000', 0.32]];
function metalStops(base) {
  return [[0, darker(base, 0.55)], [0.08, darker(base, 0.2)], [0.18, lighter(base, 0.6)], [0.26, lighter(base, 0.25)], [0.4, base], [0.55, lighter(base, 0.15)], [0.72, darker(base, 0.3)], [0.88, darker(base, 0.55)], [0.95, darker(base, 0.25)], [1, darker(base, 0.5)]];
}

/* ===================== Фон, тени, финиш ===================== */
// Бесшовный фон и стол: верхний край стола размыт, резкой линии горизонта нет
function backdrop(S, o) {
  const { w, h } = S, hz = o.horizon ?? 610;
  S.add(`<rect width="${w}" height="${h}" fill="${S.lin([[0, o.wall[0]], [1, o.wall[1]]])}"/>`);
  if (o.extraWall) S.add(o.extraWall);
  S.add(`<rect width="${w}" height="${h}" fill="${S.lin([[0, '#fff', o.sideLight ?? 0.14], [0.6, '#fff', 0]], 0, 0, 1, 0.5)}"/>`);
  if (o.table) {
    // чёткий край деревянного стола: фон за ним в дымке, как при малой глубине резкости
    S.add(`<rect x="-60" y="${hz}" width="${w + 120}" height="${h - hz + 80}" fill="${S.lin([[0, o.floor[0]], [1, o.floor[1]]])}"/>`);
    S.add(`<rect x="-60" y="${hz}" width="${w + 120}" height="${h - hz + 80}" filter="url(#texWood)" opacity=".13"/>`);
    S.add(`<rect x="-60" y="${hz}" width="${w + 120}" height="2" fill="#fff" opacity=".55"/>`);
    S.add(`<rect x="-60" y="${hz - 1}" width="${w + 120}" height="1" fill="#000" opacity=".12"/>`);
  } else {
    S.add(`<rect x="-60" y="${hz}" width="${w + 120}" height="${h - hz + 80}" fill="${S.lin([[0, o.floor[0]], [1, o.floor[1]]])}" filter="url(#b8)"/>`);
  }
  const gx = o.glowX ?? w / 2, gy = o.glowY ?? hz - 170, gr = o.glowR ?? 520, gc = o.glow ?? '#fffaf0', ga = o.glowA ?? 0.5;
  S.add(`<ellipse cx="${gx}" cy="${gy}" rx="${gr}" ry="${f(gr * 0.78)}" fill="${S.rad([[0, gc, ga], [0.5, gc, ga * 0.35], [1, gc, 0]])}"/>`);
  S.add(`<ellipse cx="${gx}" cy="${hz + 175}" rx="${f(w * 0.46)}" ry="130" fill="${S.rad([[0, o.floorGlowColor ?? '#fff', o.floorGlow ?? 0.16], [1, o.floorGlowColor ?? '#fff', 0]])}"/>`);
}
function finish(S, o = {}) {
  const { w, h } = S;
  S.closeZoom();
  S.add(`<rect width="${w}" height="${h}" fill="${S.rad([[0, '#000', 0], [0.58, '#000', 0], [1, o.vignetteColor ?? '#1b0e06', o.vignette ?? 0.36]], 0.5, 0.47, 0.78)}"/>`);
  S.add(`<rect width="${w}" height="${h}" filter="url(#grain)" opacity="${o.grain ?? 0.2}" style="mix-blend-mode:overlay"/>`);
}
// Контактная тень на столе: широкая мягкая + плотная у основания
function floorShadow(x, y, rx, o = {}) {
  const ry = o.ry ?? rx * 0.14, op = o.opacity ?? 0.5, c = o.color ?? '#2a160b';
  return `<ellipse cx="${f(x + rx * 0.14)}" cy="${f(y - ry * 0.15)}" rx="${f(rx * 1.32)}" ry="${f(ry * 2)}" fill="${c}" opacity="${f(op * 0.4)}" filter="url(#b16)"/>`
    + `<ellipse cx="${f(x + rx * 0.04)}" cy="${f(y)}" rx="${f(rx * 1.0)}" ry="${f(ry * 0.72)}" fill="${c}" opacity="${f(op * 0.8)}" filter="url(#b4)"/>`;
}
// Предмет в локальных координатах (0,0 — середина основания) + падающая тень назад-вправо
function placed(S, inner, x, y, s = 1, shadow = {}) {
  const id = uid('obj');
  S.def(`<g id="${id}">${inner}</g>`);
  let m = '';
  if (shadow !== false) {
    m += `<use href="#${id}" transform="translate(${f(x)} ${f(y)}) scale(${s}) skewX(${shadow.skew ?? -50}) scale(1 ${shadow.sy ?? 0.3})" filter="url(#silhouette)" opacity="${f((shadow.opacity ?? 0.3) * 0.8)}"/>`;
  }
  m += `<use href="#${id}" transform="translate(${f(x)} ${f(y)}) scale(${s})"/>`;
  return m;
}

/* ===================== Текст и знак ===================== */
function text(s, x, y, o = {}) {
  const ls = o.ls ?? 0, anchor = o.anchor ?? 'middle';
  const shift = anchor === 'middle' ? ls / 2 : anchor === 'end' ? ls : 0;
  const attrs = [
    `x="${f(x + shift)}"`, `y="${f(y)}"`, `text-anchor="${anchor}"`,
    `font-family="${o.font ?? FONT_SERIF}"`, `font-size="${o.size ?? 20}"`,
    o.weight ? `font-weight="${o.weight}"` : '', o.italic ? 'font-style="italic"' : '',
    ls ? `letter-spacing="${ls}"` : '', `fill="${o.fill ?? INK}"`,
    o.opacity != null ? `fill-opacity="${o.opacity}"` : '', o.attrs ?? '',
  ].filter(Boolean).join(' ');
  return `<text ${attrs}>${s}</text>`;
}
// Надпись, огибающая цилиндр (банка, кружка): по передней дуге эллипса
function arcText(S, s, r, y, o = {}) {
  const id = uid('tp');
  S.def(`<path id="${id}" d="M ${f(-r)} ${f(y)} A ${f(r)} ${f(r * SINP)} 0 0 0 ${f(r)} ${f(y)}"/>`);
  const ls = o.ls ?? 0;
  const attrs = [
    'text-anchor="middle"', `font-family="${o.font ?? FONT_SERIF}"`, `font-size="${o.size ?? 20}"`,
    o.weight ? `font-weight="${o.weight}"` : '', o.italic ? 'font-style="italic"' : '',
    ls ? `letter-spacing="${ls}"` : '', `fill="${o.fill ?? INK}"`, o.opacity != null ? `fill-opacity="${o.opacity}"` : '',
  ].filter(Boolean).join(' ');
  return `<text ${attrs}><textPath href="#${id}" startOffset="50%"${ls ? ` dx="${ls / 2}"` : ''}>${s}</textPath></text>`;
}
// Знак «Зерно»: кофейное зерно, из которого прорастает листок. Центр знака — (0,0), высота ≈ 2.
function mark(x, y, size, colors) {
  const { bean, leaf, cut } = colors;
  const k = size / 190;
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${f4(k)})"><g transform="translate(-10 22) rotate(22)">
    <ellipse rx="50" ry="68" fill="${bean}"/>
    <path d="M 3 61 C -25 31, 21 2, -1 -30 C -6 -41, -5 -52, 0 -61 C 3 -51, 6 -41, 7 -31 C 32 1, -14 31, 3 61 Z" fill="${cut}"/>
    <path d="M 0 -66 C 2 -76, 6 -84, 12 -90" fill="none" stroke="${leaf}" stroke-width="7" stroke-linecap="round"/>
    <path d="M 12 -90 C 1 -106, 8 -130, 32 -141 C 41 -119, 36 -99, 12 -90 Z" fill="${leaf}"/>
    <path d="M 14 -93 C 19 -108, 24 -122, 30 -136" fill="none" stroke="${cut}" stroke-width="2.6" stroke-linecap="round" opacity=".8"/>
  </g></g>`;
}

/* ===================== Кофейные зёрна ===================== */
const BEAN_TONES = [['#a06a45', '#6b3c22', '#2f190c'], ['#8c5535', '#5a311b', '#26130a'], ['#ab7650', '#77462b', '#38200f'], ['#6e4129', '#3e2416', '#1a0d06']];
function beanDefs(S) {
  if (!S.cache.beans) {
    S.cache.beans = {
      tones: BEAN_TONES.map(([a, b, c]) => S.rad([[0, a], [0.5, b], [1, c]], 0.36, 0.3, 0.78)),
      hi: S.rad([[0, '#fff', 0.55], [1, '#fff', 0]]),
    };
  }
  return S.cache.beans;
}
// Зерно лежит на столе: вид чуть сверху, поэтому по вертикали сжато
function bean(S, x, y, rot, s = 1, tone = 0, flat = 0.78, shadow = true) {
  const ids = beanDefs(S);
  const t = `translate(${f(x)} ${f(y)}) scale(1 ${flat}) rotate(${f(rot)}) scale(${f(s)})`;
  let m = '';
  if (shadow) m += `<g transform="translate(${f(x + 3 * s)} ${f(y + 4 * s)}) scale(1 ${flat}) rotate(${f(rot)}) scale(${f(s)})"><ellipse rx="13.5" ry="18" fill="#1a0d06" opacity=".42" filter="url(#b2)"/></g>`;
  m += `<g transform="${t}"><ellipse rx="13" ry="18" fill="${ids.tones[tone]}"/>`
    + '<path d="M0.8 -16.2 C -5.8 -9, 5.2 -3.2, 0 2.6 C -4.6 8, 3.6 12.4, -0.4 16.4" fill="none" stroke="#1d0f07" stroke-width="2.7" stroke-linecap="round"/>'
    + '<path d="M2.6 -14.6 C -3.4 -8, 6.8 -2.8, 2 3 C -2.4 8.2, 5.2 12.4, 1.8 15.6" fill="none" stroke="#e0a978" stroke-opacity=".22" stroke-width="1.1"/>'
    + `<ellipse cx="-5.5" cy="-6.5" rx="4.2" ry="7.5" fill="${ids.hi}"/></g>`;
  return m;
}
// Россыпь по списку точек [x, y] со случайным поворотом
function beanScatter(S, rnd, points, s = 0.85, tones = [0, 1, 2]) {
  return points.map(([x, y]) => bean(S, x, y, between(rnd, 0, 360), s * between(rnd, 0.92, 1.08), pick(rnd, tones))).join('');
}
// Горка зёрен: чем ближе к центру, тем выше
function beanPile(S, rnd, cx, cy, rx, ry, height, n, s = 0.85, tones = [0, 1, 2]) {
  const list = [];
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd());
    const px = cx + Math.cos(a) * d * rx, pz = Math.sin(a) * d * ry;
    const k = Math.max(0, 1 - d * d);
    list.push({ x: px, y: cy + pz - height * k * between(rnd, 0.8, 1), depth: pz - height * k * 0.15, r: rnd() * 360, s: s * between(rnd, 0.9, 1.1), t: pick(rnd, tones) });
  }
  list.sort((a, b) => a.depth - b.depth);
  return `<ellipse cx="${cx + rx * 0.06}" cy="${cy + ry * 0.2}" rx="${rx * 1.06}" ry="${ry * 1.1}" fill="#1f0f06" opacity=".45" filter="url(#b8)"/>`
    + list.map((b) => bean(S, b.x, b.y, b.r, b.s, b.t, 0.8, false)).join('');
}

/* ===================== Пакет кофе (дой-пак с клапаном) ===================== */
const MOTIFS = {
  // Эфиопия: долька цитруса и цветок жасмина
  citrus(S, cx, cy, r) {
    const clip = S.clip(`<circle cx="${cx}" cy="${cy}" r="${r}"/>`);
    let m = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${S.rad([[0, '#fae27a'], [1, '#e2a825']], 0.42, 0.38, 0.7)}"/>`;
    m += `<g clip-path="${clip}" opacity=".6">`;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      m += `<line x1="${cx}" y1="${cy}" x2="${f(cx + Math.cos(a) * r)}" y2="${f(cy + Math.sin(a) * r)}" stroke="#fff4c4" stroke-width="1.6"/>`;
    }
    m += `</g><circle cx="${cx}" cy="${cy}" r="${f(r * 0.86)}" fill="none" stroke="#fff4c4" stroke-width="1.6" opacity=".7"/>`;
    for (let i = 0; i < 5; i++) m += `<ellipse cx="${cx}" cy="${f(cy - r * 0.34)}" rx="${f(r * 0.16)}" ry="${f(r * 0.34)}" fill="#fffaf0" transform="rotate(${i * 72 + 10} ${cx} ${cy})"/>`;
    m += `<circle cx="${cx}" cy="${cy}" r="${f(r * 0.11)}" fill="#c98a12"/>`;
    return m;
  },
  // Колумбия: Анды и солнце
  andes(S, cx, cy, r) {
    const clip = S.clip(`<circle cx="${cx}" cy="${cy}" r="${r}"/>`);
    let m = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${S.rad([[0, '#e8bc88'], [1, '#b47442']], 0.45, 0.3, 0.75)}"/><g clip-path="${clip}">`;
    m += `<circle cx="${f(cx + r * 0.34)}" cy="${f(cy - r * 0.32)}" r="${f(r * 0.17)}" fill="#fbeed6"/>`;
    m += `<path d="M ${cx - r} ${f(cy + r * 0.32)} L ${f(cx - r * 0.45)} ${f(cy - r * 0.3)} L ${f(cx - r * 0.12)} ${f(cy + r * 0.04)} L ${f(cx + r * 0.25)} ${f(cy - r * 0.14)} L ${cx + r} ${f(cy + r * 0.3)} V ${cy + r} H ${cx - r} Z" fill="#c4834f"/>`;
    m += `<path d="M ${cx - r} ${f(cy + r * 0.58)} L ${f(cx - r * 0.18)} ${f(cy - r * 0.06)} L ${f(cx + r * 0.14)} ${f(cy + r * 0.24)} L ${f(cx + r * 0.52)} ${f(cy + r * 0.0)} L ${cx + r} ${f(cy + r * 0.5)} V ${cy + r} H ${cx - r} Z" fill="#6b3c22"/>`;
    m += `<path d="M ${f(cx - r * 0.18)} ${f(cy - r * 0.06)} L ${f(cx - r * 0.3)} ${f(cy + r * 0.06)} L ${f(cx - r * 0.2)} ${f(cy + r * 0.03)} L ${f(cx - r * 0.1)} ${f(cy + r * 0.1)} L ${f(cx - r * 0.04)} ${f(cy + r * 0.07)} Z" fill="#f3e2c8"/>`;
    return m + '</g>';
  },
  // Бразилия: холмы плантаций и солнце
  hills(S, cx, cy, r) {
    const clip = S.clip(`<circle cx="${cx}" cy="${cy}" r="${r}"/>`);
    let m = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${S.lin([[0, '#f7eab0'], [1, '#e9d27a']])}"/><g clip-path="${clip}">`;
    m += `<circle cx="${cx}" cy="${f(cy - r * 0.08)}" r="${f(r * 0.36)}" fill="#efc23a"/>`;
    m += `<path d="M ${cx - r} ${f(cy + r * 0.22)} Q ${f(cx - r * 0.35)} ${f(cy - r * 0.12)} ${f(cx + r * 0.15)} ${f(cy + r * 0.2)} T ${cx + r} ${f(cy + r * 0.08)} V ${cy + r} H ${cx - r} Z" fill="#a3bb5c"/>`;
    m += `<path d="M ${cx - r} ${f(cy + r * 0.56)} Q ${f(cx - r * 0.1)} ${f(cy + r * 0.12)} ${f(cx + r * 0.5)} ${f(cy + r * 0.4)} T ${cx + r * 1.4} ${f(cy + r * 0.3)} V ${cy + r} H ${cx - r} Z" fill="#5f8034"/>`;
    for (let i = 0; i < 4; i++) m += `<path d="M ${cx - r} ${f(cy + r * (0.68 + i * 0.1))} Q ${f(cx - r * 0.05)} ${f(cy + r * (0.28 + i * 0.1))} ${f(cx + r * 0.6)} ${f(cy + r * (0.52 + i * 0.1))}" fill="none" stroke="#86a64a" stroke-width="1.4"/>`;
    return m + '</g>';
  },
  // «Утро»: восходящее солнце
  sunrise(S, cx, cy, r) {
    const clip = S.clip(`<circle cx="${cx}" cy="${cy}" r="${r}"/>`);
    const hy = cy + r * 0.28, R = r * 0.42;
    let m = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${S.lin([[0, '#fbd58c'], [0.55, '#f2903e'], [1, '#d4542a']])}"/><g clip-path="${clip}">`;
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + (i + 0.5) * (Math.PI / 7);
      m += `<line x1="${f(cx + Math.cos(a) * R * 1.3)}" y1="${f(hy + Math.sin(a) * R * 1.3)}" x2="${f(cx + Math.cos(a) * R * 1.75)}" y2="${f(hy + Math.sin(a) * R * 1.75)}" stroke="#fff3dc" stroke-width="3.2" stroke-linecap="round"/>`;
    }
    m += `<path d="M ${f(cx - R)} ${f(hy)} A ${f(R)} ${f(R)} 0 0 1 ${f(cx + R)} ${f(hy)} Z" fill="#fff3dc"/>`;
    m += `<rect x="${cx - r}" y="${f(hy)}" width="${2 * r}" height="${r}" fill="#2d2420"/>`;
    m += `<line x1="${f(cx - r * 0.6)}" y1="${f(hy + 9)}" x2="${f(cx + r * 0.6)}" y2="${f(hy + 9)}" stroke="#f2903e" stroke-width="1.6" opacity=".7"/>`;
    return m + '</g>';
  },
};
const BAGS = {
  ethiopia: { title: 'Эфиопия', sub: 'Иргачефф', notes: 'ЖАСМИН · ЦИТРУС', motif: 'citrus', accentDark: '#9a6c12' },
  colombia: { title: 'Колумбия', sub: 'Супремо', notes: 'ШОКОЛАД · ОРЕХ · КАРАМЕЛЬ', motif: 'andes', accentDark: '#8a4d26', notesSize: 10.5, notesLs: 1.6 },
  brazil: { title: 'Бразилия', sub: 'Сантос', notes: 'МОЛОЧНЫЙ ШОКОЛАД · АРАХИС', motif: 'hills', accentDark: '#55722a', notesSize: 10, notesLs: 1.4 },
  espresso: { title: 'Утро', sub: 'эспрессо-смесь', notes: 'ТЁМНАЯ ОБЖАРКА', motif: 'sunrise', accentDark: '#c0502a', dark: true, titleSize: 46 },
};
function bagLabel(S, o) {
  const accent = o.accentDark ?? '#8a5a2b';
  let m = `<rect x="-140" y="-440" width="280" height="330" rx="2" fill="${o.labelBg ?? CREAM}"/>`;
  m += '<rect x="-140" y="-440" width="280" height="330" filter="url(#texDark)" opacity=".1"/>';
  m += `<rect x="-130" y="-430" width="260" height="310" fill="none" stroke="${INK}" stroke-opacity=".3" stroke-width="1"/>`;
  m += text('ЗЕРНО', 0, -396, { font: FONT_BRAND, size: 22, weight: 600, ls: 8 });
  m += MOTIFS[o.motif](S, 0, -316, 50);
  m += text(o.title, 0, -212, { size: o.titleSize ?? 40 });
  m += text(o.sub, 0, -180, { size: 22, italic: true, opacity: 0.78 });
  m += `<line x1="-16" y1="-163" x2="16" y2="-163" stroke="${accent}" stroke-width="2"/>`;
  m += text(o.notes, 0, -137, { font: FONT_SANS, size: o.notesSize ?? 11.5, weight: 600, ls: o.notesLs ?? 2.2, fill: accent });
  return m;
}
function valve(S, x, y, base, dark) {
  let m = `<g transform="translate(${x} ${y})"><circle r="18" fill="${base}"/>`;
  m += `<circle r="18" fill="${S.rad([[0, '#fff', dark ? 0.2 : 0.42], [0.6, '#fff', 0], [1, '#000', 0.28]], 0.35, 0.3, 0.75)}"/>`;
  m += '<circle r="17.4" fill="none" stroke="#000" stroke-opacity=".26" stroke-width="1.2"/><circle r="8" fill="#000" fill-opacity=".2"/>';
  m += `<circle r="7.4" fill="none" stroke="#fff" stroke-opacity="${dark ? 0.12 : 0.3}" stroke-width="1" transform="translate(0.6 0.8)"/>`;
  m += [[-3, -3], [3, -3], [-3, 3], [3, 3]].map(([a, b]) => `<circle cx="${a}" cy="${b}" r="1.4" fill="#000" fill-opacity=".5"/>`).join('');
  return m + '</g>';
}
// Пакет: (0,0) — середина низа, высота 540
function pouch(S, o) {
  const top = -540, dark = !!o.dark;
  const base = o.bagColor ?? (dark ? '#2f2825' : '#c99d6b');
  let d = `M -184 ${top + 7}`;
  for (let x = -184; x < 183.9; x += 11.5) d += ` L ${f(x + 5.75)} ${top} L ${f(Math.min(x + 11.5, 184))} ${top + 7}`;
  d += ` C 191 -400, 200 -210, 201 -52 Q 202 -8, 170 -2 Q 0 10, -170 -2 Q -202 -8, -201 -52 C -200 -210, -191 -400, -184 ${top + 7} Z`;
  const clip = S.clip(d);
  const area = `x="-215" y="${top - 5}" width="430" height="560"`;
  let m = `<path d="${d}" fill="${base}"/><g clip-path="${clip}">`;
  m += `<rect ${area} filter="url(#texCoarse)" opacity="${dark ? 0.3 : 0.17}"/>`;
  m += `<rect ${area} filter="url(#texDark)" opacity="${dark ? 0.4 : 0.24}"/>`;
  m += `<rect ${area} filter="url(#texLight)" opacity="${dark ? 0.1 : 0.22}"/>`;
  // термошов сверху с рифлением
  m += `<rect x="-215" y="${top - 2}" width="430" height="48" fill="url(#ribs)"/>`;
  m += `<rect x="-215" y="${top + 46}" width="430" height="1.6" fill="#000" opacity=".22"/>`;
  m += `<rect x="-215" y="${top + 47.6}" width="430" height="1.4" fill="#fff" opacity="${dark ? 0.08 : 0.25}"/>`;
  // надрыв для вскрытия
  m += `<path d="M -186 ${top + 58} L -174 ${top + 63} L -186 ${top + 68}" fill="none" stroke="#000" stroke-opacity=".3" stroke-width="1.4"/>`;
  // боковые швы и складка дна
  m += `<path d="M -177 ${top + 50} C -184 -380, -191 -210, -192 -64" fill="none" stroke="#000" stroke-opacity=".16" stroke-width="2"/>`;
  m += `<path d="M 177 ${top + 50} C 184 -380, 191 -210, 192 -64" fill="none" stroke="#000" stroke-opacity=".16" stroke-width="2"/>`;
  m += '<path d="M -199 -66 C -120 -40, 120 -40, 199 -66" fill="none" stroke="#000" stroke-opacity=".2" stroke-width="2.2"/>';
  m += `<path d="M -199 -63 C -120 -37, 120 -37, 199 -63" fill="none" stroke="#fff" stroke-opacity="${dark ? 0.06 : 0.16}" stroke-width="1.4"/>`;
  // мягкие заломы: здесь кончается кофе и начинается плоский верх
  m += `<path d="M -190 -452 C -100 -470, 30 -446, 200 -462" fill="none" stroke="#fff" stroke-opacity="${dark ? 0.08 : 0.2}" stroke-width="16" filter="url(#b8)"/>`;
  m += '<path d="M -190 -436 C -90 -452, 40 -430, 200 -446" fill="none" stroke="#000" stroke-opacity=".16" stroke-width="10" filter="url(#b8)"/>';
  m += `<path d="M -120 -420 C -128 -300, -118 -200, -136 -80" fill="none" stroke="#fff" stroke-opacity="${dark ? 0.05 : 0.12}" stroke-width="22" filter="url(#b16)"/>`;
  m += '<path d="M 142 -430 C 150 -300, 136 -190, 156 -80" fill="none" stroke="#000" stroke-opacity=".12" stroke-width="20" filter="url(#b16)"/>';
  m += '</g>';
  m += bagLabel(S, o);
  m += valve(S, 0, -476, base, dark);
  m += text('250 г · обжарено в Бишкеке', 0, -72, { font: FONT_BRAND, size: 15, ls: 1.4, fill: dark ? '#eadcc4' : INK, opacity: 0.75 });
  // общий объём пакета
  m += `<path d="${d}" fill="${S.lin([[0, '#000', 0.34], [0.05, '#000', 0.1], [0.14, '#fff', dark ? 0.12 : 0.2], [0.3, '#fff', dark ? 0.03 : 0.06], [0.55, '#000', 0], [0.8, '#000', 0.1], [0.93, '#000', 0.28], [1, '#000', 0.45]], 0, 0, 1, 0)}"/>`;
  m += `<path d="${d}" fill="${S.lin([[0, '#fff', dark ? 0.06 : 0.12], [0.16, '#fff', 0], [0.86, '#000', 0], [0.95, '#000', 0.14], [1, '#000', 0.34]])}"/>`;
  if (o.rim) m += `<g clip-path="${clip}"><path d="${d}" fill="none" stroke="${o.rim}" stroke-width="7" opacity="${o.rimOpacity ?? 0.5}" filter="url(#b4)"/></g>`;
  return m;
}

/* ===================== Жестяная банка чая ===================== */
// (0,0) — середина дна. o: r, h, color, lid, rim, label { span:[y0,y1], bg, lines:[...] }
function tin(S, o) {
  const r = o.r ?? 118, h = o.h ?? 290, lr = r + 5, lry = lr * SINP;
  const lidTop = -h - 24, lidBot = -h + 34, rim = o.rim ?? '#c9a35a', lid = o.lid ?? o.color;
  const body = `M ${-r} ${lidBot} L ${-r} 0 A ${f(r)} ${f(r * SINP)} 0 0 0 ${r} 0 L ${r} ${lidBot} Z`;
  const metal = S.lin(metalStops(rim), 0, 0, 1, 0);
  const cyl = S.lin(CYL, 0, 0, 1, 0);
  const clip = S.clip(body);
  let m = `<path d="${body}" fill="${o.color}"/>`;
  m += `<g clip-path="${clip}"><rect x="${-r}" y="${lidBot - 4}" width="${2 * r}" height="${h}" filter="url(#texDark)" opacity=".12"/></g>`;
  m += `<path d="${bandPath(r, -14, 0)}" fill="${metal}"/>`;
  if (o.label) {
    const [y0, y1] = o.label.span;
    m += `<path d="${bandPath(r, y0, y1)}" fill="${o.label.bg}"/>`;
    m += `<path d="${bandPath(r, y0 + 8, y0 + 9.2)}" fill="${o.label.ink ?? INK}" opacity=".35"/>`;
    m += `<path d="${bandPath(r, y1 - 9.2, y1 - 8)}" fill="${o.label.ink ?? INK}" opacity=".35"/>`;
    for (const line of o.label.lines) m += arcText(S, line.s, r, line.y, line);
    if (o.label.mark) m += o.label.mark;
  }
  m += `<path d="${body}" fill="${cyl}"/>`;
  m += `<g clip-path="${clip}"><rect x="${f(-r * 0.62)}" y="${lidBot}" width="${f(r * 0.12)}" height="${h}" fill="#fff" opacity=".28" filter="url(#b4)"/></g>`;
  // крышка
  const lidSide = `M ${-lr} ${lidTop} L ${-lr} ${lidBot} A ${f(lr)} ${f(lry)} 0 0 0 ${lr} ${lidBot} L ${lr} ${lidTop} Z`;
  m += `<path d="${lidSide}" fill="${lid}"/>`;
  m += `<path d="${bandPath(lr, lidBot - 7, lidBot)}" fill="${metal}"/>`;
  m += `<path d="${lidSide}" fill="${cyl}"/>`;
  m += `<ellipse cx="0" cy="${lidTop}" rx="${lr}" ry="${f(lry)}" fill="${lighter(lid, 0.1)}"/>`;
  m += `<ellipse cx="0" cy="${lidTop}" rx="${lr}" ry="${f(lry)}" fill="${S.lin([[0, '#fff', 0.3], [0.5, '#fff', 0.05], [1, '#000', 0.18]], 0, 0, 1, 1)}"/>`;
  m += `<ellipse cx="0" cy="${lidTop + 2}" rx="${f(lr * 0.84)}" ry="${f(lry * 0.84)}" fill="none" stroke="#000" stroke-opacity=".2" stroke-width="2"/>`;
  m += `<ellipse cx="0" cy="${lidTop + 4}" rx="${f(lr * 0.84)}" ry="${f(lry * 0.84)}" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="1.2"/>`;
  m += `<ellipse cx="0" cy="${lidTop}" rx="${lr - 1}" ry="${f(lry - 0.6)}" fill="none" stroke="${lighter(rim, 0.4)}" stroke-opacity=".7" stroke-width="2"/>`;
  return m;
}

/* ===================== Посуда: чашка, кружка ===================== */
// Чашка (на блюдце или без). (0,0) — низ. o: rt, rb, h, color, liquid, saucer (радиус), decor(S)
function cup(S, o) {
  const { rt, rb, h } = o, glaze = o.color ?? '#f6f1ea';
  const lift = o.saucer ? 12 : 0, by = -lift, ty = by - h, ryT = rt * SINP, ryB = rb * SINP;
  let m = '';
  if (o.saucer) {
    const R = o.saucer, Ry = R * SINP;
    m += `<ellipse cx="0" cy="-3" rx="${R}" ry="${f(Ry)}" fill="${darker(glaze, 0.3)}"/>`;
    m += `<ellipse cx="0" cy="-9" rx="${R}" ry="${f(Ry)}" fill="${S.lin([[0, lighter(glaze, 0.4)], [1, darker(glaze, 0.1)]], 0, 0, 1, 1)}"/>`;
    m += `<ellipse cx="0" cy="-9" rx="${f(R * 0.62)}" ry="${f(Ry * 0.62)}" fill="${S.lin([[0, darker(glaze, 0.12)], [1, lighter(glaze, 0.2)]])}"/>`;
    m += `<ellipse cx="0" cy="-9" rx="${R - 1.5}" ry="${f(Ry - 1)}" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="1.5"/>`;
    m += `<ellipse cx="${f(rb * 0.3)}" cy="${f(by - 1)}" rx="${f(rb * 1.3)}" ry="${f(ryB * 1.15)}" fill="#2a170c" opacity=".38" filter="url(#b4)"/>`;
  }
  // ручка (рисуем до корпуса, концы прячутся за ним)
  const hx = rt - 5, hy = ty + h * 0.2, hb = by - h * 0.3;
  const handle = `M ${f(hx)} ${f(hy)} C ${f(hx + h * 0.62)} ${f(hy - h * 0.14)}, ${f(hx + h * 0.66)} ${f(hb + h * 0.06)}, ${f((rt + rb) / 2 + 2)} ${f(hb)}`;
  m += `<path d="${handle}" fill="none" stroke="${darker(glaze, 0.25)}" stroke-width="${f(h * 0.15)}" stroke-linecap="round"/>`;
  m += `<path d="${handle}" fill="none" stroke="${glaze}" stroke-width="${f(h * 0.1)}" stroke-linecap="round" transform="translate(-1.5 -2)"/>`;
  const body = `M ${-rt} ${f(ty)} C ${-rt} ${f(ty + h * 0.62)}, ${f(-rb - (rt - rb) * 0.35)} ${f(by - 2)}, ${-rb} ${f(by)} A ${rb} ${f(ryB)} 0 0 0 ${rb} ${f(by)} C ${f(rb + (rt - rb) * 0.35)} ${f(by - 2)}, ${rt} ${f(ty + h * 0.62)}, ${rt} ${f(ty)} A ${rt} ${f(ryT)} 0 0 0 ${-rt} ${f(ty)} Z`;
  m += `<path d="${body}" fill="${glaze}"/>`;
  if (o.decor) m += o.decor(S, { rt, rb, h, ty, by });
  m += `<path d="${body}" fill="${S.lin(CYL_SOFT, 0, 0, 1, 0)}"/>`;
  // внутренняя стенка и напиток
  m += `<ellipse cx="0" cy="${f(ty)}" rx="${rt}" ry="${f(ryT)}" fill="${S.lin([[0, lighter(glaze, 0.2)], [1, darker(glaze, 0.22)]])}"/>`;
  if (o.liquid) {
    const open = S.clip(`<ellipse cx="0" cy="${f(ty)}" rx="${rt - 3}" ry="${f(ryT - 1)}"/>`);
    const lr = rt * 0.92, ly = ty + ryT * 0.3;
    m += `<g clip-path="${open}"><ellipse cx="0" cy="${f(ly)}" rx="${f(lr)}" ry="${f(lr * SINP)}" fill="${o.liquid}"/>`;
    if (o.crema) m += `<ellipse cx="0" cy="${f(ly)}" rx="${f(lr)}" ry="${f(lr * SINP)}" fill="none" stroke="#d9a066" stroke-width="5" opacity=".55" filter="url(#b2)"/>`;
    m += `<ellipse cx="${f(-lr * 0.35)}" cy="${f(ly - lr * SINP * 0.35)}" rx="${f(lr * 0.28)}" ry="${f(lr * SINP * 0.22)}" fill="#fff" opacity=".22" filter="url(#b2)"/></g>`;
  }
  m += `<ellipse cx="0" cy="${f(ty)}" rx="${rt - 1}" ry="${f(ryT - 0.6)}" fill="none" stroke="${lighter(glaze, 0.6)}" stroke-width="2.4"/>`;
  return m;
}
// Пар над горячим напитком
function steam(S, x, y, hgt, rnd) {
  let m = '';
  for (let i = 0; i < 3; i++) {
    const x0 = x + (i - 1) * 22 + between(rnd, -6, 6), w = between(rnd, 14, 22);
    const d = `M ${f(x0)} ${y} C ${f(x0 - w)} ${f(y - hgt * 0.3)}, ${f(x0 + w)} ${f(y - hgt * 0.55)}, ${f(x0 - w * 0.4)} ${f(y - hgt * 0.8)} S ${f(x0 + w * 0.6)} ${f(y - hgt)}, ${f(x0)} ${f(y - hgt * 1.1)}`;
    m += `<path d="${d}" fill="none" stroke="${S.lin([[0, '#fff', 0], [0.5, '#fff', 0.5], [1, '#fff', 0.1]], 0, 0, 0, 1)}" stroke-width="8" stroke-linecap="round" filter="url(#b4)" opacity=".75"/>`;
  }
  return m;
}
// Кружка из керамики с крапчатой глазурью и необливным низом
function mug(S, rnd, o = {}) {
  const r = o.r ?? 108, h = o.h ?? 224, ry = r * SINP;
  const glaze = '#ede4d4', clay = '#b5734c';
  let m = '';
  const hx = r - 6;
  const handle = `M ${hx} ${-h + 46} C ${r + 80} ${-h + 34}, ${r + 88} ${-h + 178}, ${hx} ${-h + 186}`;
  m += `<path d="${handle}" fill="none" stroke="${darker(glaze, 0.32)}" stroke-width="31" stroke-linecap="round"/>`;
  m += `<path d="${handle}" fill="none" stroke="${glaze}" stroke-width="24" stroke-linecap="round" transform="translate(-2 -2)"/>`;
  m += `<path d="${handle}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="4" stroke-linecap="round" transform="translate(-6 -8)" filter="url(#b1)"/>`;
  const body = cylinderPath(r, -h, 0);
  const clip = S.clip(body);
  m += `<path d="${body}" fill="${glaze}"/><g clip-path="${clip}">`;
  for (let i = 0; i < 300; i++) {
    m += `<circle cx="${f(between(rnd, -r, r))}" cy="${f(between(rnd, -h - ry, 0))}" r="${f(between(rnd, 0.5, 1.9))}" fill="#6b4a33" opacity="${f(between(rnd, 0.3, 0.8))}"/>`;
  }
  // необливной низ с волнистой границей глазури
  const yb = -44, drips = [0.18, 0.41, 0.63, 0.86];
  let edge = `M ${-r - 2} ${yb}`;
  for (let i = 1; i <= 120; i++) {
    const t = i / 120, x = -r * Math.cos(Math.PI * t);
    const drip = drips.reduce((sum, c) => sum + 8 * Math.exp(-(((t - c) / 0.022) ** 2)), 0);
    edge += ` L ${f(x)} ${f(yb + ry * Math.sin(Math.PI * t) + 1.8 * Math.sin(t * 19) + drip)}`;
  }
  edge += ` L ${r + 2} ${f(ry + 12)} L ${-r - 2} ${f(ry + 12)} Z`;
  m += `<path d="${edge}" fill="${clay}"/><path d="${edge}" filter="url(#texDark)" opacity=".55"/><path d="${edge}" filter="url(#texLight)" opacity=".2"/>`;
  m += `<path d="${edge}" fill="none" stroke="${lighter(glaze, 0.3)}" stroke-width="2.4" transform="translate(0 -1.5)" opacity=".8"/>`;
  m += '</g>';
  // маленький логотип «Зерно»
  m += mark(0, -158, 40, { bean: '#5a3a26', leaf: '#5a3a26', cut: glaze });
  m += text('Зерно', 0, -112, { size: 25, italic: true, fill: '#5a3a26', opacity: 0.92 });
  m += `<path d="${body}" fill="${S.lin(CYL_SOFT, 0, 0, 1, 0)}"/>`;
  m += `<g clip-path="${clip}"><rect x="${f(-r * 0.66)}" y="${-h}" width="${f(r * 0.1)}" height="${h}" fill="#fff" opacity=".35" filter="url(#b4)"/></g>`;
  // верх: кромка, внутренняя стенка, кофе
  m += `<ellipse cx="0" cy="${-h}" rx="${r}" ry="${f(ry)}" fill="${lighter(glaze, 0.3)}"/>`;
  m += `<ellipse cx="0" cy="${-h + 1}" rx="${r - 9}" ry="${f(ry - 3)}" fill="${S.lin([[0, lighter(glaze, 0.1)], [1, darker(glaze, 0.3)]])}"/>`;
  const open = S.clip(`<ellipse cx="0" cy="${-h + 1}" rx="${r - 9}" ry="${f(ry - 3)}"/>`);
  m += `<g clip-path="${open}"><ellipse cx="0" cy="${-h + 13}" rx="${r - 10}" ry="${f((r - 10) * SINP)}" fill="${S.rad([[0, '#4a2614'], [0.7, '#2c150a'], [1, '#1a0c05']], 0.45, 0.4, 0.7)}"/>`;
  m += `<ellipse cx="${-r * 0.3}" cy="${-h + 8}" rx="${r * 0.3}" ry="${f(ry * 0.25)}" fill="#fff" opacity=".2" filter="url(#b2)"/></g>`;
  m += `<ellipse cx="0" cy="${-h}" rx="${r - 1}" ry="${f(ry - 0.6)}" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2"/>`;
  return m;
}

/* ===================== Мёд и ложка ===================== */
function honeyJar(S, rnd) {
  const r = 100, ry = r * SINP, h = 250, neck = 84, sh = 26;
  const lr = 90, lry = lr * SINP, lidTop = -h - 50, lidBot = -h - 2;
  const body = `M ${-r} ${-h + sh} L ${-r} 0 A ${r} ${f(ry)} 0 0 0 ${r} 0 L ${r} ${-h + sh} Q ${r} ${-h} ${neck} ${-h} L ${-neck} ${-h} Q ${-r} ${-h} ${-r} ${-h + sh} Z`;
  const ri = r - 6, level = -h + 40;
  const honey = `M ${-ri} ${level} L ${-ri} -6 A ${ri} ${f(ri * SINP)} 0 0 0 ${ri} -6 L ${ri} ${level} A ${ri} ${f(ri * SINP)} 0 0 0 ${-ri} ${level} Z`;
  let m = `<path d="${body}" fill="#fff" opacity=".16"/>`;
  m += `<path d="${body}" fill="${S.lin([[0, '#fff', 0.1], [0.5, '#fff', 0], [1, '#000', 0.08]], 0, 0, 1, 0)}"/>`;
  m += `<path d="${honey}" fill="${S.lin([[0, '#f7efdc'], [1, '#e9d6ab']])}"/>`;
  const hclip = S.clip(honey);
  m += `<g clip-path="${hclip}"><rect x="${-ri}" y="${level - 30}" width="${2 * ri}" height="${h}" filter="url(#texLight)" opacity=".22"/><rect x="${-ri}" y="${level - 30}" width="${2 * ri}" height="${h}" filter="url(#texDark)" opacity=".05"/></g>`;
  m += `<ellipse cx="0" cy="${level}" rx="${ri}" ry="${f(ri * SINP)}" fill="${S.lin([[0, '#fffaf0'], [1, '#efe2c2']])}"/>`;
  // этикетка из крафта
  const y0 = -190, y1 = -56;
  m += `<path d="${bandPath(r + 0.5, y0, y1)}" fill="#c9a274"/>`;
  m += `<g clip-path="${S.clip(bandPath(r + 0.5, y0, y1))}"><rect x="${-r}" y="${y0 - 10}" width="${2 * r}" height="170" filter="url(#texDark)" opacity=".22"/></g>`;
  m += `<path d="${bandPath(r + 0.5, y0 + 7, y0 + 8.2)}" fill="${INK}" opacity=".35"/><path d="${bandPath(r + 0.5, y1 - 8.2, y1 - 7)}" fill="${INK}" opacity=".35"/>`;
  m += arcText(S, 'ЗЕРНО', r, y0 + 32, { font: FONT_BRAND, size: 13, weight: 600, ls: 5 });
  m += arcText(S, 'Мёд', r, y0 + 72, { size: 36 });
  m += arcText(S, 'эспарцетовый', r, y0 + 96, { size: 17, italic: true, opacity: 0.85 });
  m += arcText(S, 'КРЕМОВЫЙ · 450 Г', r, y0 + 117, { font: FONT_SANS, size: 9.5, weight: 600, ls: 1.4, opacity: 0.7 });
  m += `<path d="${body}" fill="${S.lin(CYL_SOFT, 0, 0, 1, 0)}"/>`;
  // стекло: блики и кромки
  const clip = S.clip(body);
  m += `<g clip-path="${clip}">`;
  m += `<rect x="${-r + 12}" y="${-h + 30}" width="12" height="${h - 50}" rx="6" fill="#fff" opacity=".7" filter="url(#b1)"/>`;
  m += `<rect x="${-r + 32}" y="${-h + 40}" width="5" height="${h - 80}" rx="3" fill="#fff" opacity=".35" filter="url(#b1)"/>`;
  m += `<rect x="${r - 20}" y="${-h + 34}" width="7" height="${h - 70}" rx="3" fill="#fff" opacity=".35" filter="url(#b1)"/>`;
  m += `<path d="${bandPath(r, -16, 6)}" fill="#e3ead8" opacity=".55"/>`;
  m += '</g>';
  m += `<path d="${body}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2"/>`;
  m += `<path d="${body}" fill="none" stroke="#6b5132" stroke-opacity=".22" stroke-width="1"/>`;
  // деревянная крышка
  const lidSide = cylinderPath(lr, lidTop, lidBot);
  m += `<path d="${lidSide}" fill="#b98550"/>`;
  m += `<g clip-path="${S.clip(lidSide)}"><rect x="${-lr}" y="${lidTop - 30}" width="${2 * lr}" height="90" filter="url(#texWood)" opacity=".7"/></g>`;
  m += `<path d="${lidSide}" fill="${S.lin(CYL, 0, 0, 1, 0)}"/>`;
  m += `<ellipse cx="0" cy="${lidTop}" rx="${lr}" ry="${f(lry)}" fill="#d4a670"/>`;
  for (let i = 1; i <= 5; i++) m += `<ellipse cx="${f(i * 2)}" cy="${f(lidTop + i * 0.6)}" rx="${f(lr * (1 - i * 0.16))}" ry="${f(lry * (1 - i * 0.16))}" fill="none" stroke="#a87444" stroke-opacity=".22" stroke-width="1"/>`;
  m += `<ellipse cx="0" cy="${lidTop}" rx="${lr}" ry="${f(lry)}" fill="${S.lin([[0, '#fff', 0.25], [1, '#000', 0.12]], 0, 0, 1, 1)}"/>`;
  return m;
}
function woodenSpoon(S, x, y, rot, s, withHoney = true) {
  const wood = S.lin([[0, '#e2b27a'], [0.5, '#c48b55'], [1, '#93602f']], 0, 0, 0, 1);
  let m = `<g transform="translate(${f(x)} ${f(y)}) scale(1 0.62) rotate(${rot}) scale(${s})">`;
  const handle = 'M 40 -7 C 120 -9, 240 -8, 330 -6 Q 344 0, 330 6 C 240 8, 120 9, 40 7 Z';
  m += `<g transform="translate(5 14)" opacity=".4" filter="url(#b4)"><path d="${handle}" fill="#2a160b"/><ellipse rx="50" ry="34" fill="#2a160b"/></g>`;
  m += `<path d="${handle}" fill="${wood}"/><path d="${handle}" filter="url(#texWood)" opacity=".5"/>`;
  m += '<ellipse rx="50" ry="34" fill="#c99159"/>';
  m += `<ellipse cx="2" cy="1" rx="41" ry="26" fill="${S.rad([[0, '#9d6735'], [1, '#c9915b']], 0.55, 0.6, 0.6)}"/>`;
  if (withHoney) {
    m += `<path d="M -30 4 C -32 -16, -10 -24, 6 -20 C 24 -18, 34 -4, 28 10 C 20 22, -22 22, -30 4 Z" fill="${S.rad([[0, '#fffbf2'], [0.7, '#f3e7cc'], [1, '#e4cf9e']], 0.4, 0.35, 0.7)}"/>`;
    m += '<ellipse cx="-8" cy="-10" rx="10" ry="5" fill="#fff" opacity=".7" filter="url(#b1)"/>';
  }
  m += '<ellipse rx="50" ry="34" fill="none" stroke="#e9c08e" stroke-opacity=".6" stroke-width="1.5"/></g>';
  return m;
}
// Веточка эспарцета: розовая кисть мелких цветков
function sainfoin(S, rnd, x, y, len, rot) {
  let m = `<g transform="translate(${f(x)} ${f(y)}) rotate(${rot})">`;
  m += `<path d="M 0 0 C 4 ${-len * 0.4}, -3 ${-len * 0.7}, 2 ${-len}" fill="none" stroke="#6d7f45" stroke-width="2.6" stroke-linecap="round"/>`;
  for (let i = 0; i < 3; i++) {
    const t = 0.12 + i * 0.1;
    m += `<ellipse cx="${f(-9)}" cy="${f(-len * t)}" rx="9" ry="3.4" fill="#7d8f52" transform="rotate(-30 0 ${f(-len * t)})"/>`;
    m += `<ellipse cx="${f(9)}" cy="${f(-len * t - 3)}" rx="9" ry="3.4" fill="#6e8048" transform="rotate(30 0 ${f(-len * t - 3)})"/>`;
  }
  for (let i = 0; i < 34; i++) {
    const t = 0.45 + 0.55 * (i / 34), wdt = (1 - (t - 0.45) / 0.55) * 13 + 3;
    const px = between(rnd, -wdt, wdt), py = -len * t;
    const col = mix('#e996b0', '#b5466c', rnd());
    m += `<g transform="translate(${f(px)} ${f(py)}) rotate(${f(px * 4)})"><ellipse rx="5" ry="3.2" fill="${col}"/><path d="M -3 0 H 3" stroke="#8f2f52" stroke-width=".8" opacity=".6"/></g>`;
  }
  return m + '</g>';
}

/* ===================== Выпечка ===================== */
// Половинка грецкого ореха: две бугристые доли, глубокие извилины, продольная бороздка
function walnut(S, x, y, s, rot) {
  S.cache.walnut ??= S.rad([[0, '#e4bb84'], [0.55, '#b4804a'], [1, '#6e4424']], 0.4, 0.35, 0.75);
  const rnd = random(Math.round(x * 31 + y * 17));
  let d = '';
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const bump = 0.08 * Math.abs(Math.sin(a * 5 + 0.4)) + 0.035 * Math.sin(a * 13);
    const pinch = 1 - 0.16 * Math.exp(-(Math.sin(a) ** 2) / 0.015);
    d += `${i ? 'L' : 'M'} ${f(Math.cos(a) * 30 * (0.92 + bump) * 1.2 * pinch)} ${f(Math.sin(a) * 30 * (0.92 + bump) * 0.82)} `;
  }
  let m = `<g transform="translate(${f(x)} ${f(y)}) scale(1 0.8) rotate(${rot}) scale(${s})">`;
  m += `<path d="${d}Z" fill="#2a160b" opacity=".4" filter="url(#b2)" transform="translate(3 6)"/>`;
  m += `<path d="${d}Z" fill="${S.cache.walnut}"/>`;
  m += `<g clip-path="${S.clip(d + 'Z')}">`;
  for (const sy of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      let px = between(rnd, -26, 26), py = sy * between(rnd, 3, 6), ang = sy * Math.PI / 2 + between(rnd, -0.7, 0.7);
      let path = `M ${f(px)} ${f(py)}`;
      for (let j = 0; j < 4; j++) { ang += between(rnd, -0.9, 0.9); px += Math.cos(ang) * 6; py += Math.sin(ang) * 5; path += ` L ${f(px)} ${f(py)}`; }
      m += `<path d="${path}" fill="none" stroke="#5a3418" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" opacity=".75"/>`;
      m += `<path d="${path}" fill="none" stroke="#f3d6a6" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" opacity=".45" transform="translate(-1.2 -1.2)"/>`;
    }
  }
  m += '</g><path d="M -36 0 C -20 2, -10 -2, 0 0 S 22 2, 36 0" fill="none" stroke="#4a2a12" stroke-width="3.4" stroke-linecap="round"/>';
  m += '<ellipse cx="-12" cy="-10" rx="11" ry="6" fill="#fff" opacity=".28" filter="url(#b2)"/>';
  return m + '</g>';
}
// Кусок брауни: плотный срез и глянцевая корочка в трещинках
function brownie(S, rnd, x, y, o) {
  const { w, d, h, yaw } = o, y0 = o.y0 ?? 0;
  const faces = solid(boxVerts(-w / 2, w / 2, y0, y0 + h, -d / 2, d / 2), BOX_FACES, yaw);
  let m = '';
  for (const fc of faces.filter((face) => face.n[1] < 0.5)) {
    const col = mix('#22120a', '#5e3926', fc.light);
    const path = roughPath(fc.p2, 1.4, 6, rnd);
    const b = bbox(fc.p2);
    m += `<path d="${path}" fill="${col}" stroke="${col}" stroke-width="1.2" stroke-linejoin="round"/>`;
    m += `<g clip-path="${S.clip(path)}"><rect ${bboxAttrs(b)} filter="url(#texDark)" opacity=".75"/><rect ${bboxAttrs(b)} filter="url(#texLight)" opacity=".14"/>`;
    // кусочки ореха в срезе: мелкие неровные осколки, а не «горошек»
    for (let k = 0; k < 4; k++) {
      const p = quadPoint(fc.p2, between(rnd, 0.12, 0.88), between(rnd, 0.2, 0.8)), sz = between(rnd, 2.5, 5);
      const chip = [[p[0] - sz, p[1]], [p[0] - sz * 0.2, p[1] - sz * 0.7], [p[0] + sz, p[1] - sz * 0.2], [p[0] + sz * 0.3, p[1] + sz * 0.6]];
      m += `<path d="${roughPath(chip, 0.8, 2, rnd)}" fill="${mix('#7a5636', '#a57a50', rnd())}" opacity=".85"/>`;
    }
    m += '</g>';
  }
  const top = faces.find((face) => face.n[1] > 0.5);
  const tp = top.p2, path = roughPath(tp, 2, 7, rnd);
  S.cache.crust ??= S.lin([[0, '#7a4f35'], [0.5, '#5b3824'], [1, '#3e2416']], 0, 0, 1, 1);
  m += `<path d="${path}" fill="${S.cache.crust}" stroke="#80553a" stroke-width="2.2" stroke-linejoin="round"/>`;
  m += `<g clip-path="${S.clip(path)}">`;
  for (let k = 0; k < 7; k++) {
    let u = between(rnd, 0.1, 0.9), v = between(rnd, 0.1, 0.9), ang = rnd() * Math.PI * 2;
    const line = [quadPoint(tp, u, v)];
    for (let j = 0; j < 4; j++) { ang += between(rnd, -0.8, 0.8); u += Math.cos(ang) * 0.12; v += Math.sin(ang) * 0.12; line.push(quadPoint(tp, u, v)); }
    const dl = 'M ' + line.map((p) => `${f(p[0])} ${f(p[1])}`).join(' L ');
    m += `<path d="${dl}" fill="none" stroke="#2a160c" stroke-width="2.2" stroke-linejoin="round"/>`;
    m += `<path d="${dl}" fill="none" stroke="#a37455" stroke-width="1" stroke-linejoin="round" transform="translate(0 1.4)" opacity=".6"/>`;
  }
  const sp = quadPoint(tp, 0.3, 0.35);
  m += `<ellipse cx="${f(sp[0])}" cy="${f(sp[1])}" rx="${f(w * 0.3)}" ry="${f(d * SINP * 0.2)}" fill="#fff" opacity=".16" filter="url(#b4)"/>`;
  m += '</g>';
  if (o.walnut) { const c = quadPoint(tp, 0.52, 0.5); m += walnut(S, c[0], c[1] - 4, w / 150, between(rnd, -20, 20)); }
  return `<g transform="translate(${f(x)} ${f(y)})">${m}</g>`;
}
// Миндальное печенье: купол с трещинками и сахарной пудрой
function amaretto(S, rnd, x, y, r) {
  const ry = r * SINP * 1.1, dome = r * 0.55;
  const sil = `M ${-r} 0 C ${-r} ${f(-dome * 0.95)}, ${f(-r * 0.6)} ${f(-dome - ry)}, 0 ${f(-dome - ry)} C ${f(r * 0.6)} ${f(-dome - ry)}, ${r} ${f(-dome * 0.95)}, ${r} 0 A ${r} ${f(ry)} 0 0 1 ${-r} 0 Z`;
  S.cache.amaretto ??= S.rad([[0, '#f3d6a0'], [0.45, '#dba862'], [0.85, '#b9783a'], [1, '#93582a']], 0.4, 0.3, 0.75);
  let m = `<g transform="translate(${f(x)} ${f(y)})">`;
  m += `<ellipse cx="${f(r * 0.14)}" cy="${f(ry * 0.3)}" rx="${f(r * 1.08)}" ry="${f(ry * 0.9)}" fill="#2a160b" opacity=".38" filter="url(#b4)"/>`;
  m += `<path d="${sil}" fill="${S.cache.amaretto}"/><g clip-path="${S.clip(sil)}">`;
  for (let i = 0; i < 9; i++) {
    let px = between(rnd, -r * 0.7, r * 0.7), py = between(rnd, -dome - ry * 0.6, -dome * 0.2), ang = rnd() * Math.PI * 2;
    let dl = `M ${f(px)} ${f(py)}`;
    for (let k = 0; k < 4; k++) { ang += between(rnd, -0.9, 0.9); px += Math.cos(ang) * r * 0.16; py += Math.sin(ang) * r * 0.08; dl += ` L ${f(px)} ${f(py)}`; }
    m += `<path d="${dl}" fill="none" stroke="#8a5226" stroke-opacity=".45" stroke-width="2.4" stroke-linejoin="round" transform="translate(0.8 1.2)"/>`;
    m += `<path d="${dl}" fill="none" stroke="#f4dfb8" stroke-width="1.3" stroke-linejoin="round" opacity=".9"/>`;
  }
  for (let i = 0; i < 28; i++) m += `<circle cx="${f(between(rnd, -r * 0.75, r * 0.75))}" cy="${f(between(rnd, -dome - ry, -dome * 0.1))}" r="${f(between(rnd, 0.7, 1.7))}" fill="#fffaf0" opacity="${f(between(rnd, 0.5, 0.95))}"/>`;
  m += `<path d="${sil}" fill="${S.lin([[0, '#000', 0], [0.65, '#000', 0], [1, '#3b1d0a', 0.45]])}"/></g>`;
  m += `<ellipse cx="${f(-r * 0.3)}" cy="${f(-dome - ry * 0.4)}" rx="${f(r * 0.3)}" ry="${f(dome * 0.3)}" fill="#fff" opacity=".25" filter="url(#b4)"/>`;
  return m + '</g>';
}
function almond(S, x, y, s, rot) {
  S.cache.almond ??= S.rad([[0, '#c98a58'], [0.6, '#9a5d33'], [1, '#6a3b1d']], 0.4, 0.35, 0.75);
  const d = 'M 0 -22 C 12 -14, 13 8, 0 20 C -13 8, -12 -14, 0 -22 Z';
  return `<g transform="translate(${f(x)} ${f(y)}) scale(1 0.75) rotate(${rot}) scale(${s})">`
    + `<path d="${d}" fill="#2a160b" opacity=".4" filter="url(#b2)" transform="translate(3 5)"/><path d="${d}" fill="${S.cache.almond}"/>`
    + '<path d="M 0 -18 C 4 -6, 4 6, 0 16 M -5 -12 C -3 -2, -4 6, -6 12 M 5 -12 C 4 -2, 5 6, 6 12" fill="none" stroke="#5a2f15" stroke-width="1" opacity=".5"/>'
    + '<ellipse cx="-4" cy="-6" rx="3" ry="7" fill="#fff" opacity=".22"/></g>';
}

/* ===================== Коробки ===================== */
// Открытая коробка: внутренние стенки → содержимое → внешние стенки и кромка
function openBox(S, x, y, o) {
  const { w, d, h, yaw } = o, t = o.t ?? 8, hw = w / 2, hd = d / 2;
  const P = (a, b, c) => proj(a, b, c, yaw);
  const s = Math.sin(yaw);
  let m = '';
  const floor = [P(-hw + t, t, -hd + t), P(hw - t, t, -hd + t), P(hw - t, t, hd - t), P(-hw + t, t, hd - t)];
  m += `<path d="${pts(floor)}" fill="${darker(o.inner, 0.1)}"/>`;
  const back = [P(-hw + t, t, -hd + t), P(hw - t, t, -hd + t), P(hw - t, h, -hd + t), P(-hw + t, h, -hd + t)];
  m += `<path d="${pts(back)}" fill="${shadeBy(o.inner, faceLight([0, 0, 1], yaw), 0.3, 0.12)}"/>`;
  const side = s < 0
    ? { p: [P(-hw + t, t, -hd + t), P(-hw + t, t, hd - t), P(-hw + t, h, hd - t), P(-hw + t, h, -hd + t)], n: [1, 0, 0] }
    : { p: [P(hw - t, t, -hd + t), P(hw - t, t, hd - t), P(hw - t, h, hd - t), P(hw - t, h, -hd + t)], n: [-1, 0, 0] };
  m += `<path d="${pts(side.p)}" fill="${shadeBy(o.inner, faceLight(side.n, yaw), 0.35, 0.1)}"/>`;
  if (o.innerDecor) m += o.innerDecor(P);
  m += `<path d="M ${f(back[0][0])} ${f(back[0][1])} L ${f(back[1][0])} ${f(back[1][1])}" stroke="#000" stroke-opacity=".3" stroke-width="12" filter="url(#b8)"/>`;
  // кромка стенок: задняя часть — за содержимым, передняя и боковая — поверх
  const ot = [P(-hw, h, -hd), P(hw, h, -hd), P(hw, h, hd), P(-hw, h, hd)];
  const it = [P(-hw + t, h, -hd + t), P(hw - t, h, -hd + t), P(hw - t, h, hd - t), P(-hw + t, h, hd - t)];
  const rimFill = o.rim ?? lighter(o.outer, 0.2);
  m += `<path d="${pts(ot)} ${pts(it)}" fill-rule="evenodd" fill="${rimFill}"/>`;
  if (o.contents) m += o.contents(P);
  const front = [P(-hw, 0, hd), P(hw, 0, hd), P(hw, h, hd), P(-hw, h, hd)];
  m += `<path d="${pts(front)}" fill="${shadeBy(o.outer, faceLight([0, 0, 1], yaw))}"/>`;
  const outerSide = s < 0
    ? { p: [P(hw, 0, hd), P(hw, 0, -hd), P(hw, h, -hd), P(hw, h, hd)], n: [1, 0, 0] }
    : { p: [P(-hw, 0, -hd), P(-hw, 0, hd), P(-hw, h, hd), P(-hw, h, -hd)], n: [-1, 0, 0] };
  m += `<path d="${pts(outerSide.p)}" fill="${shadeBy(o.outer, faceLight(outerSide.n, yaw))}"/>`;
  if (o.frontDecor) m += o.frontDecor(P);
  m += `<g clip-path="${S.clip(pts(front))}"><rect ${bboxAttrs(bbox(front))} filter="url(#texDark)" opacity=".12"/></g>`;
  m += `<path d="${pts([ot[3], ot[2], it[2], it[3]])}" fill="${rimFill}"/>`;
  m += `<path d="${pts(s < 0 ? [ot[1], ot[2], it[2], it[1]] : [ot[0], ot[3], it[3], it[0]])}" fill="${rimFill}"/>`;
  m += `<path d="M ${f(ot[3][0])} ${f(ot[3][1])} L ${f(ot[2][0])} ${f(ot[2][1])}" stroke="#fff" stroke-opacity=".35" stroke-width="1.4"/>`;
  return `<g transform="translate(${f(x)} ${f(y)})">${m}</g>`;
}
// Крышка, прислонённая сзади коробки; face — рисунок на лицевой стороне (x вправо, y вниз)
function leaningLid(S, x, y, o) {
  const u = [1, 0, 0], v = [0, Math.cos(o.tilt), -Math.sin(o.tilt)], n = [0, Math.sin(o.tilt), Math.cos(o.tilt)];
  const B = [0, Math.sin(o.tilt) * o.t, o.zb];
  const F0 = add3(B, mul3(u, -o.w / 2)), F1 = add3(B, mul3(u, o.w / 2));
  const F2 = add3(F1, mul3(v, o.hgt)), F3 = add3(F0, mul3(v, o.hgt));
  const K = (p) => sub3(p, mul3(n, o.t));
  const faces = solid([K(F0), K(F1), K(F2), K(F3), F0, F1, F2, F3], BOX_FACES, o.yaw);
  let m = '';
  for (const fc of faces) {
    m += `<path d="${pts(fc.p2)}" fill="${shadeBy(o.color, fc.light, 0.45, 0.16)}"/>`;
    if (fc.idx.join() === '4,5,6,7') {
      m += `<g clip-path="${S.clip(pts(fc.p2))}"><rect ${bboxAttrs(bbox(fc.p2))} filter="url(#texDark)" opacity=".12"/></g>`;
      if (o.face) m += `<g transform="${planeMatrix(F3, u, mul3(v, -1), o.yaw)}">${o.face}</g>`;
      m += `<path d="${pts(fc.p2)}" fill="${S.lin([[0, '#fff', 0.08], [0.6, '#000', 0], [1, '#000', 0.25]])}"/>`;
    }
  }
  return `<g transform="translate(${f(x)} ${f(y)})">${m}</g>`;
}
// Бумажная стружка-«гофре» для подарочной коробки
function crinkle(S, rnd, region, n, colors) {
  let m = '';
  for (let i = 0; i < n; i++) {
    const px = between(rnd, region.x0, region.x1), py = between(rnd, region.y0, region.y1);
    let d = `M ${f(px)} ${f(py)}`;
    const ang = between(rnd, -0.6, 0.6), len = between(rnd, 5, 9);
    for (let k = 1; k <= 6; k++) d += ` l ${f(Math.cos(ang) * len)} ${f(Math.sin(ang) * len + (k % 2 ? -3.5 : 3.5))}`;
    const col = pick(rnd, colors);
    m += `<path d="${d}" fill="none" stroke="${darker(col, 0.35)}" stroke-width="3.6" stroke-linejoin="round" transform="translate(0.8 1.4)"/>`;
    m += `<path d="${d}" fill="none" stroke="${col}" stroke-width="2.8" stroke-linejoin="round"/>`;
  }
  return m;
}
// Закрытая подарочная коробка с крышкой, лентой крест-накрест и бантом
function giftBox(S, x, y, o) {
  const { w, d, h, yaw } = o, lidH = o.lidH ?? 36, ov = 6, rw = o.ribbonW ?? 30;
  const P = (a, b, c) => proj(a, b, c, yaw);
  let m = '';
  const bodyH = h - lidH + 6;
  for (const fc of solid(boxVerts(-w / 2, w / 2, 0, bodyH, -d / 2, d / 2), BOX_FACES, yaw)) {
    if (fc.n[1] > 0.5) continue;
    m += `<path d="${pts(fc.p2)}" fill="${shadeBy(o.color, fc.light)}"/>`;
  }
  // лента на корпусе
  const ribbon = (poly, n) => `<path d="${pts(poly.map((p) => P(...p)))}" fill="${shadeBy(o.ribbon, faceLight(n, yaw), 0.4, 0.25)}"/>`;
  m += ribbon([[-rw / 2, 0, d / 2], [rw / 2, 0, d / 2], [rw / 2, bodyH, d / 2], [-rw / 2, bodyH, d / 2]], [0, 0, 1]);
  const sx = Math.sin(yaw) < 0 ? w / 2 : -w / 2, sn = Math.sin(yaw) < 0 ? [1, 0, 0] : [-1, 0, 0];
  m += ribbon([[sx, 0, -rw / 2], [sx, 0, rw / 2], [sx, bodyH, rw / 2], [sx, bodyH, -rw / 2]], sn);
  // тень под крышкой
  const lb = [P(-w / 2 - ov, h - lidH, d / 2 + ov), P(w / 2 + ov, h - lidH, d / 2 + ov)];
  m += `<path d="M ${f(lb[0][0])} ${f(lb[0][1] + 4)} L ${f(lb[1][0])} ${f(lb[1][1] + 4)}" stroke="#000" stroke-opacity=".35" stroke-width="8" filter="url(#b4)"/>`;
  for (const fc of solid(boxVerts(-w / 2 - ov, w / 2 + ov, h - lidH, h, -d / 2 - ov, d / 2 + ov), BOX_FACES, yaw)) {
    m += `<path d="${pts(fc.p2)}" fill="${shadeBy(o.color, fc.light, 0.42, 0.24)}"/>`;
  }
  const W = w / 2 + ov, D = d / 2 + ov;
  m += ribbon([[-rw / 2, h, -D], [rw / 2, h, -D], [rw / 2, h, D], [-rw / 2, h, D]], [0, 1, 0]);
  m += ribbon([[-W, h, -rw / 2], [W, h, -rw / 2], [W, h, rw / 2], [-W, h, rw / 2]], [0, 1, 0]);
  m += ribbon([[-rw / 2, h - lidH, D], [rw / 2, h - lidH, D], [rw / 2, h, D], [-rw / 2, h, D]], [0, 0, 1]);
  const lsx = Math.sin(yaw) < 0 ? W : -W;
  m += ribbon([[lsx, h - lidH, -rw / 2], [lsx, h - lidH, rw / 2], [lsx, h, rw / 2], [lsx, h, -rw / 2]], sn);
  if (o.face) m += `<g transform="${planeMatrix([-W, h, -D], [1, 0, 0], [0, 0, 1], yaw)}">${o.face}</g>`;
  const c = P(0, h, 0);
  m += bow(S, c[0], c[1], o.bowScale ?? 1, o.ribbon);
  return `<g transform="translate(${f(x)} ${f(y)})">${m}</g>`;
}
function bow(S, x, y, s, color) {
  const satin = S.lin([[0, lighter(color, 0.35)], [0.45, color], [1, darker(color, 0.35)]], 0, 0, 1, 1);
  const dark = darker(color, 0.4);
  let m = `<g transform="translate(${f(x)} ${f(y)}) scale(${s})">`;
  m += '<ellipse cx="6" cy="10" rx="80" ry="18" fill="#000" opacity=".25" filter="url(#b4)"/>';
  m += `<path d="M -4 4 C -18 28, -34 46, -50 66 L -32 70 C -22 52, -10 32, 4 8 Z" fill="${dark}"/>`;
  m += `<path d="M 4 4 C 20 26, 36 44, 56 60 L 42 70 C 28 50, 14 30, -2 8 Z" fill="${satin}"/>`;
  m += `<path d="M 0 0 C -24 -46, -92 -56, -94 -16 C -94 12, -42 16, 0 0 Z" fill="${satin}"/>`;
  m += `<path d="M -6 -4 C -26 -30, -70 -40, -76 -16 C -64 -4, -30 -2, -6 -4 Z" fill="${dark}" opacity=".45"/>`;
  m += `<path d="M 0 0 C 26 -50, 96 -52, 96 -12 C 94 14, 42 16, 0 0 Z" fill="${satin}"/>`;
  m += `<path d="M 6 -4 C 28 -32, 74 -38, 78 -14 C 66 -2, 32 -2, 6 -4 Z" fill="${dark}" opacity=".45"/>`;
  m += `<ellipse cx="0" cy="-2" rx="15" ry="12" fill="${satin}"/><ellipse cx="-4" cy="-6" rx="6" ry="4" fill="#fff" opacity=".35"/>`;
  return m + '</g>';
}

/* ===================== Пропсы: цитрус, цветы, орехи, шоколад ===================== */
function lemonSlice(S, x, y, r, rot) {
  S.cache.lemonRind ??= S.rad([[0, '#fbe27a'], [0.7, '#f1c52f'], [1, '#d99b17']], 0.4, 0.35, 0.7);
  S.cache.lemonSeg ??= S.rad([[0, '#fff6c8'], [0.55, '#fbe58c'], [1, '#f2c94a']], 0.3, 0.5, 0.8);
  let m = `<g transform="translate(${f(x)} ${f(y)}) rotate(${rot})">`;
  m += `<circle cx="${f(r * 0.09)}" cy="${f(r * 0.03)}" r="${r}" fill="#c98d14"/>`;
  m += `<circle r="${r}" fill="${S.cache.lemonRind}"/><circle r="${f(r * 0.9)}" fill="#fbf3d4"/>`;
  const n = 10, ri = r * 0.12, ro = r * 0.8;
  const p = (a, rr) => `${f(Math.cos(a) * rr)} ${f(Math.sin(a) * rr)}`;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2 + 0.07, a1 = ((i + 1) / n) * Math.PI * 2 - 0.07;
    m += `<path d="M ${p(a0 + 0.12, ri)} L ${p(a0, ro)} A ${f(ro)} ${f(ro)} 0 0 1 ${p(a1, ro)} L ${p(a1 - 0.12, ri)} Z" fill="${S.cache.lemonSeg}" stroke="#f6dc78" stroke-width="2.5" stroke-linejoin="round"/>`;
  }
  for (let i = 0; i < n; i += 2) {
    const a = (i / n) * Math.PI * 2 + 0.3, cx = Math.cos(a) * r * 0.5, cy = Math.sin(a) * r * 0.5;
    m += `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(r * 0.05)}" ry="${f(r * 0.17)}" transform="rotate(${f(a * 180 / Math.PI + 90)} ${f(cx)} ${f(cy)})" fill="#fff" opacity=".55"/>`;
  }
  m += `<circle r="${f(r * 0.07)}" fill="#fbf3d4"/>`;
  m += `<circle r="${r}" fill="${S.lin([[0, '#fff', 0.2], [0.5, '#fff', 0], [1, '#000', 0.14]], 0, 0, 1, 1)}"/>`;
  return m + '</g>';
}
function jasmine(S, x, y, r, rot, tilt = 0.75) {
  S.cache.petal ??= S.rad([[0, '#f0e1bf'], [0.45, '#fbf5e8'], [1, '#fffdf8']], 0.5, 1, 1);
  let m = `<g transform="translate(${f(x)} ${f(y)}) scale(1 ${tilt}) rotate(${rot})">`;
  m += `<circle r="${f(r * 0.9)}" fill="#2a170c" opacity=".28" filter="url(#b4)" transform="translate(4 8)"/>`;
  for (let i = 0; i < 5; i++) m += `<ellipse cx="0" cy="${f(-r * 0.52)}" rx="${f(r * 0.27)}" ry="${f(r * 0.52)}" fill="${S.cache.petal}" stroke="#e0d0ad" stroke-width="0.8" transform="rotate(${i * 72})"/>`;
  m += `<circle r="${f(r * 0.16)}" fill="#e7c65a"/><circle r="${f(r * 0.07)}" fill="#a8861f"/>`;
  return m + '</g>';
}
function leaf(S, x, y, len, rot, color, tilt = 0.8) {
  const w = len * 0.3;
  const d = `M 0 0 C ${f(len * 0.3)} ${f(-w)}, ${f(len * 0.75)} ${f(-w * 0.8)}, ${len} 0 C ${f(len * 0.75)} ${f(w * 0.8)}, ${f(len * 0.3)} ${f(w)}, 0 0 Z`;
  return `<g transform="translate(${f(x)} ${f(y)}) scale(1 ${tilt}) rotate(${rot})">`
    + `<path d="${d}" fill="#2a170c" opacity=".25" filter="url(#b2)" transform="translate(3 6)"/>`
    + `<path d="${d}" fill="${S.lin([[0, lighter(color, 0.25)], [1, darker(color, 0.25)]])}"/>`
    + `<path d="M 2 0 Q ${f(len * 0.5)} ${f(-w * 0.1)}, ${f(len * 0.95)} 0" stroke="${lighter(color, 0.4)}" stroke-width="1.4" fill="none" opacity=".8"/></g>`;
}
function hazelnut(S, x, y, r, rot) {
  S.cache.hazel ??= S.rad([[0, '#c08a52'], [0.45, '#8f5a2c'], [1, '#4f2e14']], 0.38, 0.32, 0.75);
  const body = `M 0 ${f(-r * 1.18)} C ${f(r * 0.72)} ${f(-r * 1.04)}, ${f(r * 1.02)} ${f(-r * 0.25)}, ${f(r * 0.96)} ${f(r * 0.2)} C ${f(r * 0.9)} ${f(r * 0.78)}, ${f(-r * 0.9)} ${f(r * 0.78)}, ${f(-r * 0.96)} ${f(r * 0.2)} C ${f(-r * 1.02)} ${f(-r * 0.25)}, ${f(-r * 0.72)} ${f(-r * 1.04)}, 0 ${f(-r * 1.18)} Z`;
  let m = `<g transform="translate(${f(x)} ${f(y)})"><ellipse cx="${f(r * 0.3)}" cy="${f(r * 0.66)}" rx="${f(r * 1.08)}" ry="${f(r * 0.3)}" fill="#2a160b" opacity=".42" filter="url(#b2)"/>`;
  m += `<g transform="rotate(${rot})"><path d="${body}" fill="${S.cache.hazel}"/>`;
  for (const k of [-0.6, -0.3, 0, 0.3, 0.6]) m += `<path d="M 0 ${f(-r * 1.1)} Q ${f(r * k * 1.1)} ${f(-r * 0.3)}, ${f(r * k)} ${f(r * 0.45)}" fill="none" stroke="#3a200d" stroke-opacity=".22" stroke-width="1"/>`;
  m += `<ellipse cx="0" cy="${f(r * 0.5)}" rx="${f(r * 0.7)}" ry="${f(r * 0.28)}" fill="#c9a274"/>`;
  m += `<ellipse cx="0" cy="${f(r * 0.5)}" rx="${f(r * 0.7)}" ry="${f(r * 0.28)}" filter="url(#texDark)" opacity=".6"/>`;
  m += `<ellipse cx="${f(-r * 0.35)}" cy="${f(-r * 0.42)}" rx="${f(r * 0.2)}" ry="${f(r * 0.36)}" fill="#fff" opacity=".3" filter="url(#b2)"/>`;
  return m + '</g></g>';
}
function chocolate(S, x, y, o) {
  const { w, d, h, yaw } = o, cols = o.cols ?? 2, rows = o.rows ?? 2, base = o.color ?? '#4a2a1a';
  const faces = solid(boxVerts(-w / 2, w / 2, 0, h, -d / 2, d / 2), BOX_FACES, yaw);
  let m = `<ellipse cx="${f(w * 0.08)}" cy="${f(d * SINP * 0.25)}" rx="${f(w * 0.62)}" ry="${f(d * SINP * 0.75)}" fill="#1a0c05" opacity=".45" filter="url(#b4)"/>`;
  for (const fc of faces) m += `<path d="${pts(fc.p2)}" fill="${shadeBy(base, fc.light, 0.5, 0.22)}" stroke="${shadeBy(base, fc.light, 0.5, 0.22)}" stroke-width="1" stroke-linejoin="round"/>`;
  const top = faces.find((face) => face.n[1] > 0.5).p2;
  const groove = (a, b) => `<path d="M ${f(a[0])} ${f(a[1])} L ${f(b[0])} ${f(b[1])}" stroke="${darker(base, 0.5)}" stroke-width="3"/><path d="M ${f(a[0])} ${f(a[1] + 2)} L ${f(b[0])} ${f(b[1] + 2)}" stroke="${lighter(base, 0.3)}" stroke-width="1.2" opacity=".7"/>`;
  for (let i = 1; i < cols; i++) m += groove(quadPoint(top, i / cols, 0.03), quadPoint(top, i / cols, 0.97));
  for (let i = 1; i < rows; i++) m += groove(quadPoint(top, 0.03, i / rows), quadPoint(top, 0.97, i / rows));
  const sp = quadPoint(top, 0.3, 0.3);
  m += `<ellipse cx="${f(sp[0])}" cy="${f(sp[1])}" rx="${f(w * 0.22)}" ry="${f(d * SINP * 0.18)}" fill="#fff" opacity=".18" filter="url(#b2)"/>`;
  return `<g transform="translate(${f(x)} ${f(y)})">${m}</g>`;
}
function caramelCube(S, x, y, size, yaw) {
  const faces = solid(boxVerts(-size / 2, size / 2, 0, size * 0.8, -size / 2, size / 2), BOX_FACES, yaw);
  let m = `<ellipse cx="${f(size * 0.1)}" cy="${f(size * 0.12)}" rx="${f(size * 0.75)}" ry="${f(size * 0.25)}" fill="#3a1a06" opacity=".45" filter="url(#b4)"/>`;
  for (const fc of faces) { const col = mix('#8a420f', '#f4b866', fc.light); m += `<path d="${pts(fc.p2)}" fill="${col}" stroke="${col}" stroke-width="5" stroke-linejoin="round"/>`; }
  const top = faces.find((face) => face.n[1] > 0.5).p2, c = quadPoint(top, 0.5, 0.5), hl = quadPoint(top, 0.3, 0.3);
  m += `<ellipse cx="${f(c[0])}" cy="${f(c[1] + size * 0.25)}" rx="${f(size * 0.3)}" ry="${f(size * 0.25)}" fill="#ffd38a" opacity=".35" filter="url(#b4)"/>`;
  m += `<ellipse cx="${f(hl[0])}" cy="${f(hl[1])}" rx="${f(size * 0.14)}" ry="${f(size * 0.06)}" fill="#fff" opacity=".7" filter="url(#b1)"/>`;
  return `<g transform="translate(${f(x)} ${f(y)})">${m}</g>`;
}
function peanut(S, x, y, s, rot) {
  const d = 'M -35 0 C -35 -17, -13 -19, -6 -12 C -2 -8, 2 -8, 6 -13 C 12 -20, 35 -18, 35 0 C 35 18, 12 20, 6 13 C 2 8, -2 8, -6 12 C -13 19, -35 17, -35 0 Z';
  S.cache.peanut ??= S.rad([[0, '#ecd09c'], [0.6, '#cfa26a'], [1, '#9d7041']], 0.4, 0.3, 0.8);
  return `<g transform="translate(${f(x)} ${f(y)}) scale(1 0.82) rotate(${rot}) scale(${s})">`
    + `<path d="${d}" fill="#2a160b" opacity=".38" filter="url(#b2)" transform="translate(3 6)"/>`
    + `<path d="${d}" fill="${S.cache.peanut}"/><path d="${d}" fill="url(#waffle)"/>`
    + `<path d="${d}" fill="${S.lin([[0, '#fff', 0.22], [0.5, '#fff', 0], [1, '#000', 0.25]])}"/>`
    + '<path d="M -6 -11 C -3 -2, -3 4, -6 12" stroke="#7a5430" stroke-opacity=".35" stroke-width="1.5" fill="none"/></g>';
}
function peanutKernel(S, x, y, s, rot, split = false) {
  S.cache.kernel ??= S.rad([[0, '#d58d62'], [0.6, '#a9583a'], [1, '#6e3420']], 0.4, 0.35, 0.75);
  let m = `<g transform="translate(${f(x)} ${f(y)}) rotate(${rot}) scale(${s})"><ellipse cx="2" cy="5" rx="14" ry="8" fill="#2a160b" opacity=".38" filter="url(#b2)"/>`;
  if (split) {
    m += '<ellipse rx="14" ry="9.5" fill="#f2deb0"/><ellipse rx="14" ry="9.5" fill="none" stroke="#a9583a" stroke-width="1.6"/>';
    m += '<path d="M -12 0 H 10" stroke="#d6b77c" stroke-width="1.2"/><ellipse cx="-8" cy="0" rx="3" ry="2" fill="#c9a060"/>';
  } else {
    m += `<ellipse rx="14" ry="9.5" fill="${S.cache.kernel}"/><path d="M -6 -6 Q 0 -2 -4 6" stroke="#5a2a14" stroke-width=".8" fill="none" opacity=".5"/>`;
    m += '<ellipse cx="-4" cy="-4" rx="5" ry="2.5" fill="#fff" opacity=".35"/>';
  }
  return m + '</g>';
}

/* ===================== Чай: листья, травы ===================== */
function senchaHeap(S, rnd, cx, cy, rx, ry, hgt, n) {
  const cols = ['#3c5526', '#4a6630', '#567438', '#2e4520', '#64813f', '#40592a'];
  const items = [];
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()), pz = Math.sin(a) * d * ry, k = Math.max(0, 1 - d * d);
    items.push({ x: cx + Math.cos(a) * d * rx, y: cy + pz - hgt * k * between(rnd, 0.75, 1), depth: pz, len: between(rnd, 14, 30), w: between(rnd, 1.6, 3), rot: rnd() * 180, col: pick(rnd, cols) });
  }
  items.sort((a, b) => a.depth - b.depth);
  let m = `<ellipse cx="${cx + rx * 0.08}" cy="${cy + ry * 0.25}" rx="${rx * 1.08}" ry="${ry * 1.15}" fill="#1f1a08" opacity=".38" filter="url(#b8)"/>`;
  for (const it of items) {
    m += `<path d="M ${f(-it.len / 2)} 0 Q 0 ${f(-it.w)} ${f(it.len / 2)} 0 Q 0 ${f(it.w)} ${f(-it.len / 2)} 0 Z" fill="${it.col}" transform="translate(${f(it.x)} ${f(it.y)}) rotate(${f(it.rot)})"/>`;
    if (rnd() < 0.3) m += `<path d="M ${f(-it.len * 0.35)} 0 L ${f(it.len * 0.35)} 0" stroke="#a5bd6c" stroke-width=".7" opacity=".7" transform="translate(${f(it.x)} ${f(it.y - 0.6)}) rotate(${f(it.rot)})"/>`;
  }
  return m;
}
function looseNeedles(S, rnd, points) {
  return points.map(([x, y]) => {
    const len = between(rnd, 16, 26), w = between(rnd, 1.6, 2.6), rot = between(rnd, -40, 40);
    return `<path d="M ${f(-len / 2)} 0 Q 0 ${f(-w)} ${f(len / 2)} 0 Q 0 ${f(w)} ${f(-len / 2)} 0 Z" fill="#2a160b" opacity=".3" filter="url(#b1)" transform="translate(${f(x + 2)} ${f(y + 3)}) rotate(${f(rot)})"/>`
      + `<path d="M ${f(-len / 2)} 0 Q 0 ${f(-w)} ${f(len / 2)} 0 Q 0 ${f(w)} ${f(-len / 2)} 0 Z" fill="${pick(rnd, ['#4a6630', '#3c5526', '#567438'])}" transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)})"/>`;
  }).join('');
}
// Скрученные листья чёрного чая с золотистыми типсами
function blackTea(S, rnd, points) {
  return points.map(([x, y]) => {
    const rot = between(rnd, 0, 180), len = between(rnd, 10, 18), tip = rnd() < 0.35;
    const d = `M ${f(-len / 2)} 0 Q 0 ${f(-between(rnd, 3, 6))} ${f(len / 2)} 0`;
    return `<g transform="translate(${f(x)} ${f(y)}) scale(1 0.8) rotate(${f(rot)})"><path d="${d}" stroke="#1a0d06" stroke-opacity=".35" stroke-width="5" fill="none" stroke-linecap="round" transform="translate(1.5 3)" filter="url(#b1)"/>`
      + `<path d="${d}" stroke="#2b1a10" stroke-width="4" fill="none" stroke-linecap="round"/>`
      + (tip ? `<path d="M ${f(len * 0.2)} -1 L ${f(len / 2)} 0" stroke="#b57c3a" stroke-width="2.6" stroke-linecap="round"/>` : '')
      + '</g>';
  }).join('');
}
function thyme(S, rnd, x, y, len, rot) {
  let m = `<g transform="translate(${f(x)} ${f(y)}) rotate(${rot})">`;
  m += `<path d="M 0 0 C 3 ${f(-len * 0.4)}, -4 ${f(-len * 0.7)}, 1 ${f(-len)}" fill="none" stroke="#2a160b" stroke-opacity=".25" stroke-width="3" transform="translate(3 4)" filter="url(#b1)"/>`;
  m += `<path d="M 0 0 C 3 ${f(-len * 0.4)}, -4 ${f(-len * 0.7)}, 1 ${f(-len)}" fill="none" stroke="#7a6a45" stroke-width="2" stroke-linecap="round"/>`;
  for (let t = 0.12; t < 0.86; t += 0.075) {
    const py = -len * t, px = Math.sin(t * 6) * 2;
    m += `<ellipse cx="${f(px - 5)}" cy="${f(py)}" rx="5.5" ry="2.4" fill="${pick(rnd, ['#6d7f4a', '#5a6b3b', '#7f9157'])}" transform="rotate(-35 ${f(px)} ${f(py)})"/>`;
    m += `<ellipse cx="${f(px + 5)}" cy="${f(py - 2)}" rx="5.5" ry="2.4" fill="${pick(rnd, ['#6d7f4a', '#5a6b3b', '#7f9157'])}" transform="rotate(35 ${f(px)} ${f(py - 2)})"/>`;
  }
  for (let i = 0; i < 12; i++) {
    m += `<circle cx="${f(between(rnd, -9, 10))}" cy="${f(-len - between(rnd, -6, 12))}" r="${f(between(rnd, 2.2, 3.8))}" fill="${pick(rnd, ['#b78bc4', '#9c6fae', '#d4b3dc', '#a77fbb'])}"/>`;
  }
  return m + '</g>';
}
function rosehip(S, x, y, s, rot) {
  S.cache.rosehip ??= S.rad([[0, '#ef8a5c'], [0.55, '#c9432a'], [1, '#7d1f12']], 0.38, 0.32, 0.75);
  return `<g transform="translate(${f(x)} ${f(y)}) rotate(${rot}) scale(${s})"><ellipse cx="3" cy="16" rx="14" ry="5" fill="#2a160b" opacity=".4" filter="url(#b2)"/>`
    + `<ellipse rx="12" ry="16" fill="${S.cache.rosehip}"/><path d="M -5 -15 L 0 -22 L 5 -15 M -7 -13 L -11 -19 M 7 -13 L 11 -19" stroke="#4a2a1a" stroke-width="2" fill="none" stroke-linecap="round"/>`
    + '<ellipse cx="-4" cy="-5" rx="3" ry="6" fill="#fff" opacity=".45"/></g>';
}
function chamomile(S, x, y, r, tilt = 0.6) {
  let m = `<g transform="translate(${f(x)} ${f(y)}) scale(1 ${tilt})"><circle r="${f(r)}" fill="#2a170c" opacity=".2" filter="url(#b2)" transform="translate(3 7)"/>`;
  for (let i = 0; i < 14; i++) m += `<ellipse cx="0" cy="${f(-r * 0.6)}" rx="${f(r * 0.16)}" ry="${f(r * 0.45)}" fill="#fffcf4" stroke="#e7dfcc" stroke-width=".6" transform="rotate(${f(i * 360 / 14)})"/>`;
  m += `<circle r="${f(r * 0.28)}" fill="#e9b52c"/><circle cx="${f(-r * 0.08)}" cy="${f(-r * 0.08)}" r="${f(r * 0.12)}" fill="#f6d461"/>`;
  return m + '</g>';
}

/* ===================== Горный сбор: бумажный пакет и вид на Иссык-Куль ===================== */
function paperBag(S) {
  const w = 270, h = 440, g = 48, x0 = -w / 2 + 16, x1 = w / 2 + 16;
  const front = `M ${x0} ${-h + 40} L ${x1} ${-h + 40} L ${x1 + 3} -2 Q ${(x0 + x1) / 2} 6 ${x0} 0 Z`;
  const gusset = `M ${x0 - g} ${-h + 46} L ${x0} ${-h + 40} L ${x0} 0 L ${x0 - g} -6 Z`;
  const kraft = '#c8a172';
  let m = `<path d="${gusset}" fill="${darker(kraft, 0.08)}"/>`;
  m += `<path d="M ${x0 - g} ${-h + 46} L ${x0 - g / 2} ${-h + 52} L ${x0 - g / 2} -3 L ${x0 - g} -6 Z" fill="${lighter(kraft, 0.08)}"/>`;
  m += `<path d="M ${x0 - g / 2} ${-h + 52} L ${x0 - g / 2} -3" stroke="#000" stroke-opacity=".18" stroke-width="1.5"/>`;
  m += `<path d="${front}" fill="${kraft}"/>`;
  for (const shape of [front, gusset]) {
    const cl = S.clip(shape);
    m += `<g clip-path="${cl}"><rect x="${x0 - g - 5}" y="${-h}" width="${w + g + 10}" height="${h + 10}" filter="url(#texCoarse)" opacity=".17"/><rect x="${x0 - g - 5}" y="${-h}" width="${w + g + 10}" height="${h + 10}" filter="url(#texDark)" opacity=".24"/><rect x="${x0 - g - 5}" y="${-h}" width="${w + g + 10}" height="${h + 10}" filter="url(#texLight)" opacity=".22"/></g>`;
  }
  // этикетка
  const lx = x0 + 34, lw = w - 68, ly = -h + 140, lh = 210, cx = lx + lw / 2;
  m += `<rect x="${lx}" y="${ly}" width="${lw}" height="${lh}" fill="${CREAM}"/>`;
  m += `<rect x="${lx}" y="${ly}" width="${lw}" height="${lh}" filter="url(#texDark)" opacity=".08"/>`;
  m += `<rect x="${lx + 8}" y="${ly + 8}" width="${lw - 16}" height="${lh - 16}" fill="none" stroke="${INK}" stroke-opacity=".3"/>`;
  m += text('ЗЕРНО', cx, ly + 40, { font: FONT_BRAND, size: 17, weight: 600, ls: 6 });
  m += `<path d="M ${cx - 46} ${ly + 84} L ${cx - 18} ${ly + 58} L ${cx - 4} ${ly + 72} L ${cx + 14} ${ly + 52} L ${cx + 46} ${ly + 84} Z" fill="#7d9466"/>`;
  m += `<path d="M ${cx + 14} ${ly + 52} L ${cx + 6} ${ly + 61} L ${cx + 12} ${ly + 59} L ${cx + 18} ${ly + 64} L ${cx + 22} ${ly + 60} Z" fill="#f6f1e6"/>`;
  m += `<path d="M ${cx - 46} ${ly + 84} H ${cx + 46}" stroke="#7aa0ad" stroke-width="2"/>`;
  m += text('Горный сбор', cx, ly + 124, { size: 27 });
  m += `<line x1="${cx - 14}" y1="${ly + 142}" x2="${cx + 14}" y2="${ly + 142}" stroke="#7d6a9c" stroke-width="2"/>`;
  m += text('ЧАБРЕЦ · ШИПОВНИК', cx, ly + 166, { font: FONT_SANS, size: 10.5, weight: 600, ls: 1.6, fill: '#6c5a8c' });
  m += text('травяной чай · 80 г', cx, ly + 188, { font: FONT_SANS, size: 11, opacity: 0.7 });
  // загнутый верх с металлической завязкой
  const flap = `M ${x0 - g} ${-h + 10} L ${x0} ${-h} L ${x1} ${-h} L ${x1} ${-h + 54} L ${x0} ${-h + 54} L ${x0 - g} ${-h + 58} Z`;
  m += `<path d="M ${x0 - g} ${-h + 62} L ${x1} ${-h + 60}" stroke="#000" stroke-opacity=".35" stroke-width="7" filter="url(#b2)"/>`;
  m += `<path d="${flap}" fill="${lighter(kraft, 0.06)}"/>`;
  m += `<g clip-path="${S.clip(flap)}"><rect x="${x0 - g}" y="${-h - 5}" width="${w + g + 10}" height="70" filter="url(#texDark)" opacity=".3"/></g>`;
  m += `<path d="M ${x0 - g} ${-h + 32} L ${x1} ${-h + 30}" stroke="#000" stroke-opacity=".12" stroke-width="1.2"/>`;
  const tie = S.lin(metalStops('#a9a7a2'));
  m += `<rect x="${x0 - g - 14}" y="${-h + 20}" width="${w + g + 30}" height="9" rx="2" fill="${tie}"/>`;
  m += `<path d="M ${x0 - g - 14} ${-h + 24} q -8 2 -6 12" fill="none" stroke="#8d8b86" stroke-width="5" stroke-linecap="round"/>`;
  m += `<path d="M ${x1 + 16} ${-h + 24} q 8 2 6 12" fill="none" stroke="#8d8b86" stroke-width="5" stroke-linecap="round"/>`;
  // объём
  m += `<path d="${front}" fill="${S.lin([[0, '#fff', 0.1], [0.4, '#fff', 0], [0.85, '#000', 0.1], [1, '#000', 0.28]], 0, 0, 1, 0)}"/>`;
  m += `<path d="${gusset}" fill="${S.lin([[0, '#fff', 0.15], [1, '#000', 0.1]], 0, 0, 1, 0)}"/>`;
  return m;
}
function issykKulWall(S) {
  const rnd = random(77);
  let m = `<rect width="1200" height="620" fill="${S.lin([[0, '#efe9dd'], [0.55, '#e7e8e1'], [1, '#dfe7e6']])}"/>`;
  m += '<g filter="url(#b4)" opacity=".85">';
  // дальний хребет со снегом
  let ridge = 'M -20 470', snow = '';
  for (let x = -20; x <= 1240; x += between(rnd, 50, 90)) {
    const peak = between(rnd, 318, 395);
    const px = x + between(rnd, 15, 30);
    ridge += ` L ${f(px - between(rnd, 8, 14))} ${f(peak + between(rnd, 10, 18))} L ${f(px)} ${f(peak)} L ${f(px + between(rnd, 10, 18))} ${f(peak + between(rnd, 14, 24))} L ${f(px + between(rnd, 26, 44))} ${f(peak + between(rnd, 40, 70))}`;
    if (peak < 382) {
      const dd = between(rnd, 16, 26);
      snow += `<path d="M ${f(px - dd * 0.9)} ${f(peak + dd)} L ${f(px)} ${f(peak)} L ${f(px + dd)} ${f(peak + dd * 1.1)} L ${f(px + dd * 0.4)} ${f(peak + dd * 0.8)} L ${f(px - dd * 0.1)} ${f(peak + dd * 1.2)} L ${f(px - dd * 0.5)} ${f(peak + dd * 0.85)} Z" fill="#f7f8f6" opacity=".9"/>`;
    }
  }
  ridge += ' L 1240 500 L -20 500 Z';
  m += `<path d="${ridge}" fill="${S.lin([[0, '#a9b7c0'], [1, '#c3ccd0']])}"/>${snow}`;
  // ближние предгорья
  let hills = 'M -20 500';
  for (let x = -20; x <= 1240; x += 120) hills += ` Q ${f(x + 60)} ${f(between(rnd, 440, 470))} ${f(x + 120)} ${f(between(rnd, 478, 492))}`;
  hills += ' L 1240 510 L -20 510 Z';
  m += `<path d="${hills}" fill="#9fae9c" opacity=".85"/>`;
  // озеро
  m += `<rect x="-20" y="500" width="1240" height="120" fill="${S.lin([[0, '#b3c9cb'], [1, '#cfdcd8']])}"/>`;
  for (let i = 0; i < 9; i++) m += `<rect x="${f(between(rnd, 0, 1100))}" y="${f(between(rnd, 510, 590))}" width="${f(between(rnd, 40, 140))}" height="1.6" fill="#fff" opacity=".45"/>`;
  m += '</g>';
  // воздушная дымка: чем ближе к горизонту, тем светлее
  m += `<rect width="1200" height="620" fill="${S.lin([[0, '#f4efe5', 0.1], [0.5, '#f4efe5', 0.2], [0.85, '#f1f1ea', 0.3], [1, '#eef0ea', 0.22]])}"/>`;
  return m;
}

/* ===================== Кофейное оборудование ===================== */
// Воронка-пуровер на стеклянном сервере. (0,0) — середина дна сервера.
function dripperSet(S) {
  let m = '';
  const body = 'M -86 -26 C -104 -36, -110 -90, -104 -128 C -98 -176, -72 -200, -62 -218 L -62 -246 L 62 -246 L 62 -218 C 72 -200, 98 -176, 104 -128 C 110 -90, 104 -36, 86 -26 A 86 26.6 0 0 1 -86 -26 Z';
  // ручка сервера (стекло)
  const handle = 'M 64 -214 C 150 -222, 156 -110, 100 -96';
  m += `<path d="${handle}" fill="none" stroke="#3a2a20" stroke-opacity=".22" stroke-width="18" stroke-linecap="round"/>`;
  m += `<path d="${handle}" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="12" stroke-linecap="round"/>`;
  m += `<path d="${handle}" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="2.5" stroke-linecap="round" transform="translate(-3 -3)"/>`;
  m += `<path d="${body}" fill="#fff" opacity=".14"/>`;
  // кофе внутри
  const level = -96, rl = 104;
  const inner = S.clip('M -80 -30 C -98 -40, -103 -90, -98 -128 C -92 -170, -66 -196, -57 -214 L 57 -214 C 66 -196, 92 -170, 98 -128 C 103 -90, 98 -40, 80 -30 A 80 24.7 0 0 1 -80 -30 Z');
  m += `<g clip-path="${inner}"><rect x="-110" y="${level}" width="220" height="110" fill="${S.lin([[0, '#9a5524'], [0.15, '#4a220e'], [0.6, '#2a1208'], [0.88, '#4a220e'], [1, '#8a4a1c']], 0, 0, 1, 0)}"/>`;
  m += `<ellipse cx="0" cy="${level}" rx="${rl}" ry="${f(rl * SINP)}" fill="${S.rad([[0, '#6b3416'], [0.8, '#3d1c0b'], [1, '#a35f2c']], 0.45, 0.45, 0.6)}"/>`;
  m += `<ellipse cx="-30" cy="${level - 6}" rx="40" ry="6" fill="#fff" opacity=".25" filter="url(#b2)"/></g>`;
  // стекло
  m += `<path d="${body}" fill="${S.lin([[0, '#fff', 0.25], [0.12, '#fff', 0.05], [0.85, '#fff', 0], [1, '#fff', 0.2]], 0, 0, 1, 0)}"/>`;
  m += `<path d="${body}" fill="none" stroke="#4a3a30" stroke-opacity=".35" stroke-width="1.6"/>`;
  m += `<path d="${body}" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="1.6" transform="translate(1.5 0)"/>`;
  m += '<path d="M -92 -150 C -100 -110, -98 -70, -86 -46" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="6" stroke-linecap="round" filter="url(#b1)"/>';
  m += '<path d="M -74 -186 C -82 -176, -86 -168, -90 -160" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="4" stroke-linecap="round"/>';
  m += '<path d="M 90 -150 C 96 -120, 96 -90, 90 -66" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="3" stroke-linecap="round"/>';
  m += `<ellipse cx="0" cy="-246" rx="62" ry="${f(62 * SINP)}" fill="#fff" opacity=".12" stroke="#4a3a30" stroke-opacity=".3" stroke-width="1.4"/>`;
  // носик сервера
  m += '<path d="M -62 -246 Q -78 -250, -82 -244 Q -74 -238, -62 -236" fill="#fff" opacity=".35" stroke="#4a3a30" stroke-opacity=".3" stroke-width="1.2"/>';
  // воронка
  const glaze = '#f3eee7';
  const plate = 78, pry = plate * SINP;
  m += `<ellipse cx="0" cy="-252" rx="${plate}" ry="${f(pry)}" fill="${darker(glaze, 0.28)}"/>`;
  m += `<ellipse cx="0" cy="-259" rx="${plate}" ry="${f(pry)}" fill="${S.lin([[0, lighter(glaze, 0.4)], [1, darker(glaze, 0.08)]], 0, 0, 1, 1)}"/>`;
  m += '<ellipse cx="10" cy="-256" rx="60" ry="14" fill="#2a170c" opacity=".3" filter="url(#b4)"/>';
  const coneTop = -410, rt = 120, rb = 44, coneBot = -264;
  const cone = `M ${-rt} ${coneTop} L ${-rb} ${coneBot} A ${rb} ${f(rb * SINP)} 0 0 0 ${rb} ${coneBot} L ${rt} ${coneTop} A ${rt} ${f(rt * SINP)} 0 0 0 ${-rt} ${coneTop} Z`;
  const dHandle = 'M 82 -362 C 150 -366, 150 -300, 70 -300';
  m += `<path d="${dHandle}" fill="none" stroke="${darker(glaze, 0.3)}" stroke-width="20" stroke-linecap="round"/>`;
  m += `<path d="${dHandle}" fill="none" stroke="${glaze}" stroke-width="14" stroke-linecap="round" transform="translate(-1 -2)"/>`;
  m += `<path d="${cone}" fill="${glaze}"/>`;
  m += `<path d="${cone}" fill="${S.lin(CYL_SOFT, 0, 0, 1, 0)}"/>`;
  m += `<path d="${cone}" fill="${S.lin([[0, '#000', 0], [0.7, '#000', 0], [1, '#000', 0.15]])}"/>`;
  m += '<path d="M -96 -392 L -40 -282" stroke="#fff" stroke-opacity=".85" stroke-width="7" stroke-linecap="round" filter="url(#b2)"/>';
  // кромка, внутри — бумажный фильтр, его гофрированный край выглядывает над задней кромкой
  const ri = rt - 11, rry = rt * SINP, iry = ri * SINP;
  m += `<ellipse cx="0" cy="${coneTop}" rx="${rt}" ry="${f(rry)}" fill="${lighter(glaze, 0.5)}"/>`;
  m += `<ellipse cx="0" cy="${coneTop}" rx="${ri}" ry="${f(iry)}" fill="${S.lin([[0, '#fdfbf6'], [1, '#d6cec1']])}"/>`;
  let pleats = `M ${-ri + 4} ${coneTop}`;
  for (let i = 0; i <= 30; i++) {
    const t = i / 30, x = -(ri - 4) * Math.cos(Math.PI * t), base = coneTop - (ri - 4) * SINP * Math.sin(Math.PI * t);
    pleats += ` L ${f(x)} ${f(base - 15 - (i % 2 ? 1.6 : 0))}`;
  }
  pleats += ` L ${ri - 4} ${coneTop} A ${ri - 4} ${f((ri - 4) * SINP)} 0 0 0 ${-ri + 4} ${coneTop} Z`;
  m += `<path d="${pleats}" fill="#fbf8f1"/><path d="${pleats}" fill="${S.lin([[0, '#000', 0.02], [0.6, '#000', 0.06], [1, '#000', 0.16]], 0, 0, 1, 0)}"/>`;
  for (let i = 1; i < 30; i += 2) {
    const t = i / 30, x = -(ri - 4) * Math.cos(Math.PI * t), base = coneTop - (ri - 4) * SINP * Math.sin(Math.PI * t);
    m += `<path d="M ${f(x)} ${f(base - 19)} L ${f(x * 0.82)} ${f(base + 6)}" stroke="#000" stroke-opacity=".06" stroke-width="1.2"/>`;
  }
  // молотый кофе с «шапкой» после пролива
  const bed = `<ellipse cx="2" cy="${coneTop + 10}" rx="58" ry="13"/>`;
  m += `<ellipse cx="2" cy="${coneTop + 10}" rx="58" ry="13" fill="${S.rad([[0, '#9a6236'], [0.6, '#6a3b1c'], [1, '#4a2611']], 0.45, 0.4, 0.6)}"/>`;
  m += `<g clip-path="${S.clip(bed)}"><rect x="-60" y="${coneTop - 6}" width="124" height="32" filter="url(#texLight)" opacity=".45"/></g>`;
  // передняя половина кромки поверх фильтра
  m += `<path d="M ${-rt} ${coneTop} A ${rt} ${f(rry)} 0 0 0 ${rt} ${coneTop} L ${ri} ${coneTop} A ${ri} ${f(iry)} 0 0 1 ${-ri} ${coneTop} Z" fill="${lighter(glaze, 0.35)}"/>`;
  m += `<path d="M ${-ri} ${coneTop} A ${ri} ${f(iry)} 0 0 0 ${ri} ${coneTop}" fill="none" stroke="#000" stroke-opacity=".12" stroke-width="2"/>`;
  m += `<path d="M ${-rt + 1} ${coneTop} A ${rt - 1} ${f(rry - 0.6)} 0 0 0 ${rt - 1} ${coneTop}" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="2"/>`;
  return m;
}
// Ручная кофемолка: стальной корпус, ореховая крышка, ручка с деревянной рукояткой
function grinder(S) {
  const r = 64, ry = r * SINP;
  const steel = S.lin(metalStops('#a7abb0'), 0, 0, 1, 0);
  const wood = '#6b4428';
  let m = '';
  m += `<path d="${cylinderPath(r, -330, 0)}" fill="${steel}"/>`;
  m += `<g clip-path="${S.clip(cylinderPath(r, -330, 0))}"><rect x="${-r}" y="-360" width="${2 * r}" height="370" filter="url(#texLight)" opacity=".15"/></g>`;
  // рифлёный хват
  m += `<path d="${bandPath(r, -300, -232)}" fill="url(#knurl)" opacity=".55"/>`;
  m += `<path d="${bandPath(r, -300, -232)}" fill="${S.lin(CYL, 0, 0, 1, 0)}" opacity=".7"/>`;
  m += `<path d="${bandPath(r, -302, -299)}" fill="#3a3c3f" opacity=".35"/><path d="${bandPath(r, -233, -230)}" fill="#3a3c3f" opacity=".35"/>`;
  // ореховое кольцо
  const ring = bandPath(r + 1, -206, -150);
  m += `<path d="${ring}" fill="${wood}"/><g clip-path="${S.clip(ring)}"><rect x="${-r}" y="-215" width="${2 * r}" height="80" filter="url(#texWood)" opacity=".8"/></g>`;
  m += `<path d="${ring}" fill="${S.lin(CYL, 0, 0, 1, 0)}"/>`;
  // разъём стакана
  m += `<path d="${bandPath(r, -96, -92)}" fill="#3a3c3f" opacity=".7"/><path d="${bandPath(r, -92, -90)}" fill="#fff" opacity=".5"/>`;
  m += `<path d="${bandPath(r, -12, 0)}" fill="#000" opacity=".15"/>`;
  m += `<g clip-path="${S.clip(cylinderPath(r, -330, 0))}"><rect x="${-r * 0.62}" y="-330" width="9" height="330" fill="#fff" opacity=".55" filter="url(#b2)"/></g>`;
  // деревянная крышка
  const capTop = -352, capR = r + 3;
  m += `<path d="${cylinderPath(capR, capTop, -328)}" fill="${wood}"/>`;
  m += `<g clip-path="${S.clip(cylinderPath(capR, capTop, -328))}"><rect x="${-capR}" y="-380" width="${2 * capR}" height="60" filter="url(#texWood)" opacity=".8"/></g>`;
  m += `<path d="${cylinderPath(capR, capTop, -328)}" fill="${S.lin(CYL, 0, 0, 1, 0)}"/>`;
  m += `<ellipse cx="0" cy="${capTop}" rx="${capR}" ry="${f(capR * SINP)}" fill="${S.lin([[0, '#9a6a44'], [1, '#5a371f']], 0, 0, 1, 1)}"/>`;
  for (let i = 1; i <= 4; i++) m += `<ellipse cx="${i * 2}" cy="${capTop}" rx="${f(capR * (1 - i * 0.2))}" ry="${f(capR * SINP * (1 - i * 0.2))}" fill="none" stroke="#4a2c17" stroke-opacity=".35"/>`;
  // ось и ручка
  m += `<path d="${cylinderPath(9, -374, capTop)}" fill="${steel}"/>`;
  m += `<ellipse cx="0" cy="-374" rx="9" ry="${f(9 * SINP)}" fill="#d8dbde"/>`;
  const arm = 'M -4 -378 C 30 -396, 92 -398, 132 -386';
  m += `<path d="${arm}" fill="none" stroke="#2a2b2d" stroke-opacity=".45" stroke-width="20" stroke-linecap="round" transform="translate(0 3)"/>`;
  m += `<path d="${arm}" fill="none" stroke="#8d9196" stroke-width="16" stroke-linecap="round"/>`;
  m += `<path d="${arm}" fill="none" stroke="#f2f4f6" stroke-width="4" stroke-linecap="round" transform="translate(0 -4)"/>`;
  m += '<path d="M 132 -386 L 132 -404" stroke="#8d9196" stroke-width="8" stroke-linecap="round"/>';
  m += `<ellipse cx="132" cy="-430" rx="20" ry="30" fill="${S.rad([[0, '#a77a52'], [0.6, '#6b4428'], [1, '#3e2414']], 0.35, 0.3, 0.75)}"/>`;
  m += '<ellipse cx="126" cy="-442" rx="5" ry="10" fill="#fff" opacity=".3" filter="url(#b1)"/>';
  m += `<ellipse cx="0" cy="${capTop}" rx="${capR}" ry="${f(capR * SINP)}" fill="none" stroke="#c49a70" stroke-opacity=".6" stroke-width="1.5"/>`;
  return m;
}
function groundCoffee(S, x, y, rx, hgt) {
  const ry = rx * SINP;
  const d = `M ${-rx} 0 C ${f(-rx * 0.65)} ${-hgt * 0.7}, ${f(-rx * 0.25)} ${-hgt}, 0 ${-hgt} C ${f(rx * 0.25)} ${-hgt}, ${f(rx * 0.65)} ${-hgt * 0.7}, ${rx} 0 A ${rx} ${f(ry)} 0 0 1 ${-rx} 0 Z`;
  return `<g transform="translate(${f(x)} ${f(y)})"><ellipse cx="${rx * 0.12}" cy="${ry * 0.3}" rx="${rx * 1.1}" ry="${ry * 0.9}" fill="#1a0c05" opacity=".4" filter="url(#b4)"/>`
    + `<path d="${d}" fill="${S.rad([[0, '#7a4a2c'], [0.6, '#4a2a17'], [1, '#2e180c']], 0.4, 0.25, 0.8)}"/>`
    + `<path d="${d}" filter="url(#texLight)" opacity=".45"/><path d="${d}" filter="url(#texDark)" opacity=".7"/></g>`;
}
// Деревянный совок с горкой зёрен
function scoop(S, rnd, x, y, s) {
  const rx = 80, ry = rx * SINP * 1.25, depth = 46;
  let m = `<g transform="translate(${f(x)} ${f(y)}) scale(${s})">`;
  m += `<ellipse cx="10" cy="4" rx="${rx * 1.1}" ry="${ry * 0.8}" fill="#1f0f06" opacity=".4" filter="url(#b8)"/>`;
  const handle = 'M -60 -40 L -250 -86';
  m += `<path d="${handle}" stroke="#1f0f06" stroke-opacity=".3" stroke-width="22" stroke-linecap="round" transform="translate(6 18)" filter="url(#b4)"/>`;
  m += `<path d="${handle}" stroke="#a7713f" stroke-width="22" stroke-linecap="round"/>`;
  m += `<path d="${handle}" stroke="#d9a76f" stroke-width="5" stroke-linecap="round" transform="translate(0 -6)" opacity=".8"/>`;
  const bowl = `M ${-rx} ${-depth} C ${-rx} ${-depth * 0.2}, ${-rx * 0.5} 0, 0 0 C ${rx * 0.5} 0, ${rx} ${-depth * 0.2}, ${rx} ${-depth} A ${rx} ${f(ry)} 0 0 0 ${-rx} ${-depth} Z`;
  m += `<path d="${bowl}" fill="#b47c48"/><path d="${bowl}" filter="url(#texWood)" opacity=".5"/><path d="${bowl}" fill="${S.lin(CYL, 0, 0, 1, 0)}"/>`;
  m += `<ellipse cx="0" cy="${-depth}" rx="${rx}" ry="${f(ry)}" fill="#7a4e2a"/>`;
  m += beanPile(S, rnd, 0, -depth + 4, rx * 0.86, ry * 0.75, 34, 70, 0.78);
  m += `<path d="M ${-rx} ${-depth} A ${rx} ${f(ry)} 0 0 0 ${rx} ${-depth}" fill="none" stroke="#d6a46e" stroke-width="3"/>`;
  return m + '</g>';
}
// Медный чайник с «гусиной шеей». (0,0) — середина дна.
function kettle(S) {
  const rb = 100, rt = 58, h = 172, yb = -rb * SINP;
  const copper = S.lin([[0, '#4a220f'], [0.08, '#8f4c27'], [0.2, '#ffd3ae'], [0.28, '#e59c69'], [0.45, '#b86a3c'], [0.7, '#7a3d1c'], [0.86, '#4f2510'], [0.94, '#a8653d'], [1, '#5a2c14']], 0, 0, 1, 0);
  let m = '';
  const handle = `M ${rt - 8} ${-h + 22} C ${rb + 70} ${-h + 4}, ${rb + 80} ${yb - 76}, ${rb - 10} ${yb - 46}`;
  m += `<path d="${handle}" fill="none" stroke="#2c1a0f" stroke-width="20" stroke-linecap="round"/>`;
  m += `<path d="${handle}" fill="none" stroke="#5e3b22" stroke-width="13" stroke-linecap="round" transform="translate(-1 -2)"/>`;
  m += `<path d="${handle}" fill="none" stroke="#a87650" stroke-width="3" stroke-linecap="round" transform="translate(-3 -6)" opacity=".7"/>`;
  const spout = `M ${-rb * 0.7} ${f(yb - 30)} C ${-rb - 58} ${f(yb - 34)}, ${-rb - 70} ${-h + 16}, ${-rb - 92} ${-h - 44} C ${-rb - 100} ${-h - 66}, ${-rb - 114} ${-h - 74}, ${-rb - 132} ${-h - 64}`;
  m += `<path d="${spout}" fill="none" stroke="#3e1d0b" stroke-width="16" stroke-linecap="round"/>`;
  m += `<path d="${spout}" fill="none" stroke="#b8693e" stroke-width="11" stroke-linecap="round"/>`;
  m += `<path d="${spout}" fill="none" stroke="#f6c49e" stroke-width="3" stroke-linecap="round" transform="translate(-1 -3)" opacity=".8"/>`;
  const body = `M ${-rt} ${-h} C ${-rt - 28} ${-h + 46}, ${-rb - 6} ${f(yb - 70)}, ${-rb} ${f(yb)} A ${rb} ${f(rb * SINP)} 0 0 0 ${rb} ${f(yb)} C ${rb + 6} ${f(yb - 70)}, ${rt + 28} ${-h + 46}, ${rt} ${-h} A ${rt} ${f(rt * SINP)} 0 0 0 ${-rt} ${-h} Z`;
  m += `<path d="${body}" fill="${copper}"/>`;
  m += `<path d="${body}" fill="${S.lin([[0, '#fff', 0.12], [0.4, '#fff', 0], [1, '#000', 0.25]])}"/>`;
  m += `<path d="M ${-rt - 6} ${-h + 30} C ${-rt - 24} ${-h + 70}, ${-rb + 6} ${f(yb - 60)}, ${-rb + 14} ${f(yb - 18)}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="6" stroke-linecap="round" filter="url(#b2)"/>`;
  m += `<path d="${bandPath(rb * 0.97, yb - 14, yb - 10)}" fill="#3e1d0b" opacity=".3"/>`;
  // пологая крышка во всю ширину горловины, шов — только по передней дуге
  const lr = rt + 3, lry = lr * SINP;
  m += `<path d="${bandPath(rt, -h + 4, -h + 12)}" fill="#3e1d0b" opacity=".25" filter="url(#b2)"/>`;
  const lid = `M ${-lr} ${-h} C ${-lr * 0.95} ${-h - 46}, ${lr * 0.95} ${-h - 46}, ${lr} ${-h} A ${lr} ${f(lry)} 0 0 1 ${-lr} ${-h} Z`;
  m += `<path d="${lid}" fill="${S.rad([[0, '#ffd8b6'], [0.3, '#e59c69'], [0.65, '#b0643a'], [1, '#5e2c13']], 0.36, 0.28, 0.8)}"/>`;
  m += `<path d="M ${-lr} ${-h} A ${lr} ${f(lry)} 0 0 0 ${lr} ${-h}" fill="none" stroke="#7a3d1c" stroke-opacity=".6" stroke-width="1.6"/>`;
  m += `<path d="M ${-lr * 0.6} ${-h - 22} C ${-lr * 0.42} ${-h - 31}, ${-lr * 0.1} ${-h - 35}, ${lr * 0.12} ${-h - 34}" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="3" stroke-linecap="round" filter="url(#b1)"/>`;
  m += `<path d="M -5 ${-h - 32} L -5 ${-h - 40} L 5 ${-h - 40} L 5 ${-h - 32} Z" fill="#2c1a0f"/>`;
  m += `<ellipse cx="0" cy="${-h - 46}" rx="13" ry="10" fill="${S.rad([[0, '#8a5a36'], [1, '#2c1a0f']], 0.35, 0.3, 0.75)}"/>`;
  return m;
}

/* ===================== Чайная церемония: чайник и пиалы ===================== */
const COBALT = '#2c4c9c';
function pakhta(cx, cy, s, sx = 1) {
  let m = `<g transform="translate(${f(cx)} ${f(cy)}) scale(${f(s * sx)} ${f(s)})">`;
  for (let i = 0; i < 4; i++) m += `<path d="M 0 0 C -7 -6, -7 -16, 0 -20 C 7 -16, 7 -6, 0 0 Z" fill="${COBALT}" transform="rotate(${i * 90 + 45})"/>`;
  for (let i = 0; i < 4; i++) m += `<path d="M 0 -15 C 3 -22, 8 -24, 12 -22 C 9 -17, 5 -15, 0 -15 Z" fill="${COBALT}" opacity=".75" transform="rotate(${i * 90})"/>`;
  m += `<circle r="4" fill="#fbf8f2"/><circle r="2" fill="${COBALT}"/>`;
  return m + '</g>';
}
function piala(S, o = {}) {
  const rt = o.r ?? 78, hgt = o.h ?? 74, foot = rt * 0.44, ryT = rt * SINP, ryF = foot * SINP;
  const ty = -hgt;
  const body = `M ${-rt} ${ty} C ${-rt + 2} ${ty + hgt * 0.55}, ${-foot - 16} ${-6}, ${-foot} ${-6} L ${-foot} 0 A ${foot} ${f(ryF)} 0 0 0 ${foot} 0 L ${foot} -6 C ${foot + 16} -6, ${rt - 2} ${ty + hgt * 0.55}, ${rt} ${ty} A ${rt} ${f(ryT)} 0 0 0 ${-rt} ${ty} Z`;
  let m = `<path d="${body}" fill="#f7f3ec"/>`;
  const clip = S.clip(body);
  m += `<g clip-path="${clip}"><path d="${bandPath(rt, ty + 8, ty + 22)}" fill="${COBALT}"/><path d="${bandPath(rt, ty + 26, ty + 28)}" fill="${COBALT}"/>`;
  for (const k of [-0.62, 0, 0.62]) m += pakhta(rt * k, ty + 46 + ryT * Math.sqrt(1 - k * k), 0.8, Math.sqrt(1 - k * k));
  m += `<path d="${bandPath(foot + 4, -10, -6)}" fill="${COBALT}"/></g>`;
  m += `<path d="${body}" fill="${S.lin(CYL_SOFT, 0, 0, 1, 0)}"/>`;
  m += `<ellipse cx="0" cy="${ty}" rx="${rt}" ry="${f(ryT)}" fill="${S.lin([[0, '#fffdf8'], [1, '#d9d2c4']])}"/>`;
  if (o.tea) {
    const open = S.clip(`<ellipse cx="0" cy="${ty}" rx="${rt - 3}" ry="${f(ryT - 1)}"/>`);
    m += `<g clip-path="${open}"><ellipse cx="0" cy="${f(ty + ryT * 0.45)}" rx="${f(rt * 0.86)}" ry="${f(rt * 0.86 * SINP)}" fill="${S.rad([[0, '#d0893c'], [0.7, '#9a5418'], [1, '#6e3a10']], 0.45, 0.4, 0.65)}"/>`;
    m += `<ellipse cx="${f(-rt * 0.3)}" cy="${f(ty + ryT * 0.3)}" rx="${f(rt * 0.25)}" ry="${f(ryT * 0.2)}" fill="#fff" opacity=".3" filter="url(#b1)"/></g>`;
  }
  m += `<ellipse cx="0" cy="${ty}" rx="${rt - 0.8}" ry="${f(ryT - 0.5)}" fill="none" stroke="#c9a24a" stroke-width="2.2"/>`;
  return m;
}
function teapot(S) {
  const body = 'M -58 -14 C -100 -18, -124 -58, -120 -102 C -116 -146, -88 -176, -60 -184 L 60 -184 C 88 -176, 116 -146, 120 -102 C 124 -58, 100 -18, 58 -14 A 58 17.9 0 0 1 -58 -14 Z';
  let m = '';
  const handle = 'M 108 -150 C 182 -160, 186 -64, 106 -56';
  m += `<path d="${handle}" fill="none" stroke="#c9c1b3" stroke-width="20" stroke-linecap="round"/>`;
  m += `<path d="${handle}" fill="none" stroke="#f7f3ec" stroke-width="13" stroke-linecap="round" transform="translate(-1 -2)"/>`;
  m += `<path d="${handle}" fill="none" stroke="${COBALT}" stroke-width="2.4" stroke-dasharray="2 9" transform="translate(-1 -2)"/>`;
  const spout = 'M -108 -120 C -146 -122, -164 -150, -186 -188 L -198 -182 C -182 -140, -156 -96, -112 -64 Z';
  m += `<path d="${spout}" fill="#f2ede4"/><path d="${spout}" fill="${S.lin([[0, '#fff', 0.3], [1, '#000', 0.18]], 0, 0, 1, 1)}"/>`;
  m += '<ellipse cx="-192" cy="-185" rx="7" ry="3.5" fill="#d9d2c4" stroke="#c9a24a" stroke-width="1.6" transform="rotate(-25 -192 -185)"/>';
  m += `<path d="${body}" fill="#f7f3ec"/>`;
  m += `<g clip-path="${S.clip(body)}">`;
  m += `<path d="${bandPath(116, -150, -142)}" fill="${COBALT}"/><path d="${bandPath(118, -62, -54)}" fill="${COBALT}"/>`;
  for (const k of [-0.72, -0.36, 0, 0.36, 0.72]) m += pakhta(118 * k, -100 + 36 * Math.sqrt(1 - k * k) * 0.5, 1.15, Math.sqrt(1 - k * k));
  m += `<path d="${bandPath(62, -24, -16)}" fill="${COBALT}"/></g>`;
  m += `<path d="${body}" fill="${S.lin(CYL_SOFT, 0, 0, 1, 0)}"/>`;
  m += '<path d="M -98 -150 C -114 -120, -114 -80, -100 -50" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="7" stroke-linecap="round" filter="url(#b2)"/>';
  m += `<ellipse cx="0" cy="-184" rx="60" ry="${f(60 * SINP)}" fill="#e7e0d3"/>`;
  const lid = `M -54 -186 C -50 -222, 50 -222, 54 -186 A 54 ${f(54 * SINP)} 0 0 1 -54 -186 Z`;
  m += `<path d="${lid}" fill="#f7f3ec"/><path d="${lid}" fill="${S.lin([[0, '#fff', 0.3], [1, '#000', 0.16]], 0, 0, 1, 1)}"/>`;
  m += `<path d="M -40 -200 C -30 -212, 30 -212, 40 -200" fill="none" stroke="${COBALT}" stroke-width="4"/>`;
  m += `<ellipse cx="0" cy="-224" rx="12" ry="10" fill="${S.rad([[0, '#fff'], [1, '#d6cfc1']], 0.35, 0.3, 0.75)}" stroke="#c9a24a" stroke-width="1.5"/>`;
  m += `<path d="M -54 -186 A 54 ${f(54 * SINP)} 0 0 0 54 -186" fill="none" stroke="#c9a24a" stroke-width="2.2"/>`;
  m += `<path d="M -60 -184 A 60 ${f(60 * SINP)} 0 0 0 60 -184" fill="none" stroke="#c9a24a" stroke-width="1.6" opacity=".8"/>`;
  return m;
}

/* ===================== Палитры фонов ===================== */
const BG = {
  coffee: { wall: ['#efe0cb', '#dcc2a2'], floor: ['#e2c9a8', '#c6a47f'], glow: '#fff6e8' },
  ethiopia: { wall: ['#f3e8c8', '#e5cf9a'], floor: ['#e9d4a0', '#d0b178'], glow: '#fffbe6' },
  colombia: { wall: ['#eedac4', '#d6b591'], floor: ['#dcbc97', '#bd946d'], glow: '#fff3e2' },
  brazil: { wall: ['#ebe7c9', '#d3cf9f'], floor: ['#d9d3a2', '#bab37c'], glow: '#fffbe8' },
  espresso: { wall: ['#3d2c23', '#21170f'], floor: ['#2e2017', '#140c07'], glow: '#f2883a', glowA: 0.4, sideLight: 0.04, floorGlow: 0.1, floorGlowColor: '#f2883a' },
  tea: { wall: ['#e6e8d6', '#c9d0b0'], floor: ['#d3d6b8', '#b0b792'], glow: '#fbfdf0' },
  assam: { wall: ['#efe0d0', '#d8b99d'], floor: ['#ddc0a2', '#be9a7a'], glow: '#fff4e6' },
  mountain: { wall: ['#efe9dd', '#dfe7e6'], floor: ['#e8ddca', '#cdbd9f'], glow: '#fffdf6', glowA: 0.25 },
  sweets: { wall: ['#f2e2d6', '#ddbca8'], floor: ['#e2c4b0', '#c69f88'], glow: '#fff6ee' },
  honey: { wall: ['#f4e9d2', '#e0c99e'], floor: ['#e6cfa3', '#caad80'], glow: '#fffaea' },
  gear: { wall: ['#e8e3dc', '#cbc1b4'], floor: ['#d4c9ba', '#b2a492'], glow: '#fffdf8' },
  gifts: { wall: ['#f0dfd4', '#d9b8a6'], floor: ['#dcbba8', '#bd9580'], glow: '#fff5ee' },
};

/* ===================== Сцены ===================== */
const SCENES = {};
function scene(name, file, draw, extra = {}) {
  SCENES[name] = { name, file, draw, w: extra.w ?? 1200, h: extra.h ?? 900, format: extra.format ?? 'jpeg' };
}

// Неглубокая керамическая тарелочка (для дегустации чая)
function dish(S, x, y, r, color = '#efe8dc') {
  const ry = r * SINP, depth = r * 0.12;
  let m = `<g transform="translate(${f(x)} ${f(y)})">`;
  m += `<ellipse cx="${f(r * 0.08)}" cy="${f(ry * 0.15)}" rx="${f(r * 0.98)}" ry="${f(ry * 0.8)}" fill="#2a160b" opacity=".35" filter="url(#b4)"/>`;
  m += `<ellipse cx="0" cy="${f(-depth * 0.35)}" rx="${f(r * 0.97)}" ry="${f(ry * 1.02)}" fill="${darker(color, 0.22)}"/>`;
  m += `<ellipse cx="0" cy="${f(-depth)}" rx="${r}" ry="${f(ry)}" fill="${S.lin([[0, lighter(color, 0.4)], [1, darker(color, 0.06)]], 0, 0, 1, 1)}"/>`;
  m += `<ellipse cx="0" cy="${f(-depth + 2)}" rx="${f(r * 0.8)}" ry="${f(ry * 0.8)}" fill="${S.lin([[0, darker(color, 0.12)], [1, lighter(color, 0.25)]])}"/>`;
  m += `<ellipse cx="0" cy="${f(-depth)}" rx="${r - 1.5}" ry="${f(ry - 1)}" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="1.6"/>`;
  return m + '</g>';
}

// --- Кофе: пакет в центре, вокруг — вкусовые ноты сорта
function coffeeScene(cfg) {
  return () => {
    const S = new Scene(), rnd = random(cfg.seed);
    backdrop(S, { ...cfg.bg, glowX: 540, glowY: 420 });
    S.add(floorShadow(540, 812, 228, { opacity: cfg.bag.dark ? 0.75 : 0.5 }));
    S.add(placed(S, pouch(S, cfg.bag), 540, 812, 1.12, { opacity: cfg.bag.dark ? 0.55 : 0.3 }));
    cfg.front(S, rnd);
    finish(S, cfg.finish);
    return S;
  };
}
scene('coffee-ethiopia', 'catalog/photos/coffee-ethiopia.jpg', coffeeScene({
  seed: 11, bg: BG.ethiopia, bag: BAGS.ethiopia,
  front(S, rnd) {
    S.add(floorShadow(950, 820, 48, { opacity: 0.4 }), lemonSlice(S, 950, 770, 52, -12));
    S.add(floorShadow(844, 824, 62, { opacity: 0.45 }), lemonSlice(S, 844, 758, 66, 8));
    S.add(leaf(S, 1112, 852, 76, 200, '#5d7a3a'), leaf(S, 992, 864, 64, -15, '#68863f'));
    S.add(jasmine(S, 1042, 842, 32, 10), jasmine(S, 774, 866, 28, -20));
    S.add(leaf(S, 232, 860, 62, -25, '#5d7a3a'), jasmine(S, 274, 848, 27, 30));
    S.add(beanScatter(S, rnd, [[380, 874], [424, 888], [612, 880], [656, 893], [892, 888], [934, 878], [1142, 886], [186, 888], [540, 895], [1170, 854], [702, 874]]));
  },
}));
scene('coffee-colombia', 'catalog/photos/coffee-colombia.jpg', coffeeScene({
  seed: 12, bg: BG.colombia, bag: BAGS.colombia,
  front(S, rnd) {
    S.add(chocolate(S, 874, 832, { w: 132, d: 92, h: 17, yaw: 0.35, cols: 3, rows: 2, color: '#3f2215' }));
    S.add(chocolate(S, 998, 806, { w: 94, d: 88, h: 17, yaw: -0.5, cols: 2, rows: 2, color: '#3f2215' }));
    S.add(hazelnut(S, 1088, 848, 23, 12), hazelnut(S, 800, 874, 21, -18), hazelnut(S, 1138, 882, 20, 30), hazelnut(S, 268, 864, 22, -8));
    S.add(caramelCube(S, 975, 880, 48, 0.4), caramelCube(S, 206, 886, 40, -0.3));
    S.add(beanScatter(S, rnd, [[380, 876], [428, 890], [612, 878], [658, 892], [704, 876], [1036, 890], [1160, 846], [540, 895], [330, 890]]));
  },
}));
scene('coffee-brazil', 'catalog/photos/coffee-brazil.jpg', coffeeScene({
  seed: 13, bg: BG.brazil, bag: BAGS.brazil,
  front(S, rnd) {
    S.add(chocolate(S, 940, 808, { w: 124, d: 86, h: 16, yaw: -0.3, cols: 3, rows: 2, color: '#6b3f25' }));
    S.add(peanut(S, 836, 854, 1.3, -18), peanut(S, 1048, 862, 1.25, 22), peanut(S, 252, 864, 1.2, 28));
    S.add(peanutKernel(S, 928, 878, 1.25, 10, true), peanutKernel(S, 964, 890, 1.25, -30), peanutKernel(S, 1120, 884, 1.2, 40), peanutKernel(S, 346, 888, 1.2, -15, true), peanutKernel(S, 1150, 846, 1.15, 70));
    S.add(beanScatter(S, rnd, [[400, 876], [612, 878], [658, 892], [712, 874], [186, 880], [540, 895], [1080, 820]]));
  },
}));
scene('coffee-espresso', 'catalog/photos/coffee-espresso.jpg', coffeeScene({
  seed: 14, bg: BG.espresso, bag: { ...BAGS.espresso, rim: '#f39a4a', rimOpacity: 0.32 }, finish: { vignette: 0.5, vignetteColor: '#080402', grain: 0.24 },
  front(S, rnd) {
    S.add(floorShadow(900, 840, 156, { opacity: 0.6, color: '#000' }));
    S.add(placed(S, cup(S, { rt: 70, rb: 44, h: 78, saucer: 132, color: '#f5f0e8', liquid: S.rad([[0, '#c88a4c'], [0.55, '#a5622e'], [1, '#6a3414']], 0.45, 0.45, 0.6), crema: true }), 900, 840, 1.14, { opacity: 0.35 }));
    S.add(beanScatter(S, rnd, [[384, 876], [430, 890], [612, 878], [660, 892], [706, 872], [1110, 882], [1150, 856], [196, 884], [540, 895], [250, 862]], 0.85, [3, 1]));
  },
}));

// --- Чай
function teaTin(title, sub, color, lid, labelBg = CREAM) {
  return {
    r: 122, h: 300, color, lid, rim: '#c9a35a',
    label: { span: [-236, -70], bg: labelBg, lines: [
      { s: 'ЗЕРНО', y: -196, font: FONT_BRAND, size: 18, weight: 600, ls: 7 },
      { s: title, y: -142, size: 44 },
      { s: sub, y: -112, size: 16, italic: true, opacity: 0.8 },
      { s: '100 г', y: -88, font: FONT_SANS, size: 12, ls: 2, opacity: 0.7 },
    ] },
  };
}
scene('tea-sencha', 'catalog/photos/tea-sencha.jpg', () => {
  const S = new Scene(), rnd = random(21);
  backdrop(S, { ...BG.tea, glowX: 500, glowY: 420 });
  S.add(floorShadow(470, 812, 178, { opacity: 0.5 }));
  S.add(placed(S, tin(S, teaTin('Сенча', 'японский зелёный чай', '#8ea17a', '#7f9370')), 470, 812, 1.4, { opacity: 0.28 }));
  S.add(dish(S, 884, 852, 172));
  S.add(senchaHeap(S, rnd, 884, 828, 120, 26, 54, 680));
  S.add(looseNeedles(S, rnd, [[700, 876], [744, 890], [1062, 878], [1100, 862], [1030, 892], [236, 872], [280, 888]]));
  S.add(leaf(S, 1100, 836, 74, 205, '#6f8c45'));
  finish(S);
  return S;
});
scene('tea-assam', 'catalog/photos/tea-assam.jpg', () => {
  const S = new Scene(), rnd = random(22);
  backdrop(S, { ...BG.assam, glowX: 520, glowY: 420 });
  S.add(floorShadow(430, 812, 178, { opacity: 0.5 }));
  S.add(placed(S, tin(S, teaTin('Ассам', 'индийский чёрный чай', '#7a2c24', '#6a241d', '#f1e4cf')), 430, 812, 1.4, { opacity: 0.28 }));
  S.add(floorShadow(872, 848, 176, { opacity: 0.45 }));
  S.add(placed(S, cup(S, { rt: 96, rb: 58, h: 96, saucer: 158, color: '#f7f2ea', liquid: S.rad([[0, '#9c3e14'], [0.6, '#6a240a'], [1, '#3e1405']], 0.45, 0.4, 0.65) }), 872, 848, 1.18, { opacity: 0.25 }));
  S.add(steam(S, 872, 700, 190, rnd));
  S.add(blackTea(S, rnd, [[650, 872], [680, 888], [712, 876], [1090, 880], [1120, 892], [1150, 866], [190, 878], [236, 890], [632, 895], [1160, 893]]));
  finish(S);
  return S;
});
scene('tea-mountain', 'catalog/photos/tea-mountain.jpg', () => {
  const S = new Scene(), rnd = random(23);
  backdrop(S, { wall: BG.mountain.wall, floor: ['#dcc6a3', '#b99a72'], horizon: 600, table: true, extraWall: issykKulWall(S), glow: '#fffdf6', glowA: 0.2, glowX: 560, glowY: 420, sideLight: 0.08, floorGlow: 0.12 });
  S.add(floorShadow(560, 832, 200, { opacity: 0.45 }));
  S.add(placed(S, paperBag(S), 560, 832, 1.22, { opacity: 0.26 }));
  S.add(thyme(S, rnd, 800, 884, 200, 72), thyme(S, rnd, 836, 862, 170, 58));
  S.add(rosehip(S, 968, 872, 1.3, 20), rosehip(S, 1010, 892, 1.2, -30), rosehip(S, 930, 894, 1.1, 60));
  S.add(chamomile(S, 1092, 866, 28), chamomile(S, 252, 870, 26), chamomile(S, 316, 892, 22));
  S.add(thyme(S, rnd, 214, 896, 160, -62));
  finish(S, { vignette: 0.3 });
  return S;
});

// --- Сладости
scene('sweets-brownie', 'catalog/photos/sweets-brownie.jpg', () => {
  const S = new Scene(), rnd = random(31);
  backdrop(S, { ...BG.sweets, glowX: 600, glowY: 430 });
  S.zoom(600, 830, 1.55);
  const paper = [[260, 700], [930, 672], [1010, 870], [190, 890]];
  S.add(`<path d="${roughPath(paper, 2, 14, rnd)}" fill="#2a160b" opacity=".2" filter="url(#b8)" transform="translate(6 8)"/>`);
  S.add(`<path d="${roughPath(paper, 2, 14, rnd)}" fill="${S.lin([[0, '#fbf6ec'], [1, '#ece2d0']], 0, 0, 1, 1)}"/>`);
  S.add('<path d="M 420 690 L 380 880" stroke="#000" stroke-opacity=".06" stroke-width="10" filter="url(#b4)"/><path d="M 760 680 L 820 878" stroke="#fff" stroke-opacity=".5" stroke-width="6" filter="url(#b4)"/>');
  S.add('<ellipse cx="520" cy="760" rx="150" ry="40" fill="#2a160b" opacity=".35" filter="url(#b8)"/>');
  S.add(brownie(S, rnd, 510, 752, { w: 180, d: 170, h: 66, yaw: 0.32 }));
  S.add(brownie(S, rnd, 512, 752, { w: 170, d: 160, h: 64, yaw: 0.12, y0: 66, walnut: true }));
  S.add('<ellipse cx="770" cy="830" rx="130" ry="34" fill="#2a160b" opacity=".35" filter="url(#b8)"/>');
  S.add(brownie(S, rnd, 760, 822, { w: 170, d: 160, h: 64, yaw: -0.42, walnut: true }));
  S.add(walnut(S, 350, 826, 1.05, -20), walnut(S, 920, 752, 0.95, 30), walnut(S, 905, 862, 0.8, 70));
  for (let i = 0; i < 16; i++) {
    const x = between(rnd, 320, 960), y = between(rnd, 800, 880);
    S.add(`<path d="${roughPath([[x, y], [x + 6, y - 2], [x + 7, y + 4], [x + 1, y + 5]], 1.2, 3, rnd)}" fill="#3b2216"/>`);
  }
  finish(S);
  return S;
});
scene('sweets-almond', 'catalog/photos/sweets-almond.jpg', () => {
  const S = new Scene(), rnd = random(32);
  backdrop(S, { ...BG.sweets, glowX: 600, glowY: 420 });
  S.zoom(600, 830, 1.28);
  const yaw = -0.24;
  S.add(floorShadow(580, 800, 270, { opacity: 0.45, ry: 50 }));
  S.add(leaningLid(S, 580, 800, {
    w: 456, hgt: 316, t: 30, zb: -175, tilt: 0.2, yaw, color: '#4a2c20',
    face: text('ЗЕРНО', 228, 70, { font: FONT_BRAND, size: 26, weight: 600, ls: 10, fill: '#efe2cc' })
      + text('Миндальное', 228, 130, { size: 42, fill: '#efe2cc' })
      + text('печенье', 228, 168, { size: 30, italic: true, fill: '#efe2cc', opacity: 0.85 }),
  }));
  S.add(openBox(S, 580, 800, {
    w: 440, d: 300, h: 58, t: 7, yaw, outer: '#4a2c20', inner: '#efe4d2',
    contents: (P) => {
      let m = '';
      // нижний слой 4×3 и верхний 3×2 вразбежку — коробка полная, купола видны над бортом
      const lower = [], upper = [];
      for (let rI = 0; rI < 3; rI++) for (let cI = 0; cI < 4; cI++) lower.push([-160 + cI * 106.7, -95 + rI * 95]);
      for (let rI = 0; rI < 2; rI++) for (let cI = 0; cI < 3; cI++) upper.push([-110 + cI * 110 + (rI ? 18 : -18), -50 + rI * 100]);
      for (const [cx, cz] of lower) { const p = P(cx, 7, cz); m += amaretto(S, rnd, p[0], p[1], 46); }
      for (const [cx, cz] of upper) { const p = P(cx, 30, cz); m += amaretto(S, rnd, p[0], p[1], 48); }
      return m;
    },
    frontDecor: (P) => { const a = P(-180, 34, 150), b = P(180, 34, 150); return `<path d="M ${f(a[0])} ${f(a[1])} L ${f(b[0])} ${f(b[1])}" stroke="#c9a46a" stroke-width="1.5" opacity=".6"/>`; },
  }));
  S.add(amaretto(S, rnd, 930, 868, 44), amaretto(S, rnd, 1005, 836, 40), amaretto(S, rnd, 262, 850, 42));
  S.add(almond(S, 860, 884, 1, 70), almond(S, 1035, 884, 1, -40), almond(S, 345, 886, 1, 20), almond(S, 985, 800, 0.9, 10));
  finish(S);
  return S;
});
scene('sweets-honey', 'catalog/photos/sweets-honey.jpg', () => {
  const S = new Scene(), rnd = random(33);
  backdrop(S, { ...BG.honey, glowX: 500, glowY: 410 });
  S.add(sainfoin(S, rnd, 860, 790, 210, 26), sainfoin(S, rnd, 930, 800, 180, 46));
  S.add(floorShadow(470, 812, 150, { opacity: 0.45 }));
  S.add(placed(S, honeyJar(S, rnd), 470, 812, 1.48, { opacity: 0.25 }));
  S.add(woodenSpoon(S, 724, 852, -12, 1.3));
  S.add(sainfoin(S, rnd, 220, 890, 190, -64));
  finish(S);
  return S;
});

// --- Посуда и аксессуары
scene('gear-dripper', 'catalog/photos/gear-dripper.jpg', () => {
  const S = new Scene(), rnd = random(41);
  backdrop(S, { ...BG.gear, glowX: 590, glowY: 380 });
  S.add(floorShadow(590, 822, 145, { opacity: 0.45 }));
  S.add(placed(S, dripperSet(S), 590, 822, 1.45, { opacity: 0.2 }));
  S.add(groundCoffee(S, 945, 866, 80, 38));
  S.add(beanScatter(S, rnd, [[836, 880], [1050, 884], [1100, 862], [250, 874], [300, 888], [350, 870]]));
  finish(S);
  return S;
});
scene('gear-mug', 'catalog/photos/gear-mug.jpg', () => {
  const S = new Scene(), rnd = random(42);
  backdrop(S, { ...BG.gear, glowX: 580, glowY: 420 });
  S.add(floorShadow(560, 822, 180, { opacity: 0.5 }));
  S.add(placed(S, mug(S, rnd, { r: 118, h: 244 }), 560, 822, 1.45, { opacity: 0.28 }));
  S.add(beanScatter(S, rnd, [[900, 872], [944, 886], [986, 866], [250, 872], [294, 888], [1050, 888], [200, 890]]));
  finish(S);
  return S;
});
scene('gear-grinder', 'catalog/photos/gear-grinder.jpg', () => {
  const S = new Scene(), rnd = random(43);
  backdrop(S, { ...BG.gear, glowX: 560, glowY: 380 });
  S.add(floorShadow(540, 812, 92, { opacity: 0.55 }));
  S.add(placed(S, grinder(S), 540, 812, 1.44, { opacity: 0.2 }));
  S.add(groundCoffee(S, 840, 858, 86, 40));
  S.add(beanScatter(S, rnd, [[290, 870], [334, 884], [384, 866], [966, 878], [1010, 864], [740, 888], [1060, 886]]));
  finish(S);
  return S;
});

// --- Подарочные наборы
scene('gift-three', 'catalog/photos/gift-three.jpg', () => {
  const S = new Scene(), rnd = random(51);
  backdrop(S, { ...BG.gifts, glowX: 600, glowY: 400 });
  S.zoom(600, 822, 1.1);
  const yaw = -0.14, green = '#33493a';
  S.add(floorShadow(600, 806, 310, { opacity: 0.45, ry: 60 }));
  S.add(leaningLid(S, 600, 806, {
    w: 580, hgt: 430, t: 34, zb: -228, tilt: 0.17, yaw, color: green,
    face: text('ЗЕРНО', 290, 52, { font: FONT_BRAND, size: 24, weight: 600, ls: 10, fill: '#d8b66a' })
      + text('Три страны', 290, 112, { size: 54, fill: '#e6c87e' })
      + text('ЭФИОПИЯ · КОЛУМБИЯ · БРАЗИЛИЯ', 290, 142, { font: FONT_SANS, size: 13, weight: 600, ls: 2.4, fill: '#d8b66a', opacity: 0.9 })
      + '<rect x="452" y="0" width="34" height="430" fill="#efe2cc" opacity=".92"/>',
  }));
  S.add(openBox(S, 600, 806, {
    w: 560, d: 420, h: 140, t: 9, yaw, outer: green, inner: '#d9bf98',
    contents: (P) => {
      // картонный ложемент почти вровень с бортом, в нём стоят три пакета
      const iy = 112, hw = 271, hd = 201;
      const plate = [P(-hw, iy, -hd), P(hw, iy, -hd), P(hw, iy, hd), P(-hw, iy, hd)];
      let m = `<path d="${pts(plate)}" fill="${S.lin([[0, '#c49a6a'], [1, '#d9b98a']])}"/>`;
      m += `<g clip-path="${S.clip(pts(plate))}"><rect ${bboxAttrs(bbox(plate))} filter="url(#texDark)" opacity=".2"/></g>`;
      const back = P(-hw, iy, -hd), back2 = P(hw, iy, -hd);
      m += `<path d="M ${f(back[0])} ${f(back[1])} L ${f(back2[0])} ${f(back2[1])}" stroke="#000" stroke-opacity=".3" stroke-width="10" filter="url(#b4)"/>`;
      for (const [key, bx, rot] of [['ethiopia', -172, -3], ['colombia', 0, 1], ['brazil', 172, 3]]) {
        const p = P(bx, iy, 30);
        m += `<ellipse cx="${f(p[0] + 8)}" cy="${f(p[1] + 2)}" rx="92" ry="13" fill="#2a160b" opacity=".45" filter="url(#b4)"/>`;
        m += `<g transform="translate(${f(p[0])} ${f(p[1] + 4)}) rotate(${rot}) scale(0.44)">${pouch(S, BAGS[key])}</g>`;
      }
      return m;
    },
  }));
  S.add(beanScatter(S, rnd, [[220, 870], [262, 884], [1000, 880], [1046, 866]]));
  finish(S);
  return S;
});
scene('gift-tea', 'catalog/photos/gift-tea.jpg', () => {
  const S = new Scene();
  backdrop(S, { ...BG.gifts, glowX: 600, glowY: 400 });
  S.zoom(600, 840, 1.18);
  const yaw = -0.1, teal = '#2f4a46';
  S.add(floorShadow(600, 806, 330, { opacity: 0.45, ry: 54 }));
  S.add(leaningLid(S, 600, 806, {
    w: 630, hgt: 350, t: 30, zb: -186, tilt: 0.17, yaw, color: teal,
    face: text('ЗЕРНО', 315, 56, { font: FONT_BRAND, size: 24, weight: 600, ls: 10, fill: '#d8b66a' })
      + text('Чайная церемония', 315, 114, { size: 46, fill: '#e6c87e' })
      + '<path d="M 255 136 H 375" stroke="#d8b66a" stroke-width="1.6"/>',
  }));
  S.add(openBox(S, 600, 806, {
    w: 620, d: 340, h: 80, t: 9, yaw, outer: teal, inner: '#efe4d0',
    innerDecor: (P) => {
      const a = P(-230, 9, -60), b = P(230, 9, 120), c = P(-100, 9, 140);
      return `<path d="M ${f(a[0])} ${f(a[1])} Q ${f(c[0])} ${f(c[1] - 30)} ${f(b[0])} ${f(b[1])}" stroke="#fff" stroke-opacity=".5" stroke-width="18" fill="none" filter="url(#b8)"/>`;
    },
    contents: (P) => {
      let m = '';
      const pot = P(-132, 9, -16), p1 = P(148, 9, -72), p2 = P(222, 9, 72);
      m += `<ellipse cx="${f(p1[0] + 10)}" cy="${f(p1[1] + 4)}" rx="82" ry="16" fill="#2a160b" opacity=".3" filter="url(#b4)"/>`;
      m += `<g transform="translate(${f(p1[0])} ${f(p1[1])})">${piala(S, { r: 76, h: 72 })}</g>`;
      m += `<ellipse cx="${f(pot[0] + 16)}" cy="${f(pot[1] + 4)}" rx="130" ry="24" fill="#2a160b" opacity=".35" filter="url(#b8)"/>`;
      m += `<g transform="translate(${f(pot[0])} ${f(pot[1])})">${teapot(S)}</g>`;
      m += `<ellipse cx="${f(p2[0] + 10)}" cy="${f(p2[1] + 4)}" rx="82" ry="16" fill="#2a160b" opacity=".3" filter="url(#b4)"/>`;
      m += `<g transform="translate(${f(p2[0])} ${f(p2[1])})">${piala(S, { r: 76, h: 72, tea: true })}</g>`;
      return m;
    },
  }));
  finish(S);
  return S;
});

// --- Обложки разделов: композиция + одно слово
function sectionWord(S, word) {
  S.add(text(word, 84, 168, { anchor: 'start', size: 96, fill: INK, attrs: 'letter-spacing="-1"' }));
  S.add(`<rect x="88" y="196" width="56" height="3" fill="${INK}" opacity=".55"/>`);
}
scene('cat-coffee', 'catalog/photos/cat-coffee.jpg', () => {
  const S = new Scene(), rnd = random(61);
  backdrop(S, { ...BG.coffee, glowX: 760, glowY: 420 });
  sectionWord(S, 'Кофе');
  S.add(floorShadow(930, 792, 172, { opacity: 0.45 }));
  S.add(placed(S, pouch(S, BAGS.ethiopia), 930, 792, 0.88, { opacity: 0.28 }));
  S.add(beanPile(S, rnd, 650, 822, 215, 46, 100, 360));
  S.add(scoop(S, rnd, 392, 866, 1.08));
  S.add(beanScatter(S, rnd, [[1090, 858], [1130, 878], [1040, 888], [830, 888], [880, 876], [210, 886], [560, 892], [720, 892]]));
  finish(S);
  return S;
});
scene('cat-tea', 'catalog/photos/cat-tea.jpg', () => {
  const S = new Scene(), rnd = random(62);
  backdrop(S, { ...BG.tea, glowX: 760, glowY: 420 });
  sectionWord(S, 'Чай');
  const short = (title, sub, color, lid) => { const o = teaTin(title, sub, color, lid); o.label.lines = o.label.lines.slice(0, 3); return o; };
  S.add(floorShadow(1030, 786, 108, { opacity: 0.45 }));
  S.add(placed(S, tin(S, short('Сенча', 'зелёный чай', '#8ea17a', '#7f9370')), 1030, 786, 0.84, { opacity: 0.25 }));
  S.add(floorShadow(790, 808, 124, { opacity: 0.5 }));
  S.add(placed(S, tin(S, short('Ассам', 'чёрный чай', '#7a2c24', '#6a241d')), 790, 808, 0.98, { opacity: 0.28 }));
  S.add(floorShadow(520, 852, 100, { opacity: 0.45 }));
  S.add(placed(S, piala(S, { r: 92, h: 86, tea: true }), 520, 852, 1, { opacity: 0.2 }));
  S.add(steam(S, 520, 744, 140, rnd));
  S.add(senchaHeap(S, rnd, 272, 866, 104, 22, 32, 240));
  S.add(thyme(S, rnd, 960, 884, 170, 76));
  S.add(looseNeedles(S, rnd, [[650, 884], [700, 874], [1120, 868], [1160, 884], [400, 888]]));
  finish(S);
  return S;
});
scene('cat-sweets', 'catalog/photos/cat-sweets.jpg', () => {
  const S = new Scene(), rnd = random(63);
  backdrop(S, { ...BG.sweets, glowX: 760, glowY: 420 });
  sectionWord(S, 'Сладости');
  S.add(floorShadow(980, 790, 112, { opacity: 0.45 }));
  S.add(placed(S, honeyJar(S, rnd), 980, 790, 1.02, { opacity: 0.22 }));
  S.add('<ellipse cx="716" cy="834" rx="150" ry="38" fill="#2a160b" opacity=".35" filter="url(#b8)"/>');
  S.add(brownie(S, rnd, 704, 826, { w: 196, d: 184, h: 72, yaw: 0.3 }));
  S.add(brownie(S, rnd, 706, 826, { w: 184, d: 172, h: 68, yaw: 0.08, y0: 72, walnut: true }));
  S.add(amaretto(S, rnd, 420, 852, 52), amaretto(S, rnd, 508, 880, 48), amaretto(S, rnd, 326, 882, 46));
  S.add(walnut(S, 880, 878, 0.95, 20), almond(S, 600, 888, 1.1, 60), almond(S, 1130, 876, 1.1, -30), walnut(S, 236, 862, 0.85, -30));
  finish(S);
  return S;
});
scene('cat-gear', 'catalog/photos/cat-gear.jpg', () => {
  const S = new Scene(), rnd = random(64);
  backdrop(S, { ...BG.gear, glowX: 760, glowY: 400 });
  sectionWord(S, 'Посуда');
  S.add(floorShadow(1030, 790, 74, { opacity: 0.5 }));
  S.add(placed(S, grinder(S), 1030, 790, 1.12, { opacity: 0.2 }));
  S.add(floorShadow(735, 804, 108, { opacity: 0.45 }));
  S.add(placed(S, dripperSet(S), 735, 804, 1.0, { opacity: 0.18 }));
  S.add(floorShadow(440, 852, 112, { opacity: 0.5 }));
  S.add(placed(S, mug(S, rnd, { r: 118, h: 244 }), 440, 852, 0.8, { opacity: 0.25 }));
  S.add(beanScatter(S, rnd, [[880, 874], [920, 888], [1140, 868], [1170, 886], [210, 884], [610, 888]]));
  finish(S);
  return S;
});
scene('cat-gifts', 'catalog/photos/cat-gifts.jpg', () => {
  const S = new Scene(), rnd = random(65);
  backdrop(S, { ...BG.gifts, glowX: 760, glowY: 420 });
  sectionWord(S, 'Подарки');
  S.add(floorShadow(790, 806, 246, { opacity: 0.5, ry: 48 }));
  S.add(giftBox(S, 790, 806, { w: 410, d: 300, h: 240, yaw: -0.38, color: '#33493a', ribbon: '#efe2cc', ribbonW: 36, bowScale: 1.25 }));
  S.add(floorShadow(1076, 856, 116, { opacity: 0.45, ry: 26 }));
  S.add(giftBox(S, 1076, 856, { w: 200, d: 156, h: 128, yaw: 0.42, color: '#b5714f', ribbon: '#33493a', ribbonW: 20, lidH: 26, bowScale: 0.62 }));
  S.add(floorShadow(450, 852, 100, { opacity: 0.45 }));
  S.add(placed(S, pouch(S, BAGS.colombia), 450, 852, 0.56, { opacity: 0.25 }));
  S.add(beanScatter(S, rnd, [[600, 876], [640, 890], [300, 882], [262, 866], [960, 890]]));
  finish(S);
  return S;
});

// --- Обложка магазина
scene('cover', 'catalog/photos/cover.jpg', () => {
  const S = new Scene(), rnd = random(71);
  backdrop(S, { ...BG.coffee, glowX: 820, glowY: 420, glowR: 560 });
  S.add(mark(126, 222, 104, { bean: '#3b2418', leaf: '#6f8a4e', cut: '#ecdcc4' }));
  S.add(text('Зерно', 74, 428, { anchor: 'start', size: 150, fill: INK, attrs: 'letter-spacing="-2"' }));
  S.add(text('кофе · чай · сладости', 82, 492, { anchor: 'start', font: FONT_SANS, size: 31, ls: 2.5, fill: INK, opacity: 0.78 }));
  S.add(floorShadow(850, 800, 190, { opacity: 0.5 }));
  S.add(placed(S, pouch(S, BAGS.colombia), 850, 800, 0.94, { opacity: 0.3 }));
  S.add(floorShadow(1078, 856, 124, { opacity: 0.45 }));
  S.add(placed(S, cup(S, { rt: 76, rb: 46, h: 78, saucer: 128, color: '#f5f0e8', liquid: S.rad([[0, '#c88a4c'], [0.55, '#a5622e'], [1, '#6a3414']], 0.45, 0.45, 0.6), crema: true }), 1078, 856, 1, { opacity: 0.25 }));
  S.add(steam(S, 1078, 740, 120, rnd));
  S.add(floorShadow(486, 862, 104, { opacity: 0.5 }));
  S.add(placed(S, kettle(S), 486, 862, 1.0, { opacity: 0.25 }));
  S.add(beanPile(S, rnd, 690, 872, 92, 20, 34, 70));
  S.add(beanScatter(S, rnd, [[300, 884], [256, 870], [800, 890], [940, 886], [1170, 888]]));
  finish(S);
  return S;
});

// --- Аватар бота: крупный знак, читается в маленьком круге
scene('avatar', 'assets/avatar.png', () => {
  const S = new Scene(640, 640);
  S.add(`<rect width="640" height="640" fill="${S.rad([[0, '#5a3826'], [0.7, '#3a2318'], [1, '#2a170f']], 0.42, 0.38, 0.75)}"/>`);
  S.add(`<circle cx="320" cy="320" r="292" fill="none" stroke="#e9d9bd" stroke-opacity=".22" stroke-width="3"/>`);
  S.add(mark(320, 330, 390, { bean: '#f1e3c9', leaf: '#a9bd86', cut: '#432a1c' }));
  S.add(`<rect width="640" height="640" filter="url(#grain)" opacity=".18" style="mix-blend-mode:overlay"/>`);
  return S;
}, { w: 640, h: 640, format: 'png' });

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
// Ручной просмотр: demo-photos.html#cover
if (location.hash.length > 1) window.renderScene(decodeURIComponent(location.hash.slice(1)));
