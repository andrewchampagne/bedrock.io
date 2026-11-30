// The miner and the cage elevator, drawn from primitives with a unified dark
// outline so they read as hand-pixelled sprites at any pose.

import { CARGOS, HATS, PAINTS, PICKS, TRIMS, WHEELS, type CargoDef, type HatDef, type PaintDef, type PickDef, type TrimDef, type WheelDef } from '../data/cosmetics';
import { drawMatrix, line } from './pixel';

/** What the miner wears (chosen in the Outfitter). */
export interface MinerLook {
  hat: HatDef;
  pick: PickDef;
}

/** How the minecart is dressed (chosen in the Outfitter). */
export interface CartLook {
  paint: PaintDef;
  trim: TrimDef;
  wheels: WheelDef;
  cargo: CargoDef;
}

export const DEFAULT_MINER_LOOK: MinerLook = { hat: HATS[0], pick: PICKS[0] };
export const DEFAULT_CART_LOOK: CartLook = { paint: PAINTS[0], trim: TRIMS[0], wheels: WHEELS[0], cargo: CARGOS[0] };

export type Pose = 'idle' | 'raise' | 'swing' | 'cheer' | 'brace' | 'wipe' | 'ride';

const OUTLINE = '#120b0a';

interface PoseDef {
  hand: [number, number];
  back: [number, number];
  angle: number; // pickaxe direction, radians (0 = right, -π/2 = up)
}

const POSES: Record<Pose, PoseDef> = {
  idle: { hand: [2, -8], back: [-2, -6], angle: -2.05 },
  raise: { hand: [0, -15], back: [-1, -13], angle: -2.75 },
  swing: { hand: [6, -8], back: [4, -8], angle: 0.3 },
  cheer: { hand: [2, -19], back: [-3, -18], angle: -1.57 },
  brace: { hand: [2, -17], back: [-3, -17], angle: 3.05 },
  wipe: { hand: [2, -8], back: [1, -14], angle: -2.05 },
  ride: { hand: [3, -7], back: [-1, -7], angle: -1.2 },
};

type Rect = [number, number, number, number, string];

/** Feet-centre at (fx, fy). bob = 0 or -1 for breathing. */
export function drawMiner(ctx: CanvasRenderingContext2D, fx: number, fy: number, pose: Pose, bob: number, lampBright: boolean, facing: 1 | -1 = 1, look: MinerLook = DEFAULT_MINER_LOOK): { lampX: number; lampY: number; tipX: number; tipY: number } {
  if (facing === -1) {
    ctx.save();
    ctx.translate(fx * 2 + 1, 0);
    ctx.scale(-1, 1);
    const r = drawMiner(ctx, fx, fy, pose, bob, lampBright, 1, look);
    ctx.restore();
    return { lampX: fx * 2 - r.lampX, lampY: r.lampY, tipX: fx * 2 + 1 - r.tipX, tipY: r.tipY };
  }
  const b = bob;
  const P = POSES[pose];
  const rects: Rect[] = [
    [-4, -2, 3, 2, '#3a2418'],
    [0, -2, 4, 2, '#3a2418'],
    [-3, -5, 6, 3, '#34509a'],
    [1, -5, 2, 3, '#263c78'],
    [-3, -6, 6, 1, '#5a3416'],
    [-3, -10 + b, 6, 4, '#b83a2a'],
    [-2, -9 + b, 3, 3, '#34509a'],
    [-2, -14 + b, 5, 4, '#e9b48a'],
    [-2, -14 + b, 1, 4, '#c48a64'],
    ...look.hat.rects.map(([x, y, w, hh, c]): Rect => [x, y + b, w, hh, c]),
  ];
  const sx = fx;
  const sy = fy;
  const shoulder: [number, number] = [sx + 1, sy - 9 + b];
  const backShoulder: [number, number] = [sx - 1, sy - 9 + b];
  const hand: [number, number] = [sx + P.hand[0], sy + P.hand[1] + (pose === 'idle' ? b : 0)];
  const backHand: [number, number] = [sx + P.back[0], sy + P.back[1] + (pose === 'idle' ? b : 0)];
  const dir: [number, number] = [Math.cos(P.angle), Math.sin(P.angle)];
  const perp: [number, number] = [-dir[1], dir[0]];
  const hStart: [number, number] = [hand[0] - dir[0] * 3, hand[1] - dir[1] * 3];
  const hEnd: [number, number] = [hand[0] + dir[0] * 8, hand[1] + dir[1] * 8];
  const headPts: [number, number][] = [];
  for (let k = -3; k <= 3; k++) headPts.push([hEnd[0] + perp[0] * k - dir[0] * Math.abs(k) * 0.35, hEnd[1] + perp[1] * k - dir[1] * Math.abs(k) * 0.35]);

  // outline pass
  line(ctx, backShoulder[0], backShoulder[1], backHand[0], backHand[1], OUTLINE, 4);
  line(ctx, hStart[0], hStart[1], hEnd[0], hEnd[1], OUTLINE, 3);
  for (let i = 0; i < headPts.length - 1; i++) line(ctx, headPts[i][0], headPts[i][1], headPts[i + 1][0], headPts[i + 1][1], OUTLINE, 3);
  ctx.fillStyle = OUTLINE;
  for (const [x, y, w, h] of rects) ctx.fillRect(sx + x - 1, sy + y - 1, w + 2, h + 2);
  line(ctx, shoulder[0], shoulder[1], hand[0], hand[1], OUTLINE, 4);

  // back arm (behind the body)
  line(ctx, backShoulder[0], backShoulder[1], backHand[0], backHand[1], '#8a2a1e', 2);
  // body
  for (const [x, y, w, h, c] of rects) {
    ctx.fillStyle = c;
    ctx.fillRect(sx + x, sy + y, w, h);
  }
  // face details
  ctx.fillStyle = '#1a1210';
  ctx.fillRect(sx + 1, sy - 13 + b, 1, 1);
  ctx.fillStyle = '#6a4428';
  ctx.fillRect(sx + 1, sy - 11 + b, 2, 1);
  for (const [x, y, c] of look.hat.dots ?? []) {
    ctx.fillStyle = c;
    ctx.fillRect(sx + x, sy + y + b, 1, 1);
  }
  // helmet lamp
  const lampX = sx + 3;
  const lampY = sy - 16 + b;
  ctx.fillStyle = lampBright ? '#fffbe0' : '#ffd27a';
  ctx.fillRect(lampX, lampY - 1, 1, 2);
  // pickaxe
  const pk = look.pick;
  line(ctx, hStart[0], hStart[1], hEnd[0], hEnd[1], pk.handle, 1);
  for (let i = 0; i < headPts.length - 1; i++) line(ctx, headPts[i][0], headPts[i][1], headPts[i + 1][0], headPts[i + 1][1], i === 0 || i === headPts.length - 2 ? pk.edge : pk.head, 1);
  // front arm + hand
  line(ctx, shoulder[0], shoulder[1], hand[0], hand[1], '#b83a2a', 2);
  ctx.fillStyle = '#e9b48a';
  ctx.fillRect(Math.round(hand[0]), Math.round(hand[1]), 2, 2);
  const tip = headPts[headPts.length - 1];
  return { lampX, lampY, tipX: tip[0], tipY: tip[1] };
}

/** Back half of the cage (drawn before the miner). */
export function drawCageBack(ctx: CanvasRenderingContext2D, fx: number, fy: number): void {
  ctx.fillStyle = '#1b1d23';
  for (const dx of [-9, -4, 1, 6]) ctx.fillRect(fx + dx, fy - 26, 1, 26);
  ctx.fillStyle = '#23262d';
  ctx.fillRect(fx - 12, fy - 14, 24, 1);
}

/** Front frame of the cage + its little hanging lantern. Returns lantern pos. */
export function drawCageFront(ctx: CanvasRenderingContext2D, fx: number, fy: number, time: number): { lx: number; ly: number } {
  const o = '#0b0c10';
  ctx.fillStyle = o;
  ctx.fillRect(fx - 14, fy - 29, 28, 3);
  ctx.fillRect(fx - 14, fy - 29, 3, 33);
  ctx.fillRect(fx + 11, fy - 29, 3, 33);
  ctx.fillRect(fx - 14, fy - 1, 28, 5);
  ctx.fillRect(fx - 2, fy - 33, 4, 5);
  // iron
  ctx.fillStyle = '#4a505c';
  ctx.fillRect(fx - 13, fy - 28, 26, 1);
  ctx.fillRect(fx - 13, fy - 28, 1, 31);
  ctx.fillRect(fx + 12, fy - 28, 1, 31);
  ctx.fillRect(fx - 13, fy, 26, 3);
  ctx.fillStyle = '#8a93a3';
  ctx.fillRect(fx - 13, fy, 26, 1);
  ctx.fillRect(fx - 13, fy - 28, 1, 1);
  ctx.fillStyle = '#2e323b';
  ctx.fillRect(fx - 13, fy + 2, 26, 1);
  for (let x = fx - 11; x < fx + 12; x += 4) {
    ctx.fillStyle = '#6d7584';
    ctx.fillRect(x, fy + 1, 1, 1);
  }
  // hook
  ctx.fillStyle = '#6d7584';
  ctx.fillRect(fx - 1, fy - 32, 2, 4);
  // lantern on the right post
  const sway = Math.round(Math.sin(time * 2.1) * 0.6);
  const lx = fx + 14 + sway;
  const ly = fy - 24;
  ctx.fillStyle = o;
  ctx.fillRect(lx - 1, ly - 1, 4, 6);
  ctx.fillStyle = Math.sin(time * 11) > 0.85 ? '#fff6c8' : '#ffcf6a';
  ctx.fillRect(lx, ly + 1, 2, 3);
  ctx.fillStyle = '#3a3f48';
  ctx.fillRect(lx, ly, 2, 1);
  return { lx: lx + 1, ly: ly + 2 };
}

/** Twisted steel cable: alternating pixels that scroll with depth. */
export function drawCable(ctx: CanvasRenderingContext2D, x: number, y0: number, y1: number, phase: number): void {
  if (y1 <= y0) return;
  ctx.fillStyle = '#5d636f';
  ctx.fillRect(x, y0, 1, y1 - y0);
  ctx.fillStyle = '#a8b0bc';
  const off = Math.floor(phase) % 3;
  for (let y = y0 + ((3 - off) % 3); y < y1; y += 3) ctx.fillRect(x, y, 1, 1);
}

/** A wall torch with a 3-frame flame. */
export function drawTorch(ctx: CanvasRenderingContext2D, x: number, y: number, side: -1 | 1, time: number, seed: number): void {
  const f = Math.floor(time * 9 + seed * 7) % 3;
  ctx.fillStyle = '#0b0c10';
  ctx.fillRect(x - 1, y - 1, 3, 7);
  ctx.fillStyle = '#5a3a22';
  ctx.fillRect(x, y, 1, 5);
  ctx.fillStyle = '#3a3f48';
  ctx.fillRect(x - side, y + 3, 2, 1);
  const flames = [
    [[0, -1, '#ffb547'], [0, -2, '#ff6a1f'], [0, 0, '#fff3b0'], [-1, -1, '#ff6a1f']],
    [[0, -1, '#ffb547'], [0, -3, '#ff6a1f'], [0, -2, '#ffb547'], [0, 0, '#fff3b0'], [1, -1, '#ff6a1f']],
    [[0, -1, '#ffb547'], [0, -2, '#ffb547'], [1, -2, '#ff6a1f'], [0, 0, '#fff3b0']],
  ] as const;
  for (const [dx, dy, c] of flames[f]) {
    ctx.fillStyle = c;
    ctx.fillRect(x + dx, y + dy, 1, 1);
  }
}

/** A minecart on rails, side view, about 20×10 px. (x, y) = bottom centre.
 *  withCargo = false leaves the load off (draw it with drawCartCargo behind a
 *  rider instead). */
export function drawMinecart(ctx: CanvasRenderingContext2D, x: number, y: number, time: number, moving: boolean, look: CartLook = DEFAULT_CART_LOOK, withCargo = true): void {
  const o = '#0b0c10';
  const bx = x - 10;
  const by = y - 11;
  const { paint, trim, wheels } = look;
  ctx.fillStyle = o;
  ctx.fillRect(bx - 1, by - 1, 22, 10);
  if (withCargo) drawCartCargo(ctx, x, y, look);
  ctx.fillStyle = paint.base;
  ctx.fillRect(bx, by, 20, 8);
  ctx.fillStyle = trim.rim;
  ctx.fillRect(bx, by, 20, 1);
  ctx.fillStyle = paint.shadow;
  ctx.fillRect(bx + 1, by + 6, 18, 2);
  ctx.fillRect(bx + 6, by + 1, 1, 5);
  ctx.fillRect(bx + 13, by + 1, 1, 5);
  ctx.fillStyle = trim.rivet;
  ctx.fillRect(bx + 2, by + 2, 1, 1);
  ctx.fillRect(bx + 17, by + 2, 1, 1);
  // wheels: a spoke pixel that turns while rolling
  const turn = moving ? Math.floor(time * 16) % 4 : 0;
  for (const wx of [bx + 4, bx + 15]) {
    ctx.fillStyle = o;
    ctx.fillRect(wx - 2, y - 4, 5, 5);
    ctx.fillStyle = wheels.hub;
    ctx.fillRect(wx - 1, y - 3, 3, 3);
    if (wheels.spoke) {
      ctx.fillStyle = wheels.spoke;
      const sp = [[0, -1], [1, 0], [0, 1], [-1, 0]][turn];
      ctx.fillRect(wx + sp[0], y - 2 + sp[1], 1, 1);
    } else {
      ctx.fillStyle = wheels.cap ?? '#8a93a3';
      ctx.fillRect(wx, y - 2, 1, 1);
    }
  }
}

/** The cart's load: a little heap resting on the rim. Same frame as drawMinecart. */
export function drawCartCargo(ctx: CanvasRenderingContext2D, x: number, y: number, look: CartLook = DEFAULT_CART_LOOK): void {
  const rows = look.cargo.rows;
  if (!rows) return;
  drawMatrix(ctx, rows, look.cargo.pal, x - 8, y - 11 - rows.length);
}

/** A hanging plank sign with a theme icon. (x, y) = top centre of the chain. */
export function drawThemeSign(ctx: CanvasRenderingContext2D, x: number, y: number, icon: readonly string[], color: string, sway: number): void {
  const sx = Math.round(x + sway);
  ctx.fillStyle = '#2a2a2a';
  ctx.fillRect(sx - 5, y, 1, 3);
  ctx.fillRect(sx + 5, y, 1, 3);
  ctx.fillStyle = '#120b07';
  ctx.fillRect(sx - 7, y + 3, 15, 12);
  ctx.fillStyle = '#7a5232';
  ctx.fillRect(sx - 6, y + 4, 13, 10);
  ctx.fillStyle = '#9a6a40';
  ctx.fillRect(sx - 6, y + 4, 13, 1);
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (icon[r][c] !== '#') continue;
      ctx.fillStyle = color;
      ctx.fillRect(sx - 4 + c, y + 5 + r, 1, 1);
    }
  }
}
