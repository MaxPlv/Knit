import { analyze, plural, type Analysis, type Pixels } from './analyze.ts';
import { Knit } from './knit.ts';
import { BASES, CURRENCY, PREPAY, SIZES, STYLES, YARNS, priceForColors } from './catalog.ts';
import type { Chart, Design, StyleId, YarnId } from './types.ts';
import { clamp, el, load, pixelsOf } from './util.ts';

export interface State { style: StyleId; base: number; yarn: YarnId; size: number; width: number; colors: number; fill: boolean; x: number; y: number }
export const state: State = { style: 'classic', base: 0, yarn: 'soft', size: 110, width: 54, colors: 5, fill: true, x: 0, y: 76 };
export let result: Analysis | null = null;
export let source = 'img/samples/cat.webp';

const FUZZ: Record<YarnId, number> = { day: 0, soft: 0.16, cloud: 0.62 };
/** Развёртка фото: 1024 px, петля 7 × 5.04 px, резинка кончается на 836-й строке. */
const PX = 1024, SW = 7, SH = 5.04, HEM = 836, TOP_ROW = 121, HALF = 35;

export const price = () => {
  const colors = result?.chart?.palette.length ?? 0;
  const total = STYLES.find(s => s.id === state.style)!.price + YARNS.find(y => y.id === state.yarn)!.add + SIZES.find(s => s.h === state.size)!.add + priceForColors(colors);
  const now = Math.round(total * PREPAY); return { total, now, rest: total - now };
};
export const money = (n: number) => `${n}\u00a0${CURRENCY}`;

const photos = new Map<StyleId, Promise<[HTMLImageElement, HTMLImageElement]>>();
export const photo = (s: StyleId) => { if (!photos.has(s)) photos.set(s, Promise.all([load(`img/fit/${s}.webp`), load(`img/fit/${s}-mask.webp`)])); return photos.get(s)!; };

let knit: Knit | null = null, small: Knit | null = null;
export async function renderSweater(target: HTMLCanvasElement, size: number, s: State = state, chart: Chart | null = result?.chart ?? null) {
  const [p, m] = await photo(s.style), Z = size / PX, b = BASES[s.base];
  small ??= new Knit();
  small.sweater({ width: size, height: size, stitch: [SW * Z, SH * Z], origin: [512 * Z, HEM * Z], chart, cx: s.x, cy: s.y, base: b.hex, trim: b.trim, fuzz: FUZZ[s.yarn], photo: p, mask: m, fit: [0, 0, size, size] });
  target.width = target.height = size; target.getContext('2d')!.drawImage(small.canvas, 0, 0);
}

/** Для 3D-примерки: там перед короче, поэтому высота рисунка пересчитывается от ворота. */
export const design = (): Design => {
  const b = BASES[state.base], h = result?.chart?.h ?? 0;
  const k = (state.y - h / 2) / Math.max(1, TOP_ROW - h);
  return { chart: result?.chart ?? null, cx: state.x, cy: 18 + h / 2 + clamp(k, 0, 1) * Math.max(0, 82 - h), base: b.hex, trim: b.trim, style: state.style, yarn: state.yarn };
};

export function maker(onTry: () => void) {
  const canvas = el<HTMLCanvasElement>('#sweater'), chartC = el<HTMLCanvasElement>('#chart'), box = el('.sweater'), busy = el('.busy');
  try { knit = new Knit(canvas); } catch { box.innerHTML = '<p class="nogl">Браузер не поддерживает WebGL2, поэтому свитер показать не получится. Попробуйте Chrome, Safari или Firefox посвежее.</p>'; return { setImage: async () => {} }; }
  let pixels: Pixels | null = null, frame = 0;

  const draw = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(async () => {
    const [p, m] = await photo(state.style), css = Math.min(box.clientWidth, box.clientHeight), size = Math.min(1900, Math.round(css * Math.min(2, devicePixelRatio || 1))), Z = size / PX, b = BASES[state.base];
    knit!.sweater({ width: size, height: size, stitch: [SW * Z, SH * Z], origin: [512 * Z, HEM * Z], chart: result?.chart, cx: state.x, cy: state.y, base: b.hex, trim: b.trim, fuzz: FUZZ[state.yarn], photo: p, mask: m, fit: [0, 0, size, size] });
    if (!chartC.hidden) drawChart(chartC, css);
  }); };
  const keep = () => { // рисунок не должен заезжать на рукава, ворот и резинку
    const c = result?.chart; if (!c) return; const top = state.style === 'hood' ? TOP_ROW - 8 : TOP_ROW;
    state.x = clamp(Math.round(state.x), -Math.max(0, HALF - c.w / 2), Math.max(0, HALF - c.w / 2)); state.y = clamp(Math.round(state.y), c.h / 2 + 3, top - c.h / 2);
  };

  const sum = () => {
    const ok = !!result?.chart && result.verdict.level !== 'no', p = price();
    el('#total').textContent = ok ? money(p.total) : ''; el('#half').textContent = ok ? `${money(p.now)} после одобрения, ${money(p.rest)} при получении` : 'Сначала нужен рисунок, который можно связать';
    el<HTMLButtonElement>('#try').disabled = !ok;
  };
  const verdict = () => {
    const v = result!.verdict, m = el('.mark10'); m.dataset.level = v.level;
    el('.ten').textContent = String(v.grade); el('.say').textContent = { yes: 'Свяжем', simplify: 'Упростим?', no: 'Не свяжем' }[v.level];
    const names = result!.woolNames;
    el('#notes').innerHTML = ''; const all = v.level === 'yes' ? v.notes : [{ good: false, text: v.title + '.' }, ...v.notes]; for (const n of all) { const li = document.createElement('li'); li.className = n.good ? 'ok' : 'bad'; li.textContent = n.text; el('#notes').append(li); }
    if (names.length) { const li = document.createElement('li'); li.className = 'wools'; result!.chart!.palette.forEach((h, i) => { const s = document.createElement('span'); s.style.setProperty('--c', h); s.textContent = names[i]; li.append(s); }); el('#notes').append(li); }
    el('#knobs').hidden = !result!.chart;
  };
  const compute = () => {
    if (!pixels) return;
    result = analyze(pixels, { size: state.width, colors: state.colors, fill: state.fill, base: BASES[state.base].hex });
    keep(); verdict(); sum(); draw();
    box.classList.remove('knitted'); void box.offsetWidth; box.classList.add('knitted');
  };
  let timer = 0; const later = () => { clearTimeout(timer); timer = window.setTimeout(compute, 60); };

  const setImage = async (src: string | HTMLCanvasElement) => {
    busy.hidden = false;
    try { pixels = await pixelsOf(src); source = typeof src === 'string' ? src : src.toDataURL('image/png'); state.x = 0; state.y = 76; compute(); }
    catch { el('#notes').innerHTML = '<li class="bad">Не получилось открыть этот файл. Подойдёт JPG, PNG или WebP.</li>'; }
    busy.hidden = true;
  };

  // — выбор —
  const radios = <T extends string | number>(host: HTMLElement, name: string, items: { v: T; html: string; label?: string }[], get: () => T, set: (v: T) => void) => {
    host.setAttribute('role', 'radiogroup');
    for (const it of items) { const l = document.createElement('label'); l.innerHTML = `<input type="radio" name="${name}" value="${it.v}" ${it.label ? `aria-label="${it.label}"` : ''}>${it.html}`; const i = l.querySelector('input')!; i.checked = it.v === get(); i.onchange = () => { set(it.v); }; host.append(l); }
  };
  radios(el('#styles'), 'style', STYLES.map(s => ({ v: s.id, html: `<canvas data-style="${s.id}"></canvas><span>${s.name}</span>` })), () => state.style, v => { state.style = v; keep(); sum(); draw(); });
  const thumbs = async () => { for (const c of document.querySelectorAll<HTMLCanvasElement>('#styles canvas')) await renderSweater(c, 260, { ...state, style: c.dataset.style as StyleId, yarn: 'day' }, null); };
  const baseName = () => { el('#baseName').textContent = BASES[state.base].name.toLowerCase(); };
  radios(el('#bases'), 'base', BASES.map((b, i) => ({ v: i, html: `<i style="--c:${b.hex}"></i>`, label: b.name })), () => state.base, v => { state.base = v; baseName(); compute(); thumbs(); });
  radios(el('#yarns'), 'yarn', YARNS.map(y => ({ v: y.id, html: `<span><b>${y.name}</b><small>${y.text}</small></span><em>${y.add ? '+' + y.add : 'в цене'}</em>` })), () => state.yarn, v => { state.yarn = v; sum(); draw(); });
  radios(el('#sizes'), 'size', SIZES.map(s => ({ v: s.h, html: `<span>${s.h}<small>${s.age}</small></span>` })), () => state.size, v => { state.size = v; sum(); });
  const size = el<HTMLInputElement>('#size'), cols = el<HTMLInputElement>('#cols'), fill = el<HTMLInputElement>('#fill');
  const outs = () => { el('#sizeOut').textContent = `${Math.round(state.width / 2)} см`; el('#colsOut').textContent = String(state.colors); };
  size.value = String(state.width); cols.value = String(state.colors);
  size.oninput = () => { state.width = +size.value; outs(); later(); }; cols.oninput = () => { state.colors = +cols.value; outs(); later(); }; fill.onchange = () => { state.fill = fill.checked; compute(); };

  // — откуда рисунок —
  const file = el<HTMLInputElement>('#file');
  const take = (f?: File | null) => { if (!f) return; document.querySelectorAll('#samples button').forEach(b => b.setAttribute('aria-pressed', 'false')); setImage(URL.createObjectURL(f)); };
  file.onchange = () => { take(file.files?.[0]); file.value = ''; };
  for (const ev of ['dragover', 'dragleave', 'drop']) el('#make').addEventListener(ev, e => { e.preventDefault(); box.classList.toggle('over', ev === 'dragover'); if (ev === 'drop') take((e as DragEvent).dataTransfer?.files[0]); });
  addEventListener('paste', e => { if (document.querySelector('dialog[open]')) return; take([...(e.clipboardData?.files ?? [])].find(f => f.type.startsWith('image/'))); });
  for (const [id, name] of [['cat', 'Кот'], ['dino', 'Динозавр'], ['rocket', 'Ракета'], ['snail', 'Улитка'], ['dog', 'Фотография собаки']]) {
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', name); b.setAttribute('aria-pressed', String(id === 'cat')); b.innerHTML = `<img src="img/samples/${id}.webp" alt="" loading="lazy">`;
    b.onclick = () => { document.querySelectorAll('#samples button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); setImage(`img/samples/${id}.webp`); }; el('#samples').append(b);
  }

  // — двигаем рисунок —
  let grab: { x: number; y: number; sx: number; sy: number } | null = null;
  canvas.addEventListener('pointerdown', e => { if (!result?.chart) return; const k = PX / canvas.clientWidth, r = canvas.getBoundingClientRect(), px = ((e.clientX - r.left) * k - 512) / SW, py = (HEM - (e.clientY - r.top) * k) / SH, c = result.chart;
    if (Math.abs(px - state.x) > c.w / 2 + 4 || Math.abs(py - state.y) > c.h / 2 + 4) return; grab = { x: e.clientX, y: e.clientY, sx: state.x, sy: state.y }; canvas.setPointerCapture(e.pointerId); canvas.classList.add('grab'); });
  canvas.addEventListener('pointermove', e => { if (!grab) return; const k = PX / canvas.clientWidth; state.x = grab.sx + ((e.clientX - grab.x) * k) / SW; state.y = grab.sy - ((e.clientY - grab.y) * k) / SH; keep(); draw(); });
  for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, () => { grab = null; canvas.classList.remove('grab'); });
  canvas.addEventListener('touchstart', e => { if (grab) e.preventDefault(); }, { passive: false });
  canvas.addEventListener('keydown', e => { const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 2], ArrowDown: [0, -2] } as Record<string, number[]>)[e.key]; if (d) { e.preventDefault(); state.x += d[0]; state.y += d[1]; keep(); draw(); } });

  for (const b of document.querySelectorAll<HTMLButtonElement>('.seg button')) b.onclick = () => { const ch = b.dataset.view === 'chart' && !!result?.chart; document.querySelectorAll('.seg button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); canvas.hidden = ch; chartC.hidden = !ch; el('.mark10').hidden = ch;
    el('.hint').textContent = ch ? `${result!.chart!.w} ${plural(result!.chart!.w, 'петля', 'петли', 'петель')} на ${result!.chart!.h} ${plural(result!.chart!.h, 'ряд', 'ряда', 'рядов')}` : 'Рисунок можно двигать'; draw(); };
  el('#try').onclick = onTry;

  outs(); baseName(); new ResizeObserver(draw).observe(box);
  setImage(source).then(thumbs);
  return { setImage };
}

const WHITE = /^#f5f1e8$/i;
/** Основной цвет в схеме бледный, чтобы на листе читались сетка и рисунок. */
export const pale = (hex: string) => { const n = parseInt(hex.slice(1), 16); return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(v * 0.2 + 255 * 0.8)).join()})`; };

/** Схема на клетчатой бумаге. Клетка чуть вытянута, как настоящая петля. */
export function drawChart(c: HTMLCanvasElement, css: number, opts: { numbers?: boolean } = {}) {
  const ch = result?.chart; if (!ch) return; const d = Math.min(2, devicePixelRatio || 1), S = Math.round(css * d); c.width = c.height = S; const g = c.getContext('2d')!;
  const cw = Math.floor(Math.min((S * 0.86) / ch.w, (S * 0.86) / (ch.h * 0.72))), rh = cw * 0.72, x0 = Math.round((S - cw * ch.w) / 2), y0 = Math.round((S - rh * ch.h) / 2);
  paintChart(g, x0, y0, cw, rh, d, opts.numbers ?? true);
}
export function paintChart(g: CanvasRenderingContext2D, x0: number, y0: number, cw: number, rh: number, d: number, numbers: boolean) {
  const ch = result!.chart!, W = cw * ch.w, H = rh * ch.h;
  g.fillStyle = pale(BASES[state.base].hex); g.fillRect(x0, y0, W, H);
  ch.cells.forEach((v, i) => { if (v) { g.fillStyle = ch.palette[v - 1]; g.fillRect(x0 + (i % ch.w) * cw, y0 + Math.floor(i / ch.w) * rh, cw + 0.5, rh + 0.5); if (WHITE.test(ch.palette[v - 1])) { g.fillStyle = '#26389e'; g.beginPath(); g.arc(x0 + ((i % ch.w) + 0.5) * cw, y0 + (Math.floor(i / ch.w) + 0.5) * rh, rh * 0.16, 0, 7); g.fill(); } } });
  for (let x = 0; x <= ch.w; x++) { const b = (ch.w - x) % 10 === 0; g.strokeStyle = b ? '#26389e' : 'rgba(38,56,158,.22)'; g.lineWidth = b ? d : d * 0.5; g.beginPath(); g.moveTo(x0 + x * cw, y0); g.lineTo(x0 + x * cw, y0 + H); g.stroke(); }
  for (let y = 0; y <= ch.h; y++) { const b = (ch.h - y) % 10 === 0; g.strokeStyle = b ? '#26389e' : 'rgba(38,56,158,.22)'; g.lineWidth = b ? d : d * 0.5; g.beginPath(); g.moveTo(x0, y0 + y * rh); g.lineTo(x0 + W, y0 + y * rh); g.stroke(); }
  if (!numbers) return; g.fillStyle = '#26389e'; g.font = `500 ${12 * d}px "Commissioner Variable", sans-serif`;
  g.textAlign = 'left'; g.textBaseline = 'middle'; for (let y = 10; y <= ch.h; y += 10) g.fillText(String(y), x0 + W + 6 * d, y0 + H - y * rh + rh / 2);
  g.textAlign = 'center'; g.textBaseline = 'top'; for (let x = 10; x <= ch.w; x += 10) g.fillText(String(x), x0 + W - x * cw + cw / 2, y0 + H + 5 * d);
}
