// Hand-drawn 16×16 gem sprites. Each shape is a character matrix:
//   o outline · d dark · m mid · l light · w highlight · x accent
// and every gem paints a shape with its own palette. Light comes from the
// top-left, as tradition demands.

import type { GemDef, GemShape } from '../data/gems';
import { hashString } from '../logic/rng';
import { makeCanvas } from './pixel';

export const SHAPES: Record<GemShape, readonly string[]> = {
  lump: [
    '................',
    '................',
    '................',
    '.....oooooo.....',
    '...oolllmmmoo...',
    '..olwlllmmmmdo..',
    '.olwllmmmmmmddo.',
    '.ollllmmmdmmddo.',
    '.olllmmmmmmmddo.',
    '.olmmmmmmmmdddo.',
    '.ommmdmmmmddddo.',
    '..ommmmmmdddddo.',
    '..oodmmmddddoo..',
    '....oooooooo....',
    '................',
    '................',
  ],
  shard: [
    '................',
    '..........oo....',
    '.........owo....',
    '........owlo....',
    '.......owllmo...',
    '......owllmmo...',
    '.....owllmmmdo..',
    '....owlllmmmdo..',
    '...owllllmmddo..',
    '...olllldmmddo..',
    '..ollllmmmmddo..',
    '..olllmmmmdddo..',
    '.olllmmmmddddo..',
    '.ommmmmmdddoo...',
    '.oooooooooo.....',
    '................',
  ],
  nugget: [
    '................',
    '................',
    '......ooo.......',
    '....oowllo......',
    '...owwlllmoo....',
    '...olwlmmmmmo...',
    '..oollmmmmmmdo..',
    '.olllmmmmmmmdo..',
    '.ollmmmmmmmddoo.',
    '.olmmmmmmmdddddo',
    '..ommmmmmdddddo.',
    '..oommmdddddoo..',
    '....oodddddo....',
    '......ooooo.....',
    '................',
    '................',
  ],
  orechunk: [
    '................',
    '................',
    '....oooooooo....',
    '...olllmmmmmoo..',
    '..olllmxxmmmmdo.',
    '..ollmxxwmmmmdo.',
    '.ollmmmxmmmxmddo',
    '.olmmmmmmmxxmddo',
    '.olmxmmmmmmmdddo',
    '.ommxxmmmmmmdddo',
    '.ommmmmmmxxddddo',
    '..ommmmmmxdddoo.',
    '...ooodddddoo...',
    '......ooooo.....',
    '................',
    '................',
  ],
  prism: [
    '.......oo.......',
    '......owlo......',
    '.....owllmo.....',
    '....owlllmdo....',
    '....olwllmdo....',
    '....olllmmdo....',
    '....olllmmdo....',
    '....owllmmdo....',
    '....olllmmdo....',
    '....olllmmdo....',
    '....ollmmmdo....',
    '....ollmmmdo....',
    '....olmmmddo....',
    '....oommmddo....',
    '......ooooo.....',
    '................',
  ],
  cluster: [
    '......o.........',
    '.....owo........',
    '.....olo....o...',
    '..o..olmo..olo..',
    '.owo.owmo..owdo.',
    '.olo.olmd.olmdo.',
    '.olmoolmdoolmdo.',
    '.olmdolmdoolmdo.',
    '.olmdolmdowlmdo.',
    '.olmdolmdolmmdo.',
    'oolmdolmdolmddoo',
    'oxxxxxxxxxxxxxxo',
    'oxxxxxxxxxxxxxxo',
    '.oxxxxxxxxxxxxo.',
    '..oooooooooooo..',
    '................',
  ],
  round: [
    '................',
    '.....oooooo.....',
    '...oowllllmoo...',
    '..owlddddddmdo..',
    '..oldwlllllddo..',
    '.owldlwllllmdmo.',
    '.olldlllllmmdmo.',
    '.olldllllmmmdmo.',
    '.olldlllmmmmddo.',
    '.omldmmmmmmmddo.',
    '..omddddddddmo..',
    '..ommmmmmmmddo..',
    '...oommmmddoo...',
    '.....oooooo.....',
    '................',
    '................',
  ],
  stepcut: [
    '................',
    '...oooooooooo...',
    '..owwllllllmmo..',
    '..owddddddddmo..',
    '..oldwllllldmo..',
    '..oldlllllldmo..',
    '..oldllllmmdmo..',
    '..oldlllmmmdmo..',
    '..oldllmmmmdmo..',
    '..oldlmmmmmdmo..',
    '..oldmmmmmmddo..',
    '..omddddddddmo..',
    '..ommmmmmmmddo..',
    '...oooooooooo...',
    '................',
    '................',
  ],
  pear: [
    '.......oo.......',
    '......owlo......',
    '.....owllmo.....',
    '.....olllmo.....',
    '....owlllmdo....',
    '...owllllmmdo...',
    '...olldllmmdo...',
    '..owlldllmmmdo..',
    '..olllldlmmmdo..',
    '..ollllldmmmdo..',
    '..olmmmmmdmmdo..',
    '..ommmmmmmdddo..',
    '...ommmmmdddo...',
    '....oommddoo....',
    '......oooo......',
    '................',
  ],
  marquise: [
    '................',
    '................',
    '................',
    '................',
    '.....oooooo.....',
    '...oowllllmmoo..',
    '.oowllldllmmmdoo',
    'owllllldlmmmmddo',
    'ollllmmdmmmmdddo',
    '.oolmmmdmmmdddoo',
    '...oommmmdddoo..',
    '.....oooooo.....',
    '................',
    '................',
    '................',
    '................',
  ],
  cabochon: [
    '................',
    '................',
    '.....oooooo.....',
    '...oowwllllmoo..',
    '..owwllxlllmmdo.',
    '..owllllmmxmmdo.',
    '.owlxlllmmmmmddo',
    '.olllllmxmmmmddo',
    '.ollmxmmmmmmdddo',
    '.olmmmmmmxmmdddo',
    '..ommxmmmmmdddo.',
    '..oommmmmddddo..',
    '....oodddddoo...',
    '......ooooo.....',
    '................',
    '................',
  ],
  trillion: [
    '................',
    '.......oo.......',
    '......owlo......',
    '......owlo......',
    '.....owllmo.....',
    '.....olwlmo.....',
    '....owlldmdo....',
    '....olllddmo....',
    '...owlldwdmdo...',
    '...ollddlddmo...',
    '..owldlllmdmdo..',
    '..oldlllmmmddo..',
    '.owdllmmmmmmddo.',
    '.oddddddddddddo.',
    'oooooooooooooooo',
    '................',
  ],
  heart: [
    '................',
    '................',
    '..oooo....oooo..',
    '.owwllo..olmmdo.',
    'owwllllooollmmdo',
    'owlllllldlmmmddo',
    'olllwllldmmmmddo',
    'ollllllldmmmmddo',
    '.olllllldmmmddo.',
    '..ollllldmmddo..',
    '...ollllmmddo...',
    '....olllmddo....',
    '.....ollddo.....',
    '......oddo......',
    '.......oo.......',
    '................',
  ],
  star: [
    '.......oo.......',
    '......owlo......',
    '......olmo......',
    '.....owlmdo.....',
    'oooooowlmmoooooo',
    'owwllllllmmmmmdo',
    '.owllllllmmmmdo.',
    '..owlllllmmmdo..',
    '...olllllmmdo...',
    '...ollllmmmdo...',
    '..ollmdoodmmdo..',
    '..olmdo..odmdo..',
    '.olmdo....odmdo.',
    '.oddo......oddo.',
    '.oo..........oo.',
    '................',
  ],
  core: [
    '................',
    '.....oooooo.....',
    '...oodmmmmdoo...',
    '..odmllllllmdo..',
    '..omlwwlllllmo..',
    '.odlwwllxlllmdo.',
    '.omllllxxxllmmo.',
    '.omlllxxwxxlmmo.',
    '.omllllxxxllmmo.',
    '.odlllllxlllmdo.',
    '..omllllllllmo..',
    '..odmmllllmmdo..',
    '...oodmmmmdoo...',
    '.....oooooo.....',
    '................',
    '................',
  ],
};

const OPAL_FIRE = ['#ff6ab0', '#5fe3ff', '#7dff8a', '#ffd84a', '#b48cff', '#ff8a4a'];
const DEFAULT_ACCENT: Record<GemShape, string> = {
  cluster: '#3a3036', core: '#fff3a8', lump: '#000', shard: '#000', nugget: '#000', orechunk: '#c25a2c', prism: '#000',
  round: '#000', stepcut: '#000', pear: '#000', marquise: '#000', cabochon: '#ff6ab0', trillion: '#000', heart: '#000', star: '#000',
};

const cache = new Map<string, HTMLCanvasElement>();

/** Base 16×16 sprite for a gem (cached). */
export function gemSprite(gem: GemDef, silhouette = false): HTMLCanvasElement {
  const key = `${gem.id}:${silhouette ? 's' : 'c'}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [c, ctx] = makeCanvas(16, 16);
  const rows = SHAPES[gem.shape];
  const p = gem.pal;
  const accent = p.x ?? DEFAULT_ACCENT[gem.shape];
  const seed = hashString(gem.id);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const ch = rows[y][x];
      if (ch === '.' || ch === undefined) continue;
      let col: string;
      if (silhouette) col = ch === 'o' ? '#060405' : '#241c1f';
      else if (ch === 'x' && gem.fx === 'opal') col = OPAL_FIRE[(seed + x * 7 + y * 13) % OPAL_FIRE.length];
      else col = ({ o: p.o, d: p.d, m: p.m, l: p.l, w: p.w, x: accent } as Record<string, string>)[ch] ?? p.m;
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  cache.set(key, c);
  return c;
}

/** A DOM element showing a gem at an integer scale. Effects (sparkle,
 *  prism shimmer) are CSS classes on the wrapper. */
export function gemCanvas(gem: GemDef | null, scale = 4, silhouette = false): HTMLElement {
  const wrap = document.createElement('span');
  wrap.className = 'gem';
  wrap.style.setProperty('--gs', String(scale));
  const [c, ctx] = makeCanvas(16, 16);
  c.className = 'gem-canvas';
  if (gem) {
    ctx.drawImage(gemSprite(gem, silhouette), 0, 0);
    if (!silhouette && gem.fx) wrap.classList.add(`fx-${gem.fx}`);
    wrap.classList.add(`tier-${gem.tier}`);
  }
  wrap.appendChild(c);
  return wrap;
}
