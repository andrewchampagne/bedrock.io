// The rock column, generated procedurally and cached in horizontal chunks.
// World space: x = 0..W (low-res pixels), y = 0 at the surface, +y is down.
// Each chunk has an albedo layer (lit by the lighting pass), an emissive
// layer (glows in the dark: crystals, lava, mushrooms, runes), and lists of
// lights, torches, twinkles and waterfalls for the scene to animate.
//
// Every stratum is described once in BIOMES (keyed by zone key): its rock
// recipe, palette, shaft frame, torches, fossils, gem chips, how often caverns
// open up and which set pieces furnish them. Deeper zones get stranger: glowing
// mushroom grottos, an overgrown hive, pearl hollows, diamond depths, and
// endless bedrock where the rock breaks into islands floating in the cosmos
// (the cosmos itself is drawn behind the chunks by cosmos.ts).

import { BEDROCK_DEPTH, PX_PER_M, ZONES, type ZoneKey } from '../config';
import { hash2 } from '../logic/rng';
import type { Light } from './light';
import { bayer, hexRGB, makeCanvas, tinyText, tinyTextWidth, type RGB } from './pixel';

let SEED_OFFSET = 0;
const H = (x: number, y: number, s: number) => hash2(x, y, s + SEED_OFFSET);

export const CHUNK_H = 128;

type Kind = ZoneKey;
type SetPiece = 'bones' | 'pick' | 'falls' | 'crystals' | 'mushroom' | 'vines' | 'ruin' | 'lava' | 'islet' | 'spire' | 'geode' | 'bigdiamond';

interface ZoneStyle {
  kind: Kind;
  /** dark, mid, light, crack, accent1, accent2 */
  pal: RGB[];
  cell: [number, number];
  /** Iron shaft frame instead of timber. */
  iron: boolean;
  /** Torch spacing: every 96 px, every other, or none. */
  torches: 'all' | 'sparse' | 'none';
  fossils: boolean;
  /** Embedded gem chip colours (dark, mid, light), or none. */
  chip: [string, string, string] | null;
  chipRate: number;
  /** Chance per chunk side that a cavern opens up. */
  caverns: number;
  pieces: SetPiece[];
  lantern: number;
}

const pal = (...c: string[]) => c.map(hexRGB);

const BIOMES: Record<ZoneKey, ZoneStyle> = {
  topsoil: { kind: 'topsoil', cell: [7, 6], pal: pal('#3a2416', '#573620', '#74492b', '#1e1109', '#80776d', '#8a6239'),
    iron: false, torches: 'all', fossils: false, chip: null, chipRate: 0, caverns: 0, pieces: [], lantern: 15 },
  clay: { kind: 'clay', cell: [13, 5], pal: pal('#6a3420', '#8c4a2a', '#b0643a', '#38190e', '#cf8e52', '#7d7268'),
    iron: false, torches: 'all', fossils: true, chip: null, chipRate: 0, caverns: 0.18, pieces: ['bones'], lantern: 15 },
  granite: { kind: 'granite', cell: [11, 9], pal: pal('#3a3639', '#575254', '#7a7476', '#1b181a', '#d0813a', '#9a4426'),
    iron: false, torches: 'all', fossils: true, chip: ['#7a3a1c', '#e08a4c', '#ffd0a0'], chipRate: 0.22, caverns: 0.26, pieces: ['bones', 'pick'], lantern: 15 },
  cascade: { kind: 'cascade', cell: [15, 6], pal: pal('#1e2c38', '#2c4252', '#3e5a6c', '#0c141a', '#7ad8f0', '#4a8a3a'),
    iron: false, torches: 'all', fossils: true, chip: ['#3a5a7a', '#a8c8e8', '#ffffff'], chipRate: 0.3, caverns: 0.5, pieces: ['falls', 'falls', 'bones'], lantern: 16 },
  crystal: { kind: 'crystal', cell: [10, 10], pal: pal('#1f1436', '#2e1f52', '#432e78', '#0d0719', '#b07bff', '#5fe3ff'),
    iron: true, torches: 'all', fossils: false, chip: ['#4a2a8a', '#b07bff', '#ecdcff'], chipRate: 0.42, caverns: 0.4, pieces: ['crystals'], lantern: 18 },
  glowshroom: { kind: 'glowshroom', cell: [9, 9], pal: pal('#0e1430', '#16204a', '#223066', '#070a18', '#5ae8ff', '#b06aff'),
    iron: true, torches: 'sparse', fossils: false, chip: ['#1a4a7a', '#5ae8ff', '#e0fbff'], chipRate: 0.35, caverns: 0.6, pieces: ['mushroom', 'mushroom'], lantern: 18 },
  hive: { kind: 'hive', cell: [10, 8], pal: pal('#1e2410', '#2e3818', '#44502a', '#0e1206', '#ffb52a', '#8a5a14'),
    iron: true, torches: 'sparse', fossils: false, chip: ['#6a4a0a', '#ffc23a', '#fff0b0'], chipRate: 0.35, caverns: 0.6, pieces: ['vines', 'ruin', 'vines'], lantern: 18 },
  magma: { kind: 'magma', cell: [9, 8], pal: pal('#2a1210', '#3d1912', '#57221a', '#ff6a1f', '#ffb547', '#c83a14'),
    iron: true, torches: 'sparse', fossils: false, chip: ['#8a3a10', '#ffb547', '#fff0b0'], chipRate: 0.45, caverns: 0.45, pieces: ['lava'], lantern: 18 },
  pearl: { kind: 'pearl', cell: [12, 10], pal: pal('#6a5a80', '#9a8ab4', '#c8bcdc', '#3a2c4c', '#ffc8f0', '#a8f0e0'),
    iron: true, torches: 'sparse', fossils: false, chip: ['#8a4a7a', '#ffb0e8', '#ffffff'], chipRate: 0.5, caverns: 0.7, pieces: ['islet', 'spire', 'islet'], lantern: 18 },
  diamond: { kind: 'diamond', cell: [12, 11], pal: pal('#0a0e16', '#121a26', '#1c2838', '#04060a', '#e8faff', '#7ad0ff'),
    iron: true, torches: 'sparse', fossils: false, chip: ['#3a4a6a', '#c8e0ff', '#ffffff'], chipRate: 0.6, caverns: 0.55, pieces: ['geode', 'bigdiamond'], lantern: 18 },
  bedrock: { kind: 'bedrock', cell: [16, 13], pal: pal('#0c0a14', '#16121f', '#221c30', '#040308', '#ffd88a', '#ff9ae0'),
    iron: true, torches: 'none', fossils: false, chip: null, chipRate: 0, caverns: 0, pieces: [], lantern: 20 },
};

const ORDER: ZoneStyle[] = ZONES.map((z) => BIOMES[z.key as ZoneKey] ?? BIOMES.bedrock);
export const zoneStyle = (i: number): ZoneStyle => ORDER[Math.max(0, Math.min(ORDER.length - 1, i))];
const BEDROCK_Y = BEDROCK_DEPTH * PX_PER_M;
/** Diamond Depths starts cracking open onto the cosmos this far above bedrock. */
export const GLIMPSE_Y = (BEDROCK_DEPTH - 600) * PX_PER_M;

/** Endless bedrock shifts colour every 1,000 m. */
export const BEDROCK_BANDS: { rim: string; vein: string; core: string }[] = [
  { rim: '#ffd88a', vein: '#ff9ae0', core: '#fff4d0' },
  { rim: '#7af0ff', vein: '#b08aff', core: '#e0fbff' },
  { rim: '#ffb0a0', vein: '#ffe08a', core: '#fff0e8' },
  { rim: '#e8f4ff', vein: '#8ad8ff', core: '#ffffff' },
  { rim: '#9affc8', vein: '#7ab0ff', core: '#e8fff4' },
  { rim: '#ff9ae0', vein: '#8af0ff', core: '#fff0fa' },
];
export const bedrockBand = (m: number): number => Math.max(0, Math.floor((m - BEDROCK_DEPTH) / 1000));
export const bandColors = (band: number) => BEDROCK_BANDS[(band + 2) % BEDROCK_BANDS.length];
const BAND_RGB = BEDROCK_BANDS.map((b) => ({ rim: hexRGB(b.rim), vein: hexRGB(b.vein) }));
const ICE = pal('#c8f4ff', '#7ad0ff');

/** Timber per shaft: oak, walnut, pale pine, old red paint. */
const WOODS: RGB[][] = [
  ['#2a170c', '#5a3a22', '#7a5232', '#9a6a40'],
  ['#1c0f08', '#3e2516', '#56351f', '#6e4a2c'],
  ['#3a2614', '#7a5a34', '#9a7a48', '#bc9a5c'],
  ['#2a0e0a', '#6a2a1e', '#8a3a28', '#a85a3a'],
].map((w) => w.map(hexRGB));
let WOOD = WOODS[0];
const IRON = pal('#15161b', '#2e323b', '#474d59', '#6d7584');
const ASTRAL = pal('#0a0812', '#241c3a', '#3a2e5a', '#ffd88a');
const BONE = { l: '#d8cbaa', m: '#ab9b7c', d: '#6d6150' };

const TOPS = ZONES.map((z) => z.top);
const wobbleAt = (x: number) => (H(Math.floor(x / 5), 7, 3) - 0.5) * 6 + Math.sin(x * 0.07) * 4 + Math.sin(x * 0.023 + 1.3) * 6;
const zoneForM = (m: number) => {
  let z = 0;
  for (let i = 0; i < TOPS.length; i++) if (m >= TOPS[i]) z = i;
  return z;
};

/** Zone index at a world position, with a wavy boundary. */
export function zoneAtWorld(x: number, y: number): number {
  if (y < 0) return 0;
  return zoneForM((y + wobbleAt(x)) / PX_PER_M);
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

/** An underground waterfall the scene animates (world coords). */
export interface Fall {
  x: number;
  top: number;
  bottom: number;
  w: number;
}

export interface Chunk {
  idx: number;
  albedo: HTMLCanvasElement;
  emissive: HTMLCanvasElement;
  lights: Light[];
  torches: Torch[];
  twinkles: Twinkle[];
  falls: Fall[];
  /** True when some pixels are open to the cosmos behind. */
  hasVoid: boolean;
}

interface Cavern {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** Chunk-local y of the flat floor. */
  floor: number;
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

/** Pointy-top hex cell under (x, y): its axial coords and how close the
 *  pixel is to the cell wall (0 centre … 1 wall). */
let hexQ = 0;
let hexR = 0;
function hexEdge(x: number, y: number, s: number): number {
  const fq = ((Math.sqrt(3) / 3) * x - y / 3) / s;
  const fr = ((2 / 3) * y) / s;
  const fs = -fq - fr;
  let q = Math.round(fq);
  let r = Math.round(fr);
  const sr = Math.round(fs);
  const dq = Math.abs(q - fq);
  const dr = Math.abs(r - fr);
  const ds = Math.abs(sr - fs);
  if (dq > dr && dq > ds) q = -r - sr;
  else if (dr > ds) r = -q - sr;
  hexQ = q;
  hexR = r;
  const hx = s * Math.sqrt(3) * (q + r / 2);
  const hy = s * 1.5 * r;
  const dx = Math.abs(x - hx);
  const dy = Math.abs(y - hy);
  const a = (s * Math.sqrt(3)) / 2;
  return Math.max(dx / a, (dx * 0.5 + dy * (Math.sqrt(3) / 2)) / a);
}

// ---------------------------------------------------------------- rock pixel
const out: RGB = [0, 0, 0];
let outEmissive = false;

function set(c: RGB): void {
  out[0] = c[0];
  out[1] = c[1];
  out[2] = c[2];
}

function setMul(c: RGB, k: number, kb = k): void {
  out[0] = Math.min(255, c[0] * k);
  out[1] = Math.min(255, c[1] * k);
  out[2] = Math.min(255, c[2] * kb);
}

const MOSS = pal('#2e4a1c', '#44682a', '#5e8a36');
const PEARL_TINTS = pal('#e4c8f8', '#bdf4e4', '#ffc8e4', '#f4ecc8', '#c8dcff');

/** Cracked Worley rock with bevelled edges (granite, crystal, magma…). */
function cellRock(x: number, y: number, st: ZoneStyle, z: number, n: number, crackW: number): RGB {
  const p = st.pal;
  worley(x, y, st.cell[0], st.cell[1], 53 + z * 7);
  const e = wF2 - wF1;
  const base = wId < 0.25 ? p[0] : wId > 0.8 ? p[2] : p[1];
  set(base);
  if (e < crackW) set(p[3]);
  else if (e < crackW + 0.14 && wDx < 0 && wDy < 0) set([Math.min(255, base[0] * 1.32 + 6), Math.min(255, base[1] * 1.32 + 6), Math.min(255, base[2] * 1.32 + 8)]);
  else if (e < crackW + 0.16 && wDx > 0 && wDy > 0) setMul(base, 0.7, 0.72);
  else if (n < 0.04) setMul(base, 0.78, 0.8);
  return base;
}

function stonePixel(x: number, y: number, st: ZoneStyle, z: number): void {
  const p = st.pal;
  outEmissive = false;
  const n = H(x, y, 101 + z);
  switch (st.kind) {
    case 'topsoil': {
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
    case 'granite': {
      cellRock(x, y, st, z, n, 0.085);
      if (n > 0.965 && wF2 - wF1 > 0.2) set(H(x, y, 9) > 0.5 ? p[4] : p[5]);
      break;
    }
    case 'cascade': {
      // wide wet slabs, mossy tops, glowing lichen
      worley(x, y, st.cell[0], st.cell[1], 61);
      const e = wF2 - wF1;
      let base = wId < 0.3 ? p[0] : wId > 0.75 ? p[2] : p[1];
      const wet = valueNoise(x / 2.5, y / 16, 62);
      if (wet > 0.72) base = [Math.min(255, base[0] * 1.12), Math.min(255, base[1] * 1.2), Math.min(255, base[2] * 1.3)];
      set(base);
      if (e < 0.075) set(p[3]);
      else if (wDy < -0.3 && e < 0.24) set(MOSS[Math.min(2, Math.floor(H(x, y, 63) * 2.4 + (e < 0.12 ? 1 : 0)))]);
      else if (e < 0.2 && wDx < 0 && wDy < 0) setMul(base, 1.25, 1.3);
      else if (e < 0.2 && wDx > 0 && wDy > 0) setMul(base, 0.72);
      if (n > 0.992) {
        set(p[4]);
        outEmissive = true;
      } else if (n > 0.986 && wet > 0.5) set([150, 200, 220]);
      break;
    }
    case 'crystal': {
      cellRock(x, y, st, z, n, 0.085);
      if (n > 0.965 && wF2 - wF1 > 0.2) setMul(out, 1.25);
      break;
    }
    case 'glowshroom': {
      // spongy indigo loam threaded with glowing mycelium
      const v = valueNoise(x / 4, y / 4, 63) * 0.6 + valueNoise(x / 13, y / 10, 64) * 0.4;
      const i = Math.max(0, Math.min(2, Math.floor(v * 3 + (bayer(x, y) - 0.5) * 0.8)));
      set(p[i]);
      const th = Math.abs(Math.sin(x * 0.11 + valueNoise(x / 16, y / 16, 65) * 6 + y * 0.05));
      if (th < 0.035 && valueNoise(x / 30, y / 30, 66) > 0.42) {
        set([42, 150, 184]);
        outEmissive = true;
      } else if (n > 0.988) {
        set(H(x, y, 67) > 0.5 ? p[4] : p[5]);
        outEmissive = true;
      } else if (n < 0.025) set(p[3]);
      break;
    }
    case 'hive': {
      if (valueNoise(x / 46, y / 34, 68) > 0.58) {
        // honeycomb: waxy walls, cells of glowing honey, some empty
        const k = hexEdge(x, y, 4.2);
        if (k > 0.74) set(k > 0.9 ? [74, 46, 10] : [138, 90, 20]);
        else {
          const full = H(hexQ, hexR, 69);
          if (full > 0.5) {
            set(k < 0.35 ? [255, 214, 90] : [255, 181, 42]);
            outEmissive = full > 0.8;
            if (!outEmissive) setMul(out, 0.62);
          } else set(k < 0.4 ? [26, 16, 6] : [44, 28, 8]);
        }
      } else {
        const base = cellRock(x, y, st, z, n, 0.08);
        if (wDy < -0.28 && wF2 - wF1 < 0.24 && wF2 - wF1 > 0.08) set(MOSS[Math.floor(H(x, y, 70) * 3)]);
        else if (n > 0.985) set(base[1] > 60 ? [120, 150, 60] : p[2]);
      }
      break;
    }
    case 'magma': {
      worley(x, y, st.cell[0], st.cell[1], 53 + z * 7);
      const e = wF2 - wF1;
      const base = wId < 0.25 ? p[0] : wId > 0.8 ? p[2] : p[1];
      set(base);
      if (e < 0.095) {
        set([26, 10, 8]);
        // only the hot regions run with lava; the rest are dark fissures
        const hot = valueNoise(x / 22, y / 16, 13) * 0.75 + valueNoise(x / 7, y / 7, 14) * 0.25;
        if (hot > 0.56) {
          set(hot > 0.72 ? p[4] : hot > 0.62 ? p[3] : p[5]);
          outEmissive = true;
        }
      } else if (e < 0.235 && wDx < 0 && wDy < 0) set([Math.min(255, base[0] * 1.32 + 6), Math.min(255, base[1] * 1.32 + 6), Math.min(255, base[2] * 1.32 + 8)]);
      else if (e < 0.255 && wDx > 0 && wDy > 0) setMul(base, 0.7, 0.72);
      else if (n > 0.993) {
        set(p[4]);
        outEmissive = true;
      }
      break;
    }
    case 'pearl': {
      // iridescent pearlstone: each slab catches a different pastel
      worley(x, y, st.cell[0], st.cell[1], 71);
      const e = wF2 - wF1;
      const shift = (wId * 3 + valueNoise(x / 26, y / 22, 72) * 1.6) % 1;
      const tint = PEARL_TINTS[Math.floor(shift * PEARL_TINTS.length)];
      const base: RGB = wId < 0.2 ? [tint[0] * 0.8, tint[1] * 0.8, tint[2] * 0.86] : tint;
      set(base);
      if (e < 0.07) set(p[3]);
      else if (e < 0.2 && wDx < 0 && wDy < 0) setMul(base, 1.12);
      else if (e < 0.22 && wDx > 0 && wDy > 0) setMul(base, 0.78, 0.84);
      if (n > 0.99) {
        set(H(x, y, 73) > 0.5 ? p[4] : p[5]);
        outEmissive = true;
      }
      break;
    }
    case 'diamond': {
      // kimberlite: near-black with blue undertones and diamond facets
      const base = cellRock(x, y, st, z, n, 0.08);
      const vein = Math.abs(Math.sin(x * 0.07 - y * 0.19 + valueNoise(x / 12, y / 12, 74) * 3));
      if (vein < 0.05 && valueNoise(x / 34, y / 34, 75) > 0.5) set([38, 64, 96]);
      if (n > 0.993) {
        set(H(x, y, 76) > 0.4 ? p[4] : p[5]);
        outEmissive = true;
      } else if (n > 0.985) setMul(base, 1.6, 1.9);
      break;
    }
    case 'bedrock': {
      // black glass with veins of starlight; colours drift by depth band
      const band = BAND_RGB[(bedrockBand(y / PX_PER_M) + 2) % BAND_RGB.length];
      worley(x, y, st.cell[0], st.cell[1], 79);
      const e = wF2 - wF1;
      const base = wId < 0.3 ? p[0] : wId > 0.78 ? p[2] : p[1];
      set(base);
      if (e < 0.06) set(p[3]);
      else if (e < 0.18 && wDx < 0 && wDy < 0) setMul(base, 1.6, 1.9);
      else if (e < 0.2 && wDx > 0 && wDy > 0) setMul(base, 0.7, 0.7);
      const vein = Math.abs(Math.sin(x * 0.06 + y * 0.13 + valueNoise(x / 14, y / 14, 80) * 4));
      if (vein < 0.03 && valueNoise(x / 40, y / 40, 81) > 0.45) {
        set(vein < 0.012 ? band.rim : band.vein);
        outEmissive = true;
      } else if (n > 0.9975) {
        set(band.rim);
        outEmissive = true;
      }
      break;
    }
  }
}

/** Is this pixel open space (the cosmos showing through)? Bedrock breaks into
 *  islands; the floor of Diamond Depths starts to crack open above it. */
function voidAt(x: number, y: number, offShaft: number): boolean {
  if (y < GLIMPSE_Y) return false;
  if (y < BEDROCK_Y) {
    const t = (y - GLIMPSE_Y) / (BEDROCK_Y - GLIMPSE_Y);
    const v = valueNoise(x / 16, y / 11, 82);
    return offShaft > 3 && v > 0.86 - t * 0.22 && valueNoise(x / 5, y / 5, 83) > 0.35;
  }
  // the rock gives way over the first few hundred metres, then thins further with depth
  const enter = Math.min(1, (y - BEDROCK_Y) / 160);
  const deep = Math.min(1, (y - BEDROCK_Y) / 2500);
  const v = valueNoise(x / 48, y / 36, 84) * 0.72 + valueNoise(x / 14, y / 12, 85) * 0.28;
  // a ragged lip of rock right against the shaft so the frame has something to hang on
  const lip = offShaft < 3 ? 0.3 : offShaft < 7 ? 0.06 : 0;
  return v > 0.6 - enter * 0.1 - deep * 0.09 + lip;
}

// ---------------------------------------------------------------- sprites
const AMMONITE = ['.mmmm..', 'm.ddlm.', 'mdmmdlm', 'mdmlmdm', 'mdlddm.', '.mllmm.', '..mm...'];
const FISH = ['....m.m.m.m..', 'mm.mlmlmlmlm.', 'mlmmmmmmmmmmd', 'mm.mlmlmlmld.', '....m.m.m.m..'];
const BONE_S = ['ll...ll', 'mllllmm', 'll...ll'];
const SKULL = ['.mlll.', 'mlllll', 'mdlldl', 'mlllll', '.mlml.', '.m.m..'];
const CRATE = ['ddddddd', 'dmlmlmd', 'dlmdmld', 'dmdmdmd', 'dlmdmld', 'dmlmlmd', 'ddddddd'];
const CART = ['o..........o', 'oommmmmmmmoo', '.olllmmmmdo.', '.ommmmmmmdo.', '..oooooooo..', '..ow....wo..'];
const PICK = ['.ooo....', 'o...o...', '....oww.', '.....ww.', '......w.', '.......w'];
const BIG_DIAMOND = ['..wllw...', '.wlmmlw..', 'wlmmmmlw.', 'dmmmmmmd.', '.dmmmmd..', '..dmmd...', '...dd....'];
const RUNES = [['#.#', '.#.', '#.#'], ['###', '#..', '###'], ['.#.', '###', '.#.'], ['#.#', '###', '#.#'], ['##.', '.##', '##.'], ['#..', '###', '..#']];

function stamp(ctx: CanvasRenderingContext2D, rows: string[], colors: Record<string, string>, x: number, y: number, flip = false): void {
  const w = rows[0].length;
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r].length; c++) {
      const col = colors[rows[r][c]];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x + (flip ? w - 1 - c : c), y + r, 1, 1);
    }
  }
}

// ---------------------------------------------------------------- world
export class World {
  private chunks = new Map<number, Chunk>();
  /** A chunk being built a few rows at a time (see prepare). */
  private job: { idx: number; gen: Generator<void, Chunk, void> } | null = null;
  /** Per-column stratum boundary wobble (depends only on x and the seed). */
  private wob = new Float32Array(0);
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
    this.job = null;
    this.wob = new Float32Array(0);
  }

  private zoneFast(x: number, y: number): number {
    if (y < 0) return 0;
    return zoneForM((y + this.wob[x]) / PX_PER_M);
  }

  has(idx: number): boolean {
    return this.chunks.has(idx);
  }

  /** Side tunnels: [side, top, length, height] per chunk, deterministic. */
  private tunnel(idx: number): { side: -1 | 1; top: number; len: number; h: number } | null {
    if (idx < 1 || H(idx, 0, 404) > 0.42) return null;
    if ((idx + 1) * CHUNK_H > GLIMPSE_Y) return null; // no timber passages out in the void
    const side = H(idx, 1, 404) > 0.5 ? 1 : -1;
    const top = 28 + Math.floor(H(idx, 2, 404) * 60);
    const len = 22 + Math.floor(H(idx, 3, 404) * 34);
    return { side, top, len, h: 12 };
  }

  /** Caverns opening beside the shaft (none on the tunnel's side row). */
  private caverns(idx: number, tun: { side: -1 | 1; top: number; len: number; h: number } | null): Cavern[] {
    const out: Cavern[] = [];
    if (idx < 1) return out;
    const { cx, half } = this.geom;
    const mid = zoneAtWorld(cx, idx * CHUNK_H + CHUNK_H / 2);
    const st = zoneStyle(mid);
    if (!st.caverns || st.kind === 'bedrock') return out;
    for (const side of [-1, 1] as const) {
      if (H(idx, side, 505) > st.caverns) continue;
      const room = side < 0 ? cx - half - 8 : this.W - (cx + half) - 8;
      const rx = Math.min(Math.floor(room / 2) - 2, 18 + Math.floor(H(idx, side, 506) * 22));
      if (rx < 10) continue;
      const ry = 10 + Math.floor(H(idx, side, 507) * 12);
      const gap = 6 + Math.floor(H(idx, side, 508) * Math.max(1, room - rx * 2 - 8));
      const ccx = side < 0 ? cx - half - 4 - gap - rx : cx + half + 4 + gap + rx;
      const cy = ry + 6 + Math.floor(H(idx, side, 509) * (CHUNK_H - ry * 2 - 14));
      if (tun && tun.side === side && Math.abs(cy - (tun.top + 6)) < ry + 10) continue;
      out.push({ cx: ccx, cy, rx, ry, floor: cy + Math.floor(ry * 0.62) });
    }
    return out;
  }

  /** Builds one chunk, yielding every few rows so the work can be spread
   *  over several frames. */
  private *buildJob(idx: number): Generator<void, Chunk, void> {
    const W = this.W;
    if (this.wob.length !== W) {
      this.wob = new Float32Array(W);
      for (let x = 0; x < W; x++) this.wob[x] = wobbleAt(x);
    }
    const [albedo, actx] = makeCanvas(W, CHUNK_H);
    const [emissive, ectx] = makeCanvas(W, CHUNK_H);
    const aimg = actx.createImageData(W, CHUNK_H);
    const eimg = ectx.createImageData(W, CHUNK_H);
    const ad = aimg.data;
    const ed = eimg.data;
    const { cx, half } = this.geom;
    const y0 = idx * CHUNK_H;
    const tun = this.tunnel(idx);
    const caves = this.caverns(idx, tun);
    const lights: Light[] = [];
    const torches: Torch[] = [];
    const twinkles: Twinkle[] = [];
    const falls: Fall[] = [];
    let hasVoid = false;
    const deepChunk = y0 + CHUNK_H > GLIMPSE_Y;
    // open-void mask with a row of padding above and below, for rims
    let mask: Uint8Array | null = null;
    if (deepChunk) {
      mask = new Uint8Array(W * (CHUNK_H + 2));
      for (let yy = -1; yy <= CHUNK_H; yy++) {
        for (let x = 0; x < W; x++) {
          const dxs = x - cx;
          if (dxs >= -half && dxs < half) continue;
          if (voidAt(x, y0 + yy, dxs < 0 ? -half - 1 - dxs : dxs - half)) mask[(yy + 1) * W + x] = 1;
        }
        if ((yy & 15) === 15) yield;
      }
    }
    const isVoid = (x: number, yy: number) => !!mask && x >= 0 && x < W && mask[(yy + 1) * W + x] === 1;

    for (let yy = 0; yy < CHUNK_H; yy++) {
      const y = y0 + yy;
      for (let x = 0; x < W; x++) {
        const z = this.zoneFast(x, y);
        const st = ORDER[z];
        const dxs = x - cx;
        const inShaft = dxs >= -half && dxs < half;
        const offShaft = inShaft ? -1 : dxs < 0 ? -half - 1 - dxs : dxs - half;
        let inTunnel = false;
        if (tun && yy >= tun.top && yy < tun.top + tun.h) {
          const tx = tun.side > 0 ? dxs - half : -half - 1 - dxs;
          if (tx >= 0 && tx < tun.len) inTunnel = true;
        }
        const o = (yy * W + x) * 4;

        // open void: bedrock islands, and the first cracks above them
        if (isVoid(x, yy)) {
          hasVoid = true;
          continue; // stays transparent
        }

        stonePixel(x, y, st, z);
        let r = out[0];
        let g = out[1];
        let b = out[2];
        let emis = outEmissive;

        // cavern: recessed back wall, darker rim, lit floor lip
        let inCave = false;
        for (const c of caves) {
          const dx = (x - c.cx) / c.rx;
          if (dx < -1.2 || dx > 1.2) continue;
          const dyRaw = (yy - c.cy) / c.ry;
          const dy = yy > c.floor ? 9 : dyRaw > 0 ? dyRaw * 1.5 : dyRaw;
          const d = dx * dx + dy * dy + (valueNoise(x / 5, y / 5, 86) - 0.5) * 0.55;
          if (d < 1) {
            inCave = true;
            const rim = d > 0.82;
            const k = rim ? 0.22 : 0.4;
            r *= k;
            g *= k;
            b *= k * 1.15;
            if (emis) {
              r *= 2;
              g *= 2;
              b *= 2;
            }
            emis = false;
            break;
          } else if (yy > c.floor && yy <= c.floor + 1 && Math.abs(dx) < 0.95) {
            r = Math.min(255, r * 1.3);
            g = Math.min(255, g * 1.3);
            b = Math.min(255, b * 1.3);
          }
        }

        // stratum seam
        if (!inShaft && !inCave && this.zoneFast(x, y - 1) !== z) {
          const c = st.pal[3];
          r = c[0] * 0.8;
          g = c[1] * 0.8;
          b = c[2] * 0.8;
          emis = false;
        }

        // bedrock island rims glow
        if (mask && !inShaft && (isVoid(x, yy - 1) || isVoid(x + 1, yy) || isVoid(x - 1, yy) || isVoid(x, yy + 1))) {
          if (y < BEDROCK_Y) [r, g, b] = H(x, y, 87) > 0.5 ? ICE[0] : ICE[1];
          else {
            const band = BAND_RGB[(bedrockBand(y / PX_PER_M) + 2) % BAND_RGB.length];
            [r, g, b] = H(x, y, 87) > 0.5 ? band.rim : band.vein;
          }
          emis = true;
        }

        if (inShaft || inTunnel) {
          const astral = st.kind === 'bedrock';
          // recessed back wall (open to the cosmos in bedrock)
          r *= 0.36;
          g *= 0.36;
          b *= 0.44;
          if (emis) {
            r *= 1.6;
            g *= 1.2;
          }
          emis = false;
          let solid = !astral;
          if (inShaft) {
            const iron = st.iron;
            const mat = astral ? ASTRAL : iron ? IRON : WOOD;
            const lx = dxs + half; // 0..2half-1
            const beamY = ((y % 64) + 64) % 64;
            const post = lx < 4 || lx >= half * 2 - 4;
            if (post) {
              const k = lx < 4 ? lx : half * 2 - 1 - lx;
              let c = k === 0 ? mat[0] : k === 1 ? mat[3] : mat[2];
              if (!iron && H(x, Math.floor(y / 3), 8) > 0.86 && k > 1) c = mat[1];
              if (beamY < 2) c = mat[0];
              if (iron && y % 16 === 4 && k === 2) c = astral ? ASTRAL[3] : mat[3];
              [r, g, b] = c;
              solid = true;
              if (astral && (k === 1 || (y % 16 === 4 && k === 2))) emis = true;
            } else if (beamY >= 3 && beamY < 8) {
              let c = beamY === 3 ? mat[3] : beamY === 7 ? mat[0] : mat[2];
              if (!iron && beamY > 3 && beamY < 7 && H(Math.floor(x / 4), y, 12) > 0.8) c = mat[1];
              if ((lx === 5 || lx === half * 2 - 6) && beamY === 5) c = iron ? [150, 160, 176] : [40, 30, 24];
              [r, g, b] = [c[0] * 0.75, c[1] * 0.75, c[2] * 0.75];
              if (astral && beamY === 3) {
                [r, g, b] = ASTRAL[3];
                emis = true;
              }
              solid = true;
            } else if (!astral) {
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
            solid = true;
          }
          if (!solid) {
            hasVoid = true;
            continue;
          }
        } else if (!inCave) {
          // rock face next to the shaft: lit cut edge + outline
          if (offShaft === 0) {
            r *= 0.35;
            g *= 0.35;
            b *= 0.4;
            emis = false;
          } else if (offShaft === 1) {
            r = Math.min(255, r * 1.25);
            g = Math.min(255, g * 1.25);
            b = Math.min(255, b * 1.25);
          }
        }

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
      if ((yy & 7) === 7) yield;
    }
    actx.putImageData(aimg, 0, 0);
    ectx.putImageData(eimg, 0, 0);

    this.decorate(idx, actx, ectx, lights, torches, twinkles, falls, tun, caves);
    return { idx, albedo, emissive, lights, torches, twinkles, falls, hasVoid };
  }

  private decorate(
    idx: number,
    a: CanvasRenderingContext2D,
    e: CanvasRenderingContext2D,
    lights: Light[],
    torches: Torch[],
    twinkles: Twinkle[],
    falls: Fall[],
    tun: { side: -1 | 1; top: number; len: number; h: number } | null,
    caves: Cavern[],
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
    const styleHere = (x: number, yy: number) => zoneStyle(zoneHere(x, yy));
    const both = (col: string, x: number, y: number, w = 1, h = 1) => {
      a.fillStyle = col;
      a.fillRect(x, y, w, h);
      e.fillStyle = col;
      e.fillRect(x, y, w, h);
    };
    const solidAt = (x: number, yy: number) => {
      const y = y0 + yy;
      if (y < GLIMPSE_Y) return true;
      const dxs = x - cx;
      const off = dxs < 0 ? -half - 1 - dxs : dxs - half;
      return !voidAt(x, y, off);
    };

    // roots in the topsoil
    if (idx === 0) {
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

    // depth signs beside the shaft: every 250 m, then rune plaques every 500 m in bedrock
    const mTop = Math.ceil(y0 / PX_PER_M / 250) * 250;
    for (let m = Math.max(250, mTop); m * PX_PER_M < y0 + CHUNK_H; m += 250) {
      const astral = m >= BEDROCK_DEPTH;
      if (astral && m % 500) continue;
      const yy = Math.round(m * PX_PER_M) - y0;
      const label = `${m}M`;
      const tw = tinyTextWidth(label);
      const bw = tw + 4;
      const bx = cx + half + 3;
      if (astral) {
        const band = bandColors(bedrockBand(m));
        a.fillStyle = '#050308';
        a.fillRect(bx - 1, yy - 1, bw + 2, 9);
        a.fillStyle = '#1a1428';
        a.fillRect(bx, yy, bw, 7);
        tinyText(a, label, bx + 2, yy + 1, band.rim);
        tinyText(e, label, bx + 2, yy + 1, band.rim);
        both(band.vein, bx, yy);
        both(band.vein, bx + bw - 1, yy + 6);
        lights.push({ x: bx + bw / 2, y: y0 + yy + 3, r: 14, color: band.rim, glow: 0.18 });
      } else {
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
      }
      // tick across the shaft post
      a.fillStyle = astral ? '#ffd88a' : '#e8b33a';
      a.fillRect(cx + half - 4, yy + 3, 4, 1);
    }

    // torches every 96 px, alternating walls; glowing biomes need fewer;
    // bedrock hangs rune lamps instead
    for (let ty = Math.ceil(y0 / 96) * 96; ty < y0 + CHUNK_H; ty += 96) {
      if (ty < 40) continue;
      const st = zoneStyle(zoneAtWorld(cx, ty));
      const side = (ty / 96) % 2 === 0 ? -1 : 1;
      if (st.torches === 'none') {
        const band = bandColors(bedrockBand(ty / PX_PER_M));
        const lx = side < 0 ? cx - half + 2 : cx + half - 3;
        both(band.core, lx, ty - y0 - 1, 1, 2);
        both(band.rim, lx - 1, ty - y0, 3, 1);
        lights.push({ x: lx, y: ty, r: 26, color: band.rim, glow: 0.24 });
        continue;
      }
      if (st.torches === 'sparse' && (ty / 96) % 2 === 1) continue;
      torches.push({ x: side < 0 ? cx - half + 4 : cx + half - 5, y: ty, side });
    }

    // fossils and bones
    for (let k = 0; k < 3; k++) {
      if (rnd(100 + k * 5) > 0.55) continue;
      const kind = Math.floor(rnd(101 + k * 5) * 4);
      const sprite = [AMMONITE, FISH, BONE_S, SKULL][kind];
      const x = offShaftX(102 + k * 5, sprite[0].length);
      const yy = 6 + Math.floor(rnd(104 + k * 5) * (CHUNK_H - 14));
      if (!styleHere(x, yy).fossils) continue;
      stamp(a, sprite, { l: BONE.l, m: BONE.m, d: BONE.d }, x, yy, rnd(105 + k * 5) > 0.5);
    }

    // small gems embedded in the rock; fancier deeper
    for (let k = 0; k < 6; k++) {
      const x = offShaftX(200 + k * 3, 4);
      const yy = 4 + Math.floor(rnd(202 + k * 3) * (CHUNK_H - 8));
      const st = styleHere(x, yy);
      if (!st.chip || rnd(203 + k * 3) > st.chipRate || !solidAt(x, yy)) continue;
      const [d, m, l] = st.chip;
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

    // crystal caverns: glowing crystal clusters all over the walls
    for (let k = 0; k < 14; k++) {
      const x = offShaftX(300 + k * 4, 6);
      const yy = 8 + Math.floor(rnd(302 + k * 4) * (CHUNK_H - 10));
      if (styleHere(x, yy).kind !== 'crystal') continue;
      const cool = rnd(303 + k * 4) > 0.5;
      this.crystal(a, e, lights, x, yy, y0, 2 + Math.floor(rnd(304 + k * 4) * 3), cool ? ['#2a8ea0', '#5fe3ff', '#d8fbff'] : ['#6a3ac0', '#b07bff', '#ecdcff'], k);
    }

    // magma: lava pools
    for (let k = 0; k < 4; k++) {
      const x = offShaftX(400 + k * 4, 14);
      const yy = 6 + Math.floor(rnd(402 + k * 4) * (CHUNK_H - 10));
      if (styleHere(x, yy).kind !== 'magma') continue;
      this.lavaPool(a, e, lights, x, yy, y0, 6 + Math.floor(rnd(403 + k * 4) * 9), 2 + Math.floor(rnd(404 + k * 4) * 3));
    }

    // glowshroom: little mushrooms sprouting from the walls
    for (let k = 0; k < 8; k++) {
      const x = offShaftX(600 + k * 4, 8);
      const yy = 10 + Math.floor(rnd(602 + k * 4) * (CHUNK_H - 14));
      if (styleHere(x, yy).kind !== 'glowshroom') continue;
      this.mushroom(a, e, lights, x, yy, y0, rnd(603 + k * 4) > 0.8 ? 1 : 0, Math.floor(rnd(604 + k * 4) * 3));
    }

    // hive: honey drips and glowing jungle flowers
    for (let k = 0; k < 8; k++) {
      const x = offShaftX(700 + k * 4, 4);
      const yy = 6 + Math.floor(rnd(702 + k * 4) * (CHUNK_H - 12));
      if (styleHere(x, yy).kind !== 'hive') continue;
      if (rnd(703 + k * 4) > 0.5) this.flower(a, e, lights, x, yy, y0, Math.floor(rnd(704 + k * 4) * 3));
      else {
        const len = 2 + Math.floor(rnd(705 + k * 4) * 5);
        for (let j = 0; j < len; j++) both(j === len - 1 ? '#ffe08a' : '#ffb52a', x, yy + j);
      }
    }

    // cascade caves: tall waterfalls sheeting down the rock face into a pool
    for (let k = 0; k < 2; k++) {
      if (rnd(1100 + k * 6) > 0.6) continue;
      const w = 3 + Math.floor(rnd(1101 + k * 6) * 3);
      const x = offShaftX(1102 + k * 6, w + 12) + 6;
      const top = 2 + Math.floor(rnd(1104 + k * 6) * 30);
      const len = 46 + Math.floor(rnd(1105 + k * 6) * Math.max(1, CHUNK_H - top - 56));
      const bottom = Math.min(CHUNK_H - 4, top + len);
      if (styleHere(x, top).kind !== 'cascade' || styleHere(x, bottom).kind !== 'cascade') continue;
      // the crack it pours from
      a.fillStyle = '#05080b';
      a.fillRect(x - 2, top - 1, w + 4, 3);
      for (let y = top; y < bottom; y++) {
        const spread = Math.floor((y - top) / 28);
        for (let i = -spread; i < w + spread; i++) {
          a.fillStyle = i <= -spread || i >= w + spread - 1 ? '#2a5a7a' : (i + y) % 4 ? '#4a98c0' : '#6ab8e0';
          a.fillRect(x + i, y, 1, 1);
        }
      }
      // ledge and pool
      const pw = w + 8;
      for (let dx = -pw; dx <= pw + w; dx++) {
        a.fillStyle = '#5a7a8a';
        a.fillRect(x + dx, bottom + 1, 1, 1);
        a.fillStyle = '#1e2c38';
        a.fillRect(x + dx, bottom + 2, 1, 2);
        if (Math.abs(dx - w / 2) < pw - 2) {
          a.fillStyle = '#7ac8e8';
          a.fillRect(x + dx, bottom, 1, 1);
        }
      }
      falls.push({ x: x - Math.floor((bottom - top) / 28) + 1, top: y0 + top, bottom: y0 + bottom, w: Math.max(2, w - 1 + Math.floor((bottom - top) / 28)) });
      lights.push({ x: x + w / 2, y: y0 + bottom - 2, r: 20, color: '#7ad8f0', glow: 0.18 });
    }

    // pearl hollow: rainbow crystal spires
    for (let k = 0; k < 6; k++) {
      const x = offShaftX(800 + k * 4, 6);
      const yy = 14 + Math.floor(rnd(802 + k * 4) * (CHUNK_H - 16));
      if (styleHere(x, yy).kind !== 'pearl' || rnd(803 + k * 4) > 0.55) continue;
      this.spire(a, e, lights, x, yy, y0, 6 + Math.floor(rnd(804 + k * 4) * 10), k);
    }

    // diamond depths: geodes cracked open in the walls, and loose diamonds
    for (let k = 0; k < 3; k++) {
      const x = offShaftX(900 + k * 4, 18);
      const yy = 12 + Math.floor(rnd(902 + k * 4) * (CHUNK_H - 24));
      if (styleHere(x, yy).kind !== 'diamond' || rnd(903 + k * 4) > 0.6 || !solidAt(x, yy)) continue;
      this.geode(a, e, lights, twinkles, x, yy, y0, 5 + Math.floor(rnd(904 + k * 4) * 5));
    }
    for (let k = 0; k < 12; k++) {
      const x = offShaftX(1000 + k * 3, 2);
      const yy = Math.floor(rnd(1002 + k * 3) * CHUNK_H);
      const kind = styleHere(x, yy).kind;
      if ((kind !== 'diamond' && kind !== 'bedrock') || !solidAt(x, yy)) continue;
      const band = bandColors(bedrockBand((y0 + yy) / PX_PER_M));
      const col = kind === 'diamond' ? '#e8faff' : band.core;
      both(col, x, yy);
      if (rnd(1003 + k * 3) > 0.6) {
        both(kind === 'diamond' ? '#7ad0ff' : band.rim, x - 1, yy);
        both(kind === 'diamond' ? '#7ad0ff' : band.rim, x + 1, yy);
      }
      twinkles.push({ x, y: y0 + yy, color: col });
    }

    // bedrock: things adrift in the void
    if (y0 + CHUNK_H > BEDROCK_Y) this.drift(a, e, lights, twinkles, idx, y0);

    // cavern set pieces: each biome furnishes its caves differently
    caves.forEach((c, ci) => this.furnish(a, e, lights, twinkles, falls, c, idx, ci, y0));

    // side tunnel props: crate, old cart, hanging lantern
    if (tun) {
      const mouth = tun.side > 0 ? cx + half : cx - half - 1;
      const far = mouth + tun.side * (tun.len - 6);
      const floor = tun.top + tun.h - 2;
      const st = zoneStyle(zoneAtWorld(mouth, y0 + floor));
      stamp(a, CRATE, { d: '#3a2414', m: '#6b4022', l: '#8a5a30' }, Math.round(far - (tun.side > 0 ? 7 : 0)), floor - 7);
      if (tun.len > 34) {
        const cxp = Math.round(mouth + tun.side * 10 - (tun.side > 0 ? 0 : 12));
        stamp(a, CART, { o: '#121216', m: '#4a4f5a', l: '#6d7584', d: '#2e323b', w: '#8a8f99' }, cxp, floor - 6, tun.side < 0);
      }
      const lx = Math.round(mouth + tun.side * Math.floor(tun.len / 2));
      a.fillStyle = '#2a2a2a';
      a.fillRect(lx, tun.top + 2, 1, 2);
      both('#ffcf6a', lx - 1, tun.top + 4, 3, 2);
      lights.push({ x: lx, y: y0 + tun.top + 5, r: st.lantern, color: '#ffb547', glow: 0.25 });
    }
  }

  // ---------------------------------------------------------------- set pieces
  private furnish(a: CanvasRenderingContext2D, e: CanvasRenderingContext2D, lights: Light[], twinkles: Twinkle[], falls: Fall[], c: Cavern, idx: number, ci: number, y0: number): void {
    const st = zoneStyle(zoneAtWorld(c.cx, y0 + c.cy));
    if (!st.pieces.length) return;
    const r = (k: number) => H(idx * 7 + ci, k, 1111);
    const both = (col: string, x: number, y: number) => {
      a.fillStyle = col;
      a.fillRect(x, y, 1, 1);
      e.fillStyle = col;
      e.fillRect(x, y, 1, 1);
    };
    const piece = st.pieces[Math.floor(r(1) * st.pieces.length)];
    const fx = Math.round(c.cx + (r(2) - 0.5) * c.rx * 0.8);
    const floor = c.floor;
    const ceil = c.cy - c.ry + 2;
    switch (piece) {
      case 'bones': {
        stamp(a, SKULL, { l: BONE.l, m: BONE.m, d: BONE.d }, fx - 3, floor - 6, r(3) > 0.5);
        stamp(a, BONE_S, { l: BONE.l, m: BONE.m, d: BONE.d }, fx + 4, floor - 3);
        break;
      }
      case 'pick': {
        stamp(a, PICK, { o: '#8a93a3', w: '#6b4022' }, fx - 4, floor - 6, r(3) > 0.5);
        a.fillStyle = '#ffcf6a';
        a.fillRect(fx + 6, floor - 3, 2, 3);
        e.fillStyle = '#ffcf6a';
        e.fillRect(fx + 6, floor - 3, 2, 2);
        lights.push({ x: fx + 7, y: y0 + floor - 2, r: 14, color: '#ffb547', glow: 0.22 });
        break;
      }
      case 'falls': {
        // water pours from a crack in the ceiling into a pool on the floor
        const w = 2 + Math.floor(r(3) * 3);
        const x = Math.round(c.cx + (r(4) - 0.5) * c.rx * 0.6);
        a.fillStyle = '#0c141a';
        a.fillRect(x - 1, ceil - 2, w + 2, 2);
        for (let y = ceil; y < floor; y++) {
          for (let i = 0; i < w; i++) {
            a.fillStyle = i === 0 || i === w - 1 ? '#3a7aa0' : '#5aa8d0';
            a.fillRect(x + i, y, 1, 1);
          }
        }
        const pw = w + 6 + Math.floor(r(5) * 6);
        for (let dx = -pw; dx <= pw + w; dx++) {
          const d = Math.abs(dx - w / 2) / (pw + w / 2);
          if (d > 1) continue;
          const depth = d < 0.6 ? 2 : 1;
          for (let j = 0; j < depth; j++) {
            a.fillStyle = j === 0 ? '#7ac8e8' : '#2a5a7a';
            a.fillRect(x + dx, floor - 1 + j, 1, 1);
          }
        }
        falls.push({ x, top: y0 + ceil, bottom: y0 + floor - 1, w });
        lights.push({ x: x + w / 2, y: y0 + floor - 2, r: 16, color: '#7ad8f0', glow: 0.16 });
        break;
      }
      case 'crystals': {
        for (let k = 0; k < 3; k++) this.crystal(a, e, lights, fx - 8 + k * 7, floor - 1, y0, 3 + Math.floor(r(6 + k) * 2), r(9 + k) > 0.5 ? ['#2a8ea0', '#5fe3ff', '#d8fbff'] : ['#6a3ac0', '#b07bff', '#ecdcff'], k + idx);
        break;
      }
      case 'mushroom': {
        this.mushroom(a, e, lights, fx, floor - 1, y0, 2, Math.floor(r(3) * 3));
        if (r(4) > 0.3) this.mushroom(a, e, lights, fx - 9, floor - 1, y0, 1, Math.floor(r(5) * 3));
        if (r(6) > 0.4) this.mushroom(a, e, lights, fx + 8, floor - 1, y0, 0, Math.floor(r(7) * 3));
        // a glowing pool beside them
        for (let dx = -4; dx <= 4; dx++) {
          a.fillStyle = Math.abs(dx) < 3 ? '#3ad0e0' : '#1a6a8a';
          a.fillRect(fx + 14 + dx, floor - 1, 1, 1);
          if (Math.abs(dx) < 3) {
            e.fillStyle = '#3ad0e0';
            e.fillRect(fx + 14 + dx, floor - 1, 1, 1);
          }
        }
        break;
      }
      case 'vines': {
        for (let k = 0; k < 5; k++) {
          let x = Math.round(c.cx - c.rx * 0.7 + r(10 + k) * c.rx * 1.4);
          const len = 6 + Math.floor(r(20 + k) * (floor - ceil - 4));
          for (let j = 0; j < len; j++) {
            a.fillStyle = j % 4 === 0 ? '#2e4a1c' : '#44682a';
            a.fillRect(x, ceil + j, 1, 1);
            if (j % 3 === 1) {
              a.fillStyle = '#5e8a36';
              a.fillRect(x + (j % 6 === 1 ? 1 : -1), ceil + j, 1, 1);
            }
            if (H(k, j, 1212) > 0.86) x += H(k, j, 1213) > 0.5 ? 1 : -1;
          }
          if (r(30 + k) > 0.5) this.flower(a, e, lights, x, ceil + len, y0, k % 3);
        }
        break;
      }
      case 'ruin': {
        // an old temple wall, half swallowed by the jungle
        const bw = 16;
        const bh = 10;
        const bx = fx - bw / 2;
        const by = floor - bh;
        for (let y = 0; y < bh; y++) {
          for (let x = 0; x < bw; x++) {
            const row = Math.floor(y / 3);
            const brickX = (x + (row % 2) * 3) % 6;
            let col = y % 3 === 2 || brickX === 0 ? '#3a3a2a' : H(x, y + row, 1214) > 0.5 ? '#7a7a5a' : '#6a6a4c';
            if (y < 2 && H(x, 1, 1215) > 0.5) col = '#5e8a36';
            a.fillStyle = col;
            a.fillRect(bx + x, by + y, 1, 1);
          }
        }
        // carved sun glyph that still glows faintly
        const gx = bx + bw / 2 - 1;
        const gy = by + 3;
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0], [2, 1], [0, -1], [1, 2]]) both('#ffb52a', gx + dx, gy + dy);
        lights.push({ x: gx + 1, y: y0 + gy, r: 14, color: '#ffb52a', glow: 0.2 });
        break;
      }
      case 'lava': {
        this.lavaPool(a, e, lights, fx, floor - 1, y0, 8 + Math.floor(r(3) * 6), 2);
        break;
      }
      case 'islet': {
        // a tiny floating island with a blossom tree, drifting in the hollow
        const iw = 6 + Math.floor(r(3) * 5);
        const iy = Math.round(c.cy - 1 + (r(4) - 0.5) * 4);
        for (let dx = -iw; dx <= iw; dx++) {
          const depth = Math.max(1, Math.round((1 - Math.abs(dx) / (iw + 1)) * 5));
          for (let j = 0; j < depth; j++) {
            a.fillStyle = j === 0 ? '#a8f0e0' : j < 2 ? '#c8bcdc' : '#8a7aa4';
            a.fillRect(fx + dx, iy + j, 1, 1);
          }
        }
        a.fillStyle = '#6a4a5a';
        a.fillRect(fx, iy - 4, 1, 4);
        for (const [dx, dy] of [[0, -6], [-1, -5], [1, -5], [-2, -5], [2, -6], [0, -5], [-1, -6], [1, -7], [0, -7]]) both(H(dx, dy, 1216) > 0.4 ? '#ffc8f0' : '#ffffff', fx + dx, iy + dy);
        lights.push({ x: fx, y: y0 + iy - 4, r: 16, color: '#ffc8f0', glow: 0.2 });
        twinkles.push({ x: fx + 1, y: y0 + iy - 7, color: '#ffffff' });
        break;
      }
      case 'spire': {
        this.spire(a, e, lights, fx, floor - 1, y0, Math.min(floor - ceil - 2, 12 + Math.floor(r(3) * 8)), idx + ci);
        break;
      }
      case 'geode': {
        this.geode(a, e, lights, twinkles, fx, c.cy, y0, Math.min(c.ry - 1, 6 + Math.floor(r(3) * 3)));
        break;
      }
      case 'bigdiamond': {
        stamp(a, BIG_DIAMOND, { w: '#ffffff', l: '#c8f0ff', m: '#7ad0ff', d: '#3a7aa8' }, fx - 4, floor - 8);
        stamp(e, BIG_DIAMOND, { w: '#ffffff', l: '#c8f0ff', m: '#7ad0ff' }, fx - 4, floor - 8);
        // prismatic light thrown across the cave
        lights.push({ x: fx - 6, y: y0 + floor - 6, r: 18, color: '#ff8ad8', glow: 0.18 });
        lights.push({ x: fx + 6, y: y0 + floor - 7, r: 18, color: '#8affe0', glow: 0.18 });
        lights.push({ x: fx, y: y0 + floor - 10, r: 22, color: '#ffe88a', glow: 0.16 });
        twinkles.push({ x: fx - 1, y: y0 + floor - 7, color: '#ffffff' }, { x: fx + 2, y: y0 + floor - 5, color: '#ffffff' });
        break;
      }
    }
  }

  private crystal(a: CanvasRenderingContext2D, e: CanvasRenderingContext2D, lights: Light[], x: number, yy: number, y0: number, n: number, cols: string[], k: number): void {
    const [dark, mid, lit] = cols;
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

  private lavaPool(a: CanvasRenderingContext2D, e: CanvasRenderingContext2D, lights: Light[], x: number, yy: number, y0: number, w: number, h: number): void {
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

  /** A glowing mushroom: size 0 sprout, 1 shrub, 2 giant. */
  private mushroom(a: CanvasRenderingContext2D, e: CanvasRenderingContext2D, lights: Light[], x: number, floorY: number, y0: number, size: number, hue: number): void {
    const caps = [['#1a8ab8', '#5ae8ff', '#e0fbff'], ['#6a3ac0', '#b06aff', '#f0d8ff'], ['#1a9a7a', '#5affc8', '#e0fff4']][hue % 3];
    const capW = [2, 5, 10][size];
    const capH = [2, 3, 5][size];
    const stemH = [2, 6, 13][size];
    const stemW = [1, 2, 3][size];
    for (let j = 0; j < stemH; j++) {
      const bend = size === 2 ? Math.round(Math.sin(j * 0.35) * 1) : 0;
      for (let i = 0; i < stemW; i++) {
        a.fillStyle = i === 0 ? '#c8c0d8' : '#8a84a0';
        a.fillRect(x - (stemW >> 1) + i + bend, floorY - j, 1, 1);
      }
    }
    const top = floorY - stemH;
    for (let dy = -capH; dy <= 0; dy++) {
      for (let dx = -capW; dx <= capW; dx++) {
        if ((dx * dx) / (capW * capW) + (dy * dy) / (capH * capH) > 1) continue;
        const c = dy === 0 ? caps[0] : dy < -capH / 2 ? caps[2] : caps[1];
        for (const ctx of [a, e]) {
          ctx.fillStyle = c;
          ctx.fillRect(x + dx, top + dy, 1, 1);
        }
      }
    }
    // gills under the cap and a few spots
    a.fillStyle = '#2a2440';
    a.fillRect(x - Math.floor(capW * 0.7), top + 1, Math.floor(capW * 1.4) + 1, 1);
    for (let s = 0; s < size + 1; s++) {
      const sx = x + Math.round((H(x, s, 1217) - 0.5) * capW * 1.2);
      const sy = top - Math.floor(H(s, x, 1218) * capH);
      e.fillStyle = '#ffffff';
      e.fillRect(sx, sy, 1, 1);
      a.fillStyle = '#ffffff';
      a.fillRect(sx, sy, 1, 1);
    }
    lights.push({ x, y: y0 + top - 1, r: 10 + capW * 2, color: caps[1], glow: 0.2 + size * 0.06 });
  }

  private flower(a: CanvasRenderingContext2D, e: CanvasRenderingContext2D, lights: Light[], x: number, yy: number, y0: number, hue: number): void {
    const [petal, core] = [['#ff6ab0', '#fff08a'], ['#ffd23a', '#ff8a2a'], ['#b06aff', '#ffffff']][hue % 3];
    for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
      a.fillStyle = petal;
      a.fillRect(x + dx, yy + dy, 1, 1);
      e.fillStyle = petal;
      e.fillRect(x + dx, yy + dy, 1, 1);
    }
    a.fillStyle = core;
    a.fillRect(x, yy, 1, 1);
    e.fillStyle = core;
    e.fillRect(x, yy, 1, 1);
    lights.push({ x, y: y0 + yy, r: 9, color: petal, glow: 0.16 });
  }

  /** A rainbow crystal spire rising from the floor. */
  private spire(a: CanvasRenderingContext2D, e: CanvasRenderingContext2D, lights: Light[], x: number, floorY: number, y0: number, h: number, k: number): void {
    const rainbow = ['#ff8ab0', '#ffc88a', '#fff08a', '#a8ffb0', '#8ae8ff', '#b0a8ff', '#ffa8f0'];
    for (let t = 0; t < h; t++) {
      const wdt = t < h - 3 ? 2 : 1;
      const col = rainbow[(t + k) % rainbow.length];
      for (let i = 0; i < wdt; i++) {
        for (const ctx of [a, e]) {
          ctx.fillStyle = i === 0 ? col : '#ffffff';
          ctx.fillRect(x + i, floorY - t, 1, 1);
        }
      }
    }
    lights.push({ x, y: y0 + floorY - h / 2, r: 12 + h, color: rainbow[k % rainbow.length], glow: 0.2 });
  }

  /** A cracked-open geode lined with glittering crystal. */
  private geode(a: CanvasRenderingContext2D, e: CanvasRenderingContext2D, lights: Light[], twinkles: Twinkle[], x: number, yy: number, y0: number, rad: number): void {
    for (let dy = -rad - 1; dy <= rad + 1; dy++) {
      for (let dx = -rad - 1; dx <= rad + 1; dx++) {
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > rad + 1) continue;
        let col: string | null = null;
        let glow = false;
        if (d > rad) col = '#2a3448';
        else if (d > rad - 1) col = '#4a5a72';
        else if (d > rad - 2.6) {
          col = H(dx, dy, 1219) > 0.5 ? '#c8f0ff' : '#7ad0ff';
          glow = true;
        } else col = '#060a12';
        a.fillStyle = col;
        a.fillRect(x + dx, yy + dy, 1, 1);
        if (glow) {
          e.fillStyle = col;
          e.fillRect(x + dx, yy + dy, 1, 1);
        }
      }
    }
    lights.push({ x, y: y0 + yy, r: 14 + rad, color: '#8ad8ff', glow: 0.24 });
    twinkles.push({ x: x - rad + 2, y: y0 + yy - 1, color: '#ffffff' }, { x: x + rad - 2, y: y0 + yy + 1, color: '#ffffff' });
  }

  /** Bedrock's floating sights: rune monoliths, crystal rings, drifting shards. */
  private drift(a: CanvasRenderingContext2D, e: CanvasRenderingContext2D, lights: Light[], twinkles: Twinkle[], idx: number, y0: number): void {
    const W = this.W;
    const { cx, half } = this.geom;
    const r = (k: number) => H(idx, k, 1313);
    const band = bandColors(bedrockBand((y0 + CHUNK_H / 2) / PX_PER_M));
    const both = (col: string, x: number, y: number, w = 1, h = 1) => {
      a.fillStyle = col;
      a.fillRect(x, y, w, h);
      e.fillStyle = col;
      e.fillRect(x, y, w, h);
    };
    const inVoid = (x: number, yy: number) => {
      const y = y0 + yy;
      if (y < BEDROCK_Y) return false;
      const dxs = x - cx;
      if (Math.abs(dxs) < half + 6) return false;
      return voidAt(x, y, dxs < 0 ? -half - 1 - dxs : dxs - half);
    };
    const spot = (k: number, margin: number): [number, number] | null => {
      for (let t = 0; t < 6; t++) {
        const x = Math.floor(r(k + t * 2) * (W - margin * 2)) + margin;
        const yy = Math.floor(r(k + t * 2 + 1) * (CHUNK_H - margin * 2)) + margin;
        if (inVoid(x, yy) && inVoid(x - margin + 2, yy) && inVoid(x + margin - 2, yy) && inVoid(x, yy - margin + 2) && inVoid(x, yy + margin - 2)) return [x, yy];
      }
      return null;
    };

    // drifting shards with glowing edges
    for (let k = 0; k < 4; k++) {
      const p = spot(10 + k * 20, 4);
      if (!p) continue;
      const [x, yy] = p;
      const s = 1 + Math.floor(r(11 + k) * 3);
      for (let j = -s; j <= s; j++) {
        const wdt = s - Math.abs(j) + 1;
        for (let i = -wdt; i <= wdt; i++) {
          a.fillStyle = Math.abs(i) === wdt || j === -s ? band.rim : '#16121f';
          a.fillRect(x + i, yy + j, 1, 1);
          if (Math.abs(i) === wdt || j === -s) {
            e.fillStyle = band.rim;
            e.fillRect(x + i, yy + j, 1, 1);
          }
        }
      }
    }

    const roll = r(1);
    if (roll < 0.34) {
      // a rune monolith hanging in space
      const p = spot(200, 12);
      if (!p) return;
      const [x, yy] = p;
      const h = 16 + Math.floor(r(2) * 8);
      for (let j = 0; j < h; j++) {
        const wdt = j < 2 ? 1 : 2;
        for (let i = -wdt; i <= wdt; i++) {
          a.fillStyle = i === -wdt ? '#3a2e5a' : i === wdt ? '#08060e' : '#1a1428';
          a.fillRect(x + i, yy - h / 2 + j, 1, 1);
        }
      }
      for (let g = 0; g < Math.floor(h / 5); g++) {
        const rune = RUNES[Math.floor(r(30 + g) * RUNES.length)];
        rune.forEach((row, ry) => [...row].forEach((ch, rx) => ch === '#' && both(band.rim, x - 1 + rx, Math.round(yy - h / 2 + 3 + g * 5 + ry))));
      }
      lights.push({ x, y: y0 + yy, r: 22, color: band.rim, glow: 0.26 });
      twinkles.push({ x, y: Math.round(y0 + yy - h / 2), color: band.core });
    } else if (roll < 0.68) {
      // a ring of crystals orbiting a tiny star
      const p = spot(300, 16);
      if (!p) return;
      const [x, yy] = p;
      const rx = 9 + Math.floor(r(3) * 6);
      const ry = 3 + Math.floor(r(4) * 2);
      for (let k = 0; k < 28; k++) {
        const ang = (k / 28) * Math.PI * 2;
        const px = Math.round(x + Math.cos(ang) * rx);
        const py = Math.round(yy + Math.sin(ang) * ry);
        if (k % 3 === 0) both(k % 2 ? band.vein : band.rim, px, py);
        else if (k % 3 === 1) both(band.core, px, py);
        if (k % 7 === 0) twinkles.push({ x: px, y: y0 + py, color: band.core });
      }
      both(band.core, x - 1, yy - 1, 3, 3);
      both('#ffffff', x, yy);
      lights.push({ x, y: y0 + yy, r: 24, color: band.vein, glow: 0.3 });
    }
  }

  /** Runs a build job until it finishes or the deadline (performance.now) passes. */
  private run(gen: Generator<void, Chunk, void>, deadline: number): Chunk | null {
    SEED_OFFSET = this.seed * 7919;
    WOOD = WOODS[this.wood];
    for (;;) {
      const r = gen.next();
      if (r.done) return r.value;
      if (performance.now() > deadline) return null;
    }
  }

  /** Build a chunk a little at a time, within a frame budget. True once ready. */
  prepare(idx: number, deadline: number): boolean {
    if (this.chunks.has(idx)) return true;
    if (!this.job || this.job.idx !== idx) this.job = { idx, gen: this.buildJob(idx) };
    const c = this.run(this.job.gen, deadline);
    if (!c) return false;
    this.job = null;
    this.store(idx, c);
    return true;
  }

  chunk(idx: number): Chunk {
    const have = this.chunks.get(idx);
    if (have) return have;
    const gen = this.job?.idx === idx ? this.job.gen : this.buildJob(idx);
    if (this.job?.idx === idx) this.job = null;
    const c = this.run(gen, Infinity)!;
    this.store(idx, c);
    return c;
  }

  private store(idx: number, c: Chunk): void {
    {
      this.chunks.set(idx, c);
      if (this.chunks.size > 40) {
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
