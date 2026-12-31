/** Схема: клетка = петля. 0 — пряжа основы, n — palette[n-1]. Ряд 0 — верхний. */
export interface Chart { w: number; h: number; cells: Uint8Array; palette: string[] }
export type StyleId = 'classic' | 'neck' | 'vest' | 'hood';
export type YarnId = 'day' | 'soft' | 'cloud';
export interface Design {
  chart: Chart | null;
  /** Центр рисунка: в петлях от середины переда (вправо плюс) и в рядах от нижнего края вверх. */
  cx: number; cy: number;
  base: string;   // hex основной пряжи
  trim: string;   // hex резинки, манжет и ворота
  style: StyleId;
  yarn: YarnId;   // day — гладкая, soft — мягкая, cloud — пушистая
}
/** Размер одной петли в сантиметрах: петля шире, чем выше. */
export const STITCH_W = 0.5, ROW_H = 0.36;
/** Перед свитера: столько петель и рядов видно на развёртке. */
export const FRONT_W = 72, FRONT_H = 112;
