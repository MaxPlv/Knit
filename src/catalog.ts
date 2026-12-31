import type { StyleId, YarnId } from './types';

/* ————————————————————————————————————————————————————————————————
   ЗАГЛУШКИ. Все цены, сроки и названия ниже условные: заменить на
   настоящие вместе с мастерицей до запуска сайта.
   ———————————————————————————————————————————————————————————————— */

export const PREPAY = 0.5;            // предоплата после одобрения заявки
export const CURRENCY = 'BYN';

export const STYLES: { id: StyleId; name: string; price: number }[] = [
  { id: 'classic', name: 'Свитер', price: 150 },
  { id: 'neck', name: 'С высоким воротом', price: 165 },
  { id: 'hood', name: 'С капюшоном', price: 185 },
  { id: 'vest', name: 'Жилет', price: 110 },
];

export const YARNS: { id: YarnId; name: string; text: string; add: number }[] = [
  { id: 'day', name: 'На каждый день', text: 'Крепкая, переживёт садик и горку. Стирается в машинке.', add: 0 },
  { id: 'soft', name: 'Мягкая', text: 'Не колется, можно надеть на голое тело.', add: 45 },
  { id: 'cloud', name: 'Как облако', text: 'Пушистая, тёплая и почти невесомая. Стирать руками.', add: 110 },
];

/** Доплата за рисунок: чем больше цветов, тем больше клубков и узелков. */
export const priceForColors = (n: number) => (n <= 2 ? 0 : n <= 4 ? 20 : 35);

export const SIZES: { h: number; age: string; add: number }[] = [
  { h: 92, age: '2 года', add: 0 }, { h: 98, age: '3 года', add: 0 }, { h: 104, age: '4 года', add: 5 },
  { h: 110, age: '5 лет', add: 10 }, { h: 116, age: '6 лет', add: 15 }, { h: 122, age: '7 лет', add: 20 },
  { h: 128, age: '8 лет', add: 30 }, { h: 134, age: '9 лет', add: 40 }, { h: 140, age: '10 лет', add: 50 },
];

/** Цвета самого свитера. trim — резинка, манжеты и ворот. */
export const BASES: { name: string; hex: string; trim: string }[] = [
  { name: 'Чернильный', hex: '#26389e', trim: '#1f2f8a' },
  { name: 'Молочный', hex: '#efe9dc', trim: '#e6dfd0' },
  { name: 'Горчица', hex: '#dba21f', trim: '#cf9516' },
  { name: 'Снегирь', hex: '#cf3a33', trim: '#c2322c' },
  { name: 'Мята', hex: '#9cc9b4', trim: '#8fbea8' },
  { name: 'Небо', hex: '#8fb6dd', trim: '#81a9d2' },
  { name: 'Ёлка', hex: '#1f5a44', trim: '#1a4e3b' },
  { name: 'Уголь', hex: '#34363c', trim: '#2c2e33' },
];

/** Клубки, из которых собирается рисунок. К ним приводится любой цвет с листа. */
export const WOOLS: { name: string; hex: string }[] = [
  { name: 'белый', hex: '#f5f1e8' }, { name: 'серый', hex: '#9a9ca3' }, { name: 'чёрный', hex: '#25262b' },
  { name: 'чернильный', hex: '#28369a' }, { name: 'синий', hex: '#2f66c4' }, { name: 'голубой', hex: '#84b8e6' },
  { name: 'бирюзовый', hex: '#2a9d9c' }, { name: 'тёмно-зелёный', hex: '#20643f' }, { name: 'зелёный', hex: '#3f9a45' },
  { name: 'салатовый', hex: '#9cc544' }, { name: 'жёлтый', hex: '#f3cb2f' }, { name: 'оранжевый', hex: '#f0801f' },
  { name: 'красный', hex: '#d33232' }, { name: 'бордовый', hex: '#8a2433' }, { name: 'розовый', hex: '#f08cb0' },
  { name: 'малиновый', hex: '#d63d85' }, { name: 'сиреневый', hex: '#a58ad6' }, { name: 'фиолетовый', hex: '#653a9c' },
  { name: 'коричневый', hex: '#7a4a2b' }, { name: 'песочный', hex: '#d6b489' }, { name: 'телесный', hex: '#f3c6a5' },
];
