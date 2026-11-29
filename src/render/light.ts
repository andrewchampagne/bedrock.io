// Retro lighting: a darkness layer with dithered light pools punched out of
// it, plus warm additive glows. Everything is quantized to a few levels and
// ordered-dithered so it reads as pixel art, not a smooth gradient.

import { bayer, makeCanvas } from './pixel';

export interface Light {
  x: number;
  y: number;
  r: number;
  /** Optional tint for the additive glow (CSS colour). */
  color?: string;
  glow?: number; // 0..1 strength of the tint
}

const maskCache = new Map<number, HTMLCanvasElement>();
const glowCache = new Map<string, HTMLCanvasElement>();

/** White disc whose alpha falls off in 4 dithered steps. */
function mask(r: number): HTMLCanvasElement {
  r = Math.max(2, Math.round(r));
  const hit = maskCache.get(r);
  if (hit) return hit;
  const size = r * 2;
  const [c, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - r;
      const dy = y + 0.5 - r;
      const d = Math.sqrt(dx * dx + dy * dy) / r;
      if (d >= 1) continue;
      const intensity = Math.pow(1 - d, 0.85);
      const level = Math.min(4, Math.floor(intensity * 4 + bayer(x, y)));
      const o = (y * size + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = 255;
      img.data[o + 3] = Math.round((level / 4) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  maskCache.set(r, c);
  return c;
}

/** Coloured, dithered glow sprite for additive blending. */
function glow(r: number, color: string): HTMLCanvasElement {
  r = Math.max(2, Math.round(r));
  const key = `${r}:${color}`;
  const hit = glowCache.get(key);
  if (hit) return hit;
  const size = r * 2;
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = color;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - r;
      const dy = y + 0.5 - r;
      const d = Math.sqrt(dx * dx + dy * dy) / r;
      if (d >= 1) continue;
      if (1 - d > bayer(x, y) * 1.15 + 0.08) ctx.fillRect(x, y, 1, 1);
    }
  }
  glowCache.set(key, c);
  return c;
}

export class LightLayer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;

  constructor() {
    [this.canvas, this.ctx] = makeCanvas(1, 1);
  }

  resize(w: number, h: number): void {
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx.imageSmoothingEnabled = false;
  }

  /**
   * @param darkness per-row darkness alpha (screen space), sampled every 4 rows
   * @param lights screen-space lights
   */
  render(target: CanvasRenderingContext2D, darkness: (y: number) => number, lights: Light[]): void {
    const { ctx, w, h } = this;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) {
      const a = darkness(y);
      if (a <= 0.01) continue;
      ctx.fillStyle = `rgba(5,3,10,${a.toFixed(3)})`;
      ctx.fillRect(0, y, w, 4);
    }
    ctx.globalCompositeOperation = 'destination-out';
    for (const l of lights) {
      if (l.x + l.r < 0 || l.x - l.r > w || l.y + l.r < 0 || l.y - l.r > h) continue;
      const m = mask(l.r);
      ctx.drawImage(m, Math.round(l.x - m.width / 2), Math.round(l.y - m.height / 2));
    }
    target.drawImage(this.canvas, 0, 0);

    // warm/cool tints
    target.save();
    target.globalCompositeOperation = 'lighter';
    for (const l of lights) {
      if (!l.color || !l.glow) continue;
      if (l.x + l.r < 0 || l.x - l.r > w || l.y + l.r < 0 || l.y - l.r > h) continue;
      const g = glow(l.r * 0.9, l.color);
      target.globalAlpha = l.glow;
      target.drawImage(g, Math.round(l.x - g.width / 2), Math.round(l.y - g.height / 2));
    }
    target.restore();
  }
}
