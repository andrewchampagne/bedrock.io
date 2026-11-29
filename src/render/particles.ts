// Pixel particles in world space: rock chips, sparks, gem sparkles, dust,
// embers, drips, smoke and fireflies.

export type ParticleKind = 'chip' | 'spark' | 'sparkle' | 'dust' | 'ember' | 'drip' | 'smoke' | 'firefly' | 'rock' | 'streak' | 'bat';

interface P {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
  /** Drawn after the darkness layer (glows in the dark). */
  emissive: boolean;
  floorY?: number;
  onLand?: () => void;
  seed: number;
}

const MAX = 420;

export class Particles {
  private list: P[] = [];

  get count(): number {
    return this.list.length;
  }

  clear(kind?: ParticleKind): void {
    this.list = kind ? this.list.filter((p) => p.kind !== kind) : [];
  }

  add(kind: ParticleKind, x: number, y: number, o: Partial<Omit<P, 'kind' | 'x' | 'y'>> = {}): void {
    if (this.list.length >= MAX) this.list.shift();
    const emissive = o.emissive ?? (kind === 'spark' || kind === 'sparkle' || kind === 'ember' || kind === 'firefly');
    this.list.push({
      kind, x, y, vx: o.vx ?? 0, vy: o.vy ?? 0, life: 0, max: o.max ?? 1, color: o.color ?? '#fff', size: o.size ?? 1,
      emissive, floorY: o.floorY, onLand: o.onLand, seed: Math.random(),
    });
  }

  burst(kind: ParticleKind, x: number, y: number, n: number, colors: string[], speed: number, o: Partial<P> = {}): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.65);
      this.add(kind, x, y, {
        ...o,
        vx: Math.cos(a) * s + (o.vx ?? 0),
        vy: Math.sin(a) * s + (o.vy ?? 0),
        color: colors[(Math.random() * colors.length) | 0],
        max: (o.max ?? 0.8) * (0.6 + Math.random() * 0.6),
      });
    }
  }

  update(dt: number, time: number): void {
    const keep: P[] = [];
    for (const p of this.list) {
      p.life += dt;
      if (p.life >= p.max) continue;
      switch (p.kind) {
        case 'chip':
        case 'rock':
          p.vy += 260 * dt;
          break;
        case 'spark':
          p.vy += 120 * dt;
          p.vx *= 0.96;
          break;
        case 'sparkle':
          p.vx *= 0.92;
          p.vy = p.vy * 0.92 - 6 * dt;
          break;
        case 'dust':
          p.vx += Math.sin(time * 0.7 + p.seed * 20) * 2 * dt;
          break;
        case 'ember':
          p.vx += Math.sin(time * 3 + p.seed * 10) * 8 * dt;
          break;
        case 'drip':
          p.vy += 220 * dt;
          break;
        case 'smoke':
          p.vx += 3 * dt;
          break;
        case 'firefly':
          p.vx = Math.sin(time * 0.8 + p.seed * 30) * 6;
          p.vy = Math.cos(time * 0.6 + p.seed * 17) * 4;
          break;
        case 'streak':
          break;
        case 'bat':
          p.vy = Math.sin(time * 9 + p.seed * 20) * 14;
          break;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.floorY !== undefined && p.y >= p.floorY) {
        p.onLand?.();
        continue;
      }
      keep.push(p);
    }
    this.list = keep;
  }

  draw(ctx: CanvasRenderingContext2D, camX: number, camY: number, emissive: boolean, time: number): void {
    for (const p of this.list) {
      if (p.emissive !== emissive) continue;
      const x = Math.round(p.x - camX);
      const y = Math.round(p.y - camY);
      const t = p.life / p.max;
      switch (p.kind) {
        case 'sparkle': {
          const on = Math.sin(time * 18 + p.seed * 40) > -0.3;
          ctx.fillStyle = p.color;
          if (t < 0.6 && on) {
            ctx.fillRect(x, y - 1, 1, 3);
            ctx.fillRect(x - 1, y, 3, 1);
            ctx.fillStyle = '#fff';
            ctx.fillRect(x, y, 1, 1);
          } else if (on) ctx.fillRect(x, y, 1, 1);
          break;
        }
        case 'smoke': {
          const s = Math.round(p.size + t * 3);
          ctx.globalAlpha = 0.5 * (1 - t);
          ctx.fillStyle = p.color;
          ctx.fillRect(x - (s >> 1), y - (s >> 1), s, s);
          ctx.globalAlpha = 1;
          break;
        }
        case 'dust':
          ctx.globalAlpha = Math.sin(Math.PI * t) * 0.8;
          ctx.fillStyle = p.color;
          ctx.fillRect(x, y, 1, 1);
          ctx.globalAlpha = 1;
          break;
        case 'firefly':
          if (Math.sin(time * 2.4 + p.seed * 50) > 0.1) {
            ctx.fillStyle = p.color;
            ctx.fillRect(x, y, 1, 1);
          }
          break;
        case 'streak':
          ctx.globalAlpha = 0.6 * (1 - t);
          ctx.fillStyle = p.color;
          ctx.fillRect(x, y, 1, p.size);
          ctx.globalAlpha = 1;
          break;
        case 'ember':
          ctx.fillStyle = t > 0.7 ? '#a8301a' : p.color;
          ctx.fillRect(x, y, 1, 1);
          break;
        case 'bat': {
          // two-frame flap: wings up (v) / wings down (^)
          ctx.fillStyle = p.color;
          ctx.fillRect(x - 1, y, 3, 2);
          if (Math.floor(time * 12 + p.seed * 8) % 2 === 0) {
            ctx.fillRect(x - 3, y - 1, 2, 1);
            ctx.fillRect(x + 2, y - 1, 2, 1);
          } else {
            ctx.fillRect(x - 3, y + 1, 2, 1);
            ctx.fillRect(x + 2, y + 1, 2, 1);
          }
          ctx.fillStyle = '#c84a3a';
          ctx.fillRect(x, y, 1, 1);
          break;
        }
        default:
          ctx.fillStyle = p.color;
          ctx.fillRect(x, y, p.size, p.size);
      }
    }
  }
}
