// Small canvas pieces for the UI: the gem cracking out of a rock chunk on a
// reveal, the cave-in rubble icon, theme badges, and the Tunnels route map.
// All drawn at native pixel size and scaled up with image-rendering: pixelated.

import { zoneIndexAt } from '../config';
import type { GemDef } from '../data/gems';
import { categoryById } from '../data/boards/categories';
import { hash2 } from '../logic/rng';
import type { Side } from '../logic/tunnels';
import { prefersReducedMotion } from '../ui/dom';
import { gemSprite } from './gemArt';
import { makeCanvas, rgbStr } from './pixel';
import { zoneStyle } from './world';

function sized(c: HTMLCanvasElement, w: number, h: number, scale: number, cls: string): HTMLCanvasElement {
  c.className = cls;
  c.style.width = `${w * scale}px`;
  c.style.height = `${h * scale}px`;
  return c;
}

// ------------------------------------------------------------ rock reveal
const RW = 28;
const RH = 24;

/** Rock chunk mask: which pixels of the 28×24 frame are rock. */
function rockMask(seed: number): boolean[] {
  const m: boolean[] = [];
  for (let y = 0; y < RH; y++) {
    for (let x = 0; x < RW; x++) {
      const dx = (x - 14) / 12.5;
      const dy = (y - 13) / 10;
      const wob = (hash2(Math.floor(x / 3), Math.floor(y / 3), seed) - 0.5) * 0.35;
      m.push(dx * dx + dy * dy < 1 + wob);
    }
  }
  return m;
}

/** The gem cracking out of a chunk of the current stratum's rock. */
export function rockReveal(gem: GemDef, depth: number, scale: number): HTMLElement {
  const [c, ctx] = makeCanvas(RW, RH);
  sized(c, RW, RH, scale, 'rock-reveal');
  const pal = zoneStyle(zoneIndexAt(depth)).pal.map((p) => rgbStr(p));
  const seed = Math.floor(depth) + gem.tier * 31;
  const mask = rockMask(seed);
  const sprite = gemSprite(gem);
  const crack: [number, number][] = [];
  let cx = 14;
  for (let y = 2; y < RH - 2; y++) {
    cx += Math.round((hash2(y, 1, seed) - 0.5) * 2.4);
    cx = Math.max(10, Math.min(18, cx));
    crack.push([cx, y]);
  }
  const crackAt = (y: number) => crack.find((p) => p[1] === y)?.[0] ?? 14;

  const drawRock = (split: number, crackLen: number, drop: number, shake: number) => {
    for (let y = 0; y < RH; y++) {
      const cut = crackAt(y);
      for (let x = 0; x < RW; x++) {
        if (!mask[y * RW + x]) continue;
        const left = x < cut;
        const ox = left ? -split : split;
        const oy = Math.round(drop * (left ? 1 : 1.2));
        const n = hash2(x, y, seed + 5);
        const edge = !mask[(y - 1) * RW + x] || !mask[y * RW + x - 1];
        const shadow = !mask[(y + 1) * RW + x] || !mask[y * RW + x + 1];
        let col = n > 0.8 ? pal[2] : n < 0.25 ? pal[0] : pal[1];
        if (edge) col = pal[2];
        if (shadow) col = pal[0];
        ctx.fillStyle = col;
        ctx.fillRect(x + ox + shake, y + oy, 1, 1);
      }
    }
    ctx.fillStyle = '#050304';
    for (let i = 0; i < Math.min(crack.length, crackLen); i++) {
      const [x, y] = crack[i];
      if (split === 0) ctx.fillRect(x + shake, y, 1, 1);
    }
  };

  const frame = (p: number) => {
    ctx.clearRect(0, 0, RW, RH);
    if (p < 0.22) {
      drawRock(0, 0, 0, Math.floor(p * 40) % 2 ? 1 : -1);
    } else if (p < 0.45) {
      drawRock(0, Math.round(((p - 0.22) / 0.23) * crack.length), 0, 0);
    } else if (p < 0.8) {
      const q = (p - 0.45) / 0.35;
      ctx.drawImage(sprite, 6, 4);
      drawRock(Math.round(q * 7), crack.length, Math.round(q * q * 10), 0);
    } else {
      const q = Math.min(1, (p - 0.8) / 0.2);
      ctx.drawImage(sprite, 6, 4 - Math.round(Math.sin(q * Math.PI) * 2));
      if (q < 1) drawRock(8, crack.length, 10 + Math.round(q * 14), 0);
    }
  };

  const wrap = document.createElement('span');
  wrap.className = `gem reveal-wrap${gem.fx ? ` fx-${gem.fx}` : ''}`;
  wrap.style.setProperty('--gs', String(scale));
  wrap.appendChild(c);
  if (prefersReducedMotion()) {
    frame(1);
    return wrap;
  }
  frame(0);
  const dur = 760;
  const t0 = performance.now();
  const step = (now: number) => {
    const p = Math.min(1, (now - t0) / dur);
    frame(p);
    if (p < 1 && c.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  window.setTimeout(() => frame(1), dur + 600); // finish even if the tab is hidden
  return wrap;
}

// ------------------------------------------------------------ rubble icon
const RUBBLE = [
  '................',
  '................',
  '................',
  '................',
  '.......oo.......',
  '......olmo......',
  '...oo.ommo......',
  '..olmooddooo....',
  '..ommdolmmlmo...',
  '.oolddommmmddo..',
  'olmmoolmmddoomo.',
  'ommddolmddoolmdo',
  'oddddoddddoddddo',
  '.oooooooooooooo.',
  '................',
  '................',
];

export function rubbleIcon(scale: number): HTMLElement {
  const [c, ctx] = makeCanvas(16, 16);
  const col: Record<string, string> = { o: '#120c0b', l: '#a89a8a', m: '#7a6e64', d: '#4a423c' };
  RUBBLE.forEach((row, y) => {
    for (let x = 0; x < 16; x++) {
      const k = col[row[x]];
      if (!k) continue;
      ctx.fillStyle = k;
      ctx.fillRect(x, y, 1, 1);
    }
  });
  const wrap = document.createElement('span');
  wrap.className = 'gem rubble';
  wrap.style.setProperty('--gs', String(scale));
  wrap.appendChild(sized(c, 16, 16, scale, 'gem-canvas'));
  return wrap;
}

// ------------------------------------------------------------ theme badge
export function themeBadge(theme: string, scale: number): HTMLCanvasElement {
  const t = categoryById(theme);
  const [c, ctx] = makeCanvas(12, 12);
  ctx.fillStyle = '#120b07';
  ctx.fillRect(0, 0, 12, 12);
  ctx.fillStyle = t.color;
  ctx.fillRect(1, 1, 10, 10);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(1, 1, 10, 1);
  ctx.fillStyle = '#1a1210';
  t.icon.forEach((row, y) => {
    for (let x = 0; x < 8; x++) if (row[x] === '#') ctx.fillRect(2 + x, 2 + y, 1, 1);
  });
  return sized(c, 12, 12, scale, 'theme-badge');
}

// ------------------------------------------------------------ route map
/** A little mine map: each shaft a badge, tunnels between them. */
export function routeMap(shafts: readonly string[], path: readonly Side[], scale: number): HTMLCanvasElement {
  const step = 16;
  const xs: number[] = [0];
  path.forEach((s, i) => xs.push(xs[i] + (s === 'L' ? -step : step)));
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const W = maxX - minX + 20;
  const H = shafts.length * 16 + 6;
  const [c, ctx] = makeCanvas(W, H);
  const px = (i: number) => xs[i] - minX + 10;
  // shafts and tunnels
  shafts.forEach((_, i) => {
    const x = px(i);
    const y = 3 + i * 16;
    ctx.fillStyle = '#3a2414';
    ctx.fillRect(x - 1, y, 3, 16);
    ctx.fillStyle = '#0a0708';
    ctx.fillRect(x, y, 1, 16);
    if (i < shafts.length - 1) {
      const nx = px(i + 1);
      ctx.fillStyle = '#8a93a3';
      ctx.fillRect(Math.min(x, nx), y + 15, Math.abs(nx - x) + 1, 1);
      ctx.fillStyle = '#3a2414';
      ctx.fillRect(Math.min(x, nx), y + 16, Math.abs(nx - x) + 1, 1);
    }
  });
  shafts.forEach((theme, i) => {
    const b = themeBadge(theme, 1);
    ctx.drawImage(b, px(i) - 6, 3 + i * 16);
  });
  return sized(c, W, H, scale, 'route-map');
}
