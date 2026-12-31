import { el } from './util.ts';
const PENS = [['#28369a', 'синий'], ['#25262b', 'чёрный'], ['#d33232', 'красный'], ['#f0801f', 'оранжевый'], ['#f3cb2f', 'жёлтый'], ['#3f9a45', 'зелёный'], ['#f08cb0', 'розовый'], ['#7a4a2b', 'коричневый']];
type Stroke = { c: string; w: number; p: [number, number][] };

/** Лист и фломастеры: ребёнок рисует прямо на телефоне. */
export function pad(done: (c: HTMLCanvasElement) => void) {
  const d = el<HTMLDialogElement>('#pad'); const N = 900; let strokes: Stroke[] = [], cur: Stroke | null = null, color = PENS[0][0], width = 26;
  d.innerHTML = `<div class="padbox"><canvas width="${N}" height="${N}" aria-label="Лист для рисования"></canvas><div class="pens"><div class="colors" role="group" aria-label="Фломастеры">${PENS.map(([h, n], i) => `<button type="button" style="--c:${h}" data-c="${h}" aria-label="${n}" aria-pressed="${!i}"></button>`).join('')}</div><div class="acts"><button type="button" data-w aria-pressed="false">Толстый</button><button type="button" data-undo>Назад</button><button type="button" data-clear>Новый лист</button></div><div class="fin"><button type="button" class="btn" data-ok>Связать это</button><button type="button" class="btn line" data-no>Закрыть</button></div></div></div>`;
  const c = d.querySelector('canvas')!, g = c.getContext('2d')!;
  const paint = () => { g.fillStyle = '#fff'; g.fillRect(0, 0, N, N); g.lineCap = g.lineJoin = 'round'; for (const s of strokes) { g.strokeStyle = s.c; g.lineWidth = s.w; g.beginPath(); s.p.forEach(([x, y], i) => { const q = s.p[i - 1]; if (!i) g.moveTo(x, y); else g.quadraticCurveTo(q[0], q[1], (q[0] + x) / 2, (q[1] + y) / 2); }); const e = s.p[s.p.length - 1]; g.lineTo(e[0] + 0.01, e[1]); g.stroke(); } };
  const at = (e: PointerEvent): [number, number] => { const r = c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * N, ((e.clientY - r.top) / r.height) * N]; };
  c.onpointerdown = e => { c.setPointerCapture(e.pointerId); cur = { c: color, w: width, p: [at(e)] }; strokes.push(cur); paint(); };
  c.onpointermove = e => { if (cur) { for (const q of e.getCoalescedEvents?.() ?? [e]) cur.p.push(at(q)); paint(); } };
  c.onpointerup = c.onpointercancel = () => { cur = null; };
  d.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (!b) return;
    if (b.dataset.c) { color = b.dataset.c; d.querySelectorAll('[data-c]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); }
    if ('w' in b.dataset) { width = width === 26 ? 64 : 26; b.setAttribute('aria-pressed', String(width === 64)); }
    if ('undo' in b.dataset) { strokes.pop(); paint(); } if ('clear' in b.dataset) { strokes = []; paint(); }
    if ('no' in b.dataset) d.close(); if ('ok' in b.dataset) { d.close(); if (strokes.length) { paint(); done(c); } } });
  return () => { paint(); d.showModal(); };
}
