// The rock column, generated procedurally and cached in horizontal chunks.
// World space: x = 0..W (low-res pixels), y = 0 at the surface, +y is down.
// Each chunk has an albedo layer (lit by the lighting pass), an emissive
// layer (glows in the dark: crystals, lava, diamond specks), and lists of
// light sources, torches and twinkles for the scene to animate.

import { PX_PER_M, ZONES } from '../config';
import { hash2 } from '../logic/rng';

let SEED_OFFSET = 0;
const H = (x: number, y: number, s: number) => hash2(x, y, s + SEED_OFFSET);
import type { Light } from './light';
import { bayer, hexRGB, makeCanvas, tinyText, tinyTextWidth, type RGB } from './pixel';

export const CHUNK_H = 128;

type Kind = 'soil' | 'clay' | 'granite' | 'slate' | 'crystal' | 'magma' | 'bedrock';

interface ZoneStyle {
  kind: Kind;
  /** dark, mid, light, crack, accent1, accent2 */
  pal: RGB[];
  cell: [number, number];
}

const STYLES: ZoneStyle[] = [
  { kind: 'soil', cell: [7, 6], pal: ['#3a2416', '#573620', '#74492b', '#1e1109', '#80776d', '#8a6239'].map(hexRGB) },
  { kind: 'clay', cell: [13, 5], pal: ['#6a3420', '#8c4a2a', '#b0643a', '#38190e', '#cf8e52', '#7d7268'].map(hexRGB) },
  { kind: 'granite', cell: [11, 9], pal: ['#3a3639', '#575254', '#7a7476', '#1b181a', '#d0813a', '#9a4426'].map(hexRGB) },
  { kind: 'slate', cell: [17, 5], pal: ['#20263a', '#2f3850', '#45506e', '#0f111a', '#d8e4f2', '#8a9ac0'].map(hexRGB) },
  { kind: 'crystal', cell: [10, 10], pal: ['#1f1436', '#2e1f52', '#432e78', '#0d0719', '#b07bff', '#5fe3ff'].map(hexRGB) },
  { kind: 'magma', cell: [9, 8], pal: ['#2a1210', '#3d1912', '#57221a', '#ff6a1f', '#ffb547', '#c83a14'].map(hexRGB) },
  { kind: 'bedrock', cell: [14, 12], pal: ['#141319', '#201f28', '#33303d', '#050407', '#4c485c', '#e8f6ff'].map(hexRGB) },
];

export const zoneStyle = (i: number) => STYLES[Math.max(0, Math.min(STYLES.length - 1, i))];

/** Timber per shaft: oak, walnut, pale pine, old red paint. */
const WOODS: RGB[][] = [
  ['#2a170c', '#5a3a22', '#7a5232', '#9a6a40'],
  ['#1c0f08', '#3e2516', '#56351f', '#6e4a2c'],
  ['#3a2614', '#7a5a34', '#9a7a48', '#bc9a5c'],
  ['#2a0e0a', '#6a2a1e', '#8a3a28', '#a85a3a'],
].map((w) => w.map(hexRGB));
let WOOD = WOODS[0];
const IRON = ['#15161b', '#2e323b', '#474d59', '#6d7584'].map(hexRGB);
const BONE = { l: '#d8cbaa', m: '#ab9b7c', d: '#6d6150' };

/** Zone index at a world position, with a wavy boundary. */
export function zoneAtWorld(x: number, y: number): number {
  if (y < 0) return 0;
  const wobble = (H(Math.floor(x / 5), 7, 3) - 0.5) * 6 + Math.sin(x * 0.07) * 4 + Math.sin(x * 0.023 + 1.3) * 6;
  const m = (y + wobble) / PX_PER_M;
  let z = 0;
  for (let i = 0; i < ZONES.length; i++) if (m >= ZONES[i].top) z = i;
  return z;
}

export interface ShaftGeom {
  cx: number;
  half: number;
}

export function shaftGeom(W: number): ShaftGeom {
  const width = Math.max(44, Math.min(56, Math.round(W * 0.15)));
  return { cx: Math.floor(W / 2), half: Math.floor(width / 2) };
}

export interface Torch {
  x: number;
  y: number;
  side: -1 | 1;
}

export interface Twinkle {
  x: number;
  y: number;
  color: string;
}

export interface Chunk {
  idx: number;
  albedo: HTMLCanvasElement;
  emissive: HTMLCanvasElement;
  lights: Light[];
  torches: Torch[];
  twinkles: Twinkle[];
}

// ---------------------------------------------------------------- noise
let wF1 = 0;
let wF2 = 0;
let wId = 0;
let wDx = 0;
let wDy = 0;

function worley(x: number, y: number, sx: number, sy: number, seed: number): void {
  const gx = Math.floor(x / sx);
  const gy = Math.floor(y / sy);
  let f1 = 1e9;
  let f2 = 1e9;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = gx + i;
      const cy = gy + j;
      const px = (cx + 0.15 + H(cx, cy, seed) * 0.7) * sx;
      const py = (cy + 0.15 + H(cx, cy, seed + 1) * 0.7) * sy;
      const dx = (x - px) / sx;
      const dy = (y - py) / sy;
      const d = dx * dx + dy * dy;
      if (d < f1) {
        f2 = f1;
        f1 = d;
        wId = H(cx, cy, seed + 2);
        wDx = dx;
        wDy = dy;
      } else if (d < f2) f2 = d;
    }
  }
  wF1 = Math.sqrt(f1);
  wF2 = Math.sqrt(f2);
}

function valueNoise(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = H(x0, y0, seed);
  const b = H(x0 + 1, y0, seed);
  const c = H(x0, y0 + 1, seed);
  const d = H(x0 + 1, y0 + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

// ---------------------------------------------------------------- rock pixel
const out: RGB = [0, 0, 0];
let outEmissive = false;

function set(c: RGB): void {
  out[0] = c[0];
  out[1] = c[1];
  out[2] = c[2];
}

function stonePixel(x: number, y: number, st: ZoneStyle, z: number): void {
  const p = st.pal;
  outEmissive = false;
  const n = H(x, y, 101 + z);
  switch (st.kind) {
    case 'soil': {
      const v = valueNoise(x / 3.2, y / 3.2, 5) * 0.7 + valueNoise(x / 9, y / 9, 6) * 0.3;
      const i = Math.max(0, Math.min(2, Math.floor(v * 3 + (bayer(x, y) - 0.5) * 0.9)));
      set(p[i]);
      worley(x, y, st.cell[0], st.cell[1], 31);
      if (wId > 0.84 && wF1 < 0.34) {
        const lit = wDx < -0.05 && wDy < -0.05;
        const dark = wDx > 0.08 && wDy > 0.06;
        set(lit ? [158, 150, 140] : dark ? [86, 80, 74] : p[4]);
        if (wF1 > 0.28) set([40, 32, 26]);
      } else if (n > 0.975) set(p[3]);
      break;
    }
    case 'clay': {
      const band = Math.floor((y + Math.sin(x * 0.045 + y * 0.01) * 3 + valueNoise(x / 14, y / 6, 9) * 4) / 3);
      const b = H(band, 3, 77);
      set(b < 0.3 ? p[0] : b > 0.75 ? p[2] : p[1]);
      worley(x, y, st.cell[0], st.cell[1], 41);
      if (wId > 0.9 && wF1 < 0.42) {
        set(wDy < -0.1 ? [156, 146, 134] : [110, 102, 94]);
        if (wF1 > 0.36) set(p[3]);
      } else if (n > 0.97) set(p[4]);
      else if (n < 0.025) set(p[3]);
      break;
    }
    default: {
      const [sx, sy] = st.cell;
      worley(x, y, sx, sy, 53 + z * 7);
      const e = wF2 - wF1;
      let base = wId < 0.25 ? p[0] : wId > 0.8 ? p[2] : p[1];
      if (st.kind === 'slate' && (wId * 10) % 1 > 0.5) base = p[1];
      set(base);
      const crackW = st.kind === 'magma' ? 0.095 : st.kind === 'slate' ? 0.07 : 0.085;
      if (e < crackW) {
        set(st.kind === 'magma' ? [26, 10, 8] : p[3]);
        if (st.kind === 'magma') {
          // only the hot regions run with lava; the rest are dark fissures
          const hot = valueNoise(x / 22, y / 16, 13) * 0.75 + valueNoise(x / 7, y / 7, 14) * 0.25;
          if (hot > 0.56) {
            set(hot > 0.72 ? p[4] : hot > 0.62 ? p[3] : p[5]);
            outEmissive = true;
          }
        }
      } else if (e < crackW + 0.14 && wDx < 0 && wDy < 0) {
        set([Math.min(255, base[0] * 1.32 + 6), Math.min(255, base[1] * 1.32 + 6), Math.min(255, base[2] * 1.32 + 8)]);
      } else if (e < crackW + 0.16 && wDx > 0 && wDy > 0) {
        set([base[0] * 0.7, base[1] * 0.7, base[2] * 0.72]);
      } else if (n > 0.965) {
        if (st.kind === 'granite') set(H(x, y, 9) > 0.5 ? p[4] : p[5]);
        else if (st.kind === 'bedrock') set(p[4]);
        else set([Math.min(255, base[0] * 1.25), Math.min(255, base[1] * 1.25), Math.min(255, base[2] * 1.25)]);
      } else if (n < 0.04) set([base[0] * 0.78, base[1] * 0.78, base[2] * 0.8]);
      if (st.kind === 'slate' && !outEmissive) {
        const vein = Math.abs(Math.sin(x * 0.085 + y * 0.23 + valueNoise(x / 11, y / 11, 21) * 3));
        if (vein < 0.035 && valueNoise(x / 40, y / 40, 22) > 0.55) set(p[4]);
      }
      if (st.kind === 'magma' && !outEmissive && n > 0.993) {
        set(p[4]);
        outEmissive = true;
      }
    }
  }
}

// ---------------------------------------------------------------- sprites
const AMMONITE = ['.mmmm..', 'm.ddlm.', 'mdmmdlm', 'mdmlmdm', 'mdlddm.', '.mllmm.', '..mm...'];
const FISH = ['....m.m.m.m..', 'mm.mlmlmlmlm.', 'mlmmmmmmmmmmd', 'mm.mlmlmlmld.', '....m.m.m.m..'];
const BONE_S = ['ll...ll', 'mllllmm', 'll...ll'];
const SKULL = ['.mlll.', 'mlllll', 'mdlldl', 'mlllll', '.mlml.', '.m.m..'];
const CRATE = ['ddddddd', 'dmlmlmd', 'dlmdmld', 'dmdmdmd', 'dlmdmld', 'dmlmlmd', 'ddddddd'];
const CART = ['o..........o', 'oommmmmmmmoo', '.olllmmmmdo.', '.ommmmmmmdo.', '..oooooooo..', '..ow....wo..'];

function stamp(ctx: CanvasRenderingContext2D, rows: string[], pal: Record<string, string>, x: number, y: number, flip = false): void {
  const w = rows[0].length;
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r].length; c++) {
      const col = pal[rows[r][c]];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x + (flip ? w - 1 - c : c), y + r, 1, 1);
    }
  }
}

// ---------------------------------------------------------------- world
export class World {
  private chunks = new Map<number, Chunk>();
  W = 320;
  geom: ShaftGeom = shaftGeom(320);

  /** seed: varies rock, decor and timber so each Tunnels shaft looks new. */
  constructor(readonly seed = 0) {}

  get wood(): number {
    return this.seed === 0 ? 0 : Math.abs(this.seed) % WOODS.length;
  }

  reset(W: number): void {
    this.W = W;
    this.geom = shaftGeom(W);
    this.chunks.clear();
  }

  has(idx: number): boolean {
    return this.chunks.has(idx);
  }

  /** Side tunnels: [side, top, length, height] per chunk, deterministic. */
  private tunnel(idx: number): { side: -1 | 1; top: number; len: number; h: number } | null {
    if (idx < 1 || H(idx, 0, 404) > 0.42) return null;
    const side = H(idx, 1, 404) > 0.5 ? 1 : -1;
    const top = 28 + Math.floor(H(idx, 2, 404) * 60);
    const len = 22 + Math.floor(H(idx, 3, 404) * 34);
    return { side, top, len, h: 12 };
  }

  private build(idx: number): Chunk {
    SEED_OFFSET = this.seed * 7919;
    WOOD = WOODS[this.wood];
    const W = this.W;
    const [albedo, actx] = makeCanvas(W, CHUNK_H);
    const [emissive, ectx] = makeCanvas(W, CHUNK_H);
    const aimg = actx.createImageData(W, CHUNK_H);
    const eimg = ectx.createImageData(W, CHUNK_H);
    const ad = aimg.data;
    const ed = eimg.data;
    const { cx, half } = this.geom;
    const y0 = idx * CHUNK_H;
    const tun = this.tunnel(idx);
    const lights: Light[] = [];
    const torches: Torch[] = [];
    const twinkles: Twinkle[] = [];

    for (let yy = 0; yy < CHUNK_H; yy++) {
      const y = y0 + yy;
      for (let x = 0; x < W; x++) {
        const z = zoneAtWorld(x, y);
        const st = STYLES[z];
        const dxs = x - cx;
        const inShaft = dxs >= -half && dxs < half;
        let inTunnel = false;
        if (tun && yy >= tun.top && yy < tun.top + tun.h) {
          const tx = tun.side > 0 ? dxs - half : -half - 1 - dxs;
          if (tx >= 0 && tx < tun.len) inTunnel = true;
        }

        stonePixel(x, y, st, z);
        let r = out[0];
        let g = out[1];
        let b = out[2];
        let emis = outEmissive;

        // stratum seam
        if (!inShaft && zoneAtWorld(x, y - 1) !== z) {
          const c = STYLES[z].pal[3];
          r = c[0] * 0.8;
          g = c[1] * 0.8;
          b = c[2] * 0.8;
          emis = false;
        }

        if (inShaft || inTunnel) {
          // recessed back wall
          r *= 0.36;
          g *= 0.36;
          b *= 0.44;
          if (emis) {
            r *= 1.6;
            g *= 1.2;
          }
          emis = false;
          if (inShaft) {
            const iron = z >= 4;
            const mat = iron ? IRON : WOOD;
            const lx = dxs + half; // 0..2half-1
            const beamY = ((y % 64) + 64) % 64;
            const post = lx < 4 || lx >= half * 2 - 4;
            if (post) {
              const k = lx < 4 ? lx : half * 2 - 1 - lx;
              let c = k === 0 ? mat[0] : k === 1 ? mat[3] : mat[2];
              if (!iron && H(x, Math.floor(y / 3), 8) > 0.86 && k > 1) c = mat[1];
              if (beamY < 2) c = mat[0];
              if (iron && (y % 16 === 4) && k === 2) c = mat[3];
              [r, g, b] = c;
            } else if (beamY >= 3 && beamY < 8) {
              let c = beamY === 3 ? mat[3] : beamY === 7 ? mat[0] : mat[2];
              if (!iron && beamY > 3 && beamY < 7 && H(Math.floor(x / 4), y, 12) > 0.8) c = mat[1];
              if ((lx === 5 || lx === half * 2 - 6) && beamY === 5) c = iron ? [150, 160, 176] : [40, 30, 24];
              [r, g, b] = [c[0] * 0.75, c[1] * 0.75, c[2] * 0.75];
            } else {
              // ladder on the left
              const ll = lx - 5;
              if (ll === 0 || ll === 4) [r, g, b] = WOOD[1].map((v) => v * 0.8) as RGB;
              else if (ll > 0 && ll < 4 && ((y % 5) + 5) % 5 === 0) [r, g, b] = WOOD[2].map((v) => v * 0.8) as RGB;
            }
          } else {
            // tunnel interior: floor + timber frame at the mouth
            const tx = tun!.side > 0 ? dxs - half : -half - 1 - dxs;
            const ty = yy - tun!.top;
            if (ty >= tun!.h - 2) [r, g, b] = WOOD[1].map((v) => v * 0.7) as RGB;
            if (ty === tun!.h - 3 && tx % 3 === 0) [r, g, b] = [70, 72, 80];
            if (tx < 3 && tx >= 1) [r, g, b] = WOOD[tx === 1 ? 2 : 1];
            if (ty < 2 && tx < tun!.len) [r, g, b] = WOOD[ty === 0 ? 0 : 2].map((v) => v * 0.85) as RGB;
          }
        } else {
          // rock face next to the shaft: lit cut edge + outline
          const ad2 = dxs < 0 ? -half - 1 - dxs : dxs - half;
          if (ad2 === 0) {
            r *= 0.35;
            g *= 0.35;
            b *= 0.4;
            emis = false;
          } else if (ad2 === 1) {
            r = Math.min(255, r * 1.25);
            g = Math.min(255, g * 1.25);
            b = Math.min(255, b * 1.25);
          }
        }

        const o = (yy * W + x) * 4;
        ad[o] = r;
        ad[o + 1] = g;
        ad[o + 2] = b;
        ad[o + 3] = 255;
        if (emis) {
          ed[o] = r;
          ed[o + 1] = g;
          ed[o + 2] = b;
          ed[o + 3] = 255;
        }
      }
    }
    actx.putImageData(aimg, 0, 0);
    ectx.putImageData(eimg, 0, 0);

    this.decorate(idx, actx, ectx, lights, torches, twinkles, tun);
    return { idx, albedo, emissive, lights, torches, twinkles };
  }

  private decorate(
    idx: number,
    a: CanvasRenderingContext2D,
    e: CanvasRenderingContext2D,
    lights: Light[],
    torches: Torch[],
    twinkles: Twinkle[],
    tun: { side: -1 | 1; top: number; len: number; h: number } | null,
  ): void {
    const W = this.W;
    const { cx, half } = this.geom;
    const y0 = idx * CHUNK_H;
    const rnd = (k: number) => H(idx, k, 909);
    const offShaftX = (k: number, w: number) => {
      const left = rnd(k) > 0.5;
      const span = Math.max(4, (left ? cx - half - 10 : W - (cx + half) - 10) - w);
      const x = Math.floor(rnd(k + 1) * span);
      return left ? x + 4 : cx + half + 6 + x;
    };
    const zoneHere = (x: number, yy: number) => zoneAtWorld(x, y0 + yy);

    // roots in the topsoil
    if (idx === 0) {
      a.fillStyle = '#8a6239';
      for (let i = 0; i < 16; i++) {
        let x = Math.floor(rnd(10 + i) * W);
        if (Math.abs(x - cx) < half + 4) continue;
        let y = 0;
        const len = 10 + Math.floor(rnd(40 + i) * 34);
        for (let s = 0; s < len; s++) {
          a.fillStyle = s % 7 === 0 ? '#5f4027' : '#8a6239';
          a.fillRect(x, y, 1, 1);
          y += 1;
          x += Math.round((H(i, s, 77) - 0.5) * 2.2);
          if (Math.abs(x - cx) < half + 2) break;
          if (H(i, s, 78) > 0.93) {
            let bx = x;
            for (let k = 1; k < 6; k++) {
              bx += H(i, s + k, 79) > 0.5 ? 1 : -1;
              a.fillRect(bx, y + k, 1, 1);
            }
          }
        }
      }
    }

    // depth signs every 250 m, nailed to the rock beside the shaft
    for (let m = 250; m <= 7000; m += 250) {
      const wy = Math.round(m * PX_PER_M);
      if (wy < y0 || wy >= y0 + CHUNK_H) continue;
      const yy = wy - y0;
      const label = `${m}M`;
      const tw = tinyTextWidth(label);
      const bw = tw + 4;
      const bx = cx + half + 3;
      a.fillStyle = '#24150c';
      a.fillRect(bx - 1, yy - 1, bw + 2, 9);
      a.fillStyle = '#9a6a40';
      a.fillRect(bx, yy, bw, 7);
      a.fillStyle = '#7a5232';
      a.fillRect(bx, yy + 5, bw, 2);
      tinyText(a, label, bx + 2, yy + 1, '#2a170c');
      a.fillStyle = '#c8c0b0';
      a.fillRect(bx, yy, 1, 1);
      a.fillRect(bx + bw - 1, yy, 1, 1);
      // tick across the shaft post
      a.fillStyle = '#e8b33a';
      a.fillRect(cx + half - 4, yy + 3, 4, 1);
    }

    // torches every 96 px, alternating walls (sparser in the deep)
    for (let ty = Math.ceil(y0 / 96) * 96; ty < y0 + CHUNK_H; ty += 96) {
      if (ty < 40) continue;
      const z = zoneAtWorld(cx, ty);
      if (z >= 5 && (ty / 96) % 2 === 1) continue;
      const side = (ty / 96) % 2 === 0 ? -1 : 1;
      torches.push({ x: side < 0 ? cx - half + 4 : cx + half - 5, y: ty, side });
    }

    // fossils and bones (clay / granite / slate)
    for (let k = 0; k < 3; k++) {
      if (rnd(100 + k * 5) > 0.55) continue;
      const kind = Math.floor(rnd(101 + k * 5) * 4);
      const sprite = [AMMONITE, FISH, BONE_S, SKULL][kind];
      const x = offShaftX(102 + k * 5, sprite[0].length);
      const yy = 6 + Math.floor(rnd(104 + k * 5) * (CHUNK_H - 14));
      const z = zoneHere(x, yy);
      if (z < 1 || z > 3) continue;
      stamp(a, sprite, { l: BONE.l, m: BONE.m, d: BONE.d }, x, yy, rnd(105 + k * 5) > 0.5);
    }

    // small gems embedded in the rock, from the granite down; fancier deeper
    for (let k = 0; k < 6; k++) {
      const x = offShaftX(200 + k * 3, 4);
      const yy = 4 + Math.floor(rnd(202 + k * 3) * (CHUNK_H - 8));
      const z = zoneHere(x, yy);
      if (z < 2 || rnd(203 + k * 3) > 0.1 + z * 0.08) continue;
      const pals = [
        ['#5a5054', '#c8c0b0', '#ffffff'],
        ['#5a5054', '#c8c0b0', '#ffffff'],
        ['#7a3a1c', '#e08a4c', '#ffd0a0'],
        ['#3a5a7a', '#a8c8e8', '#ffffff'],
        ['#4a2a8a', '#b07bff', '#ecdcff'],
        ['#8a3a10', '#ffb547', '#fff0b0'],
        ['#3a4a6a', '#c8e0ff', '#ffffff'],
      ];
      const [d, m, l] = pals[z];
      const flip = rnd(204 + k * 3) > 0.5;
      // a 3x4 faceted chip set in a dark pocket
      a.fillStyle = '#0a0809';
      a.fillRect(x - 1, yy - 1, 5, 6);
      a.fillStyle = d;
      a.fillRect(x, yy, 3, 4);
      a.fillStyle = m;
      a.fillRect(flip ? x + 1 : x, yy, 2, 3);
      a.fillStyle = l;
      a.fillRect(flip ? x + 2 : x, yy, 1, 1);
      twinkles.push({ x: flip ? x + 2 : x, y: y0 + yy, color: l });
    }

    // crystal caverns: glowing crystal clusters
    for (let k = 0; k < 14; k++) {
      const x = offShaftX(300 + k * 4, 6);
      const yy = 8 + Math.floor(rnd(302 + k * 4) * (CHUNK_H - 10));
      if (zoneHere(x, yy) !== 4) continue;
      const cool = rnd(303 + k * 4) > 0.5;
      const dark = cool ? '#2a8ea0' : '#6a3ac0';
      const mid = cool ? '#5fe3ff' : '#b07bff';
      const lit = cool ? '#d8fbff' : '#ecdcff';
      const n = 2 + Math.floor(rnd(304 + k * 4) * 3);
      for (let j = 0; j < n; j++) {
        const h = 3 + Math.floor(H(k, j, 31) * 6);
        const px = x + j * 2 - n;
        const lean = j === 0 ? -1 : j === n - 1 ? 1 : 0;
        for (let t = 0; t < h; t++) {
          const ox = Math.round(px + (lean * t) / 3);
          const yyy = yy - t;
          for (const ctx of [a, e]) {
            ctx.fillStyle = t === h - 1 ? lit : mid;
            ctx.fillRect(ox, yyy, 1, 1);
            ctx.fillStyle = dark;
            ctx.fillRect(ox + 1, yyy, 1, 1);
          }
        }
      }
      if (n >= 3) lights.push({ x, y: y0 + yy - 3, r: 14, color: mid, glow: 0.22 });
    }

    // magma: lava pools
    for (let k = 0; k < 4; k++) {
      const x = offShaftX(400 + k * 4, 14);
      const yy = 6 + Math.floor(rnd(402 + k * 4) * (CHUNK_H - 10));
      if (zoneHere(x, yy) !== 5) continue;
      const w = 6 + Math.floor(rnd(403 + k * 4) * 9);
      const h = 2 + Math.floor(rnd(404 + k * 4) * 3);
      for (let dy = -h; dy <= h; dy++) {
        for (let dx = -w; dx <= w; dx++) {
          const d = (dx * dx) / (w * w) + (dy * dy) / (h * h);
          if (d > 1) continue;
          const c = d < 0.3 ? '#fff0a0' : d < 0.65 ? '#ffb547' : '#ff6a1f';
          for (const ctx of [a, e]) {
            ctx.fillStyle = c;
            ctx.fillRect(x + dx, yy + dy, 1, 1);
          }
        }
      }
      lights.push({ x, y: y0 + yy, r: 16 + w, color: '#ff6a1f', glow: 0.3 });
    }

    // bedrock: diamond specks
    for (let k = 0; k < 10; k++) {
      const x = offShaftX(500 + k * 3, 1);
      const yy = Math.floor(rnd(502 + k * 3) * CHUNK_H);
      if (zoneHere(x, yy) !== 6) continue;
      e.fillStyle = '#e8f6ff';
      e.fillRect(x, yy, 1, 1);
      twinkles.push({ x, y: y0 + yy, color: '#e8f6ff' });
    }

    // side tunnel props: crate, old cart, hanging lantern
    if (tun) {
      const mouth = tun.side > 0 ? cx + half : cx - half - 1;
      const far = mouth + tun.side * (tun.len - 6);
      const floor = tun.top + tun.h - 2;
      const z = zoneAtWorld(mouth, y0 + floor);
      stamp(a, CRATE, { d: '#3a2414', m: '#6b4022', l: '#8a5a30' }, Math.round(far - (tun.side > 0 ? 7 : 0)), floor - 7);
      if (tun.len > 34) {
        const cxp = Math.round(mouth + tun.side * 10 - (tun.side > 0 ? 0 : 12));
        stamp(a, CART, { o: '#121216', m: '#4a4f5a', l: '#6d7584', d: '#2e323b', w: '#8a8f99' }, cxp, floor - 6, tun.side < 0);
      }
      const lx = Math.round(mouth + tun.side * Math.floor(tun.len / 2));
      a.fillStyle = '#2a2a2a';
      a.fillRect(lx, tun.top + 2, 1, 2);
      for (const ctx of [a, e]) {
        ctx.fillStyle = '#ffcf6a';
        ctx.fillRect(lx - 1, tun.top + 4, 3, 2);
      }
      lights.push({ x: lx, y: y0 + tun.top + 5, r: z >= 4 ? 18 : 15, color: '#ffb547', glow: 0.25 });
    }
  }

  chunk(idx: number): Chunk {
    let c = this.chunks.get(idx);
    if (!c) {
      c = this.build(idx);
      this.chunks.set(idx, c);
      if (this.chunks.size > 28) {
        let far = -1;
        let farD = -1;
        for (const k of this.chunks.keys()) {
          const d = Math.abs(k - idx);
          if (d > farD) {
            farD = d;
            far = k;
          }
        }
        this.chunks.delete(far);
      }
    }
    return c;
  }

  /** Visible chunk indices for a camera window (world y ≥ 0 only). */
  visible(camY: number, H: number): number[] {
    const top = Math.max(0, Math.floor(camY));
    const bottom = Math.floor(camY + H);
    if (bottom < 0) return [];
    const out: number[] = [];
    for (let i = Math.floor(top / CHUNK_H); i <= Math.floor(bottom / CHUNK_H); i++) out.push(i);
    return out;
  }
}
