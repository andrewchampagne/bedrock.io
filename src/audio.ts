// Chiptune sound effects, synthesized live with the Web Audio API: square and
// triangle oscillators plus filtered noise. No audio files.

type Wave = OscillatorType;

const NOTE = (semi: number) => 440 * Math.pow(2, semi / 12);
// A minor pentatonic-ish ladder for gem chimes, climbing with rarity
const CHIME = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24];

class Sfx {
  muted = false;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  /** Must be called from a user gesture (browsers block autoplay). */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.55;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.02);
  }

  private get ready(): boolean {
    return !!this.ctx && !!this.master && !this.muted && this.ctx.state === 'running';
  }

  private tone(freq: number, dur: number, wave: Wave = 'square', vol = 0.15, slideTo?: number, delay = 0): void {
    if (!this.ready) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.master!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, freq: number, type: BiquadFilterType = 'lowpass', delay = 0, freqTo?: number, attack = 0.005): void {
    if (!this.ready || !this.noiseBuf) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (freqTo) f.frequency.exponentialRampToValueAtTime(freqTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.master!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  /** Typing tick. */
  key(): void {
    this.tone(1100 + Math.random() * 500, 0.02, 'square', 0.025);
  }

  /** Wrong answer: a dull thud off the rock. */
  wrong(): void {
    this.tone(160, 0.16, 'square', 0.12, 70);
    this.noise(0.12, 0.18, 700);
  }

  /** Pickaxe meets stone. */
  strike(): void {
    this.noise(0.07, 0.35, 2400, 'bandpass');
    this.tone(1900, 0.08, 'triangle', 0.16, 1300, 0.01);
    this.tone(3100, 0.05, 'square', 0.04, undefined, 0.01);
  }

  /** Boards pried off a billboard slot: a wooden crack, then a rising note
   *  that climbs with each find on the board. */
  pry(find: number): void {
    this.noise(0.09, 0.3, 900, 'bandpass', 0, 400);
    this.tone(220, 0.05, 'square', 0.08, 140);
    this.tone(NOTE(find * 2), 0.12, 'triangle', 0.08, undefined, 0.08);
    this.tone(NOTE(find * 2 + 7), 0.14, 'square', 0.05, undefined, 0.14);
  }

  /** "Did you mean…?" — a questioning two-note blip. */
  ask(): void {
    this.tone(NOTE(7), 0.06, 'square', 0.05);
    this.tone(NOTE(12), 0.09, 'triangle', 0.05, undefined, 0.07);
  }

  /** Gem chime: more notes, higher and brighter for rarer tiers. */
  gem(tier: number): void {
    const n = 2 + tier;
    const base = -2 + tier * 2;
    for (let i = 0; i < n; i++) {
      const semi = base + CHIME[Math.min(CHIME.length - 1, i)];
      this.tone(NOTE(semi), 0.18, i % 2 ? 'square' : 'triangle', tier >= 5 ? 0.09 : 0.08, undefined, i * 0.065);
    }
    if (tier >= 6) {
      for (let i = 0; i < 8; i++) this.tone(NOTE(base + 24 + (i % 2) * 3), 0.07, 'triangle', 0.05, undefined, n * 0.065 + i * 0.05);
    }
  }

  /** Cage descending: low filtered rumble with a cable whine. */
  rumble(seconds: number): void {
    const d = Math.max(0.4, seconds);
    this.noise(d, 0.22, 140, 'lowpass', 0, 90, 0.15);
    this.tone(55, d, 'triangle', 0.08, 42);
    if (d > 1) this.tone(880, d * 0.8, 'sine', 0.012, 620, 0.1);
  }

  /** Fuse ran out. */
  caveIn(): void {
    this.noise(1.1, 0.45, 1200, 'lowpass', 0, 90);
    for (let i = 0; i < 4; i++) this.tone(70 - i * 8, 0.25, 'triangle', 0.22, 35, 0.12 + i * 0.16);
  }

  /** Final-seconds tick of the fuse. */
  tick(urgent: boolean): void {
    this.tone(urgent ? 1050 : 780, 0.05, 'square', 0.07);
    this.noise(0.04, 0.05, 6000, 'highpass');
  }

  /** New stratum: a low, mysterious chord. */
  zone(): void {
    [0, 3, 7].forEach((s, i) => this.tone(NOTE(s - 24), 0.9, 'square', 0.04, undefined, i * 0.04));
    this.tone(NOTE(12 - 24), 0.9, 'triangle', 0.05, undefined, 0.2);
  }

  /** Menu blip. */
  ui(): void {
    this.tone(660, 0.035, 'square', 0.05);
    this.tone(990, 0.04, 'square', 0.04, undefined, 0.035);
  }

  /** Delve complete. */
  fanfare(): void {
    const seq = [0, 4, 7, 12, 7, 12, 16];
    seq.forEach((s, i) => this.tone(NOTE(s), i === seq.length - 1 ? 0.5 : 0.12, 'square', 0.07, undefined, i * 0.11));
    this.tone(NOTE(-12), 0.9, 'triangle', 0.08, undefined, 0.66);
  }

  /** Minecart through a tunnel: rail clacks over a low roll. */
  cart(seconds: number): void {
    const d = Math.max(0.5, seconds);
    this.noise(d, 0.12, 220, 'lowpass', 0, 160, 0.2);
    for (let t = 0.3; t < d - 0.2; t += 0.22) {
      this.noise(0.03, 0.12, 2600, 'bandpass', t);
      this.tone(170, 0.05, 'square', 0.03, 120, t + 0.11);
    }
  }

  /** A water drip somewhere in the dark. */
  drip(): void {
    this.tone(1500 + Math.random() * 400, 0.09, 'sine', 0.035, 500);
  }
}

export const sfx = new Sfx();
