import { analyze } from './analyze.ts';
import { paint } from './knit.ts';
import { pixelsOf, clamp, reduced, ease } from './util.ts';

const TILES = [
  { img: 'dino', base: '#efe9dc', alt: 'Динозавр с красными шипами', size: 58 },
  { img: 'rocket', base: '#9cc9b4', alt: 'Ракета с улыбкой в окне', size: 52 },
  { img: 'snail', base: '#8fb6dd', alt: 'Улитка с домом на спине', size: 58 },
  { img: 'cat', base: '#cf3a33', alt: 'Кот с пятью ногами', size: 58 },
];

/** Лоскутное одеяло: слева направо лист, под ним полотно. Спица идёт за курсором. */
export async function quilt(root: HTMLElement) {
  for (const t of TILES) {
    const f = document.createElement('figure'); f.tabIndex = 0; f.setAttribute('aria-label', t.alt + ': рисунок и вязаное полотно');
    f.innerHTML = `<canvas></canvas><div class="sheet"><img src="img/samples/${t.img}.webp" alt="${t.alt}" loading="lazy"></div>`;
    root.append(f);
    const c = f.querySelector('canvas')!, sheet = f.querySelector<HTMLElement>('.sheet')!, im = f.querySelector('img')!;
    let ready = false, at = 0.5, goal = 0.5, live = false;
    const put = () => { f.style.setProperty('--x', at * 100 + '%'); };
    const step = () => { at += (goal - at) * 0.16; put(); if (Math.abs(goal - at) > 0.001) requestAnimationFrame(step); else live = false; };
    const to = (v: number) => { goal = clamp(v, 0, 1); if (reduced) { at = goal; put(); } else if (!live) { live = true; requestAnimationFrame(step); } };
    const make = async () => {
      if (ready) return; ready = true;
      const r = analyze(await pixelsOf(im.src), { size: t.size, colors: 5, fill: true, base: t.base }); if (!r.chart || !r.box) return;
      const S = f.clientWidth, H = f.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
      const sw = Math.min((S * 0.8) / r.chart.w, (H * 0.8) / (r.chart.h * 0.72)), sh = sw * 0.72;
      const cw = r.chart.w * sw, ch = r.chart.h * sh, bot = Math.floor((H - ch) / 2 / sh);
      paint(c, k => k.fabric({ width: Math.round(S * dpr), height: Math.round(H * dpr), stitch: [sw * dpr, sh * dpr], origin: [(S / 2 - (r.chart!.w % 2 ? sw / 2 : 0)) * dpr, H * dpr], chart: r.chart, cx: r.chart!.w % 2 ? 0.5 : 0, cy: bot + r.chart!.h / 2, base: t.base }));
      const iw = cw / r.box.w, ih = ch / r.box.h; const top = H - (Math.round(bot + r.chart.h) * sh);
      Object.assign(im.style, { width: iw + 'px', height: ih + 'px', left: (S - cw) / 2 - r.box.x * iw + 'px', top: top - r.box.y * ih + 'px' });
      sheet.classList.add('in');
      if (!reduced) { let t0 = 0; const go = (n: number) => { t0 ||= n; const p = clamp((n - t0) / 1500, 0, 1); if (!live) { at = goal = 1 - 0.5 * ease(p); put(); if (p < 1) requestAnimationFrame(go); } }; requestAnimationFrame(go); }
    };
    new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { o.disconnect(); make(); } }, { rootMargin: '-8% 0px' }).observe(f);
    let sz = 0; new ResizeObserver(() => { if (sz && Math.abs(f.clientWidth - sz) > 4 && ready) { ready = false; make(); } sz = f.clientWidth; }).observe(f);
    f.addEventListener('pointermove', e => { const r = f.getBoundingClientRect(); to((e.clientX - r.left) / r.width); });
    f.addEventListener('pointerleave', () => to(0.5));
    f.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') to(goal - 0.1); if (e.key === 'ArrowRight') to(goal + 0.1); });
    put();
  }
}
