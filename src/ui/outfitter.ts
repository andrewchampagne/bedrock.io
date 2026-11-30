// The Outfitter: dress the miner (headwear, pickaxe) and the minecart (paint,
// trim, wheels, cargo). Earned options show locked with a hint until the
// player digs deep enough or finds the right gems.

import { SLOTS, type CosmeticBase, type OutfitTab, type SlotDef } from '../data/cosmetics';
import { cartLookFor, hintFor, isUnlocked, minerLookFor, newUnlocks, unlockKey, type Progress } from '../logic/cosmetics';
import type { Outfit } from '../logic/storage';
import { drawMiner, drawMinecart, type Pose } from '../render/miner';
import { makeCanvas } from '../render/pixel';
import { sfx } from '../audio';
import { h, prefersReducedMotion } from './dom';
import { icon } from './icons';
import { openModal } from './modals';

const PREVIEW_W = 48;
const PREVIEW_H = 30;
const FLOOR = 26;

/** A dark rock pocket with a pool of lamplight, behind the preview sprite. */
function paintBackdrop(ctx: CanvasRenderingContext2D, rail: boolean): void {
  ctx.fillStyle = '#100a0c';
  ctx.fillRect(0, 0, PREVIEW_W, PREVIEW_H);
  const glow = ctx.createRadialGradient(PREVIEW_W / 2, 16, 2, PREVIEW_W / 2, 16, 24);
  glow.addColorStop(0, 'rgba(255, 190, 110, 0.22)');
  glow.addColorStop(1, 'rgba(255, 190, 110, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, PREVIEW_W, PREVIEW_H);
  // speckled rock
  for (let i = 0; i < 44; i++) {
    const x = (i * 37 + (i % 7) * 11) % PREVIEW_W;
    const y = (i * 23 + (i % 5) * 7) % FLOOR;
    ctx.fillStyle = i % 3 ? '#1d1417' : '#2a1f22';
    ctx.fillRect(x, y, 1 + (i % 2), 1);
  }
  // floor
  ctx.fillStyle = '#2a1e1a';
  ctx.fillRect(0, FLOOR, PREVIEW_W, PREVIEW_H - FLOOR);
  ctx.fillStyle = '#4a3428';
  ctx.fillRect(0, FLOOR, PREVIEW_W, 1);
  if (rail) {
    ctx.fillStyle = '#3a2618';
    for (let x = 1; x < PREVIEW_W; x += 5) ctx.fillRect(x, FLOOR + 1, 3, 2);
    ctx.fillStyle = '#5d636f';
    ctx.fillRect(0, FLOOR, PREVIEW_W, 1);
  }
}

/** The miner's little demo loop: breathe, wind up, swing. */
function demoPose(t: number): { pose: Pose; bob: number } {
  const c = t % 3.4;
  if (c > 2.5 && c < 2.75) return { pose: 'raise', bob: 0 };
  if (c >= 2.75 && c < 3.05) return { pose: 'swing', bob: 0 };
  return { pose: 'idle', bob: Math.floor(t * 1.6) % 2 === 0 ? -1 : 0 };
}

export function openOutfitter(outfit: Outfit, progress: Progress, apply: (o: Outfit) => void): void {
  const state: Outfit = { ...outfit, seen: [...outfit.seen] };
  let tab: OutfitTab = 'miner';

  // Earned options shown for the first time get a NEW tag; opening marks them seen.
  const fresh = new Set(newUnlocks(progress, state.seen));
  if (fresh.size) {
    state.seen = [...state.seen, ...fresh];
    apply({ ...state, seen: [...state.seen] });
  }

  // ---------------------------------------------------------- preview
  const [preview, pctx] = makeCanvas(PREVIEW_W, PREVIEW_H);
  preview.className = 'outfit-preview-canvas';
  preview.setAttribute('role', 'img');
  const still = prefersReducedMotion();
  const drawPreview = (t: number) => {
    pctx.clearRect(0, 0, PREVIEW_W, PREVIEW_H);
    if (tab === 'miner') {
      paintBackdrop(pctx, false);
      const { pose, bob } = still ? { pose: 'idle' as Pose, bob: 0 } : demoPose(t);
      drawMiner(pctx, PREVIEW_W / 2 - 1, FLOOR, pose, bob, true, 1, minerLookFor(state));
    } else {
      paintBackdrop(pctx, true);
      const x = still ? PREVIEW_W / 2 : Math.round(PREVIEW_W / 2 + Math.sin(t * 0.9) * 10);
      drawMinecart(pctx, x, FLOOR + 1, t, !still, cartLookFor(state));
    }
  };
  const describe = () => {
    const names = SLOTS.filter((s) => s.tab === tab).map((s) => s.options.find((o) => o.id === state[s.key])?.name ?? '');
    preview.setAttribute('aria-label', tab === 'miner' ? `Your miner: ${names.join(', ')}` : `Your minecart: ${names.join(', ')}`);
  };
  let raf = 0;
  const t0 = performance.now();
  const loop = () => {
    drawPreview((performance.now() - t0) / 1000);
    raf = requestAnimationFrame(loop);
  };

  // ---------------------------------------------------------- option tiles
  const redrawers: (() => void)[] = [];

  const thumb = (slot: SlotDef, opt: CosmeticBase): HTMLCanvasElement => {
    const isCart = slot.tab === 'cart';
    const [c, ctx] = makeCanvas(isCart ? 24 : 22, isCart ? 18 : 24);
    c.className = 'outfit-thumb';
    const draw = () => {
      ctx.clearRect(0, 0, c.width, c.height);
      const trial = { ...state, [slot.key]: opt.id };
      if (isCart) drawMinecart(ctx, 12, 16, 0, false, cartLookFor(trial));
      else drawMiner(ctx, 10, 22, 'idle', 0, true, 1, minerLookFor(trial));
    };
    draw();
    redrawers.push(draw);
    return c;
  };

  const section = (slot: SlotDef): HTMLElement => {
    const caption = h('p', { class: 'outfit-caption', 'aria-live': 'polite' });
    const setCaption = (opt: CosmeticBase, locked: boolean) => {
      caption.innerHTML = '';
      if (locked) caption.append(h('span', { class: 'outfit-lock-ico', html: icon('lock') }), h('b', null, opt.name), ` · ${hintFor(opt.req)}`);
      else caption.append(h('b', null, opt.name), opt.req.kind === 'free' ? '' : ' · earned');
    };
    const tiles: HTMLButtonElement[] = [];
    const sync = () => {
      for (const t of tiles) {
        const on = t.dataset.id === state[slot.key];
        t.classList.toggle('on', on);
        t.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    };
    for (const opt of slot.options) {
      const locked = !isUnlocked(opt.req, progress);
      const isNew = fresh.has(unlockKey(slot.key, opt.id));
      const tile = h('button', {
        type: 'button',
        class: `outfit-tile${locked ? ' locked' : ''}`,
        'data-id': opt.id,
        'aria-label': locked ? `${opt.name}, locked: ${hintFor(opt.req)}` : opt.name,
        'aria-disabled': locked ? 'true' : null,
        title: locked ? `${opt.name}: ${hintFor(opt.req)}` : opt.name,
        onclick: () => {
          setCaption(opt, locked);
          if (locked) { sfx.ui(); return; }
          if (state[slot.key] === opt.id) return;
          sfx.ui();
          state[slot.key] = opt.id;
          sync();
          redrawers.forEach((r) => r());
          describe();
          if (still) drawPreview(0);
          apply({ ...state, seen: [...state.seen] });
        },
      },
        thumb(slot, opt),
        h('span', { class: 'outfit-name' }, opt.name),
        locked ? h('span', { class: 'outfit-lock', html: icon('lock') }) : null,
        isNew ? h('span', { class: 'outfit-new' }, 'NEW') : null,
      ) as HTMLButtonElement;
      tiles.push(tile);
    }
    sync();
    const current = slot.options.find((o) => o.id === state[slot.key]) ?? slot.options[0];
    setCaption(current, false);
    const owned = slot.options.filter((o) => isUnlocked(o.req, progress)).length;
    return h('section', { class: 'outfit-slot', 'data-tab': slot.tab },
      h('h3', { class: 'outfit-slot-title' }, slot.label, h('small', null, `${owned}/${slot.options.length}`)),
      h('div', { class: 'outfit-grid', role: 'group', 'aria-label': slot.label }, tiles),
      caption,
    );
  };

  const sections = SLOTS.map(section);

  // ---------------------------------------------------------- tabs
  const tabBtns: HTMLButtonElement[] = [];
  const showTab = (k: OutfitTab) => {
    tab = k;
    for (const b of tabBtns) {
      const on = b.dataset.tab === k;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    for (const s of sections) s.hidden = s.dataset.tab !== k;
    describe();
    drawPreview((performance.now() - t0) / 1000);
  };
  const tabBtn = (k: OutfitTab, label: string) => {
    const b = h('button', { type: 'button', class: 'tab', 'data-tab': k, onclick: () => { if (tab === k) return; sfx.ui(); showTab(k); } }, label) as HTMLButtonElement;
    tabBtns.push(b);
    return b;
  };
  const tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': 'Outfit' }, tabBtn('miner', 'Miner'), tabBtn('cart', 'Minecart'));

  let close: () => void = () => {};
  const done = h('button', { class: 'btn btn-primary', onclick: () => { sfx.ui(); close(); } }, 'DONE');
  const body = h('div', { class: 'outfitter' },
    tabs,
    h('div', { class: 'outfit-preview' }, preview),
    sections,
  );
  showTab('miner');
  if (!still) raf = requestAnimationFrame(loop);
  close = openModal({
    title: 'OUTFITTER',
    body,
    cls: 'modal-outfitter',
    footer: done,
    onClose: () => cancelAnimationFrame(raf),
  });
}
