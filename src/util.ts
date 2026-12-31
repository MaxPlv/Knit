import type { Pixels } from './analyze.ts';
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
/** Снимок любого размера → точки не больше 512 по длинной стороне, прозрачное становится белым. */
export async function pixelsOf(src: string | HTMLCanvasElement): Promise<Pixels> {
  const i = typeof src === 'string' ? await load(src) : src;
  const w0 = 'naturalWidth' in i ? i.naturalWidth : i.width, h0 = 'naturalHeight' in i ? i.naturalHeight : i.height, k = Math.min(1, 512 / Math.max(w0, h0));
  const c = document.createElement('canvas'); c.width = Math.max(24, Math.round(w0 * k)); c.height = Math.max(24, Math.round(h0 * k));
  const g = c.getContext('2d', { willReadFrequently: true })!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height);
  return g.getImageData(0, 0, c.width, c.height);
}
export const el = <T extends HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s)!;
