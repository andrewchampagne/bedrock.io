// The surface above the mine: dusk sky, mountains, pines, the headframe
// tower, a shack, a lantern post and a cart of gems. World y < 0.

import { hash2 } from '../logic/rng';
import type { Light } from './light';
import { bayer, line, makeCanvas, tinyText } from './pixel';

const SKY = ['#0b0818', '#120d24', '#1a1230', '#24173d', '#311b47', '#43204f', '#592656', '#722d58', '#8c3656', '#a84352', '#c2554d', '#d96c4a', '#ea874e'];

export const HEADFRAME_TOP = -64;
export const WHEEL_Y = -72;

function fill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c: string): void {
  ctx.fillStyle = c;
  ctx.fillRect(x, y, w, h);
}

export class Surface {
  private backdrop: HTMLCanvasElement | null = null;
  private bw = 0;
  private bh = 0;

  /** Static sky + mountains, covering world y ∈ [-h, 0). */
  private build(W: number, h: number): HTMLCanvasElement {
    const [c, ctx] = makeCanvas(W, h);
    // sky: banded and ordered-dithered
    for (let y = 0; y < h; y++) {
      const t = (y / h) * (SKY.length - 1);
      for (let x = 0; x < W; x++) {
        const i = Math.min(SKY.length - 1, Math.floor(t + bayer(x, y) - 0.25));
        ctx.fillStyle = SKY[Math.max(0, i)];
        ctx.fillRect(x, y, 1, 1);
      }
    }
    // moon
    const mx = Math.round(W * 0.8);
    const my = Math.round(h * 0.28);
    for (let dy = -9; dy <= 9; dy++) {
      for (let dx = -9; dx <= 9; dx++) {
        const d = Math.sqrt(dx * dx + dy * dy);
        const cut = Math.sqrt((dx + 4) * (dx + 4) + (dy - 2) * (dy - 2));
        if (d < 6.5 && cut > 6) {
          ctx.fillStyle = d > 5.4 ? '#cdb98a' : dx > 3 && dy < 0 ? '#fff6d8' : '#f2e3b4';
          ctx.fillRect(mx + dx, my + dy, 1, 1);
        } else if (d < 9 && d >= 7 && cut > 6 && bayer(mx + dx, my + dy) < 0.25) {
          ctx.fillStyle = '#4a2a5a';
          ctx.fillRect(mx + dx, my + dy, 1, 1);
        }
      }
    }
    // far mountains
    for (let x = 0; x < W; x++) {
      const hgt = 34 + 12 * Math.sin(x * 0.021 + 1) + 8 * Math.sin(x * 0.057 + 2) + 4 * Math.sin(x * 0.13);
      const top = Math.round(h - hgt);
      const prev = 34 + 12 * Math.sin((x - 1) * 0.021 + 1) + 8 * Math.sin((x - 1) * 0.057 + 2) + 4 * Math.sin((x - 1) * 0.13);
      for (let y = top; y < h; y++) {
        let col = '#3a2050';
        if (y === top) col = hgt > prev ? '#6a3a78' : '#4a2a60';
        if (hgt > 48 && y < top + 2) col = '#cdb8dc';
        if (y > top + 6 && bayer(x, y) < (y - top - 6) / 40) col = '#2e1a42';
        fill(ctx, x, y, 1, 1, col);
      }
    }
    // near hills + pines
    for (let x = 0; x < W; x++) {
      const hgt = 13 + 5 * Math.sin(x * 0.043 + 3) + 3 * Math.sin(x * 0.11 + 1);
      const top = Math.round(h - hgt);
      for (let y = top; y < h; y++) fill(ctx, x, y, 1, 1, y === top ? '#2a1838' : '#1a0f25');
    }
    for (let x = 2; x < W - 2; x += 3 + Math.floor(hash2(x, 1, 71) * 6)) {
      const hgt = 13 + 5 * Math.sin(x * 0.043 + 3) + 3 * Math.sin(x * 0.11 + 1);
      const base = Math.round(h - hgt) + 1;
      const th = 5 + Math.floor(hash2(x, 2, 71) * 8);
      for (let r = 0; r < th; r++) {
        const w = Math.floor((r * 2) / 3) * 2 + 1;
        fill(ctx, x - (w >> 1), base - th + r, w, 1, r % 3 === 2 ? '#0f0817' : '#140b1e');
      }
      fill(ctx, x, base, 1, 2, '#0f0817');
    }
    return c;
  }

  /** Draw everything above ground. camY is the world y at the top of the screen. */
  draw(ctx: CanvasRenderingContext2D, W: number, H: number, camY: number, cx: number, half: number, time: number, wheelAngle: number, lights: Light[]): void {
    if (camY >= 0) return;
    const h = Math.max(200, H);
    if (!this.backdrop || this.bw !== W || this.bh !== h) {
      this.backdrop = this.build(W, h);
      this.bw = W;
      this.bh = h;
    }
    const groundY = Math.round(-camY); // screen y of world y = 0
    // fill above the backdrop with the top sky colour
    if (groundY - h > 0) fill(ctx, 0, 0, W, groundY - h, SKY[0]);
    ctx.drawImage(this.backdrop, 0, groundY - h);

    // stars
    const skyTop = groundY - h;
    for (let i = 0; i < 70; i++) {
      const sx = Math.floor(hash2(i, 1, 55) * W);
      const sy = skyTop + Math.floor(hash2(i, 2, 55) * h * 0.55);
      if (sy < 0 || sy >= H) continue;
      const tw = Math.sin(time * (1 + hash2(i, 3, 55) * 2) + i);
      if (tw < -0.6) continue;
      const big = hash2(i, 4, 55) > 0.9;
      ctx.fillStyle = tw > 0.7 ? '#fff6d8' : '#b8a8d8';
      ctx.fillRect(sx, sy, 1, 1);
      if (big && tw > 0.4) {
        ctx.fillStyle = '#8a7ab8';
        ctx.fillRect(sx - 1, sy, 1, 1);
        ctx.fillRect(sx + 1, sy, 1, 1);
        ctx.fillRect(sx, sy - 1, 1, 1);
        ctx.fillRect(sx, sy + 1, 1, 1);
      }
    }

    // drifting clouds
    for (let i = 0; i < 4; i++) {
      const speed = 2 + i;
      const cw = 22 + i * 7;
      const x = Math.round(((hash2(i, 9, 61) * (W + cw) + time * speed) % (W + cw * 2)) - cw);
      const y = skyTop + Math.round(h * (0.38 + i * 0.09));
      fill(ctx, x, y, cw, 2, '#3a1d48');
      fill(ctx, x + 4, y - 2, cw - 10, 2, '#4a2453');
      fill(ctx, x + 8, y - 3, cw - 18, 1, '#5a2c5c');
      fill(ctx, x + 3, y + 2, cw - 6, 1, '#2c1638');
    }

    const gy = groundY; // ground line on screen
    // grass strip
    for (let x = 0; x < W; x++) {
      if (x >= cx - half && x < cx + half) continue;
      fill(ctx, x, gy - 1, 1, 1, '#2d4422');
      const tuft = hash2(x, 3, 91);
      if (tuft > 0.55) fill(ctx, x, gy - 2, 1, 1, '#3f5e2c');
      if (tuft > 0.9) fill(ctx, x, gy - 3, 1, 1, '#4f7434');
      if (tuft > 0.985) fill(ctx, x, gy - 3, 1, 1, '#e8b0c8');
    }

    // rails + cart (right)
    const railX = cx + half + 7;
    if (railX < W) {
      for (let x = railX; x < W; x++) {
        fill(ctx, x, gy - 3, 1, 1, '#7a8292');
        if ((x - railX) % 4 === 0) fill(ctx, x - 1, gy - 2, 3, 1, '#3a2414');
      }
      const cartX = cx + half + 16;
      if (cartX + 20 < W) this.drawCart(ctx, cartX, gy - 4, time);
      const signX = cx + half + 46;
      if (signX + 44 < W) this.drawSignpost(ctx, signX, gy);
    }

    // shack (left)
    const shackX = cx - half - 62;
    if (shackX > 2) this.drawShack(ctx, shackX, gy, time, lights);

    // lantern post
    const postX = cx - half - 12;
    if (postX > 2) {
      fill(ctx, postX - 1, gy - 27, 3, 27, '#160d08');
      fill(ctx, postX, gy - 26, 1, 26, '#4a2e1a');
      fill(ctx, postX, gy - 27, 6, 1, '#4a2e1a');
      const a = Math.sin(time * 1.7) * 0.35;
      const lx = Math.round(postX + 5 + Math.sin(a) * 4);
      const ly = Math.round(gy - 27 + Math.cos(a) * 4);
      line(ctx, postX + 5, gy - 27, lx, ly, '#2a2a2a');
      fill(ctx, lx - 2, ly, 5, 5, '#120c0a');
      fill(ctx, lx - 1, ly + 1, 3, 3, Math.sin(time * 9) > 0.8 ? '#fff0b0' : '#ffd27a');
      lights.push({ x: lx, y: ly + 2, r: 22, color: '#ffb547', glow: 0.35 });
    }

    // headframe tower over the shaft
    this.drawHeadframe(ctx, cx, half, gy, wheelAngle);
  }

  private drawCart(ctx: CanvasRenderingContext2D, x: number, y: number, time: number): void {
    // gems heaped on top
    const gems = ['#ffe066', '#62dcff', '#4fe596', '#c393ff', '#ff6a8a', '#ec8f4d', '#ffffff'];
    for (let i = 0; i < 16; i++) {
      const gx = x + 3 + (i % 8) * 2 - (i > 7 ? 1 : 0);
      const gyy = y - 11 - (i > 7 ? 2 : 0) - (i % 3 === 0 ? 1 : 0);
      fill(ctx, gx, gyy, 2, 2, gems[i % gems.length]);
    }
    const tw = Math.floor(time * 3) % 16;
    fill(ctx, x + 3 + (tw % 8) * 2, y - 13, 1, 1, '#ffffff');
    // body
    fill(ctx, x - 1, y - 11, 22, 9, '#0d0e12');
    fill(ctx, x, y - 10, 20, 7, '#474d59');
    fill(ctx, x, y - 10, 20, 1, '#7a8292');
    fill(ctx, x + 1, y - 5, 18, 2, '#2e323b');
    fill(ctx, x + 6, y - 9, 1, 5, '#2e323b');
    fill(ctx, x + 13, y - 9, 1, 5, '#2e323b');
    // wheels
    for (const wx of [x + 4, x + 15]) {
      fill(ctx, wx - 2, y - 3, 5, 4, '#0d0e12');
      fill(ctx, wx - 1, y - 2, 3, 2, '#6d7584');
    }
  }

  /** A hand-painted company sign on a crooked post. */
  private drawSignpost(ctx: CanvasRenderingContext2D, x: number, gy: number): void {
    fill(ctx, x + 18, gy - 22, 3, 22, '#160d08');
    fill(ctx, x + 19, gy - 21, 1, 21, '#5a3a22');
    // plank, nailed on slightly askew (one end a pixel lower)
    fill(ctx, x - 1, gy - 33, 44, 15, '#120b07');
    fill(ctx, x, gy - 32, 21, 13, '#9a6a40');
    fill(ctx, x + 21, gy - 31, 21, 13, '#9a6a40');
    fill(ctx, x, gy - 32, 21, 1, '#b8844f');
    fill(ctx, x + 21, gy - 31, 21, 1, '#b8844f');
    fill(ctx, x + 8, gy - 26, 3, 1, '#7a5232');
    fill(ctx, x + 30, gy - 22, 4, 1, '#7a5232');
    tinyText(ctx, 'BEDROCK', x + 7, gy - 30, '#3a1a0c');
    tinyText(ctx, 'MINING CO.', x + 2, gy - 24, '#3a1a0c');
    fill(ctx, x + 1, gy - 31, 1, 1, '#c8c0b0');
    fill(ctx, x + 40, gy - 30, 1, 1, '#c8c0b0');
  }

  private drawShack(ctx: CanvasRenderingContext2D, x: number, gy: number, time: number, lights: Light[]): void {
    const w = 38;
    const top = gy - 20;
    fill(ctx, x - 1, top - 1, w + 2, 21, '#120b07');
    for (let i = 0; i < w; i++) fill(ctx, x + i, top, 1, 20, i % 4 === 0 ? '#3e2716' : i % 4 === 2 ? '#6b4428' : '#5a3a22');
    // roof
    for (let r = 0; r < 8; r++) {
      const inset = 7 - r;
      fill(ctx, x - 3 + inset, top - 8 + r, w + 6 - inset * 2, 1, r === 0 ? '#5a4448' : r % 2 ? '#3a2a2e' : '#2e2124');
    }
    fill(ctx, x - 3, top - 1, w + 6, 1, '#1a1012');
    // chimney
    fill(ctx, x + w - 10, top - 13, 6, 8, '#141012');
    fill(ctx, x + w - 9, top - 12, 4, 7, '#5d5652');
    fill(ctx, x + w - 9, top - 12, 4, 1, '#857c76');
    // door
    fill(ctx, x + 5, gy - 13, 8, 13, '#1a0f08');
    fill(ctx, x + 6, gy - 12, 6, 12, '#3a2414');
    fill(ctx, x + 10, gy - 7, 1, 1, '#e8b33a');
    // window, warm and flickering
    const flick = Math.sin(time * 7) * 0.5 + Math.sin(time * 13.3) * 0.5;
    fill(ctx, x + 20, gy - 16, 11, 9, '#1a0f08');
    fill(ctx, x + 21, gy - 15, 9, 7, flick > 0.7 ? '#ffe9a0' : '#ffc95a');
    fill(ctx, x + 25, gy - 15, 1, 7, '#3a2414');
    fill(ctx, x + 21, gy - 12, 9, 1, '#3a2414');
    lights.push({ x: x + 25, y: gy - 11, r: 20, color: '#ffb547', glow: 0.3 + flick * 0.05 });
    // pickaxe leaning on the wall by the door
    line(ctx, x + 15, gy - 1, x + 18, gy - 11, '#120b07', 3);
    line(ctx, x + 15, gy - 1, x + 18, gy - 11, '#9a6434', 1);
    line(ctx, x + 15, gy - 12, x + 21, gy - 10, '#120b07', 3);
    line(ctx, x + 15, gy - 12, x + 21, gy - 10, '#9aa3b0', 1);
    fill(ctx, x + 21, gy - 10, 1, 1, '#e0e6ee');
    // sign
    fill(ctx, x + 8, top - 4, 19, 7, '#120b07');
    fill(ctx, x + 9, top - 3, 17, 5, '#9a6a40');
    tinyText(ctx, 'MINE', x + 10, top - 3, '#2a170c');
    void time;
  }

  private drawHeadframe(ctx: CanvasRenderingContext2D, cx: number, half: number, gy: number, wheelAngle: number): void {
    const topY = gy + HEADFRAME_TOP;
    const lx0 = cx - half - 3;
    const rx0 = cx + half + 2;
    const lx1 = cx - 9;
    const rx1 = cx + 8;
    const legX = (x0: number, x1: number, y: number) => x0 + ((x1 - x0) * (gy - y)) / (gy - topY);
    // braces
    const braces = [gy - 20, gy - 42];
    for (const by of braces) {
      line(ctx, legX(lx0, lx1, by), by, legX(rx0, rx1, by), by, '#1a0f08', 3);
      line(ctx, legX(lx0, lx1, by), by, legX(rx0, rx1, by), by, '#6b4428', 1);
    }
    line(ctx, legX(lx0, lx1, gy - 20), gy - 20, legX(rx0, rx1, gy - 42), gy - 42, '#1a0f08', 3);
    line(ctx, legX(lx0, lx1, gy - 20), gy - 20, legX(rx0, rx1, gy - 42), gy - 42, '#4a2e1a', 1);
    line(ctx, legX(rx0, rx1, gy - 20), gy - 20, legX(lx0, lx1, gy - 42), gy - 42, '#1a0f08', 3);
    line(ctx, legX(rx0, rx1, gy - 20), gy - 20, legX(lx0, lx1, gy - 42), gy - 42, '#4a2e1a', 1);
    // legs
    for (const [x0, x1] of [[lx0, lx1], [rx0, rx1]]) {
      line(ctx, x0, gy, x1, topY, '#1a0f08', 4);
      line(ctx, x0, gy, x1, topY, '#7a5232', 2);
      line(ctx, x0 - 1, gy, x1 - 1, topY, '#9a6a40', 1);
    }
    // sign on the lower brace
    fill(ctx, cx - 10, gy - 33, 21, 8, '#120b07');
    fill(ctx, cx - 9, gy - 32, 19, 6, '#9a6a40');
    fill(ctx, cx - 9, gy - 27, 19, 1, '#7a5232');
    tinyText(ctx, 'MINE', cx - 7, gy - 32, '#2a170c');
    // platform
    fill(ctx, cx - 13, topY - 1, 27, 4, '#120b07');
    fill(ctx, cx - 12, topY, 25, 2, '#7a5232');
    fill(ctx, cx - 12, topY, 25, 1, '#9a6a40');
    // wheel supports
    fill(ctx, cx - 6, gy + WHEEL_Y, 2, topY - (gy + WHEEL_Y), '#3e2716');
    fill(ctx, cx + 5, gy + WHEEL_Y, 2, topY - (gy + WHEEL_Y), '#3e2716');
    // wheel
    const wy = gy + WHEEL_Y;
    const R = 8;
    for (let a = 0; a < 64; a++) {
      const t = (a / 64) * Math.PI * 2;
      const px = Math.round(cx + Math.cos(t) * R);
      const py = Math.round(wy + Math.sin(t) * R);
      fill(ctx, px, py, 1, 1, t > Math.PI ? '#8a93a3' : '#3a3f48');
    }
    for (let s = 0; s < 4; s++) {
      const t = wheelAngle + (s * Math.PI) / 2;
      line(ctx, cx, wy, cx + Math.cos(t) * (R - 1), wy + Math.sin(t) * (R - 1), '#5d636f');
    }
    fill(ctx, cx - 1, wy - 1, 3, 3, '#1a1c22');
    fill(ctx, cx, wy, 1, 1, '#b8c0cc');
    // collar timbers around the shaft mouth
    fill(ctx, cx - half - 9, gy - 3, 9, 3, '#120b07');
    fill(ctx, cx + half, gy - 3, 9, 3, '#120b07');
    fill(ctx, cx - half - 8, gy - 2, 8, 2, '#7a5232');
    fill(ctx, cx + half + 1, gy - 2, 8, 2, '#7a5232');
  }
}
