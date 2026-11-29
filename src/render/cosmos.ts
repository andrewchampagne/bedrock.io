// The Eternal Expanse: the cosmos behind endless bedrock. It's drawn under
// the rock chunks, so it shows through wherever bedrock has broken into
// floating islands (and through the first cracks in the Diamond Depths).
//
// Layers, far to near, each scrolling slower than the camera so the void
// feels infinitely far away: a dithered sky gradient fixed to the screen,
// drifting nebulae, three starfields, and one or two celestial bodies per
// 1,000 m band (ringed planets, spiral galaxies, radiant cores, twin moons,
// an eye nebula), plus aurora ribbons and the odd comet. The sky palette
// shifts band to band, so the deeper you fall the more you see.

import { BEDROCK_DEPTH, PX_PER_M } from '../config';
import { hash2 } from '../logic/rng';
import { bayer, hexRGB, makeCanvas, mix, rgbStr, type RGB } from './pixel';

interface Sky {
  top: string;
  bot: string;
  /** nebula ramp: deep, mid, bright */
  neb: [string, string, string];
  aurora: string;
}

const SKIES: Sky[] = [
  { top: '#07041a', bot: '#2a0e4e', neb: ['#4a2490', '#c04ab0', '#ffb0e4'], aurora: '#9affd8' },
  { top: '#020a1a', bot: '#083848', neb: ['#14608a', '#36d0c8', '#d0fff6'], aurora: '#ffb0f0' },
  { top: '#120508', bot: '#4a1820', neb: ['#80303a', '#e0806a', '#ffdcac'], aurora: '#a8f0ff' },
  { top: '#03050e', bot: '#18223e', neb: ['#34549a', '#8ab0ff', '#ffffff'], aurora: '#ffe08a' },
  { top: '#020c0a', bot: '#08382a', neb: ['#186e52', '#58ffb0', '#eafff2'], aurora: '#d0a8ff' },
  { top: '#0e030d', bot: '#3a0a3c', neb: ['#701a66', '#ff5ab0', '#ffd4f2'], aurora: '#8af0ff' },
];

const TILE = 384;
/** Parallax rates (fraction of camera movement). */
const RATE = { nebula: 0.035, stars: [0.03, 0.08, 0.18], body: 0.1 } as const;

type BodyKind = 'planet' | 'galaxy' | 'core' | 'moons' | 'eye';

interface Body {
  kind: BodyKind;
  sprite: HTMLCanvasElement;
  /** Screen x of the centre. */
  x: number;
  /** World y (px) the body is centred on. */
  wy: number;
}

const skyFor = (band: number): Sky => SKIES[((band % SKIES.length) + SKIES.length) % SKIES.length];
const rgb = hexRGB;

export class Cosmos {
  private W = 0;
  private H = 0;
  private gradients = new Map<number, HTMLCanvasElement>();
  private nebulae = new Map<number, HTMLCanvasElement>();
  private starTiles: HTMLCanvasElement[] = [];
  private twinklers: { x: number; y: number; layer: number; phase: number; speed: number; color: string }[] = [];
  private bodies = new Map<number, Body[]>();

  resize(W: number, H: number): void {
    if (W === this.W && H === this.H) return;
    const widthChanged = W !== this.W;
    this.W = W;
    this.H = H;
    this.gradients.clear();
    if (widthChanged) {
      this.nebulae.clear();
      this.bodies.clear();
      this.buildStars();
    }
  }

  // ------------------------------------------------------------ layers
  private gradient(i: number): HTMLCanvasElement {
    let g = this.gradients.get(i);
    if (g) return g;
    const { W, H } = this;
    const sky = SKIES[i];
    const [c, ctx] = makeCanvas(W, H);
    const img = ctx.createImageData(W, H);
    const top = rgb(sky.top);
    const bot = rgb(sky.bot);
    const mid = mix(top, rgb(sky.neb[0]), 0.35);
    for (let y = 0; y < H; y++) {
      const t = y / Math.max(1, H - 1);
      for (let x = 0; x < W; x++) {
        // dithered three-stop ramp: deep at the top, a faint glow in the middle, warmer below
        const v = t + (bayer(x, y) - 0.5) * 0.18;
        const col: RGB = v < 0.45 ? mix(top, mid, Math.max(0, v / 0.45)) : mix(mid, bot, Math.min(1, (v - 0.45) / 0.55));
        const o = (y * W + x) * 4;
        img.data[o] = col[0];
        img.data[o + 1] = col[1];
        img.data[o + 2] = col[2];
        img.data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    this.gradients.set(i, c);
    return c;
  }

  private nebula(i: number): HTMLCanvasElement {
    let n = this.nebulae.get(i);
    if (n) return n;
    // generated at half resolution (it's far away and soft) and drawn at 2×
    const W = Math.ceil(this.W / 2);
    const T = TILE / 2;
    const sky = SKIES[i];
    const [c, ctx] = makeCanvas(W, T);
    const img = ctx.createImageData(W, T);
    const ramp = sky.neb.map(rgb);
    const seed = 900 + i * 13;
    for (let y = 0; y < T; y++) {
      for (let x = 0; x < W; x++) {
        // tileable fbm: sample on a torus so the tile wraps without seams
        let d = 0;
        let amp = 0.55;
        let freq = 1;
        for (let o = 0; o < 4; o++) {
          d += amp * torusNoise(x / W, y / T, 3 * freq, seed + o);
          amp *= 0.5;
          freq *= 2;
        }
        const wisp = torusNoise(x / W, y / T, 9, seed + 7);
        d = d * 0.8 + wisp * 0.25;
        const th = d + (bayer(x, y) - 0.5) * 0.12;
        if (th < 0.48) continue;
        const k = th > 0.74 ? 2 : th > 0.62 ? 1 : 0;
        const o2 = (y * W + x) * 4;
        img.data[o2] = ramp[k][0];
        img.data[o2 + 1] = ramp[k][1];
        img.data[o2 + 2] = ramp[k][2];
        img.data[o2 + 3] = k === 0 ? 150 : k === 1 ? 200 : 240;
      }
    }
    ctx.putImageData(img, 0, 0);
    const [full, fctx] = makeCanvas(this.W, TILE);
    fctx.imageSmoothingEnabled = false;
    fctx.drawImage(c, 0, 0, W * 2, TILE);
    this.nebulae.set(i, full);
    return full;
  }

  /** Build one missing sky (gradient or nebula) ahead of time; cheap to call
   *  every idle frame once the miner is nearing bedrock. */
  prewarm(): void {
    if (!this.W || !this.H) return;
    for (let i = 0; i < SKIES.length; i++) {
      if (!this.gradients.has(i)) {
        this.gradient(i);
        return;
      }
      if (!this.nebulae.has(i)) {
        this.nebula(i);
        return;
      }
    }
  }

  private buildStars(): void {
    const W = this.W;
    this.starTiles = [];
    this.twinklers = [];
    const specs = [
      { density: 0.004, cols: ['#5a5a7a', '#6e6a90', '#4a5a7a'], big: 0 },
      { density: 0.0022, cols: ['#a8a8d0', '#c8c0e8', '#9ab8e0'], big: 0.04 },
      { density: 0.0009, cols: ['#ffffff', '#ffe8c8', '#d8f0ff'], big: 0.25 },
    ];
    specs.forEach((sp, layer) => {
      const [c, ctx] = makeCanvas(W, TILE);
      const n = Math.floor(W * TILE * sp.density);
      for (let i = 0; i < n; i++) {
        const x = Math.floor(hash2(i, layer, 41) * W);
        const y = Math.floor(hash2(i, layer, 42) * TILE);
        const col = sp.cols[Math.floor(hash2(i, layer, 43) * sp.cols.length)];
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
        if (hash2(i, layer, 44) < sp.big) {
          ctx.globalAlpha = 0.55;
          ctx.fillRect(x - 1, y, 1, 1);
          ctx.fillRect(x + 1, y, 1, 1);
          ctx.fillRect(x, y - 1, 1, 1);
          ctx.fillRect(x, y + 1, 1, 1);
          ctx.globalAlpha = 1;
        }
        if (layer > 0 && hash2(i, layer, 45) < 0.06) {
          this.twinklers.push({ x, y, layer, phase: hash2(i, layer, 46) * 6.28, speed: 1.2 + hash2(i, layer, 47) * 2.4, color: col });
        }
      }
      this.starTiles.push(c);
    });
  }

  /** The celestial bodies of one band, seeded so everyone sees the same sky. */
  private bandBodies(band: number): Body[] {
    let list = this.bodies.get(band);
    if (list) return list;
    list = [];
    const sky = skyFor(band);
    const r = (k: number) => hash2(band, k, 777);
    const kinds: BodyKind[] = ['planet', 'galaxy', 'core', 'moons', 'eye'];
    const count = band === 0 ? 1 : 1 + (r(1) > 0.6 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      // the very first band always opens with the radiant core: the heart of it all
      const kind = band === 0 && i === 0 ? 'core' : kinds[Math.floor(r(2 + i) * kinds.length)];
      const sprite = drawBody(kind, sky, band * 31 + i);
      const side = i === 0 ? (r(5) > 0.5 ? 0.24 : 0.76) : r(6) > 0.5 ? 0.18 : 0.82;
      const x = Math.round(this.W * side + (r(7 + i) - 0.5) * this.W * 0.12);
      const wy = (BEDROCK_DEPTH + band * 1000 + 250 + r(9 + i) * 500) * PX_PER_M;
      list.push({ kind, sprite, x, wy });
    }
    this.bodies.set(band, list);
    return list;
  }

  // ------------------------------------------------------------ draw
  /** Draw the expanse for a camera at world y `camY`. */
  draw(ctx: CanvasRenderingContext2D, camY: number, t: number): void {
    const { W, H } = this;
    if (!W || !H) return;
    const midM = (camY + H / 2) / PX_PER_M;
    const pos = (midM - BEDROCK_DEPTH) / 1000;
    const band = Math.max(0, Math.floor(pos));
    const frac = pos - band;
    const sky = skyFor(band);
    const i = SKIES.indexOf(sky);
    const iNext = SKIES.indexOf(skyFor(band + 1));
    // fade into the next band's sky over the last third of each band
    const blend = pos < 0 ? 0 : Math.max(0, (frac - 0.66) / 0.34);

    ctx.drawImage(this.gradient(i), 0, 0);
    if (blend > 0) {
      ctx.globalAlpha = blend;
      ctx.drawImage(this.gradient(iNext), 0, 0);
      ctx.globalAlpha = 1;
    }

    // nebula, drifting sideways
    const drift = (t * 1.2) % W;
    this.tile(ctx, this.nebula(i), camY * RATE.nebula, drift, 1 - blend);
    if (blend > 0) this.tile(ctx, this.nebula(iNext), camY * RATE.nebula, drift, blend);

    // aurora ribbons in some bands
    if (hash2(band, 3, 778) > 0.45) this.aurora(ctx, sky.aurora, t, band);

    // stars, far to near, with twinkles
    this.starTiles.forEach((tile, layer) => this.tile(ctx, tile, camY * RATE.stars[layer], 0, 1));
    for (const s of this.twinklers) {
      const v = Math.sin(t * s.speed + s.phase);
      if (v < 0.8) continue;
      const y = mod(s.y - camY * RATE.stars[s.layer], TILE);
      for (let yy = y; yy < H; yy += TILE) {
        ctx.fillStyle = s.color;
        ctx.fillRect(s.x - 1, yy, 3, 1);
        ctx.fillRect(s.x, yy - 1, 1, 3);
        if (v > 0.95) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(s.x, yy, 1, 1);
          ctx.globalAlpha = 0.5;
          ctx.fillRect(s.x - 2, yy, 1, 1);
          ctx.fillRect(s.x + 2, yy, 1, 1);
          ctx.globalAlpha = 1;
        }
      }
    }

    // celestial bodies from this band and its neighbours, slow parallax
    for (let b = Math.max(0, band - 1); b <= band + 1; b++) {
      for (const body of this.bandBodies(b)) {
        const sy = H / 2 + (body.wy - (camY + H / 2)) * RATE.body;
        const s = body.sprite;
        if (sy + s.height / 2 < 0 || sy - s.height / 2 > H) continue;
        const bob = body.kind === 'moons' ? Math.round(Math.sin(t * 0.4 + b) * 1) : 0;
        ctx.drawImage(s, Math.round(body.x - s.width / 2), Math.round(sy - s.height / 2) + bob);
      }
    }

    // a comet now and then
    const cycle = 11 + (band % 3) * 2;
    const ph = (t + band * 3.7) % cycle;
    if (ph < 1.6) this.comet(ctx, ph / 1.6, Math.floor((t + band * 3.7) / cycle));
  }

  private tile(ctx: CanvasRenderingContext2D, tile: HTMLCanvasElement, offY: number, offX: number, alpha: number): void {
    if (alpha <= 0) return;
    const { W, H } = this;
    ctx.globalAlpha = alpha;
    const y0 = -mod(offY, TILE);
    const x0 = -mod(offX, W);
    for (let y = y0; y < H; y += TILE) {
      ctx.drawImage(tile, x0, y);
      if (x0 < 0) ctx.drawImage(tile, x0 + W, y);
    }
    ctx.globalAlpha = 1;
  }

  private aurora(ctx: CanvasRenderingContext2D, color: string, t: number, band: number): void {
    const { W, H } = this;
    const base = H * (0.22 + hash2(band, 4, 778) * 0.25);
    for (let ribbon = 0; ribbon < 2; ribbon++) {
      ctx.fillStyle = color;
      for (let x = 0; x < W; x += 1) {
        const y = base + ribbon * 16 + Math.sin(x * 0.028 + t * 0.5 + ribbon) * 9 + Math.sin(x * 0.011 - t * 0.27 + band) * 15;
        const h = 8 + Math.sin(x * 0.07 + t * 1.3 + ribbon * 2) * 5;
        const a = 0.1 + 0.08 * Math.sin(x * 0.045 - t * 0.9 + ribbon);
        if (a <= 0.03) continue;
        ctx.globalAlpha = a;
        ctx.fillRect(x, Math.round(y), 1, Math.max(2, Math.round(h)));
        if ((x + Math.floor(t * 8)) % 7 === 0) {
          ctx.globalAlpha = a * 2;
          ctx.fillRect(x, Math.round(y), 1, 2);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  private comet(ctx: CanvasRenderingContext2D, p: number, n: number): void {
    const { W, H } = this;
    const fromLeft = hash2(n, 1, 779) > 0.5;
    const y0 = H * (0.08 + hash2(n, 2, 779) * 0.4);
    const x = fromLeft ? -20 + p * (W + 40) : W + 20 - p * (W + 40);
    const y = y0 + p * H * 0.25;
    const dir = fromLeft ? -1 : 1;
    for (let k = 0; k < 22; k++) {
      ctx.globalAlpha = (1 - k / 22) * 0.8;
      ctx.fillStyle = k < 3 ? '#ffffff' : '#a8e8ff';
      ctx.fillRect(Math.round(x + dir * k), Math.round(y - k * 0.25), 1, 1);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.round(x) - 1, Math.round(y), 2, 1);
  }
}

// ---------------------------------------------------------------- helpers
const mod = (a: number, m: number) => ((a % m) + m) % m;

/** Value noise sampled on a torus, so a tile repeats seamlessly both ways. */
function torusNoise(u: number, v: number, f: number, seed: number): number {
  const fx = u * f;
  const fy = v * f;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const g = (x: number, y: number) => hash2(mod(x, f), mod(y, f), seed);
  const a = g(x0, y0);
  const b = g(x0 + 1, y0);
  const c = g(x0, y0 + 1);
  const d = g(x0 + 1, y0 + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Pre-render one celestial body. */
function drawBody(kind: BodyKind, sky: Sky, seed: number): HTMLCanvasElement {
  const r = (k: number) => hash2(seed, k, 780);
  const neb = sky.neb.map(rgb);
  switch (kind) {
    case 'planet': {
      const rad = 9 + Math.floor(r(1) * 9);
      const S = rad * 5;
      const [c, ctx] = makeCanvas(S, rad * 3);
      const cx = S / 2;
      const cy = rad * 1.5;
      const base = neb[Math.floor(r(2) * 3)];
      const alt = neb[(Math.floor(r(2) * 3) + 1) % 3];
      const ring = (front: boolean) => {
        for (let a = 0; a < 360; a += 1.2) {
          const ang = (a * Math.PI) / 180;
          const isFront = Math.sin(ang) > 0;
          if (isFront !== front) continue;
          for (let k = 0; k < 3; k++) {
            const rx = rad * (1.55 + k * 0.18);
            const px = Math.round(cx + Math.cos(ang) * rx);
            const py = Math.round(cy + Math.sin(ang) * rx * 0.28);
            ctx.fillStyle = rgbStr(k === 1 ? mix(alt, [255, 255, 255], 0.4) : alt, k === 1 ? 0.95 : 0.6);
            ctx.fillRect(px, py, 1, 1);
          }
        }
      };
      ring(false);
      for (let y = -rad; y <= rad; y++) {
        for (let x = -rad; x <= rad; x++) {
          const d = x * x + y * y;
          if (d > rad * rad) continue;
          const band = Math.floor((y + rad) / Math.max(2, rad / 4)) % 2;
          let col = band ? base : mix(base, alt, 0.5);
          // terminator: lit from the upper left, dithered into night
          const light = (-x - y) / (rad * 1.4) + 0.35;
          if (light + (bayer(x + 50, y + 50) - 0.5) * 0.5 < 0) col = mix(col, rgb(sky.top), 0.75);
          if (d > (rad - 1) * (rad - 1) && light > 0) col = mix(col, [255, 255, 255], 0.35);
          ctx.fillStyle = rgbStr(col);
          ctx.fillRect(Math.round(cx + x), Math.round(cy + y), 1, 1);
        }
      }
      ring(true);
      return c;
    }
    case 'galaxy': {
      const S = 56;
      const [c, ctx] = makeCanvas(S, S);
      const arms = 2 + Math.floor(r(1) * 2);
      const tilt = 0.45 + r(2) * 0.35;
      for (let i = 0; i < 900; i++) {
        const arm = i % arms;
        const tt = hash2(i, seed, 781);
        const ang = tt * 9 + (arm * Math.PI * 2) / arms;
        const rad = 2 + tt * 24;
        const jitter = (hash2(i, seed, 782) - 0.5) * (2 + rad * 0.18);
        const x = S / 2 + Math.cos(ang) * rad + jitter;
        const y = S / 2 + (Math.sin(ang) * rad + jitter) * tilt;
        const k = tt < 0.25 ? 2 : tt < 0.6 ? 1 : 0;
        ctx.fillStyle = rgbStr(neb[k], 0.35 + (1 - tt) * 0.6);
        ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(S / 2 - 1, S / 2 - 1, 3, 2);
      ctx.fillStyle = rgbStr(neb[2], 0.6);
      ctx.fillRect(S / 2 - 3, S / 2 - 1, 7, 2);
      return c;
    }
    case 'core': {
      // the radiant core: a white heart with rays and halos
      const S = 72;
      const [c, ctx] = makeCanvas(S, S);
      const cx = S / 2;
      for (let ring = 0; ring < 3; ring++) {
        const rad = 12 + ring * 9;
        for (let a = 0; a < 360; a += 2) {
          if ((a + ring * 7) % 6 > 2) continue;
          const ang = (a * Math.PI) / 180;
          ctx.fillStyle = rgbStr(neb[2 - ring], 0.5 - ring * 0.12);
          ctx.fillRect(Math.round(cx + Math.cos(ang) * rad), Math.round(cx + Math.sin(ang) * rad), 1, 1);
        }
      }
      for (let ray = 0; ray < 8; ray++) {
        const ang = (ray / 8) * Math.PI * 2 + r(1);
        const len = ray % 2 ? 18 : 30;
        for (let k = 4; k < len; k++) {
          if (bayer(k, ray) > 1 - k / len + 0.15) continue;
          ctx.fillStyle = rgbStr(mix(neb[2], [255, 255, 255], 0.5), 0.8 - k / len);
          ctx.fillRect(Math.round(cx + Math.cos(ang) * k), Math.round(cx + Math.sin(ang) * k), 1, 1);
        }
      }
      for (let y = -5; y <= 5; y++) {
        for (let x = -5; x <= 5; x++) {
          const d = Math.sqrt(x * x + y * y);
          if (d > 5) continue;
          ctx.fillStyle = d < 2.2 ? '#ffffff' : rgbStr(neb[2], 1 - d / 7);
          ctx.fillRect(cx + x, cx + y, 1, 1);
        }
      }
      return c;
    }
    case 'moons': {
      const [c, ctx] = makeCanvas(48, 32);
      const moon = (mx: number, my: number, rad: number, col: RGB) => {
        for (let y = -rad; y <= rad; y++) {
          for (let x = -rad; x <= rad; x++) {
            if (x * x + y * y > rad * rad) continue;
            let cc = col;
            if (x + y > rad * 0.4) cc = mix(col, [10, 8, 20], 0.65);
            if (hash2(x + mx, y + my, seed) > 0.9) cc = mix(cc, [0, 0, 0], 0.25);
            ctx.fillStyle = rgbStr(cc);
            ctx.fillRect(mx + x, my + y, 1, 1);
          }
        }
      };
      moon(16, 16, 9, mix(neb[2], [230, 230, 240], 0.5));
      moon(36, 9, 4, mix(neb[1], [255, 255, 255], 0.3));
      return c;
    }
    case 'eye': {
      const [c, ctx] = makeCanvas(64, 40);
      for (let k = 0; k < 4; k++) {
        const rx = 8 + k * 7;
        const ry = 4 + k * 4;
        for (let a = 0; a < 360; a += 1.5) {
          const ang = (a * Math.PI) / 180;
          if (bayer(a | 0, k) > 0.8 - k * 0.1) continue;
          ctx.fillStyle = rgbStr(neb[Math.max(0, 2 - k)], 0.75 - k * 0.15);
          ctx.fillRect(Math.round(32 + Math.cos(ang) * rx), Math.round(20 + Math.sin(ang) * ry), 1, 1);
        }
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(31, 19, 2, 2);
      return c;
    }
  }
}
