// UI textures generated at startup and exposed as CSS custom properties:
// a wood-and-iron 9-slice frame for panels, a slate tile for panel
// interiors, and a small iron tile for HUD plates. Keeping these as tiny
// pixel images (scaled with image-rendering: pixelated) keeps the UI chrome
// in the same pixel grid as the game world.

import { hash2 } from '../logic/rng';
import { PALETTE } from '../render/palette';
import { makeCanvas } from '../render/pixel';

/** A 48px wood frame: edges are long enough (34px) that the repeat is hard to
 *  spot, with a knot and uneven nails on each side and iron corner brackets. */
function frameWood(): string {
  const S = 48;
  const B = 7;
  const [c, ctx] = makeCanvas(S, S);
  const px = (x: number, y: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, 1, 1);
  };
  const woodH = ['#4a2c16', '#6b4022', '#7a4b28', '#8a5a30'];
  // grain: each plank row has its own streak pattern
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const inBand = x < B || y < B || x >= S - B || y >= S - B;
      if (!inBand) continue;
      const d = Math.min(x, y, S - 1 - x, S - 1 - y);
      if (d === 0) {
        px(x, y, '#0b0706');
        continue;
      }
      if (d === B - 1) {
        px(x, y, '#120a06');
        continue;
      }
      const horizontal = (y < B || y >= S - B) && x >= d && x < S - d;
      const along = horizontal ? x : y;
      const across = horizontal ? y : x;
      const streak = Math.floor((along + hash2(across, 0, 16) * 9) / (2 + hash2(across, 1, 16) * 4));
      const g = hash2(streak, across, 17);
      let col = woodH[1 + Math.floor(g * 3)];
      if (hash2(along, across, 18) > 0.9) col = woodH[0];
      if (d === 1) col = hash2(along, 2, 19) > 0.85 ? '#8a5a30' : '#a8703f';
      if (d === B - 2) col = '#3a2212';
      px(x, y, col);
    }
  }
  // a knot on each edge, off-centre and different on every side
  const knot = (kx: number, ky: number) => {
    px(kx, ky, '#2a170c');
    px(kx + 1, ky, '#3a2212');
    px(kx - 1, ky, '#4a2c16');
    px(kx, ky - 1, '#4a2c16');
    px(kx, ky + 1, '#5a3a22');
  };
  knot(19, 3);
  knot(31, S - 4);
  knot(3, 28);
  knot(S - 4, 15);
  // nails at uneven spacing
  const nail = (nx: number, ny: number) => {
    px(nx, ny, '#c8cdd6');
    px(nx + 1, ny + 1, '#1c1f25');
  };
  [[13, 3], [27, 2], [38, 3], [S - 15, S - 4], [21, S - 3], [3, 16], [2, 35], [S - 4, 24], [S - 3, 36]].forEach(([x, y]) => nail(x, y));
  // iron corner brackets with rivets
  const corner = (ox: number, oy: number, fx: number, fy: number) => {
    for (let j = 0; j < B; j++) {
      for (let i = 0; i < B; i++) {
        const lx = fx > 0 ? i : B - 1 - i;
        const ly = fy > 0 ? j : B - 1 - j;
        if (!(lx < 5 && ly < 5)) continue;
        let col = '#3a3f48';
        if (lx === 0 || ly === 0) col = '#0b0c10';
        else if (lx === 1 || ly === 1) col = '#7a8292';
        else if (lx === 4 || ly === 4) col = '#1c1f25';
        px(ox + i, oy + j, col);
      }
    }
    px(ox + (fx > 0 ? 2 : B - 3), oy + (fy > 0 ? 2 : B - 3), '#d6dbe3');
  };
  corner(0, 0, 1, 1);
  corner(S - B, 0, -1, 1);
  corner(0, S - B, 1, -1);
  corner(S - B, S - B, -1, -1);
  return c.toDataURL();
}

function slateTile(): string {
  const [c, ctx] = makeCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const n = hash2(x, y, 33);
      ctx.fillStyle = n > 0.93 ? '#241c1f' : n < 0.08 ? '#140f11' : '#1b1517';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.fillStyle = '#251d20';
  for (let i = 0; i < 5; i++) ctx.fillRect(3 + i, 11 - i, 1, 1);
  ctx.fillRect(11, 4, 3, 1);
  return c.toDataURL();
}

function ironTile(): string {
  const [c, ctx] = makeCanvas(8, 8);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const n = hash2(x, y, 44);
      ctx.fillStyle = n > 0.9 ? '#3d414a' : n < 0.1 ? '#2a2d34' : '#33363e';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return c.toDataURL();
}

function soilTile(): string {
  const [c, ctx] = makeCanvas(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const n = hash2(x, y, 55);
      ctx.fillStyle = n > 0.85 ? '#2e1c12' : n < 0.15 ? '#170e09' : '#21150d';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return c.toDataURL();
}

export function installChrome(): void {
  const root = document.documentElement.style;
  for (const [name, value] of Object.entries(PALETTE)) root.setProperty(`--${name}`, value);
  root.setProperty('--frame-wood', `url(${frameWood()})`);
  root.setProperty('--tile-slate', `url(${slateTile()})`);
  root.setProperty('--tile-iron', `url(${ironTile()})`);
  root.setProperty('--tile-soil', `url(${soilTile()})`);
}
