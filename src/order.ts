import { BASES, SIZES, STYLES, YARNS } from './catalog.ts';
import { design, money, paintChart, price, renderSweater, result, source, state } from './maker.ts';
import { el, load } from './util.ts';
import { plural } from './analyze.ts';
import type { createFitting } from './fitting.ts';

let fitting: Awaited<ReturnType<typeof createFitting>> | null = null;

/** Примерка на 3D-ребёнке и заявка. */
export function order() {
  const d = el<HTMLDialogElement>('#fit');
  const close = () => { d.close(); }; d.addEventListener('close', () => { fitting?.stop(); document.documentElement.classList.remove('locked'); });

  return async () => {
    const p = price(), s = STYLES.find(x => x.id === state.style)!, y = YARNS.find(x => x.id === state.yarn)!, z = SIZES.find(x => x.h === state.size)!;
    if (!d.querySelector('.kid3d')) d.innerHTML = `<button class="shut" type="button" aria-label="Закрыть примерку">Закрыть</button><div class="kid3d"><p class="wait">Надеваем свитер…</p></div><p class="turn">Поверните, чтобы посмотреть со всех сторон</p><div class="ask"></div>`;
    el('.shut', d).onclick = close;
    const ask = el('.ask', d);
    ask.innerHTML = `<h2>Примерка</h2>
      <dl><div><dt>${s.name}</dt><dd>${BASES[state.base].name.toLowerCase()}</dd></div><div><dt>Рост ${z.h}</dt><dd>${z.age}</dd></div><div><dt>Пряжа</dt><dd>${y.name.toLowerCase()}</dd></div><div class="all"><dt>Всего</dt><dd>${money(p.total)}</dd></div></dl>
      <div class="split"><div><b>${money(p.now)}</b><span>предоплата, когда мастерица одобрит рисунок</span></div><div><b>${money(p.rest)}</b><span>при получении свитера</span></div></div>
      <form novalidate><label for="who">Как вас зовут</label><input id="who" name="who" autocomplete="name" required><label for="link">Телефон или ник в Telegram</label><input id="link" name="link" autocomplete="off" required><label for="more">Что важно учесть</label><textarea id="more" name="more" rows="2" placeholder="Например: хвост обязательно рыжий"></textarea>
      <p class="err" role="alert"></p><button class="btn" type="submit">Отправить на одобрение</button><p class="dim">Сейчас платить не нужно.</p></form>`;
    const f = ask.querySelector('form')!;
    f.onsubmit = e => {
      e.preventDefault(); const v = new FormData(f), who = String(v.get('who')).trim(), link = String(v.get('link')).trim();
      const miss = !who ? '#who' : link.length < 4 ? '#link' : ''; if (miss) { el('.err', ask).textContent = miss === '#who' ? 'Напишите, как к вам обращаться.' : 'Оставьте телефон или ник, чтобы мастерица могла ответить.'; el(miss, ask).focus(); return; }
      sent(ask, { who, link, more: String(v.get('more')).trim() });
    };
    document.documentElement.classList.add('locked'); d.showModal(); ask.scrollTop = 0;
    const host = el('.kid3d', d);
    try {
      if (!fitting) { const m = await import('./fitting.ts'); fitting = await m.createFitting(host); host.querySelector('.wait')?.remove(); }
      fitting.setDesign(design()); fitting.start();
    } catch (e) { console.error(e); host.innerHTML = '<canvas class="flat"></canvas>'; await renderSweater(el('.flat', host), 1200); }
  };
}

function sent(ask: HTMLElement, who: { who: string; link: string; more: string }) {
  const p = price();
  ask.innerHTML = `<h2 tabindex="-1">Заявка собрана</h2><p>Спасибо, <b></b>! Вот что будет дальше.</p>
    <ol class="path"><li class="now"><b>Мастерица смотрит рисунок</b><span>и пишет вам, если нужно что-то упростить</span></li><li><b>Счёт на ${money(p.now)}</b><span>предоплата 50% после одобрения</span></li><li><b>Свитер на спицах</b></li><li><b>${money(p.rest)} при получении</b><span>оставшиеся 50%</span></li></ol>
    <button class="btn" type="button">Скачать лист заявки</button><p class="dim">Это прототип: заявка пока никуда не отправляется. Лист со схемой можно скачать и показать мастерице.</p>`;
  el('p b', ask).textContent = who.who; el('h2', ask).focus();
  el<HTMLButtonElement>('button', ask).onclick = async e => {
    const b = e.currentTarget as HTMLButtonElement; b.disabled = true;
    const c = await sheet(who); c.toBlob(blob => {
      const url = URL.createObjectURL(blob!), a = document.createElement('a'); a.href = url; a.download = 'pyatinog-zayavka.png'; a.click();
      // Лист ещё и показываем: там, где скачивание запрещено, его можно сохранить с экрана.
      ask.querySelector('.paper')?.remove(); const im = new Image(); im.className = 'paper'; im.alt = 'Лист заявки: рисунок, свитер и схема вязания'; im.src = url; b.after(im); b.disabled = false;
    }, 'image/png');
  };
}

/** Лист мастерицы: рисунок, свитер, схема с номерами рядов и расход по цветам. */
export async function sheet(who: { who: string; link: string; more: string }) {
  await document.fonts.ready;
  const W = 1754, H = 2480, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!, r = result!; if ('lang' in g) (g as unknown as { lang: string }).lang = 'ru'; const ch = r.chart!, p = price();
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); const ink = '#26389e'; g.fillStyle = ink;
  const text = (s: string, x: number, y: number, size: number, w = 400, max = 9e9) => { g.font = `${w} ${size}px "Commissioner Variable", sans-serif`; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(s, x, y, max); };
  g.font = '800 130px "Sofia Sans Extra Condensed Variable", sans-serif'; g.textBaseline = 'alphabetic'; g.fillText('Пятиног', 90, 180);
  text('Заявка от ' + new Date().toLocaleDateString('ru-RU'), 480, 172, 32);
  const st = STYLES.find(x => x.id === state.style)!, y = YARNS.find(x => x.id === state.yarn)!, z = SIZES.find(x => x.h === state.size)!;
  const im = await load(source), k = Math.min(430 / im.naturalWidth, 430 / im.naturalHeight); g.drawImage(im, 90, 240, im.naturalWidth * k, im.naturalHeight * k); g.strokeStyle = '#c9d6ee'; g.lineWidth = 2; g.strokeRect(90, 240, 430, 430);
  const sw = document.createElement('canvas'); await renderSweater(sw, 1000); g.drawImage(sw, 540, 215, 480, 480);
  const rows: [string, string][] = [['Клиент', who.who], ['Связь', who.link], ['Фасон', `${st.name}, ${BASES[state.base].name.toLowerCase()}`], ['Рост', `${z.h} (${z.age})`], ['Пряжа', y.name], ['Рисунок', `${ch.w} × ${ch.h} (петли × ряды)`], ['Цена', `${money(p.total)}: ${p.now} + ${p.rest}`]];
  rows.forEach(([a, b], i) => { text(a, 1060, 280 + i * 56, 26); text(b, 1190, 280 + i * 56, 28, 600, 480); });
  if (who.more) text('Важно: ' + who.more, 90, 740, 28, 500, W - 180);
  const cw = Math.min((W - 260) / ch.w, 1290 / (ch.h * 0.72)), rh = cw * 0.72; paintChart(g, 90, 790, cw, rh, 2, true);
  let x = 90, yy = Math.min(H - 200, 790 + rh * ch.h + 90);
  r.woolNames.forEach((n, i) => { const s = `${n}: ${r.counts[i]} ${plural(r.counts[i], 'петля', 'петли', 'петель')}`; g.fillStyle = ch.palette[i]; g.fillRect(x, yy - 30, 40, 40); g.strokeStyle = ink; g.strokeRect(x, yy - 30, 40, 40); g.fillStyle = ink; text(s, x + 54, yy, 28, 500); x += 54 + g.measureText(s).width + 50; if (x > W - 420) { x = 90; yy += 62; } });
  text('Бледные клетки — цвет свитера, с точкой — белый. Ряды считать снизу, петли справа налево. Плотность: 20 петель и 28 рядов в 10 см.', 90, H - 70, 26);
  return c;
}
