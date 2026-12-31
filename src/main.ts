import '@fontsource-variable/commissioner/index.css';
import '@fontsource-variable/sofia-sans-extra-condensed/index.css';
import '@fontsource/marck-script';
import './style.css';
import { MARK } from './mark.ts';
import { hero } from './hero.ts';
import { quilt } from './quilt.ts';
import { maker } from './maker.ts';
import { halfway } from './halfway.ts';
import { order } from './order.ts';
import { pad } from './pad.ts';
import { YARNS } from './catalog.ts';
import { el } from './util.ts';

el('.mark').innerHTML = `<path d="${MARK}"/>`;
hero(el('.hero'));
quilt(el('#quilt'));
const m = maker(order());
el('#draw').onclick = pad(c => { document.querySelectorAll('#samples button').forEach(b => b.setAttribute('aria-pressed', 'false')); m.setImage(c); });

el('#yarnText').innerHTML = YARNS.map(y => `<div><h3>${y.name}</h3><p>${y.text}</p><p class="add">${y.add ? `+${y.add} BYN к цене свитера` : 'входит в цену свитера'}</p></div>`).join('');

halfway(el<HTMLCanvasElement>('#halfway'));

// Шапка: чернила на бумаге, светлая на полотне, с подложкой ниже первого экрана.
const heroBox = el('.hero'), head = () => document.documentElement.classList.toggle('scrolled', scrollY > heroBox.offsetHeight - 80);
addEventListener('scroll', head, { passive: true }); head();
