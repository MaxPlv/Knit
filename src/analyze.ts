import type { Chart } from './types.ts';
import { oklab, dist, labOf, type Lab } from './color.ts';
import { WOOLS } from './catalog.ts';
import { STITCH_W, ROW_H } from './types.ts';

export interface Pixels { width: number; height: number; data: Uint8ClampedArray | Uint8Array }
export type Level = 'yes' | 'simplify' | 'no';
export interface Note { good: boolean; text: string }
export interface Verdict { level: Level; grade: number; title: string; notes: Note[] }
export interface Metrics {
  paper: number; borderNoise: number; tone: number; lost: number; changes: number; maxRow: number; specks: number; ink: number;
}
export interface Analysis { chart: Chart | null; verdict: Verdict; metrics: Metrics; woolNames: string[]; counts: number[];
  /** Где на снимке лежит рисунок, доли от 0 до 1. */ box: Box | null }
export interface Options { size: number; colors: number; fill: boolean; base?: string; /** без ограничений размера: для полотна на первом экране */ huge?: boolean; /** сколько клубков обещали человеку, белый считается тоже */ limit?: number }

const MAX_W = 58, MAX_H = 74;
const WHITE: Lab = [1, 0, 0];

/** Рисунок → схема вязания + честная оценка, можно ли такое связать руками. */
export function analyze(src: Pixels, opt: Options): Analysis {
  src = cutSheet(src);
  const { width: W, height: H, data } = src, N = W * H;
  const flat = flattenPaper(src);
  const lab = new Float32Array(N * 3), ink = new Uint8Array(N);
  let paper = 0, strong = 0; const far = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const p = oklab(flat.rgb[i * 3], flat.rgb[i * 3 + 1], flat.rgb[i * 3 + 2]);
    lab[i * 3] = p[0]; lab[i * 3 + 1] = p[1]; lab[i * 3 + 2] = p[2];
    const d = dist(p, flat.bg);
    far[i] = d; if (d > 0.115) ink[i] = 1; else paper++; if (d > 0.27) strong++;
  }
  // Тетрадная клетка: бледные линии тоньше четырёх точек рядом с настоящим рисунком.
  if (strong > N * 0.03) {
    const was = ink.slice(), run = (i: number, d: number) => { let n = 1; for (let k = 1; k < 5 && was[i + k * d]; k++) n++; for (let k = 1; k < 5 && was[i - k * d]; k++) n++; return n; };
    for (let i = 0; i < N; i++) if (was[i] && far[i] < 0.24 && Math.min(run(i, 1), run(i, W)) < 4) { ink[i] = 0; paper++; }
  }
  paper /= N;
  const tone = continuousTone(data, W, H);
  const m: Metrics = { paper, borderNoise: flat.noise, tone, lost: 0, changes: 0, maxRow: 0, specks: 0, ink: 1 - paper };

  // Фотография: нет чистого листа вокруг, зато много плавных переходов и мелкой фактуры.
  const photo = (paper < 0.3 ? 1 : paper < 0.45 ? 0.5 : 0) + (tone > 0.42 ? 1 : tone > 0.3 ? 0.5 : 0) + (flat.noise > 0.09 ? 1 : flat.noise > 0.055 ? 0.5 : 0)
    + (flat.noise > 0.16 && paper < 0.45 ? 0.5 : 0); // край пёстрый и листа почти нет: закат, градиент
  if (photo >= 2) return refuse(m, 'Это фотография, а не рисунок', [
    'Тысячи оттенков и мелкая фактура: в петлях от них останется каша.',
    'Попросите ребёнка нарисовать то же самое фломастером. Получится лучше фото.',
  ]);

  const box = inkBox(ink, W, H);
  if (!box) return refuse(m, 'Рисунок почти не видно', [
    'На листе слишком мало линий или они очень бледные.',
    'Обведите контур фломастером и сфотографируйте при дневном свете.',
  ]);

  // Клетка схемы повторяет пропорции настоящей петли, иначе кот на свитере сплющится.
  const ratio = (box.h / box.w) * (STITCH_W / ROW_H);
  let cw = opt.huge ? opt.size : Math.min(MAX_W, opt.size), ch = Math.round(cw * ratio);
  const cap = opt.huge ? 999 : Math.min(MAX_H, Math.round(opt.size * 1.5));
  if (ch > cap) { ch = cap; cw = Math.max(6, Math.round(ch / ratio)); }
  ch = Math.max(6, ch);

  const { centers, label } = cluster(lab, ink, box, W, opt.colors);
  const wool = matchWool(centers);
  // Два серых могли попасть в одну пряжу: это один клубок.
  const same = wool.map(w => wool.indexOf(w)); for (let i = 0; i < N; i++) if (ink[i]) label[i] = same[label[i]];
  const K = centers.length;

  const cells = new Uint8Array(cw * ch);
  const cover = new Float32Array(cw * ch), open = new Float32Array(cw * ch);
  const air = outsidePixels(ink, W, H);
  const votes = new Float32Array(K);
  const pencil = centers.every(c => c[0] > 0.42 && Math.hypot(c[1], c[2]) < 0.045);
  const isDark = centers.map(c => c[0] < 0.5 || pencil);
  const weight = centers.map(c => (c[0] < 0.5 ? 1.9 : 1)); // тёмный контур важнее заливки
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const x0 = Math.floor(box.x + (x / cw) * box.w), x1 = Math.max(x0 + 1, Math.floor(box.x + ((x + 1) / cw) * box.w));
    const y0 = Math.floor(box.y + (y / ch) * box.h), y1 = Math.max(y0 + 1, Math.floor(box.y + ((y + 1) / ch) * box.h));
    votes.fill(0); let n = 0, c = 0, dark = 0, out = 0;
    for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
      const i = py * W + px; n++; out += air[i];
      if (ink[i]) { c++; votes[label[i]] += weight[label[i]]; if (isDark[label[i]]) dark++; }
    }
    const k = y * cw + x; cover[k] = dark / n; open[k] = out / n;
    if (c / n > 0.36 || dark / n > 0.17) { let b = 0; for (let j = 1; j < K; j++) if (votes[j] > votes[b]) b = j; cells[k] = b + 1; }
  }

  // Тонкий контур не должен рваться: достраиваем петлю, если по обе стороны от неё линия.
  const dk = (x: number, y: number) => x >= 0 && y >= 0 && x < cw && y < ch && cells[y * cw + x] > 0 && isDark[cells[y * cw + x] - 1] ? cells[y * cw + x] : 0;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const k = y * cw + x; if (cells[k] || cover[k] < 0.06) continue;
    const c = (dk(x - 1, y) || dk(x - 1, y - 1) || dk(x - 1, y + 1)) && (dk(x + 1, y) || dk(x + 1, y - 1) || dk(x + 1, y + 1))
      || (dk(x, y - 1) || dk(x - 1, y - 1) || dk(x + 1, y - 1)) && (dk(x, y + 1) || dk(x - 1, y + 1) || dk(x + 1, y + 1));
    if (c) cells[k] = c;
  }

  // Глаза: маленькое белое пятно в тёмном контуре легко зарастает, поэтому возвращаем самые светлые его петли.
  const keepEyes = (white: number) => {
    const area = (box.w * box.h) / (cw * ch);
    for (const r of regions(ink, W, H, i => !ink[i] && !air[i])) {
      if (r.length < area * 1.5 || r.length > area * 90) continue;
      let dark = 0, all = 0; const part = new Map<number, number>();
      for (const i of r) {
        for (const q of [i - 3, i + 3, i - 3 * W, i + 3 * W]) if (q >= 0 && q < ink.length && ink[q]) { all++; if (isDark[label[q]]) dark++; }
        const x = Math.floor((((i % W) - box.x) / box.w) * cw), y = Math.floor((((i / W | 0) - box.y) / box.h) * ch);
        if (x >= 0 && y >= 0 && x < cw && y < ch) part.set(y * cw + x, (part.get(y * cw + x) ?? 0) + 1 / area);
      }
      if (!all || dark / all < 0.62) continue;
      const best = [...part].sort((a, b) => b[1] - a[1]);
      best.forEach(([k, v], n) => {
        if (v < (n ? 0.5 : 0.3)) return;
        if (!white) { palette.push('#f5f1e8'); names.push('белый'); white = palette.length; }
        cells[k] = white;
      });
    }
    return white;
  };

  // Бумага внутри рисунка: просветы от фломастера затягиваем, большие белые места вяжем белым.
  const palette = wool.map(w => WOOLS[w].hex), names = wool.map(w => WOOLS[w].name);
  let white = wool.findIndex(w => WOOLS[w].name === 'белый') + 1;
  const outside = floodOutside(cells, cw, ch);
  for (const hole of regions(cells, cw, ch, k => cells[k] === 0 && !outside[k])) {
    if (hole.reduce((q, k) => q + open[k], 0) / hole.length > 0.3) continue; // просвет между лапами
    const c = around(cells, cw, ch, hole);
    if (hole.length <= 2 || (hole.length <= Math.max(40, cw * ch * 0.0103) && !isDark[c - 1])) for (const k of hole) cells[k] = c;
    else if (opt.fill) {
      if (!white) { palette.push('#f5f1e8'); names.push('белый'); white = palette.length; }
      for (const k of hole) cells[k] = white;
    }
  }
  if (opt.fill) white = keepEyes(white);
  const plain = cells.slice(); // потери считаем до перекраски контура под цвет свитера
  const limit = opt.limit ?? opt.colors;
  if (opt.colors > 2 && new Set(plain.filter(v => v > 0)).size > limit) return analyze(src, { ...opt, limit, colors: opt.colors - 1 });
  if (opt.base) outlineAgainst(opt.base, cells, cw, ch, palette, names);
  // Пылинки и крошки ластика на листе.
  for (const r of regions(cells, cw, ch, k => cells[k] > 0)) if (r.length < 2) for (const k of r) cells[k] = 0;
  // Случайная петля чужого цвета посреди пятна.
  for (let j = 1; j <= palette.length; j++) if (isDark[j - 1] === false) for (const r of regions(cells, cw, ch, k => cells[k] === j)) if (r.length < 3) { const c = around(cells, cw, ch, r); if (c) for (const k of r) cells[k] = c; }

  const chart = compact({ w: cw, h: ch, cells, palette }, names);
  measure(chart.chart, ink, label, box, W, m, chart.map, plain);
  return { chart: chart.chart, woolNames: chart.names, counts: chart.counts, metrics: m, box: { x: box.x / W, y: box.y / H, w: box.w / W, h: box.h / H }, verdict: judge(m, chart.chart, pencil) };
}

function judge(m: Metrics, c: Chart, pencil: boolean): Verdict {
  const notes: Note[] = []; let g = 10;
  const colors = c.palette.length;
  if (pencil) { g -= 3; notes.push({ good: false, text: 'Похоже на карандаш: линии бледные и тонкие. Обведите рисунок фломастером, и он не потеряется.' }); }
  else if (m.lost > 0.3) { g -= 4; notes.push({ good: false, text: 'Много мелочей: часть линий тоньше одной петли и пропадёт. Увеличьте рисунок или обведите главное толще.' }); }
  else if (m.lost > 0.2) { g -= 2; notes.push({ good: false, text: 'Самые тонкие линии станут толще или потеряются.' }); }
  else notes.push({ good: true, text: 'Линии достаточно толстые, все попадают в петли.' });
  if (m.changes > 15) { g -= 4; notes.push({ good: false, text: 'Цвет меняется почти в каждой петле. Нужны пятна крупнее.' }); }
  else if (m.changes > 10.5) { g -= 2; notes.push({ good: false, text: 'Цвет часто меняется, вязать придётся медленно.' }); }
  else notes.push({ good: true, text: 'Крупные пятна цвета: свитер останется мягким с изнанки.' });
  if (m.maxRow > 5) { g -= 2; notes.push({ good: false, text: `До ${m.maxRow} клубков в одном ряду, это очень много. Уменьшите число цветов.` }); }
  else notes.push({ good: true, text: colors === 1 ? 'Хватит одного клубка поверх основного.' : `Хватит ${colors} ${plural(colors, 'клубка', 'клубков', 'клубков')} поверх основного.` });
  if (m.specks > 0.07) { g -= 2; notes.push({ good: false, text: 'Есть россыпь одиночных петель, их вышьем поверх иголкой.' }); }
  g = Math.max(1, Math.min(10, g));
  const level: Level = g >= 7 ? 'yes' : g >= 4 ? 'simplify' : 'no';
  notes.sort((a, b) => +a.good - +b.good);
  return { level, grade: g, notes, title: level === 'yes' ? 'Свяжем' : level === 'simplify' ? 'Свяжем, если упростить' : 'Слишком сложно для петель' };
}

function refuse(m: Metrics, title: string, lines: string[]): Analysis {
  return { chart: null, metrics: m, woolNames: [], counts: [], box: null, verdict: { level: 'no', grade: 2, title, notes: lines.map(text => ({ good: false, text })) } };
}

export const plural = (n: number, one: string, few: string, many: string) => {
  const a = n % 100, b = n % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many;
};

/** Лист лежит на столе: находим самый большой светлый кусок с ровными краями и убираем всё вокруг него. */
function cutSheet(src: Pixels): Pixels {
  const { width: W, height: H, data } = src, S = 4, w = Math.floor(W / S), h = Math.floor(H / S), n = w * h;
  const L = new Float32Array(n), C = new Float32Array(n);
  for (let k = 0; k < n; k++) { const i = (((k / w | 0) * S + 2) * W + (k % w) * S + 2) * 4, p = oklab(data[i], data[i + 1], data[i + 2]); L[k] = p[0]; C[k] = Math.hypot(p[1], p[2]); }
  const top = [...L].sort((a, b) => b - a)[Math.floor(n * 0.08)];
  const light = Uint8Array.from(L, (v, k) => (v > top - 0.16 && C[k] < 0.09 ? 1 : 0));
  const big = regions(light, w, h, k => light[k] > 0).sort((a, b) => b.length - a.length)[0];
  if (!big || big.length < n * 0.12) return src;
  const edge = big.filter(k => k % w === 0 || k % w === w - 1 || k < w || k >= n - w).length;
  if (edge > (w + h) * 2 * 0.3) return src; // лист и так во весь кадр
  // Выпуклая оболочка светлого куска.
  const pts = big.map(k => [k % w, k / w | 0]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (ps: number[][]) => { const o: number[][] = []; for (const p of ps) { while (o.length > 1 && (o[o.length - 1][0] - o[o.length - 2][0]) * (p[1] - o[o.length - 2][1]) - (o[o.length - 1][1] - o[o.length - 2][1]) * (p[0] - o[o.length - 2][0]) <= 0) o.pop(); o.push(p); } o.pop(); return o; };
  const hull = [...half(pts), ...half(pts.reverse())];
  const inside = (x: number, y: number, pad: number) => hull.every((a, i) => { const b = hull[(i + 1) % hull.length], dx = b[0] - a[0], dy = b[1] - a[1], q = Math.hypot(dx, dy) || 1; return (dx * (y - a[1]) - dy * (x - a[0])) / q >= pad; });
  // Лист почти сплошь заполняет оболочку вместе с рисунком; у светлого пятна на фотографии края рваные.
  const isBig = new Uint8Array(n); for (const k of big) isBig[k] = 1;
  const out = new Uint8Array(n); for (const r of regions(isBig, w, h, k => !isBig[k])) if (r.some(k => k % w === 0 || k % w === w - 1 || k < w || k >= n - w)) for (const k of r) out[k] = 1;
  let hullN = 0, gaps = 0; for (let k = 0; k < n; k++) if (inside(k % w, k / w | 0, 1)) { hullN++; if (out[k]) gaps++; }
  if (!hullN || gaps / hullN > 0.05) return src;
  const mean = [0, 1, 2].map(c => { const v = big.map(k => data[(((k / w | 0) * S + 2) * W + (k % w) * S + 2) * 4 + c]).sort((a, b) => a - b); return v[v.length >> 1]; });
  const d = new Uint8ClampedArray(data);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!inside(x / S - 0.5, y / S - 0.5, 2.2)) { const i = (y * W + x) * 4; d[i] = mean[0]; d[i + 1] = mean[1]; d[i + 2] = mean[2]; }
  return { width: W, height: H, data: d };
}

/** Убирает тень от руки и жёлтый свет лампы: делит снимок на освещённость листа. */
function flattenPaper({ width: W, height: H, data }: Pixels) {
  const N = W * H, G = 16, rgb = new Uint8ClampedArray(N * 3);
  const grid = new Float32Array(G * G * 3);
  const bucket: number[][] = [[], [], []];
  for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) {
    bucket.forEach(b => (b.length = 0));
    const x0 = Math.floor((gx / G) * W), x1 = Math.floor(((gx + 1) / G) * W), y0 = Math.floor((gy / G) * H), y1 = Math.floor(((gy + 1) / G) * H);
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { const i = (y * W + x) * 4; for (let c = 0; c < 3; c++) bucket[c].push(data[i + c]); }
    for (let c = 0; c < 3; c++) { bucket[c].sort((a, b) => a - b); grid[(gy * G + gx) * 3 + c] = bucket[c][Math.floor(bucket[c].length * 0.85)] ?? 255; }
  }
  // Край листа: ровный ли он и какого цвета.
  const edge: Lab[] = [];
  const st = Math.max(1, Math.floor(W / 90));
  for (let x = 0; x < W; x += st) for (const y of [2, 6, H - 7, H - 3]) { const i = (y * W + x) * 4; edge.push(oklab(data[i], data[i + 1], data[i + 2])); }
  for (let y = 0; y < H; y += st) for (const x of [2, 6, W - 7, W - 3]) { const i = (y * W + x) * 4; edge.push(oklab(data[i], data[i + 1], data[i + 2])); }
  const med = [0, 1, 2].map(c => edge.map(e => e[c]).sort((a, b) => a - b)[edge.length >> 1]) as Lab;
  const noise = edge.map(e => dist(e, med)).sort((a, b) => a - b)[Math.floor(edge.length * 0.7)];
  const isPaper = med[0] > 0.6 && Math.hypot(med[1], med[2]) < 0.13;
  if (!isPaper) { // цветной картон или снимок без листа
    for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) rgb[i * 3 + c] = data[i * 4 + c];
    return { rgb, bg: med, noise };
  }
  // Там, где лист закрашен целиком, освещённость берём у более светлых соседей.
  const lum = (k: number) => grid[k * 3] + grid[k * 3 + 1] + grid[k * 3 + 2];
  const top = [...Array(G * G).keys()].map(lum).sort((a, b) => b - a)[Math.floor(G * G * 0.1)];
  const okay = Uint8Array.from({ length: G * G }, (_, k) => {
    const p = oklab(grid[k * 3], grid[k * 3 + 1], grid[k * 3 + 2]);
    return lum(k) > top * 0.62 && Math.hypot(p[1] - med[1], p[2] - med[2]) < 0.045 ? 1 : 0;
  });
  const light = new Float32Array(G * G * 3);
  for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) {
    let s = 0; const a = [0, 0, 0];
    for (let j = 0; j < G * G; j++) if (okay[j]) { const d2 = (j % G - gx) ** 2 + ((j / G | 0) - gy) ** 2, w = Math.exp(-d2 / 3) + 1e-6; s += w; for (let c = 0; c < 3; c++) a[c] += w * grid[j * 3 + c]; }
    for (let c = 0; c < 3; c++) light[(gy * G + gx) * 3 + c] = s ? a[c] / s : 245;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const fx = Math.max(0, Math.min(G - 1.001, (x / W) * G - 0.5)), fy = Math.max(0, Math.min(G - 1.001, (y / H) * G - 0.5));
    const ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy, i = y * W + x;
    for (let c = 0; c < 3; c++) {
      const a = light[(iy * G + ix) * 3 + c], b = light[(iy * G + ix + 1) * 3 + c], d = light[((iy + 1) * G + ix) * 3 + c], e = light[((iy + 1) * G + ix + 1) * 3 + c];
      const l = (a * (1 - tx) + b * tx) * (1 - ty) + (d * (1 - tx) + e * tx) * ty;
      rgb[i * 3 + c] = (data[i * 4 + c] / Math.max(40, l)) * 252;
    }
  }
  return { rgb, bg: WHITE, noise };
}

/** Доля точек с плавной сменой тона. У фломастера их мало: либо ровно, либо резкий край. */
function continuousTone(d: Pixels['data'], W: number, H: number) {
  let soft = 0, n = 0; const L = (x: number, y: number) => { const i = (y * W + x) * 4; return 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; };
  for (let y = 2; y < H - 2; y += 2) for (let x = 2; x < W - 2; x += 2) {
    const g = Math.abs(L(x + 1, y) - L(x - 1, y)) + Math.abs(L(x, y + 1) - L(x, y - 1)); n++;
    if (g > 7 && g < 70) soft++;
  }
  return soft / n;
}

function inkBox(ink: Uint8Array, W: number, H: number) {
  // Крупная сетка: отдельные пылинки у края не должны растягивать рамку.
  const S = 8, gw = Math.ceil(W / S), gh = Math.ceil(H / S), g = new Uint16Array(gw * gh);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (ink[y * W + x]) g[(y / S | 0) * gw + (x / S | 0)]++;
  const cells = Uint8Array.from(g, v => (v >= 6 ? 1 : 0));
  const rs = regions(cells, gw, gh, k => cells[k] > 0).sort((a, b) => b.length - a.length);
  if (!rs.length || rs[0].length < 12) return null;
  let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
  for (const r of rs) if (r.length > rs[0].length * 0.02 + 2) for (const k of r) { const x = k % gw, y = k / gw | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  x0 *= S; y0 *= S; x1 = Math.min(W, x1 * S); y1 = Math.min(H, y1 * S);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export type Box = { x: number; y: number; w: number; h: number };
function cluster(lab: Float32Array, ink: Uint8Array, box: Box, W: number, maxK: number) {
  const LW = 0.62; // нажим фломастера меняет светлоту, но это тот же клубок
  const pts: Lab[] = [];
  const total = box.w * box.h, step = Math.max(1, Math.floor(Math.sqrt(total / 16000)));
  for (let y = box.y; y < box.y + box.h; y += step) for (let x = box.x; x < box.x + box.w; x += step) {
    const i = y * W + x; if (!ink[i]) continue;
    // Размытый край штриха даёт цвета, которых на листе нет: берём только ровные места.
    let e = 0; for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < ink.length) e = Math.max(e, Math.hypot(lab[i * 3] - lab[j * 3], lab[i * 3 + 1] - lab[j * 3 + 1], lab[i * 3 + 2] - lab[j * 3 + 2]));
    if (e < 0.07 || pts.length < 8) pts.push([lab[i * 3] * LW, lab[i * 3 + 1], lab[i * 3 + 2]]);
  }
  let cs: Lab[] = [pts[pts.length >> 1] ?? [0, 0, 0]];
  while (cs.length < 9) { // k-means++ без случайности, чтобы схема не менялась от запуска к запуску
    let far = 0, best = pts[0], n = 0;
    const ds = pts.map(p => Math.min(...cs.map(c => dist(p, c)))).map((d, i) => [d, i] as const).sort((a, b) => b[0] - a[0]);
    [far, n] = ds[Math.floor(ds.length * 0.012)] ?? [0, 0]; best = pts[n];
    if (!best || far < 0.045) break; cs.push([...best]);
  }
  let size: number[] = [];
  for (let it = 0; it < 14; it++) {
    const s = cs.map(() => [0, 0, 0, 0]);
    for (const p of pts) { let b = 0, bd = 9; cs.forEach((c, j) => { const d = dist(p, c); if (d < bd) { bd = d; b = j; } }); s[b][0] += p[0]; s[b][1] += p[1]; s[b][2] += p[2]; s[b][3]++; }
    cs = cs.map((c, j) => (s[j][3] ? [s[j][0] / s[j][3], s[j][1] / s[j][3], s[j][2] / s[j][3]] : c)); size = s.map(q => q[3]);
  }
  // Тёмные оттенки и разный нажим одного фломастера — один клубок.
  const alike = (p: Lab, q: Lab) => {
    const d = dist(p, q), cp = Math.hypot(p[1], p[2]), cq = Math.hypot(q[1], q[2]);
    if (p[0] < 0.42 * LW + 0.02 && q[0] < 0.42 * LW + 0.02) return d * 0.55;
    if (cp > 0.05 && cq > 0.05 && Math.acos(Math.min(1, (p[1] * q[1] + p[2] * q[2]) / cp / cq)) < 0.3) return d * 0.5;
    return d;
  };
  const drop = (j: number, into: number) => {
    const t = size[j] + size[into] || 1; const big = size[into] >= size[j] ? into : j;
    const mix = size[j] / t > 0.25 && size[j] / t < 0.75;
    cs[into] = mix ? [0, 1, 2].map(c => (cs[j][c] * size[j] + cs[into][c] * size[into]) / t) as Lab : cs[big];
    size[into] = t; cs.splice(j, 1); size.splice(j, 1);
  };
  for (;;) { // сливаем похожие, потом редкие, потом лишние
    let a = -1, b = -1, bd = 9;
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) { const d = alike(cs[i], cs[j]); if (d < bd) { bd = d; a = i; b = j; } }
    if (cs.length < 2) break;
    if (bd < 0.085) { size[a] < size[b] ? drop(a, b) : drop(b, a); continue; }
    const sm = size.indexOf(Math.min(...size));
    const near = () => cs.map((c, j) => [j === sm ? 9 : dist(c, cs[sm]), j]).sort((p, q) => p[0] - q[0])[0][1];
    const far = Math.min(...cs.map((c, j) => (j === sm ? 9 : dist(c, cs[sm]))));
    if (size[sm] < pts.length * (far > 0.12 ? 0.004 : 0.015) || cs.length > maxK) { drop(sm, near()); continue; }
    break;
  }
  // Маленькая, но важная деталь вроде розового носа: цвет, которого нет ни в одном клубке.
  const odd: Lab[] = []; let seen = 0;
  for (let y = box.y; y < box.y + box.h; y += 2) for (let x = box.x; x < box.x + box.w; x += 2) {
    const i = y * W + x; if (!ink[i]) continue; seen++;
    const p: Lab = [lab[i * 3] * LW, lab[i * 3 + 1], lab[i * 3 + 2]];
    if (Math.hypot(p[1], p[2]) > 0.1 && Math.min(...cs.map(c => dist(p, c))) > 0.13) odd.push(p);
  }
  let mode: Lab | null = null, best = seen * 0.0025;
  for (let k = 0; k < odd.length; k += Math.ceil(odd.length / 300)) {
    const near = odd.filter(o => dist(o, odd[k]) < 0.05), n = near.length;
    if (n > best) { best = n; mode = [0, 1, 2].map(c => near.reduce((q, o) => q + o[c], 0) / n) as Lab; }
  }
  if (mode && cs.length < 8) cs.push(mode);
  const label = new Uint8Array(ink.length);
  for (let i = 0; i < ink.length; i++) if (ink[i]) { const p: Lab = [lab[i * 3] * LW, lab[i * 3 + 1], lab[i * 3 + 2]]; let bd = 9; for (let j = 0; j < cs.length; j++) { const d = dist(p, cs[j]); if (d < bd) { bd = d; label[i] = j; } } }
  return { centers: cs.map(c => [c[0] / LW, c[1], c[2]] as Lab), label };
}

const WOOL_LAB = WOOLS.map(w => labOf(w.hex));
function matchWool(centers: Lab[]) {
  const used = new Set<number>();
  return centers.map(c => {
    const hue = (w: Lab) => { const ca = Math.hypot(c[1], c[2]), wa = Math.hypot(w[1], w[2]); return ca < 0.045 || wa < 0.03 ? 0 : Math.hypot(c[1] / ca - w[1] / wa, c[2] / ca - w[2] / wa) * 0.16; };
    const order = WOOL_LAB.map((w, i) => [Math.hypot((w[0] - c[0]) * 0.7, w[1] - c[1], w[2] - c[2]) + hue(w), i] as const).sort((a, b) => a[0] - b[0]);
    // Серое остаётся серым, даже если по светлоте ближе телесный.
    const grey = Math.hypot(c[1], c[2]) < 0.03, fit = grey ? order.filter(o => Math.hypot(WOOL_LAB[o[1]][1], WOOL_LAB[o[1]][2]) < 0.03) : order;
    const pick = (fit.find(o => !used.has(o[1]) && (!grey || o[0] < fit[0][0] + 0.12)) ?? fit[0])[1]; used.add(pick); return pick;
  });
}

/** Цвет, который сольётся со свитером, меняем только по наружному краю: глаза и рот остаются как были. */
function outlineAgainst(base: string, cells: Uint8Array, w: number, h: number, palette: string[], names: string[]) {
  const b = labOf(base), was = cells.slice(), n = palette.length;
  for (let j = 1; j <= n; j++) {
    const o = labOf(palette[j - 1]), d = dist(o, b);
    if (d > 0.095 || names[j - 1] === 'белый') continue;
    const others = palette.filter((_, i) => i !== j - 1).map(labOf);
    let best = 0, bs = -9;
    WOOL_LAB.forEach((c, i) => {
      const grey = Math.hypot(c[1], c[2]) < 0.04;
      const s = Math.min(0.3, dist(c, b)) + Math.min(0.2, ...others.map(q => dist(q, c))) * 0.4 - (grey ? 0.10 : Math.hypot(c[1] - o[1], c[2] - o[2]) * 0.9);
      if (s > bs) { bs = s; best = i; }
    });
    let to = names.indexOf(WOOLS[best].name) + 1;
    if (!to) { palette.push(WOOLS[best].hex); names.push(WOOLS[best].name); to = palette.length; }
    for (let k = 0; k < cells.length; k++) if (was[k] === j) {
      const x = k % w, y = k / w | 0; let edge = false;
      for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h || was[Y * w + X] === 0) edge = true; }
      if (edge) cells[k] = to; else if (d < 0.05) cells[k] = 0;
    }
  }
}

function regions(_: Uint8Array, w: number, h: number, test: (k: number) => boolean) {
  const seen = new Uint8Array(w * h), out: number[][] = [];
  for (let s = 0; s < w * h; s++) if (!seen[s] && test(s)) {
    const r = [s]; seen[s] = 1;
    for (let q = 0; q < r.length; q++) { const x = r[q] % w, y = r[q] / w | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy, k = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && !seen[k] && test(k)) { seen[k] = 1; r.push(k); } } }
    out.push(r);
  }
  return out;
}
function floodOutside(c: Uint8Array, w: number, h: number) {
  const out = new Uint8Array(w * h);
  for (const r of regions(c, w, h, k => c[k] === 0)) if (r.some(k => k % w === 0 || k % w === w - 1 || k < w || k >= w * (h - 1))) for (const k of r) out[k] = 1;
  return out;
}
/** Воздух вокруг рисунка в точках снимка; щели тоньше трёх точек считаем закрытыми. */
function outsidePixels(ink: Uint8Array, W: number, H: number) {
  const wall = new Uint8Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (ink[i]) { wall[i] = wall[i - 1] = wall[i + 1] = wall[i - W] = wall[i + W] = 1; } }
  const out = new Uint8Array(W * H), st: number[] = [];
  const push = (i: number) => { if (!wall[i] && !out[i]) { out[i] = 1; st.push(i); } };
  for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); } for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
  while (st.length) { const i = st.pop()!, x = i % W; if (x) push(i - 1); if (x < W - 1) push(i + 1); if (i >= W) push(i - W); if (i < W * (H - 1)) push(i + W); }
  return out;
}
function around(c: Uint8Array, w: number, h: number, r: number[]) {
  const v = new Map<number, number>();
  for (const k of r) { const x = k % w, y = k / w | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) { const q = c[Y * w + X]; if (q) v.set(q, (v.get(q) ?? 0) + 1); } } }
  return [...v].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

/** Выбрасывает цвета, которых в схеме не осталось, и считает петли каждого. */
function compact(c: Chart, names: string[]) {
  const n = new Array(c.palette.length + 1).fill(0); for (const v of c.cells) n[v]++;
  const map = new Array(n.length).fill(0), palette: string[] = [], nm: string[] = [], counts: number[] = [];
  for (const j of n.map((v, i) => [v, i]).slice(1).filter(q => q[0] > 0).sort((a, b) => b[0] - a[0]).map(q => q[1])) { palette.push(c.palette[j - 1]); nm.push(names[j - 1]); counts.push(n[j]); map[j] = palette.length; }
  return { chart: { w: c.w, h: c.h, cells: c.cells.map(v => map[v]), palette }, names: nm, counts, map };
}

function measure(c: Chart, ink: Uint8Array, label: Uint8Array, box: Box, W: number, m: Metrics, _map: number[], raw: Uint8Array) {
  let changes = 0, rows = 0, maxRow = 0, single = 0, filled = 0;
  for (let y = 0; y < c.h; y++) {
    let ch = 0; const s = new Set<number>();
    for (let x = 0; x < c.w; x++) {
      const v = c.cells[y * c.w + x]; if (v) { s.add(v); filled++; if (![[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].some(([dx, dy]) => x + dx >= 0 && x + dx < c.w && y + dy >= 0 && y + dy < c.h && c.cells[(y + dy) * c.w + x + dx] === v)) single++; }
      if (x && v !== c.cells[y * c.w + x - 1]) ch++;
    }
    if (s.size) { rows++; changes += ch; } maxRow = Math.max(maxRow, s.size);
  }
  let lost = 0, all = 0;
  for (let y = 0; y < box.h; y++) for (let x = 0; x < box.w; x++) {
    const i = (box.y + y) * W + box.x + x; if (!ink[i]) continue; all++;
    const v = raw[Math.floor((y / box.h) * c.h) * c.w + Math.floor((x / box.w) * c.w)];
    if (v !== label[i] + 1) lost++;
  }
  m.lost = all ? lost / all : 1; m.changes = rows ? changes / rows : 0; m.maxRow = maxRow; m.specks = filled ? single / filled : 0;
}
