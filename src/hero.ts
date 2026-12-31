import { analyze, type Analysis } from './analyze.ts';
import { Knit } from './knit.ts';
import { pixelsOf, clamp, ease, reduced } from './util.ts';
import type { Chart } from './types.ts';

const BASE = '#26389e', LETTER = '#f7f3ea';

/** Тетрадный лист, который при прокрутке ряд за рядом становится полотном. Заголовок тоже вяжется. */
export async function hero(root: HTMLElement) {
  const stage = root.querySelector<HTMLElement>('.stage')!, img = root.querySelector<HTMLImageElement>('.kid')!;
  const h1 = root.querySelector<HTMLElement>('h1')!, canvas = root.querySelector<HTMLCanvasElement>('.cloth')!, lead = root.querySelector<HTMLElement>('.lead')!;
  const px = await pixelsOf(img.src); await document.fonts.ready;
  let knit: Knit; try { knit = new Knit(canvas); } catch { root.classList.add('nogl'); return; }

  let W = 0, H = 0, dpr = 1, sw = 9, sh = 6.5, cloth: Chart | null = null, rows = 0, a: Analysis | null = null, across = 0;
  const layout = () => {
    W = stage.clientWidth; H = stage.clientHeight; dpr = Math.min(2, devicePixelRatio || 1);
    const wide = W > 860;
    const S = wide ? Math.min(W * 0.465, H * 0.84) : Math.min(W * 0.96, H * 0.5);
    const n = Math.round(clamp(S / (wide ? 7.6 : 4.7), 60, 104)); sw = S / n; sh = sw * 0.72;
    if (across !== n) { a = analyze(px, { size: n, colors: 4, fill: true, base: BASE, huge: true }); across = n; }
    const c = a!.chart!, b = a!.box!;
    const cols = Math.ceil(W / sw) + 1; rows = Math.ceil(H / sh) + 1;
    // Ставим кота на сетку полотна, а сам рисунок — точно под него.
    const left = Math.round((wide ? W * 0.965 - S : (W - S) / 2) / sw);
    const top = Math.round((wide ? H * 0.53 - (c.h * sh) / 2 : H - 104 - c.h * sh) / sh);
    const iw = (c.w * sw) / b.w, ih = (c.h * sh) / b.h;
    Object.assign(img.style, { width: iw + 'px', height: ih + 'px', left: left * sw - b.x * iw + 'px', top: top * sh - b.y * ih + 'px' });

    const cells = new Uint8Array(cols * rows), palette = [...c.palette, LETTER], L = palette.length;
    for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) { const X = x + left, Y = y + top, v = c.cells[y * c.w + x]; if (v && X >= 0 && X < cols && Y >= 0 && Y < rows) cells[Y * cols + X] = v; }
    // Буквы: печатаем заголовок крупно и смотрим, какие петли он закрывает.
    const t = document.createElement('canvas'), Q = 4; t.width = cols * Q; t.height = rows * Q; t.lang = 'ru'; t.style.display = 'none'; stage.append(t); // язык страницы нужен, чтобы «т» и «п» были теми же, что в заголовке
    const g = t.getContext('2d', { willReadFrequently: true })!; const cs = getComputedStyle(h1), o = stage.getBoundingClientRect();
    g.scale(Q / sw, Q / sh); g.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; g.textBaseline = 'alphabetic'; if ('lang' in g) (g as unknown as { lang: string }).lang = 'ru';
    (g as unknown as { letterSpacing: string }).letterSpacing = cs.letterSpacing;
    for (const s of h1.querySelectorAll('span')) {
      const r = s.getBoundingClientRect(), m = g.measureText(s.textContent!);
      g.fillText(s.textContent!, r.left - o.left, r.top - o.top + (r.height - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent);
    }
    const d = g.getImageData(0, 0, t.width, t.height).data; t.remove();
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { let s = 0; for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) s += d[((y * Q + j) * t.width + x * Q + i) * 4 + 3]; if (s > 255 * Q * Q * 0.52) cells[y * cols + x] = L; }
    cloth = { w: cols, h: rows, cells, palette }; draw();
  };

  let intro = reduced ? 1 : 0, last = -1;
  const scrolled = () => clamp(-root.getBoundingClientRect().top / Math.max(1, root.offsetHeight - innerHeight), 0, 1);
  const START = 0.4;
  const draw = () => {
    if (!cloth) return;
    const p = Math.max(START * ease(intro), START * ease(intro) + (1.06 - START) * clamp(scrolled() * 1.18, 0, 1));
    const edge = p * rows; last = p;
    knit.fabric({ width: Math.round(W * dpr), height: Math.round(H * dpr), stitch: [sw * dpr, sh * dpr], origin: [0, rows * sh * dpr], chart: cloth, cx: cloth.w / 2, cy: rows / 2, base: BASE, edge, fuzz: 0.05 });
    const y = rows * sh - edge * sh;
    lead.style.setProperty('--cut', y - lead.offsetTop + 'px');
    document.documentElement.classList.toggle('on-cloth', y < 40);
  };
  layout();
  root.classList.add('ready');
  let t0 = 0; const run = (t: number) => { t0 ||= t; intro = Math.min(1, (t - t0) / 2600); draw(); if (intro < 1) requestAnimationFrame(run); };
  if (!reduced) setTimeout(() => requestAnimationFrame(run), 350);
  let q = false; addEventListener('scroll', () => { if (q) return; q = true; requestAnimationFrame(() => { q = false; if (last < 1.05 || scrolled() < 1) draw(); }); }, { passive: true });
  let w = 0, h = 0; new ResizeObserver(() => { const nw = stage.clientWidth, nh = stage.clientHeight; if (nw === w && Math.abs(nh - h) < 2) return; w = nw; h = nh; layout(); }).observe(stage);
}
