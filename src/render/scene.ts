// The mineshaft scene: a low-resolution canvas scaled up with crisp integer
// pixels. Owns the camera, the miner's depth, descent animations, lighting,
// particles, the little moments (strikes, cave-ins, cheers) and, for Tunnels
// mode, the fork mouths and the minecart ride from one shaft to the next.

import { PX_PER_M, ZONES, zoneIndexAt } from '../config';
import { Cosmos } from './cosmos';
import type { CategoryDef as ThemeDef } from '../data/boards/categories';
import { prefersReducedMotion } from '../ui/dom';
import { LightLayer, type Light } from './light';
import { DEFAULT_CART_LOOK, DEFAULT_MINER_LOOK, drawCable, drawCageBack, drawCageFront, drawCartCargo, drawMiner, drawMinecart, drawThemeSign, drawTorch, type CartLook, type MinerLook, type Pose } from './miner';
import { Particles } from './particles';
import { rgbStr } from './pixel';
import { Surface, HEADFRAME_TOP, WHEEL_Y } from './surface';
import { CHUNK_H, GLIMPSE_Y, World, bandColors, bedrockBand, zoneAtWorld, zoneStyle } from './world';

interface Tween {
  from: number;
  to: number;
  t0: number;
  dur: number;
  ease: (t: number) => number;
  set: (v: number) => void;
  resolve: () => void;
  timer: number;
}

interface Decal {
  x: number;
  y: number;
  color: string;
  tier: number;
}

/** A side tunnel opening in the shaft wall (world-anchored). */
interface Mouth {
  side: -1 | 1;
  /** World y of the rail / tunnel floor. */
  y: number;
  cart: boolean;
  theme?: ThemeDef;
}

interface Ride {
  side: -1 | 1;
  /** 0..1 progress of each phase. */
  hop: number;
  roll: number;
  land: number;
}

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOutQuad = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const linear = (t: number) => t;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Darkness by depth (metres). */
// Glowing biomes sit darker so their light pops; Pearl Hollow is pale and
// bright; the Eternal Bedrock is luminous: the cosmos lights itself.
const AMBIENT: [number, number][] = [
  [0, 0.06], [150, 0.28], [400, 0.44], [800, 0.55], [1400, 0.62], [2000, 0.74], [2800, 0.62], [3700, 0.66],
  [4800, 0.3], [6050, 0.34], [6350, 0.8], [7100, 0.7], [7500, 0.2], [9000, 0.14],
];
function ambientAt(m: number): number {
  if (m <= 0) return 0;
  for (let i = 1; i < AMBIENT.length; i++) {
    if (m <= AMBIENT[i][0]) {
      const [m0, a0] = AMBIENT[i - 1];
      const [m1, a1] = AMBIENT[i];
      return lerp(a0, a1, (m - m0) / (m1 - m0));
    }
  }
  return AMBIENT[AMBIENT.length - 1][1];
}

/** Where the ground line sits on the title screen (fraction of height). */
export const GROUND_FRAC = 0.54;

/** World y of the cage floor at a given depth. */
export const cageWorldY = (depthM: number) => 10 + depthM * PX_PER_M;

const TUNNEL_H = 16;
const CART_OFF = 13; // cart parks this far beyond the shaft wall

export class Scene {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  W = 320;
  H = 180;
  scale = 2;
  time = 0;
  world = new World(0);
  private nextWorld: World | null = null;
  private surface = new Surface();
  private light = new LightLayer();
  private fx = new Particles();
  private cosmos = new Cosmos();

  depth = 0;
  camBlend = 0;
  camY = 0;
  shake = 0;
  /** Screen-height fraction where the cage floor sits while digging. */
  private focus = 0.44;

  onDepth?: (m: number) => void;
  onZone?: (zoneIndex: number) => void;
  onDrip?: () => void;

  private tweens = new Map<string, Tween>();
  private lastZone = 0;
  private last = performance.now();
  private reduced = prefersReducedMotion();
  private velocity = 0;
  private prevDepth = 0;
  private wheelAngle = 0;
  private sway = 0;
  private swayV = 0;
  private pose: Pose = 'idle';
  private minerLook: MinerLook = DEFAULT_MINER_LOOK;
  private cartLook: CartLook = DEFAULT_CART_LOOK;
  private poseQueue: { pose: Pose; at: number }[] = [];
  private nextIdleFidget = 8;
  private cheering = false;
  private decals: Decal[] = [];
  private mouths: Mouth[] = [];
  private ride: Ride | null = null;
  private panX = 0;
  private nextDrip = 3;
  private spawnAcc = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.resize();
    window.addEventListener('resize', () => this.resize());
    requestAnimationFrame(this.loop);
  }

  resize(): void {
    const dpr = window.devicePixelRatio || 1;
    const devW = Math.max(1, Math.round(window.innerWidth * dpr));
    const devH = Math.max(1, Math.round(window.innerHeight * dpr));
    const s = Math.max(2, Math.min(Math.floor(devH / 210), Math.floor(devW / 180)));
    this.scale = s;
    const W = Math.ceil(devW / s);
    const H = Math.ceil(devH / s);
    this.canvas.style.width = `${(W * s) / dpr}px`;
    this.canvas.style.height = `${(H * s) / dpr}px`;
    if (W === this.W && H === this.H) return;
    this.W = W;
    this.H = H;
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx.imageSmoothingEnabled = false;
    this.world.reset(W);
    this.nextWorld?.reset(W);
    this.light.resize(W, H);
    this.cosmos.resize(W, H);
  }

  /** Where (as a fraction of screen height) the cage floor should sit, so
   *  the miner stays in the open space between the HUD and the answer panel. */
  /** The Outfitter's choices for the miner and the minecarts. */
  setOutfit(miner: MinerLook, cart: CartLook): void {
    this.minerLook = miner;
    this.cartLook = cart;
    this.surface.cartLook = cart;
  }

  setFocus(frac: number): void {
    this.focus = Math.max(0.26, Math.min(0.56, frac));
  }

  /** Swap in a different shaft (Tunnels mode resume / new run). */
  setWorldSeed(seed: number): void {
    if (this.world.seed === seed) return;
    this.world = new World(seed);
    this.world.reset(this.W);
    this.mouths = [];
    this.decals = [];
  }

  // ------------------------------------------------------------ camera
  private surfaceCamY(): number {
    return -Math.round(this.H * GROUND_FRAC);
  }

  private shaftCamY(): number {
    return cageWorldY(this.depth) - Math.round(this.H * this.focus);
  }

  /** Tweens run off the animation loop, but a timer finishes them anyway if
   *  the tab is hidden (requestAnimationFrame pauses), so the game can never
   *  get stuck waiting on an animation. */
  private tween(key: string, from: number, to: number, dur: number, set: (v: number) => void, ease = easeInOutCubic): Promise<void> {
    const prev = this.tweens.get(key);
    if (prev) this.finishTween(key, prev);
    return new Promise((resolve) => {
      if (dur <= 0 || from === to) {
        set(to);
        resolve();
        return;
      }
      const tw: Tween = { from, to, t0: this.time, dur, ease, set, resolve, timer: 0 };
      tw.timer = window.setTimeout(() => {
        if (this.tweens.get(key) === tw) this.finishTween(key, tw);
      }, dur * 1000 + 400);
      this.tweens.set(key, tw);
    });
  }

  private finishTween(key: string, tw: Tween): void {
    clearTimeout(tw.timer);
    this.tweens.delete(key);
    tw.set(tw.to);
    tw.resolve();
  }

  enterShaft(): Promise<void> {
    this.cheering = false;
    return this.tween('cam', this.camBlend, 1, this.reduced ? 0.3 : 1.6, (v) => (this.camBlend = v), easeInOutQuad);
  }

  exitToSurface(): Promise<void> {
    this.cheering = false;
    this.pose = 'idle';
    this.abortRide();
    // From very deep, cut most of the way up instead of scrolling through
    // kilometres of rock (and building every chunk on the way).
    if (this.depth > 2400) this.setDepthInstant(1200);
    const d = this.depth;
    const dur = this.reduced ? 0.3 : Math.min(2.4, 1 + d / 3000);
    void this.tween('depth', d, 0, dur, (v) => this.setDepthValue(v, false), easeInOutCubic);
    const done = this.tween('cam', this.camBlend, 0, dur, (v) => (this.camBlend = v));
    void done.then(() => this.setWorldSeed(0));
    return done;
  }

  setDepthInstant(m: number): void {
    const t = this.tweens.get('depth');
    if (t) {
      clearTimeout(t.timer);
      this.tweens.delete('depth');
      t.resolve();
    }
    this.setDepthValue(m, false);
    this.prevDepth = m;
    this.lastZone = zoneIndexAt(m);
  }

  showShaftInstant(): void {
    this.camBlend = 1;
  }

  showSurfaceInstant(): void {
    this.camBlend = 0;
    this.abortRide();
    this.setWorldSeed(0);
    this.setDepthInstant(0);
  }

  descend(toM: number): Promise<void> {
    const from = this.depth;
    const dist = Math.abs(toM - from);
    const dur = this.reduced ? 0.35 : Math.min(3.2, 0.7 + (dist / 1000) * 1.9);
    return this.tween('depth', from, toM, dur, (v) => this.setDepthValue(v, true), dist > 200 ? easeInOutCubic : easeOutCubic);
  }

  /** Resolves once the current descent (if any) has landed. */
  settled(): Promise<void> {
    const t = this.tweens.get('depth');
    if (!t) return Promise.resolve();
    return new Promise((r) => {
      const orig = t.resolve;
      t.resolve = () => {
        orig();
        r();
      };
    });
  }

  /** Hurry the current descent or cart ride along (player pressed Next). */
  hurry(): void {
    for (const key of ['depth', 'hop', 'roll', 'land']) {
      const t = this.tweens.get(key);
      if (t) t.dur = Math.min(t.dur, this.time - t.t0 + 0.2);
    }
  }

  private setDepthValue(v: number, announce: boolean): void {
    this.depth = v;
    this.onDepth?.(v);
    const z = zoneIndexAt(v);
    if (z !== this.lastZone) {
      if (z > this.lastZone && announce) this.onZone?.(z);
      this.lastZone = z;
    }
  }

  resetDecals(): void {
    this.decals = [];
    this.mouths = [];
  }

  // ------------------------------------------------------------ tunnels
  /** Open tunnel mouths on both walls at the cage's depth, each with a cart
   *  and a hanging theme sign. */
  openFork(left: ThemeDef, right: ThemeDef): void {
    const y = cageWorldY(this.depth) + 2;
    this.mouths = this.mouths.filter((m) => Math.abs(m.y - y) > TUNNEL_H * 2);
    this.mouths.push({ side: -1, y, cart: true, theme: left }, { side: 1, y, cart: true, theme: right });
    if (!this.reduced) this.shake = Math.max(this.shake, 1.5);
    const { cx, half } = this.world.geom;
    for (const side of [-1, 1]) {
      this.fx.burst('chip', cx + side * (half + 2), y - 8, 10, ['#6a5a4c', '#3a2f28', '#8a7a68'], 40, { max: 0.9, vx: side * 20 });
    }
  }

  /** Ride the minecart through the chosen tunnel to the next shaft. */
  async rideTo(side: -1 | 1, nextSeed: number): Promise<void> {
    const next = new World(nextSeed);
    next.reset(this.W);
    this.nextWorld = next;
    for (const m of this.mouths) if (m.side === side && m.theme) m.cart = false;
    this.ride = { side, hop: 0, roll: 0, land: 0 };
    const r = this.ride;
    const fast = this.reduced;
    await this.tween('hop', 0, 1, fast ? 0.15 : 0.45, (v) => (r.hop = v), linear);
    if (this.ride !== r) return;
    await this.tween('roll', 0, 1, fast ? 0.4 : 2.4, (v) => {
      r.roll = v;
      this.panX = side * this.W * v;
    }, easeInOutQuad);
    if (this.ride !== r) return;
    await this.tween('land', 0, 1, fast ? 0.15 : 0.45, (v) => (r.land = v), linear);
    if (this.ride !== r) return;
    // the next shaft becomes the shaft
    const y = cageWorldY(this.depth) + 2;
    this.world = next;
    this.nextWorld = null;
    this.ride = null;
    this.panX = 0;
    this.decals = [];
    this.mouths = [{ side: (-side) as -1 | 1, y, cart: true }];
    this.fx.clear();
  }

  private abortRide(): void {
    this.ride = null;
    this.nextWorld = null;
    this.panX = 0;
  }

  get riding(): boolean {
    return this.ride !== null;
  }

  // ------------------------------------------------------------ moments
  /** Pickaxe swing at the right wall, then chips, sparks and gem sparkles. */
  strike(tier: number, gemColors: string[] = ['#ffffff']): void {
    this.cheering = false;
    const t = this.time;
    this.poseQueue = [
      { pose: 'raise', at: t },
      { pose: 'swing', at: t + 0.14 },
      { pose: 'idle', at: t + 0.55 },
    ];
    window.setTimeout(() => this.impact(tier, gemColors), 160);
  }

  private impact(tier: number, gemColors: string[]): void {
    const { cx, half } = this.world.geom;
    const wx = cx + half - 1;
    const wy = cageWorldY(this.depth) - 11;
    this.swayV += 40;
    if (!this.reduced) this.shake = Math.max(this.shake, 1.2 + tier * 0.35);
    const z = zoneAtWorld(wx + 2, wy);
    const pal = zoneStyle(z).pal;
    const rock = [rgbStr(pal[0]), rgbStr(pal[1]), rgbStr(pal[2])];
    const n = this.reduced ? 6 : 14 + tier * 3;
    for (let i = 0; i < n; i++) {
      this.fx.add('chip', wx, wy + (Math.random() - 0.5) * 4, {
        vx: -20 - Math.random() * 50, vy: -40 - Math.random() * 50, max: 1.2, color: rock[i % 3], size: Math.random() > 0.7 ? 2 : 1,
      });
    }
    this.fx.burst('spark', wx, wy, this.reduced ? 4 : 10, ['#fff3b0', '#ffb547', '#ffffff'], 70, { max: 0.35, vx: -30 });
    this.fx.burst('sparkle', wx - 3, wy, this.reduced ? 4 : 8 + tier * 4, gemColors, 26 + tier * 6, { max: 1.1 + tier * 0.15 });
    this.decals.push({ x: wx + 1, y: wy, color: gemColors[0] ?? '#fff', tier });
  }

  caveIn(): void {
    this.cheering = false;
    const t = this.time;
    this.poseQueue = [{ pose: 'brace', at: t }, { pose: 'idle', at: t + 1.4 }];
    if (!this.reduced) this.shake = Math.max(this.shake, 5);
    const { cx, half } = this.world.geom;
    const top = this.camY - 4;
    const floor = cageWorldY(this.depth) - 29;
    const pal = zoneStyle(zoneIndexAt(this.depth)).pal;
    const n = this.reduced ? 10 : 46;
    for (let i = 0; i < n; i++) {
      const x = cx - half + Math.random() * half * 2;
      const onRoof = Math.abs(x - cx) < 14;
      this.fx.add('rock', x, top - Math.random() * 60, {
        vy: 20 + Math.random() * 60, vx: (Math.random() - 0.5) * 10, max: 3, size: Math.random() > 0.5 ? 2 : 3,
        color: rgbStr(pal[(Math.random() * 3) | 0]), floorY: onRoof ? floor : undefined,
      });
    }
    for (let i = 0; i < 18; i++) {
      this.fx.add('smoke', cx + (Math.random() - 0.5) * half * 2, floor + Math.random() * 20, {
        vy: -4 - Math.random() * 6, vx: (Math.random() - 0.5) * 8, max: 1.6, color: '#8a7f74', size: 2,
      });
    }
  }

  /** Results screen: the miner cheers in a little loop. */
  celebrate(on = true): void {
    this.cheering = on;
    if (on) this.fx.burst('sparkle', this.world.geom.cx, cageWorldY(this.depth) - 20, 16, ['#ffe066', '#62dcff', '#c393ff', '#4fe596'], 40, { max: 1.4 });
  }

  // ------------------------------------------------------------ loop
  private loop = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    for (const [key, t] of this.tweens) {
      const p = Math.min(1, (this.time - t.t0) / t.dur);
      t.set(lerp(t.from, t.to, t.ease(p)));
      if (p >= 1) {
        clearTimeout(t.timer);
        this.tweens.delete(key);
        t.resolve();
      }
    }
    this.update(dt);
    this.draw();
    requestAnimationFrame(this.loop);
  };

  private update(dt: number): void {
    const dDepth = this.depth - this.prevDepth;
    this.prevDepth = this.depth;
    this.velocity = (dDepth * PX_PER_M) / Math.max(dt, 1e-3);
    this.wheelAngle += dDepth * PX_PER_M * 0.14;
    this.shake = Math.max(0, this.shake - dt * 9);
    this.swayV += (-this.sway * 90 - this.swayV * 9) * dt;
    this.sway += this.swayV * dt;
    while (this.poseQueue.length && this.poseQueue[0].at <= this.time) this.pose = this.poseQueue.shift()!.pose;
    if (this.cheering && !this.poseQueue.length) this.pose = Math.floor(this.time * 2.5) % 2 === 0 ? 'cheer' : 'idle';
    // now and then the miner wipes his brow
    if (!this.cheering && !this.poseQueue.length && this.pose === 'idle' && this.camBlend > 0.9) {
      this.nextIdleFidget -= dt;
      if (this.nextIdleFidget <= 0) {
        this.nextIdleFidget = 7 + Math.random() * 9;
        this.poseQueue = [{ pose: 'wipe', at: this.time }, { pose: 'idle', at: this.time + 0.9 }];
      }
    }

    this.fx.update(dt, this.time);
    this.ambientParticles(dt);

    // Build chunks ahead of the camera a few rows at a time (≈7 ms a frame),
    // following the whole drop when the cage is on its way down.
    const deadline = performance.now() + 7;
    const drop = this.tweens.get('depth');
    for (const w of [this.world, this.nextWorld]) {
      if (!w) continue;
      const from = this.camY - 64;
      const to = drop ? cageWorldY(drop.to) - Math.round(this.H * this.focus) : this.camY;
      const lo = Math.min(from, to);
      const hi = Math.max(from, to) + this.H + 192;
      const want = w.visible(lo, hi - lo).sort((a, b) => Math.abs(a * CHUNK_H - this.camY) - Math.abs(b * CHUNK_H - this.camY)).slice(0, 16);
      const next = want.find((i) => !w.has(i));
      if (next !== undefined) w.prepare(next, deadline);
    }
    if (!drop && this.depth > 6000 && performance.now() < deadline) this.cosmos.prewarm();
  }

  private ambientParticles(dt: number): void {
    if (this.reduced) return;
    const { cx, half } = this.world.geom;
    const cy = cageWorldY(this.depth);
    const key = ZONES[zoneIndexAt(this.depth)].key;
    this.spawnAcc += dt;
    const underground = this.camBlend > 0.5;
    if (this.spawnAcc < 0.08) return;
    const steps = Math.floor(this.spawnAcc / 0.08);
    this.spawnAcc -= steps * 0.08;
    for (let s = 0; s < steps; s++) {
      if (underground) {
        if (Math.random() < 0.45) {
          this.fx.add('dust', this.panX + cx + (Math.random() - 0.5) * 120, cy - 60 + Math.random() * 90, {
            vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 3, max: 3 + Math.random() * 3, color: '#d8ccb4',
          });
        }
        if (Math.abs(this.velocity) > 60 && Math.random() < 0.9) {
          const side = Math.random() > 0.5 ? 1 : -1;
          this.fx.add('chip', cx + side * (half - 2 - Math.random() * 6), this.camY + Math.random() * this.H * 0.4, {
            vy: this.velocity * 0.55, max: 1.2, color: Math.random() > 0.5 ? '#6a5a4c' : '#3a2f28',
          });
        }
        if ((key === 'topsoil' || key === 'clay' || key === 'granite') && Math.random() < 0.012 && !this.ride) {
          const dir = Math.random() > 0.5 ? 1 : -1;
          this.fx.add('bat', dir > 0 ? -6 : this.W + 6, this.camY + 10 + Math.random() * this.H * 0.4, {
            vx: dir * (40 + Math.random() * 30), vy: (Math.random() - 0.5) * 8, max: 6, color: '#120c0e', emissive: false,
          });
        }
        const rx = this.panX + cx + (Math.random() - 0.5) * this.W;
        const ry = this.camY + Math.random() * this.H;
        const pick = (cols: string[]) => cols[(Math.random() * cols.length) | 0];
        if (key === 'cascade' && Math.random() < 0.25) {
          this.fx.add('dust', rx, ry, { vx: (Math.random() - 0.5) * 4, vy: -2 - Math.random() * 3, max: 3 + Math.random() * 2, color: '#c8e8f8' });
        }
        if (key === 'crystal' && Math.random() < 0.3) {
          this.fx.add('sparkle', rx, ry, { vy: -3, max: 2.4, color: Math.random() > 0.5 ? '#b07bff' : '#5fe3ff' });
        }
        if (key === 'glowshroom' && Math.random() < 0.3) {
          this.fx.add('firefly', rx, ry, { max: 4 + Math.random() * 4, color: pick(['#5ae8ff', '#b06aff', '#5affc8']) });
        }
        if (key === 'hive' && Math.random() < 0.26) {
          this.fx.add('firefly', rx, ry, { max: 4 + Math.random() * 4, color: pick(['#ffd23a', '#c8ff6a', '#ffb52a']) });
        }
        if (key === 'magma' && Math.random() < 0.55) {
          this.fx.add('ember', rx, this.camY + this.H + 4, {
            vy: -14 - Math.random() * 18, max: 4 + Math.random() * 3, color: Math.random() > 0.4 ? '#ffb547' : '#ff6a1f',
          });
        }
        if (key === 'pearl' && Math.random() < 0.4) {
          this.fx.add('sparkle', rx, ry, { vy: -2, max: 2.6, color: pick(['#ffc8f0', '#a8f0e0', '#d8c8ff', '#fff0c0']) });
        }
        if (key === 'diamond' && Math.random() < 0.3) {
          this.fx.add('sparkle', rx, ry, { vy: -1, max: 2.6, color: pick(['#e8faff', '#7ad0ff', '#ffffff']) });
        }
        if (key === 'bedrock' && Math.random() < 0.55) {
          // motes of light rising out of the deep
          const band = bandColors(bedrockBand(this.depth));
          this.fx.add('sparkle', rx, this.camY + this.H * (0.4 + Math.random() * 0.7), { vy: -5 - Math.random() * 6, max: 3 + Math.random() * 3, color: pick([band.rim, band.vein, band.core]) });
        }
      } else {
        const shackX = cx - half - 62;
        if (shackX > 2 && Math.random() < 0.5) {
          this.fx.add('smoke', shackX + 31 + Math.random() * 2, -34, {
            vy: -5 - Math.random() * 3, vx: 1 + Math.random() * 2, max: 3.2, color: Math.random() > 0.5 ? '#6a5a6a' : '#4e4252', size: 1,
          });
        }
        if (Math.random() < 0.12 && this.fx.count < 200) {
          const x = Math.random() * this.W;
          if (Math.abs(x - cx) > half + 10) this.fx.add('firefly', x, -4 - Math.random() * 22, { max: 6 + Math.random() * 4, color: '#d8ff7a' });
        }
      }
    }
    const wet = key === 'topsoil' || key === 'clay' || key === 'granite' || key === 'cascade';
    if (underground && wet && !this.ride) {
      this.nextDrip -= dt;
      if (this.nextDrip <= 0) {
        this.nextDrip = key === 'cascade' ? 0.8 + Math.random() * 2 : 3 + Math.random() * 5;
        const x = cx + (Math.random() - 0.5) * (half * 2 - 10);
        this.fx.add('drip', x, this.camY + 4, {
          vy: 10, max: 2.5, color: '#9ccbe8', floorY: Math.abs(x - cx) < 14 ? cy - 29 : cy + 2, onLand: () => this.onDrip?.(),
        });
      }
    }
  }

  // ------------------------------------------------------------ draw helpers
  /** Albedo pass for one shaft, drawn with a horizontal screen offset. */
  private drawRock(w: World, ox: number, camY: number, lights: Light[]): void {
    const { ctx, H } = this;
    const t = this.time;
    ctx.save();
    ctx.translate(ox, 0);
    const surfLights: Light[] = [];
    this.surface.draw(ctx, this.W, H, camY, w.geom.cx, w.geom.half, t, this.wheelAngle, surfLights);
    for (const l of surfLights) lights.push({ ...l, x: l.x + ox });
    for (const i of w.visible(camY, H)) {
      const c = w.chunk(i);
      ctx.drawImage(c.albedo, 0, Math.round(i * CHUNK_H - camY));
      for (const l of c.lights) lights.push({ ...l, x: l.x + ox, y: l.y - camY, r: l.r + (Math.sin(t * 2 + l.x) > 0.6 ? 1 : 0) });
      for (const tc of c.torches) {
        const y = tc.y - camY;
        if (y < -40 || y > H + 40) continue;
        lights.push({ x: tc.x + ox, y: y - 1, r: 30 + (Math.sin(t * 13 + tc.y) > 0.5 ? 1 : 0), color: '#ff9a3a', glow: 0.26 });
      }
    }
    ctx.restore();
  }

  /** Emissive pass for one shaft (crystals, lava, torches, twinkles). */
  private drawGlow(w: World, ox: number, camY: number): void {
    const { ctx, H } = this;
    const t = this.time;
    for (const i of w.visible(camY, H)) {
      const c = w.chunk(i);
      ctx.globalAlpha = 0.82 + Math.sin(t * 2.2 + i) * 0.18;
      ctx.drawImage(c.emissive, ox, Math.round(i * CHUNK_H - camY));
      ctx.globalAlpha = 1;
      for (const tw of c.twinkles) {
        const s = Math.sin(t * 3 + tw.x * 0.7 + tw.y * 0.3);
        if (s < 0.75) continue;
        const y = Math.round(tw.y - camY);
        ctx.fillStyle = tw.color;
        ctx.fillRect(tw.x + ox, y, 1, 1);
        if (s > 0.93) {
          ctx.fillRect(tw.x + ox - 1, y, 3, 1);
          ctx.fillRect(tw.x + ox, y - 1, 1, 3);
        }
      }
      for (const tc of c.torches) {
        const y = Math.round(tc.y - camY);
        if (y < -10 || y > H + 10) continue;
        drawTorch(ctx, tc.x + ox, y, tc.side, t, tc.y);
      }
      for (const f of c.falls) this.drawFall(f, ox, camY, t);
    }
  }

  /** Animated water over a waterfall's static base: bright streaks sliding
   *  down, and flickering foam where it hits the pool. */
  private drawFall(f: { x: number; top: number; bottom: number; w: number }, ox: number, camY: number, t: number): void {
    const { ctx, H } = this;
    const top = Math.round(f.top - camY);
    const bot = Math.round(f.bottom - camY);
    if (bot < -2 || top > H + 2) return;
    const shift = Math.floor(t * 64);
    for (let y = Math.max(top, 0); y <= Math.min(bot, H); y++) {
      for (let i = 0; i < f.w; i++) {
        const k = (((y + Math.round(camY) - shift + i * 5) % 11) + 11) % 11;
        if (k > 3) continue;
        ctx.fillStyle = k < 2 ? '#e8faff' : '#9ad8f0';
        ctx.fillRect(f.x + ox + i, y, 1, 1);
      }
    }
    if (bot >= 0 && bot <= H) {
      for (let k = -3; k < f.w + 3; k++) {
        const s = Math.sin(t * 11 + k * 1.9);
        if (s < 0.3) continue;
        ctx.fillStyle = s > 0.8 ? '#ffffff' : '#c8f0ff';
        ctx.fillRect(f.x + ox + k, bot - (s > 0.9 ? 2 : 1), 1, 1);
      }
    }
  }

  /** A carved side tunnel from x0 to x1 (screen), floor at screen y. */
  private drawTunnel(x0: number, x1: number, floorY: number, lights: Light[], lanterns: boolean): void {
    const { ctx } = this;
    const a = Math.min(x0, x1);
    const b = Math.max(x0, x1);
    if (b < -4 || a > this.W + 4) return;
    const top = floorY - TUNNEL_H;
    ctx.fillStyle = '#0a0708';
    ctx.fillRect(a, top, b - a, TUNNEL_H);
    ctx.fillStyle = '#16100f';
    ctx.fillRect(a, top + 2, b - a, TUNNEL_H - 5);
    // timber sets every 14 px
    const start = Math.floor(a / 14) * 14;
    for (let x = start; x < b; x += 14) {
      if (x < a) continue;
      ctx.fillStyle = '#3a2414';
      ctx.fillRect(x, top, 2, TUNNEL_H - 1);
      ctx.fillStyle = '#6b4022';
      ctx.fillRect(x, top, 1, TUNNEL_H - 1);
    }
    ctx.fillStyle = '#4a2c16';
    ctx.fillRect(a, top, b - a, 2);
    ctx.fillStyle = '#7a4b28';
    ctx.fillRect(a, top, b - a, 1);
    // rail + ties
    ctx.fillStyle = '#2a1a10';
    for (let x = Math.floor(a / 4) * 4; x < b; x += 4) if (x >= a) ctx.fillRect(x, floorY - 1, 2, 1);
    ctx.fillStyle = '#8a93a3';
    ctx.fillRect(a, floorY - 2, b - a, 1);
    if (lanterns) {
      for (let x = Math.floor(a / 42) * 42 + 21; x < b; x += 42) {
        if (x < a) continue;
        ctx.fillStyle = '#2a2a2a';
        ctx.fillRect(x, top + 2, 1, 2);
        ctx.fillStyle = '#ffcf6a';
        ctx.fillRect(x - 1, top + 4, 3, 2);
        lights.push({ x, y: top + 5, r: 16, color: '#ffb547', glow: 0.22 });
      }
    }
  }

  // ------------------------------------------------------------ draw
  private draw(): void {
    const { ctx, W, H } = this;
    const b = Math.max(0, Math.min(1, this.camBlend));
    let camY = Math.round(lerp(this.surfaceCamY(), this.shaftCamY(), easeInOutCubic(b)));
    let shakeX = 0;
    if (this.shake > 0) {
      shakeX = Math.round((Math.random() - 0.5) * this.shake * 2);
      camY += Math.round((Math.random() - 0.5) * this.shake * 2);
    }
    this.camY = camY;
    const t = this.time;
    const lights: Light[] = [];
    const panX = Math.round(this.panX);
    const ride = this.ride;
    const { cx, half } = this.world.geom;
    const nextOx = ride ? ride.side * W - panX : 0;

    ctx.save();
    ctx.translate(-shakeX, 0);
    ctx.fillStyle = '#050304';
    ctx.fillRect(-8, 0, W + 16, H);
    // the Eternal Expanse behind bedrock's floating islands
    if (camY + H > GLIMPSE_Y) this.cosmos.draw(ctx, camY, t);

    // rock for the shaft we're in, and the one we're riding to
    this.drawRock(this.world, -panX, camY, lights);
    if (this.nextWorld && ride) this.drawRock(this.nextWorld, nextOx, camY, lights);

    // strike holes (current shaft only)
    for (const d of this.decals) {
      const y = Math.round(d.y - camY);
      const x = d.x - panX;
      if (y < -8 || y > H + 8) continue;
      ctx.fillStyle = '#050304';
      ctx.fillRect(x, y - 2, 4, 5);
      ctx.fillRect(x - 1, y - 1, 1, 3);
      ctx.fillStyle = '#1a1214';
      ctx.fillRect(x + 1, y - 1, 2, 3);
      ctx.fillStyle = '#000';
      ctx.fillRect(x + 4, y - 4, 1, 2);
      ctx.fillRect(x + 5, y - 5, 1, 1);
      ctx.fillRect(x + 4, y + 3, 1, 2);
    }

    // tunnel mouths in the shaft walls (and the long tunnel while riding)
    for (const m of this.mouths) {
      const fy = Math.round(m.y - camY);
      if (fy < -30 || fy > H + 30) continue;
      const wall = cx + m.side * half - panX + (m.side > 0 ? 0 : -1);
      const far = ride && m.side === ride.side ? nextOx + cx - ride.side * half : wall + m.side * (W * 0.6);
      this.drawTunnel(wall, far, fy, lights, !!ride || !m.theme);
      if (m.cart) drawMinecart(ctx, wall + m.side * CART_OFF, fy, t, false, this.cartLook);
      if (m.theme && !ride) {
        const sway = Math.sin(t * 1.6 + m.side) * 0.6;
        drawThemeSign(ctx, wall + m.side * 24, fy - TUNNEL_H - 19, m.theme.icon, m.theme.color, sway);
      }
    }
    if (ride && this.nextWorld) {
      // the docking mouth at the far shaft
      const fy = Math.round(cageWorldY(this.depth) + 2 - camY);
      const wall = nextOx + cx - ride.side * half + (ride.side > 0 ? -1 : 0);
      this.drawTunnel(wall, wall - ride.side * 4, fy, lights, false);
    }

    // cages: the one we leave and, while riding, the one we arrive at
    const cageY = Math.round(cageWorldY(this.depth) - camY);
    const drawCageAt = (ox: number, withMiner: boolean, sway: number) => {
      const fx = cx + ox + Math.round(sway);
      const wheelBottom = HEADFRAME_TOP + 1 - camY;
      const cableTop = Math.max(0, Math.min(Math.round(WHEEL_Y + 8 - camY), Math.round(wheelBottom)));
      drawCable(ctx, cx + ox, cableTop, cageY - 32, this.depth * PX_PER_M);
      drawCageBack(ctx, fx, cageY);
      let lamp = { lampX: fx, lampY: cageY - 16 };
      if (withMiner) {
        const bob = this.pose === 'idle' && Math.floor(t * 1.6) % 2 === 0 ? -1 : 0;
        lamp = drawMiner(ctx, fx - 3, cageY, this.pose, bob, Math.sin(t * 23) <= 0.92, 1, this.minerLook);
      }
      const lantern = drawCageFront(ctx, fx, cageY, t);
      return { lamp, lantern };
    };
    const inCage = !ride;
    const here = drawCageAt(-panX, inCage, this.sway);
    let lampX = here.lamp.lampX;
    let lampY = here.lamp.lampY;
    const lanterns = [here.lantern];
    if (ride) {
      const there = drawCageAt(nextOx, false, 0);
      lanterns.push(there.lantern);
      // where the miner is: hopping into the cart, rolling, hopping out
      const cartFrom = cx + ride.side * (half + CART_OFF) - panX;
      const cartTo = nextOx + cx - ride.side * (half + CART_OFF);
      const rollX = Math.round(lerp(cx + ride.side * (half + CART_OFF), ride.side * W + cx - ride.side * (half + CART_OFF), ride.roll)) - panX;
      const railY = cageY + 2;
      const facing = ride.side as 1 | -1;
      let mx: number;
      let my: number;
      let pose: Pose = 'ride';
      let inCart = true;
      if (ride.roll <= 0) {
        mx = lerp(cx - 3 - panX, cartFrom, ride.hop);
        my = lerp(cageY, railY - 4, ride.hop) - Math.sin(ride.hop * Math.PI) * 9;
        inCart = ride.hop >= 1;
        pose = inCart ? 'ride' : 'idle';
      } else if (ride.land <= 0) {
        mx = rollX;
        my = railY - 4 + (Math.floor(t * 18) % 2 === 0 ? 0 : -1);
      } else {
        mx = lerp(cartTo, nextOx + cx - 3, ride.land);
        my = lerp(railY - 4, cageY, ride.land) - Math.sin(ride.land * Math.PI) * 9;
        inCart = false;
        pose = 'idle';
      }
      const cartX = ride.roll <= 0 ? cartFrom : ride.land <= 0 ? rollX : cartTo;
      // a rider sits in the load: cargo goes behind the miner, the cart in front
      if (inCart) drawCartCargo(ctx, cartX, railY, this.cartLook);
      const m = drawMiner(ctx, Math.round(mx), Math.round(my), pose, 0, true, facing, this.minerLook);
      drawMinecart(ctx, cartX, railY, t, ride.roll > 0 && ride.roll < 1, this.cartLook, !inCart);
      if (!inCart && ride.land > 0) drawMinecart(ctx, cartTo, railY, t, false, this.cartLook);
      lampX = m.lampX;
      lampY = m.lampY;
      if (ride.roll > 0 && ride.roll < 1 && Math.random() < 0.5) {
        this.fx.add('spark', cartX + panX - ride.side * 8, railY - 1, { vx: -ride.side * 30, vy: -20, max: 0.25, color: '#ffcf6a' });
      }
    }
    const underground = camY + H > 0;
    if (underground) {
      lights.push({ x: lampX + 6, y: lampY + 4, r: 48, color: '#ffcf6a', glow: 0.1 });
      for (const l of lanterns) lights.push({ x: l.lx, y: l.ly, r: 18, color: '#ffb547', glow: 0.32 });
    }

    this.fx.draw(ctx, panX, camY, false, t);

    // darkness
    this.light.render(ctx, (y) => ambientAt((camY + y) / PX_PER_M), lights);

    // glow
    this.drawGlow(this.world, -panX, camY);
    if (this.nextWorld && ride) this.drawGlow(this.nextWorld, nextOx, camY);
    for (const d of this.decals) {
      const y = Math.round(d.y - camY);
      if (y < -8 || y > H + 8) continue;
      if (Math.sin(t * 4 + d.y) > 0.2) {
        ctx.fillStyle = d.color;
        ctx.fillRect(d.x + 1 - panX, y, 1, 1);
        if (d.tier >= 5) ctx.fillRect(d.x + 2 - panX, y - 1, 1, 1);
      }
    }
    ctx.fillStyle = '#fffbe0';
    ctx.fillRect(lampX, lampY - 1, 1, 2);
    ctx.fillStyle = '#ffcf6a';
    for (const l of lanterns) ctx.fillRect(l.lx - 1, l.ly - 1, 2, 3);

    this.fx.draw(ctx, panX, camY, true, t);
    ctx.restore();
  }

  zoneName(): string {
    return ZONES[zoneIndexAt(this.depth)].name;
  }
}
