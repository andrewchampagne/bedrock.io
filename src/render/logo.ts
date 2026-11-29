// The BEDROCK logo: chunky carved-stone letters with mossy tops and a deep
// extrusion. All seven are real letters of the same width, so the word sits
// dead centre; a sliver of the Bedrock Heart crystal is set into the O's
// hollow like a gem a miner left in the rock.

import { hash2 } from '../logic/rng';
import { makeCanvas } from './pixel';

const LETTERS: Record<string, string[]> = {
  B: ['#####.', '##..##', '##..##', '#####.', '##..##', '##..##', '##..##', '#####.'],
  E: ['######', '##....', '##....', '#####.', '##....', '##....', '##....', '######'],
  D: ['#####.', '##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '#####.'],
  R: ['#####.', '##..##', '##..##', '#####.', '####..', '##.##.', '##..##', '##..##'],
  C: ['.#####', '##....', '##....', '##....', '##....', '##....', '##....', '.#####'],
  K: ['##..##', '##.##.', '####..', '###...', '####..', '##.##.', '##..##', '##..##'],
  O: ['.####.', '##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '.####.'],
};

/** The crystal inlaid in the O (Bedrock Heart colours), 4×10. */
const CRYSTAL = ['.ww.', 'wllm', 'wlmm', 'llmd', 'lmmd', 'lmmd', 'lmdd', 'lmdd', 'mmdd', '.md.'];
const HEART = { w: '#ffffff', l: '#ff7ad8', m: '#7a3ad0', d: '#3a1a6a' };

const BLOCK = 3;
const GAP = 3;
const EXTRUDE = 4;
const STONE = { hl: '#efe4cf', lt: '#cdbfa8', md: '#ab9c86', dk: '#857664', ck: '#5d5144' };

export interface LogoArt {
  el: HTMLElement;
  width: number;
  height: number;
  gemX: number;
  gemY: number;
}

export function createLogo(): LogoArt {
  const word = ['B', 'E', 'D', 'R', 'O', 'C', 'K'];
  const letterW = 6 * BLOCK;
  const letterH = 8 * BLOCK;
  const pad = 4;
  const width = pad * 2 + word.length * letterW + GAP * (word.length - 1);
  const top = pad + 4;
  const height = top + letterH + EXTRUDE + pad + 4;
  const [c, ctx] = makeCanvas(width, height);

  // collect solid blocks
  const blocks: { x: number; y: number; li: number; r: number; c: number; rows: string[] }[] = [];
  let x = pad;
  let oX = 0;
  word.forEach((ch, li) => {
    if (ch === 'O') oX = x;
    const rows = LETTERS[ch];
    rows.forEach((row, r) => {
      for (let cc = 0; cc < row.length; cc++) if (row[cc] === '#') blocks.push({ x: x + cc * BLOCK, y: top + r * BLOCK, li, r, c: cc, rows });
    });
    x += letterW + GAP;
  });

  const fill = (px: number, py: number, w: number, h: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(px, py, w, h);
  };
  // outline + extrusion
  for (const b of blocks) fill(b.x - 1, b.y - 1, BLOCK + 2, BLOCK + 2 + EXTRUDE, '#0d0a09');
  for (const b of blocks) {
    for (let e = EXTRUDE; e >= 1; e--) fill(b.x, b.y + e, BLOCK, BLOCK, e > 2 ? '#2a221c' : '#433830');
  }
  // faces
  for (const b of blocks) {
    const solid = (rr: number, cc: number) => b.rows[rr]?.[cc] === '#';
    const topEdge = !solid(b.r - 1, b.c);
    const leftEdge = !solid(b.r, b.c - 1);
    const bottomEdge = !solid(b.r + 1, b.c);
    const rightEdge = !solid(b.r, b.c + 1);
    for (let j = 0; j < BLOCK; j++) {
      for (let i = 0; i < BLOCK; i++) {
        const gx = b.x + i;
        const gy = b.y + j;
        const n = hash2(gx, gy, 3);
        let col = n > 0.75 ? STONE.lt : n < 0.18 ? STONE.dk : STONE.md;
        if ((topEdge && j === 0) || (leftEdge && i === 0)) col = n > 0.5 ? STONE.hl : STONE.lt;
        if ((bottomEdge && j === BLOCK - 1) || (rightEdge && i === BLOCK - 1)) col = STONE.dk;
        if (hash2(Math.floor(gx / 2), Math.floor(gy / 3), 9) > 0.93) col = STONE.ck;
        fill(gx, gy, 1, 1, col);
      }
    }
    // moss on exposed tops
    if (topEdge && hash2(b.x, b.y, 21) > 0.45) {
      fill(b.x, b.y - 1, BLOCK, 1, '#3f5e2c');
      fill(b.x + Math.floor(hash2(b.x, 1, 22) * BLOCK), b.y, 1, 1, '#2d4422');
      if (hash2(b.x, b.y, 23) > 0.6) fill(b.x + 1, b.y - 2, 1, 1, '#5d8a3a');
    }
  }
  // the crystal set into the O: a dark recess, iron prongs, the gem
  const hx = oX + 2 * BLOCK;
  const hy = top + BLOCK;
  const hw = 2 * BLOCK;
  const hh = 6 * BLOCK;
  fill(hx, hy, hw, hh, '#0d0a09');
  fill(hx, hy, hw, 1, '#050304');
  fill(hx, hy, 1, hh, '#1a1412');
  const gx = hx + 1;
  const gy = hy + Math.round((hh - CRYSTAL.length) / 2);
  CRYSTAL.forEach((row, r) => {
    for (let k = 0; k < row.length; k++) {
      const col = HEART[row[k] as keyof typeof HEART];
      if (col) fill(gx + k, gy + r, 1, 1, col);
    }
  });
  fill(gx + 1, gy - 1, 2, 1, '#8b93a1');
  fill(gx + 1, gy + CRYSTAL.length, 2, 1, '#555b67');
  const gemX = gx + 1;
  const gemY = gy + 1;

  c.className = 'logo-canvas';
  const el = document.createElement('div');
  el.className = 'logo-art';
  el.style.setProperty('--lw', String(width));
  el.style.setProperty('--lh', String(height));
  el.style.setProperty('--gx', String(gemX));
  el.style.setProperty('--gy', String(gemY));
  el.appendChild(c);
  const spark = document.createElement('span');
  spark.className = 'logo-spark';
  el.appendChild(spark);
  return { el, width, height, gemX, gemY };
}
