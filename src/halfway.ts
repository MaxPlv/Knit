import { analyze } from './analyze.ts';
import { BASES } from './catalog.ts';
import { renderSweater, state } from './maker.ts';
import { pixelsOf } from './util.ts';

/** Свитер, связанный ровно наполовину: снизу полотно, сверху пока только план. Это и есть 50 на 50. */
export function halfway(out: HTMLCanvasElement) {
  new IntersectionObserver(async (e, o) => {
    if (!e[0].isIntersecting) return; o.disconnect();
    const N = 1300, b = 2, chart = analyze(await pixelsOf('img/samples/snail.webp'), { size: 56, colors: 5, fill: true, base: BASES[b].hex }).chart;
    const full = document.createElement('canvas'); await renderSweater(full, N, { ...state, style: 'neck', base: b, yarn: 'day', x: 0, y: 70 }, chart);
    const make = () => { const c = document.createElement('canvas'); c.width = c.height = N; return [c, c.getContext('2d')!] as const; };
    // Силуэт → контур мелом и клетка внутри.
    const [sil, s] = make(); s.drawImage(full, 0, 0); s.globalCompositeOperation = 'source-in'; s.fillStyle = '#f7f3ea'; s.fillRect(0, 0, N, N);
    const [line, l] = make(); for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; l.drawImage(sil, Math.cos(a) * 4, Math.sin(a) * 4); } l.globalCompositeOperation = 'destination-out'; l.drawImage(sil, 0, 0);
    const [grid, r] = make(); r.drawImage(sil, 0, 0); r.globalCompositeOperation = 'source-in';
    const [lines, q] = make(); q.strokeStyle = 'rgba(247,243,234,.42)'; q.lineWidth = 1.5; for (let i = 0; i < N; i += 26) { q.beginPath(); q.moveTo(i + .5, 0); q.lineTo(i + .5, N); q.moveTo(0, i + .5); q.lineTo(N, i + .5); q.stroke(); }
    r.drawImage(lines, 0, 0);
    out.width = out.height = N; const g = out.getContext('2d')!, px = s.getImageData(0, 0, N, N).data;
    let top = N, bot = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x += 6) if (px[(y * N + x) * 4 + 3] > 128) { top = Math.min(top, y); bot = Math.max(bot, y); }
    const mid = Math.round((top + bot) / 2) - 10; let x0 = N, x1 = 0; for (let x = 0; x < N; x++) if (px[(mid * N + x) * 4 + 3] > 128) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
    g.save(); g.beginPath(); g.rect(0, 0, N, mid); g.clip(); g.drawImage(grid, 0, 0); g.drawImage(line, 0, 0); g.restore();
    g.save(); g.beginPath(); g.rect(0, mid, N, N); g.clip(); g.drawImage(full, 0, 0); g.restore();
    // Спица на границе.
    const needle = (y: number) => { g.save(); g.shadowColor = 'rgba(8,14,60,.5)'; g.shadowBlur = 10; g.shadowOffsetY = 7; const w = g.createLinearGradient(0, y - 8, 0, y + 8); w.addColorStop(0, '#a9774a'); w.addColorStop(.35, '#edc894'); w.addColorStop(1, '#7c4f29'); g.fillStyle = w; g.beginPath(); g.moveTo(x0 - 78, y); g.lineTo(x0 - 40, y - 8); g.lineTo(x1 + 60, y - 8); g.lineTo(x1 + 60, y + 8); g.lineTo(x0 - 40, y + 8); g.closePath(); g.fill(); g.beginPath(); g.arc(x1 + 66, y, 17, 0, 7); g.fill(); g.restore(); };
    needle(mid);
    // Петли, накинутые на спицу, там, где под ней есть полотно.
    const f = full.getContext('2d')!.getImageData(0, mid + 6, N, 1).data;
    for (let x = x0; x < x1; x += 7.8) { const k = Math.round(x) * 4; if (f[k + 3] < 128) continue; g.strokeStyle = `rgb(${f[k]},${f[k + 1]},${f[k + 2]})`; g.lineWidth = 4.6; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, mid + 13); g.quadraticCurveTo(x + 1, mid - 16, x + 4, mid - 9); g.stroke(); }
  }, { rootMargin: '300px' }).observe(out);
}
