// The app controller: screens, the round loop, the fuse timer, reveals,
// Tunnels forks and rides, and results. The scene (canvas) and session (data)
// are driven from here.

import { MAX_DEPTH, ROUND_SECONDS, TIERS, ZONES, zoneAt, zoneIndexAt } from '../config';
import { sfx } from '../audio';
import { themeById, type ThemeId } from '../data/themes';
import { GROUND_FRAC, Scene } from '../render/scene';
import { gemCanvas } from '../render/gemArt';
import { createLogo } from '../render/logo';
import { rockReveal, routeMap, rubbleIcon, themeBadge } from '../render/reveal';
import { dateKey, delveNumber, formatCountdown, msUntilNextDay } from '../logic/daily';
import { buildIndex, matchDetailed, parseEntries, type AnswerEntry, type MatchHow, type PromptDef } from '../logic/match';
import { hashString, mulberry32, shuffled } from '../logic/rng';
import { currentStreak, loadSettings, loadStats, saveSettings, type RoundRecord, type Settings } from '../logic/storage';
import { FORK_AFTER, SHAFT_SIZES, sideArrow } from '../logic/tunnels';
import * as S from '../game/session';
import { clear, fmt, h } from './dom';
import { icon } from './icons';
import { confirmModal, isModalOpen, openCodex, openHelp, openSettings, openStats } from './modals';
import { now } from './clock';

type Phase = 'title' | 'entering' | 'question' | 'reveal' | 'fork' | 'riding' | 'results';

const WRONG_LINES = ['Nothing but rock.', 'Dud vein.', 'Just dirt.', 'Not on the map.', "Fool's gold.", "The rock won't budge."];
const RANKS = ['Surface Scratcher', 'Clay Digger', 'Tunnel Rat', 'Slate Delver', 'Crystal Seeker', 'Magma Diver', 'Bedrock Baron'];

export function rankFor(depth: number): string {
  return depth >= MAX_DEPTH ? 'Heart of the World' : RANKS[zoneIndexAt(depth)];
}

function modeTitle(s: S.Session): string {
  const t = S.isTunnels(s);
  if (s.rec.mode === 'daily') return t ? `Daily Tunnels #${s.rec.number}` : `Daily Delve #${s.rec.number}`;
  return t ? 'Practice Tunnels' : 'Practice Shaft';
}

export function shareText(s: S.Session): string {
  const depth = S.sessionDepth(s);
  const t = S.isTunnels(s);
  const head = s.rec.mode === 'daily' ? `BEDROCK ${t ? 'Tunnels ' : ''}#${s.rec.number}` : `BEDROCK ${t ? 'Tunnels ' : ''}Practice`;
  let squares = '';
  s.rec.rounds.forEach((r, i) => {
    squares += r.tier ? TIERS[r.tier - 1].emoji : '⬛';
    const fork = FORK_AFTER.indexOf(i + 1);
    if (t && fork >= 0 && s.rec.path?.[fork]) squares += sideArrow(s.rec.path[fork]);
  });
  return `${head} ⛏️ ${fmt(depth)}m\n${squares}\nScore ${fmt(S.sessionScore(s))} · ${zoneAt(depth).name}`;
}

/** World seed for the shaft the session is currently in (0 = the classic). */
function worldSeedFor(s: S.Session): number {
  if (!S.isTunnels(s)) return 0;
  return (hashString(`${s.rec.seed}|${s.rec.shafts?.length ?? 1}`) % 9973) + 1;
}

interface HudRefs {
  root: HTMLElement;
  drum: HTMLElement[];
  score: HTMLElement;
  pips: HTMLElement[];
  haul: HTMLElement[];
  gaugeMarker: HTMLElement;
  gaugeLabel: HTMLElement;
  gaugeNames: HTMLElement[];
  dock: HTMLElement;
  banner: HTMLElement;
  soundBtn: HTMLButtonElement;
  shaftLine: HTMLElement;
}

export class App {
  private ui = document.getElementById('ui')!;
  private toastEl = document.getElementById('toast')!;
  private scene: Scene;
  private settings: Settings = loadSettings();
  private session: S.Session | null = null;
  private phase: Phase = 'title';
  private hud: HudRefs | null = null;
  private deadline = 0;
  private timerRaf = 0;
  private lastWhole = 0;
  private fuseEl: HTMLElement | null = null;
  private timerNum: HTMLElement | null = null;
  private inputEl: HTMLInputElement | null = null;
  private revealAt = 0;
  private shownScore = 0;
  private toastTimer = 0;
  private lastZoneShown = -1;
  private dockObserver: ResizeObserver | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.scene = new Scene(canvas);
    this.applySettings(this.settings);
    this.scene.onDepth = (m) => this.updateDepth(m);
    this.scene.onZone = (z) => this.zoneBanner(z);
    this.scene.onDrip = () => sfx.drip();
    document.addEventListener('keydown', (e) => this.onKey(e));
    document.addEventListener('pointerdown', () => sfx.unlock(), { once: true });
    document.addEventListener('keydown', () => sfx.unlock(), { once: true });
    window.addEventListener('resize', () => this.updateFocus());
    window.setInterval(() => this.tickCountdowns(), 1000);
    this.showTitle(true);
  }

  /** Dev-only: exposed on window.__bedrock for visual checks. */
  get debugScene(): Scene {
    return this.scene;
  }

  // ------------------------------------------------------------ settings
  private applySettings(s: Settings): void {
    this.settings = s;
    saveSettings(s);
    sfx.setMuted(s.muted);
    document.body.classList.toggle('crt-on', s.crt);
    const ico = icon(s.muted ? 'soundOff' : 'soundOn');
    if (this.hud) this.hud.soundBtn.innerHTML = ico;
    document.querySelectorAll<HTMLElement>('.js-sound').forEach((b) => (b.innerHTML = ico));
  }

  private toggleSound = () => {
    this.applySettings({ ...this.settings, muted: !this.settings.muted });
    sfx.ui();
  };

  // ------------------------------------------------------------ helpers
  private todayKey(): string {
    return dateKey(now());
  }

  toast(text: string, ms = 1800): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), ms);
  }

  private tickCountdowns(): void {
    const els = document.querySelectorAll<HTMLElement>('.js-countdown');
    if (!els.length) return;
    const ms = msUntilNextDay(now());
    els.forEach((el) => (el.textContent = formatCountdown(ms)));
  }

  private setPhase(p: Phase): void {
    this.phase = p;
    document.body.dataset.phase = p;
  }

  private setScreen(node: HTMLElement, phase: Phase): void {
    this.dockObserver?.disconnect();
    clear(this.ui);
    this.ui.appendChild(node);
    this.setPhase(phase);
  }

  /** Keep the cage in the open space between the HUD and the answer panel. */
  private updateFocus(): void {
    if (!this.hud) return;
    const hudBottom = this.hud.root.querySelector('.hud')?.getBoundingClientRect().bottom ?? 80;
    const dockTop = this.hud.dock.getBoundingClientRect().top || window.innerHeight * 0.7;
    const dpr = window.devicePixelRatio || 1;
    const cageCss = (32 * this.scene.scale) / dpr;
    const mid = (hudBottom + dockTop) / 2;
    this.scene.setFocus((mid + cageCss / 2) / window.innerHeight);
  }

  private dockPanel(panel: HTMLElement): void {
    if (!this.hud) return;
    clear(this.hud.dock);
    this.hud.dock.appendChild(panel);
    requestAnimationFrame(() => this.updateFocus());
  }

  // ------------------------------------------------------------ title
  private dailyButton(kind: S.DelveKind): HTMLElement {
    const key = this.todayKey();
    // Opening (not just peeking) applies the reload-means-cave-in rule first.
    const today = S.openDailySession(now(), kind);
    const no = today.rec.number || delveNumber(key);
    const noun = kind === 'tunnels' ? 'Tunnels' : 'Delve';
    let label = `Daily ${noun} #${no}`;
    let sub = kind === 'tunnels' ? 'Pick your way down · 7 digs' : 'Straight down · 7 digs';
    if (today.rec.finished) {
      label = `Today's ${noun.toLowerCase()} #${no}`;
      sub = 'Done for today. See your haul.';
    } else if (today.rec.rounds.length > 0 || (today.rec.path?.length ?? 0) > 0) {
      label = `Resume ${noun.toLowerCase()} #${no}`;
      sub = S.needsFork(today) ? 'Waiting at a fork' : `Dig ${today.rec.rounds.length + 1} of 7 waiting`;
    }
    return h('button', {
      class: 'btn btn-primary btn-big', 'data-act': kind === 'tunnels' ? 'daily-tunnels' : 'daily',
      onclick: () => { sfx.ui(); this.startDaily(kind); },
    }, h('span', { class: 'btn-label' }, label), h('span', { class: 'btn-sub' }, sub));
  }

  showTitle(instant = false): void {
    this.stopTimer();
    this.scene.celebrate(false);
    this.hud = null;
    this.session = null;
    if (instant) this.scene.showSurfaceInstant();
    else void this.scene.exitToSurface();

    const key = this.todayKey();
    const streak = Math.max(currentStreak(loadStats('shaft'), key), currentStreak(loadStats('tunnels'), key));
    const logo = createLogo();
    const screen = h('section', { class: 'screen title-screen', style: { '--ground': `${GROUND_FRAC * 100}%` } },
      h('div', { class: 'title-top' },
        h('button', { class: 'icon-btn js-sound', 'aria-label': 'Toggle sound', html: icon(this.settings.muted ? 'soundOff' : 'soundOn'), onclick: this.toggleSound }),
        h('button', { class: 'icon-btn', 'aria-label': 'Settings', html: icon('gear'), onclick: () => { sfx.ui(); openSettings({ ...this.settings }, (s) => this.applySettings(s)); } }),
      ),
      h('div', { class: 'title-wrap' },
        h('div', { class: 'title-sky' },
          h('h1', { class: 'logo', 'aria-label': 'Bedrock' }, logo.el),
          h('p', { class: 'tagline' }, 'The daily dig for rare answers'),
        ),
        h('div', { class: 'title-ground' },
          h('nav', { class: 'menu' },
            h('div', { class: 'mode-grid' },
              h('section', { class: 'mode-card' },
                h('h2', { class: 'mode-title' }, 'The Shaft'),
                this.dailyButton('shaft'),
                h('button', { class: 'btn btn-small', 'data-act': 'practice', onclick: () => { sfx.ui(); this.startPractice('shaft'); } }, h('span', { html: icon('pick') }), 'Practice'),
              ),
              h('section', { class: 'mode-card' },
                h('h2', { class: 'mode-title' }, 'The Tunnels'),
                this.dailyButton('tunnels'),
                h('button', { class: 'btn btn-small', 'data-act': 'practice-tunnels', onclick: () => { sfx.ui(); this.startPractice('tunnels'); } }, h('span', { html: icon('pick') }), 'Practice'),
              ),
            ),
            h('div', { class: 'menu-row' },
              h('button', { class: 'btn btn-small', onclick: () => { sfx.ui(); openCodex(); } }, h('span', { html: icon('gem') }), 'Codex'),
              h('button', { class: 'btn btn-small', onclick: () => { sfx.ui(); openStats(this.todayKey()); } }, h('span', { html: icon('stats') }), 'Stats'),
              h('button', { class: 'btn btn-small', onclick: () => { sfx.ui(); openHelp(); } }, h('span', { html: icon('help') }), 'How to'),
            ),
          ),
          h('footer', { class: 'title-foot' },
            streak > 0 ? h('span', { class: 'streak' }, h('span', { html: icon('flame') }), `${streak} day streak`) : null,
            h('span', null, 'Next dig in ', h('span', { class: 'js-countdown' }, formatCountdown(msUntilNextDay(now())))),
          ),
        ),
      ),
    );
    this.setScreen(screen, 'title');
  }

  // ------------------------------------------------------------ start
  startDaily(kind: S.DelveKind = 'shaft'): void {
    const s = S.openDailySession(now(), kind);
    this.session = s;
    if (S.isComplete(s)) {
      this.scene.setWorldSeed(worldSeedFor(s));
      this.scene.setDepthInstant(S.sessionDepth(s));
      void this.scene.enterShaft();
      this.showResults(false);
      return;
    }
    void this.enterGame();
  }

  startPractice(kind: S.DelveKind = 'shaft'): void {
    this.scene.celebrate(false);
    this.session = S.openPracticeSession(kind);
    void this.enterGame();
  }

  private async enterGame(): Promise<void> {
    const s = this.session!;
    this.scene.resetDecals();
    this.scene.setWorldSeed(worldSeedFor(s));
    this.buildGameScreen(s);
    this.setPhase('entering');
    const depth = S.sessionDepth(s);
    this.scene.setDepthInstant(depth);
    this.updateDepth(depth);
    await this.scene.enterShaft();
    if (this.session !== s) return;
    if (S.needsFork(s)) this.showFork();
    else this.startQuestion();
  }

  // ------------------------------------------------------------ HUD
  private buildGameScreen(s: S.Session): void {
    const total = S.totalQuestions(s);
    const pips: HTMLElement[] = [];
    const haul: HTMLElement[] = [];
    const tunnels = S.isTunnels(s);
    for (let i = 0; i < total; i++) {
      const gap = tunnels && FORK_AFTER.includes(i + 1) ? ' fork-after' : '';
      pips.push(h('li', { class: `pip-slot${gap}` }, h('i', { class: 'pip' })));
      haul.push(h('li', { class: 'haul-slot' }));
    }
    const drum = [0, 1, 2, 3].map(() => h('span', { class: 'drum-d' }, '0'));
    const scoreEl = h('span', { class: 'stat-num' }, '0');
    const gaugeMarker = h('div', { class: 'gauge-marker' });
    const gaugeLabel = h('span', { class: 'gauge-label' }, h('span', null, '0m'), h('small', null, ZONES[0].name));
    gaugeMarker.appendChild(gaugeLabel);
    const soundBtn = h('button', { class: 'icon-btn', 'aria-label': 'Toggle sound', html: icon(this.settings.muted ? 'soundOff' : 'soundOn'), onclick: this.toggleSound }) as HTMLButtonElement;
    const banner = h('div', { class: 'zone-banner', 'aria-live': 'polite' });
    const dock = h('div', { class: 'dock' });
    const shaftLine = h('span', { class: 'sign-sub' });

    const gaugeNames: HTMLElement[] = [];
    const gaugeZones = ZONES.map((z, i) => {
      const top = gaugeY(z.top);
      const bottom = i + 1 < ZONES.length ? gaugeY(ZONES[i + 1].top) : 1;
      const name = h('span', { class: 'gauge-zone-name' }, z.name);
      gaugeNames.push(name);
      return h('div', { class: `gauge-zone zone-${z.key}`, style: { top: `${top * 100}%`, height: `${(bottom - top) * 100}%` }, title: z.name }, name);
    });

    const root = h('section', { class: `screen game-screen ${tunnels ? 'is-tunnels' : 'is-shaft'}` },
      h('header', { class: 'hud' },
        h('div', { class: 'hud-sign' },
          h('span', { class: 'sign-chain left', 'aria-hidden': 'true' }),
          h('span', { class: 'sign-chain right', 'aria-hidden': 'true' }),
          h('div', { class: 'sign-plank' },
            h('span', { class: 'sign-title' }, modeTitle(s)),
            shaftLine,
          ),
        ),
        h('ol', { class: 'pips', 'aria-label': 'Digs' }, pips),
        h('div', { class: 'hud-stats' },
          h('div', { class: 'hud-stat depth-stat', 'aria-label': 'Depth in metres' }, h('span', { class: 'stat-cap' }, 'Depth'), h('span', { class: 'drum' }, drum, h('small', null, 'm'))),
          h('div', { class: 'hud-stat' }, h('span', { class: 'stat-cap' }, 'Score'), h('span', { class: 'stat-line' }, scoreEl)),
        ),
        h('div', { class: 'hud-buttons' },
          soundBtn,
          h('button', { class: 'icon-btn hud-help', 'aria-label': 'How to play', html: icon('help'), onclick: () => { if (this.phase === 'question') return; sfx.ui(); openHelp(); } }),
          h('button', { class: 'icon-btn', 'aria-label': 'Back to title', html: icon('home'), onclick: () => this.quitToTitle() }),
        ),
      ),
      h('aside', { class: 'haul', 'aria-label': 'Gems dug up' }, h('div', { class: 'haul-cap' }, 'Haul'), h('ol', null, haul)),
      h('aside', { class: 'gauge', 'aria-hidden': 'true' }, h('div', { class: 'gauge-track' }, gaugeZones, gaugeMarker)),
      banner,
      dock,
    );
    this.hud = { root, drum, score: scoreEl, pips, haul, gaugeMarker, gaugeLabel, gaugeNames, dock, banner, soundBtn, shaftLine };
    s.rec.rounds.forEach((r, i) => this.fillSlot(i, r));
    this.shownScore = S.sessionScore(s);
    scoreEl.textContent = fmt(this.shownScore);
    this.lastZoneShown = -1;
    this.updateShaftLine();
    this.setScreen(root, 'entering');
    this.dockObserver = new ResizeObserver(() => this.updateFocus());
    this.dockObserver.observe(dock);
  }

  private updateShaftLine(): void {
    const s = this.session;
    if (!this.hud || !s) return;
    clear(this.hud.shaftLine);
    if (S.isTunnels(s)) {
      const theme = S.currentTheme(s);
      const n = s.rec.shafts?.length ?? 1;
      if (theme) this.hud.shaftLine.append(themeBadge(theme, 1), `Shaft ${n} · ${themeById(theme).name}`);
    } else {
      this.hud.shaftLine.append(s.rec.mode === 'daily' ? 'Same 7 digs for everyone' : 'Random digs');
    }
  }

  private fillSlot(i: number, r: RoundRecord): void {
    if (!this.hud) return;
    const pip = this.hud.pips[i];
    if (pip) pip.className = `${pip.className.replace(/ ?(done|current|tier-\d)/g, '')} done tier-${r.tier}`;
    const slot = this.hud.haul[i];
    if (slot) {
      clear(slot);
      slot.className = `haul-slot filled tier-${r.tier}`;
      const gem = S.gemOfRound(r);
      slot.appendChild(gem ? gemCanvas(gem, 2) : rubbleIcon(2));
    }
  }

  private updateDepth(m: number): void {
    if (!this.hud) return;
    const digits = String(Math.max(0, Math.round(m))).padStart(4, '0').slice(-4);
    let lead = true;
    this.hud.drum.forEach((el, i) => {
      if (digits[i] !== '0' || i === 3) lead = false;
      el.textContent = digits[i];
      el.classList.toggle('lead', lead);
    });
    this.hud.gaugeMarker.style.top = `${gaugeY(m) * 100}%`;
    const z = zoneIndexAt(m);
    this.hud.gaugeLabel.firstChild!.textContent = `${fmt(m)}m`;
    if (z !== this.lastZoneShown) {
      this.lastZoneShown = z;
      (this.hud.gaugeLabel.lastChild as HTMLElement).textContent = ZONES[z].name;
      this.hud.gaugeNames.forEach((el, i) => el.classList.toggle('near', i === z + 1));
    }
  }

  private zoneBanner(z: number): void {
    if (!this.hud || (this.phase !== 'reveal' && this.phase !== 'question')) return;
    const zone = ZONES[z];
    const b = this.hud.banner;
    clear(b);
    b.className = `zone-banner zone-${zone.key}`;
    b.append(h('span', { class: 'zone-banner-cap' }, 'Now entering'), h('span', { class: 'zone-banner-name' }, zone.name));
    void b.offsetWidth;
    b.classList.add('show');
    sfx.zone();
    window.setTimeout(() => b.classList.remove('show'), 2600);
  }

  private animateScore(to: number): void {
    if (!this.hud) return;
    const el = this.hud.score;
    const from = this.shownScore;
    this.shownScore = to;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 700);
      el.textContent = fmt(from + (to - from) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ------------------------------------------------------------ question
  private startQuestion(): void {
    const s = this.session;
    if (!s || !this.hud) return;
    if (S.isComplete(s)) {
      this.finish();
      return;
    }
    if (S.needsFork(s)) {
      this.showFork();
      return;
    }
    const i = S.currentIndex(s);
    const prompt = s.prompts[i];
    S.markActive(s, i);
    this.hud.pips.forEach((p, k) => p.classList.toggle('current', k === i));

    const input = h('input', {
      class: 'answer-input', type: 'text', placeholder: 'type a rare answer…', 'aria-label': prompt.text,
      autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', maxlength: '60',
    }) as HTMLInputElement;
    input.addEventListener('input', () => sfx.key());
    const feedback = h('div', { class: 'feedback', 'aria-live': 'polite' });
    const tried = h('ul', { class: 'tried' });
    const fuse = h('div', { class: 'fuse-burn' }, h('span', { class: 'fuse-spark' }));
    const timerNum = h('span', { class: 'timer-num' }, String(ROUND_SECONDS));
    const form = h('form', { class: 'answer-form', onsubmit: (e: Event) => { e.preventDefault(); this.submit(input, feedback, tried); } },
      input,
      h('button', { class: 'btn btn-primary btn-strike', type: 'submit', 'aria-label': 'Strike' }, h('span', { html: icon('pick') }), h('span', { class: 'strike-label' }, 'Strike')),
    );
    const coach = this.settings.seenHelp
      ? null
      : h('p', { class: 'coach' }, 'Type anything that fits. The rarer the answer, the deeper you dig. Wrong guesses just bounce off.');
    const tunnels = S.isTunnels(s);
    const theme = tunnels ? S.currentTheme(s) : null;
    const panel = h('div', { class: 'panel panel-prompt enter' },
      h('div', { class: 'panel-head' },
        h('span', { class: 'dig-no' }, `Dig ${i + 1} of ${S.totalQuestions(s)}`,
          theme ? h('span', { class: 'dig-theme' }, ' · ', themeById(theme).name) : null),
        h('span', { class: 'timer' }, h('span', { html: icon('lamp') }), timerNum),
      ),
      h('h2', { class: 'prompt-text' }, prompt.text),
      h('div', { class: 'fuse', 'aria-hidden': 'true' }, h('div', { class: 'fuse-rope' }, fuse)),
      coach,
      form,
      feedback,
      tried,
    );
    this.dockPanel(panel);
    this.fuseEl = fuse;
    this.timerNum = timerNum;
    this.inputEl = input;
    this.setPhase('question');
    input.focus({ preventScroll: true });
    this.startTimer();
  }

  private startTimer(): void {
    this.stopTimer();
    this.deadline = performance.now() + ROUND_SECONDS * 1000 + 350;
    this.lastWhole = ROUND_SECONDS + 1;
    const tick = () => {
      if (this.phase !== 'question') return;
      const left = this.secondsLeft();
      if (this.fuseEl) this.fuseEl.style.width = `${(left / ROUND_SECONDS) * 100}%`;
      const whole = Math.ceil(left);
      if (whole !== this.lastWhole) {
        this.lastWhole = whole;
        if (this.timerNum) this.timerNum.textContent = String(whole);
        const urgent = whole <= 5;
        this.hud?.dock.querySelector('.panel-prompt')?.classList.toggle('urgent', urgent);
        if (urgent && whole > 0) sfx.tick(whole <= 3);
      }
      if (left <= 0) {
        this.timeout();
        return;
      }
      this.timerRaf = requestAnimationFrame(tick);
    };
    this.timerRaf = requestAnimationFrame(tick);
  }

  private secondsLeft(): number {
    return Math.max(0, Math.min(ROUND_SECONDS, (this.deadline - performance.now()) / 1000));
  }

  private stopTimer(): void {
    cancelAnimationFrame(this.timerRaf);
    this.timerRaf = 0;
  }

  private submit(input: HTMLInputElement, feedback: HTMLElement, tried: HTMLElement): void {
    if (this.phase !== 'question' || !this.session) return;
    const raw = input.value.trim();
    if (!raw) return;
    const prompt = this.session.prompts[S.currentIndex(this.session)];
    const res = matchDetailed(buildIndex(prompt), raw);
    if (res.ambiguous) {
      sfx.ui();
      feedback.className = 'feedback ask';
      feedback.textContent = `Did you mean ${res.ambiguous[0].display} or ${res.ambiguous[1].display}?`;
      return;
    }
    if (!res.entry) {
      sfx.wrong();
      feedback.className = 'feedback';
      feedback.textContent = WRONG_LINES[Math.floor(Math.random() * WRONG_LINES.length)];
      void feedback.offsetWidth;
      feedback.classList.add('bump');
      const form = input.closest('form');
      form?.classList.remove('shake');
      void form?.offsetWidth;
      form?.classList.add('shake');
      tried.prepend(h('li', null, raw));
      while (tried.children.length > 4) tried.lastElementChild?.remove();
      input.value = '';
      return;
    }
    this.lockIn(res.entry, raw, this.secondsLeft(), res.how);
  }

  private timeout(): void {
    if (this.phase !== 'question') return;
    this.lockIn(null, this.inputEl?.value.trim() ?? '', 0);
  }

  private lockIn(hit: AnswerEntry | null, raw: string, secondsLeft: number, how?: MatchHow): void {
    const s = this.session!;
    this.stopTimer();
    this.setPhase('reveal');
    if (!this.settings.seenHelp) this.applySettings({ ...this.settings, seenHelp: true });
    const index = S.currentIndex(s);
    const prompt = s.prompts[index];
    const out = S.recordAnswer(s, hit, raw, secondsLeft);
    this.inputEl?.blur();
    if (out.round.tier > 0) {
      sfx.strike();
      const g = out.gem!.pal;
      this.scene.strike(out.round.tier, [g.l, g.m, g.w]);
    } else {
      sfx.caveIn();
      this.scene.caveIn();
    }
    this.fillSlot(index, out.round);
    this.hud?.pips[index]?.classList.remove('current');
    this.showReveal(prompt, out, how);
    this.animateScore(S.sessionScore(s));
    window.setTimeout(() => {
      if (this.session !== s) return;
      const dist = out.depthAfter - out.depthBefore;
      sfx.rumble(Math.min(3.2, 0.7 + (dist / 1000) * 1.9));
      void this.scene.descend(out.depthAfter);
    }, out.round.tier > 0 ? 650 : 900);
  }

  private showReveal(prompt: PromptDef, out: S.AnswerOutcome, how?: MatchHow): void {
    if (!this.hud) return;
    const s = this.session!;
    const r = out.round;
    const last = S.isComplete(s);
    const fork = S.needsFork(s);
    const tier = r.tier > 0 ? TIERS[r.tier - 1] : null;
    const { common, deep } = otherAnswers(prompt, r.answer, s.rec.key);
    const next = h('button', { class: 'btn btn-primary btn-next', onclick: () => this.next() },
      last ? 'Surface report' : fork ? 'To the fork' : 'Dig deeper', h('span', { html: icon('arrow') }));
    const typedDiffers = r.answer && (how === 'typo' || how === 'sound' || how === 'words');

    const gemBox = h('div', { class: 'reveal-gem' }, out.gem ? rockReveal(out.gem, out.depthBefore, 4) : rubbleIcon(5));
    const panel = h('div', { class: `panel panel-reveal tier-${r.tier} enter` },
      gemBox,
      h('div', { class: 'reveal-body' },
        tier
          ? h('div', { class: 'tier-banner' },
              h('span', { class: 'tier-name' }, tier.name),
              h('span', { class: 'tier-pips' }, TIERS.map((t) => h('i', { class: t.id <= tier.id ? 'on' : '' }))),
            )
          : h('div', { class: 'tier-banner cave' }, h('span', { class: 'tier-name' }, 'Cave-in!')),
        r.answer
          ? h('div', { class: 'reveal-answer' }, `“${r.answer}”`, r.tier === 6 ? h('span', { class: 'motherlode-note' }, ' one in a bedrock') : null)
          : h('div', { class: 'reveal-answer muted' }, 'The fuse burned out.'),
        typedDiffers ? h('div', { class: 'typed' }, `you typed “${r.input}”`) : null,
        out.gem
          ? h('div', { class: 'reveal-gemname' }, 'Unearthed ', h('b', null, out.gem.name), out.isNewGem ? h('span', { class: 'new-mark' }, ' new!') : null)
          : h('div', { class: 'reveal-gemname' }, 'Rubble everywhere. The cage slips a little.'),
        h('div', { class: 'reveal-gains' },
          h('span', { class: 'gain gain-pts' }, `+${r.points} pts`),
          r.bonus ? h('span', { class: 'gain gain-bonus' }, `+${r.bonus} quick`) : null,
          h('span', { class: 'gain gain-depth' }, `▼ ${fmt(r.depthGain)} m`),
        ),
        h('div', { class: 'others' },
          h('div', null, h('b', null, 'Most dug '), common.join(' · ')),
          deep.length ? h('div', null, h('b', null, 'Deep cuts '), deep.join(' · ')) : null,
        ),
      ),
      next,
    );
    this.dockPanel(panel);
    this.revealAt = performance.now();
    if (out.gem) window.setTimeout(() => sfx.gem(r.tier), 420);
    requestAnimationFrame(() => next.focus({ preventScroll: true }));
  }

  private next(): void {
    if (this.phase !== 'reveal' || !this.session) return;
    if (performance.now() - this.revealAt < 350) return;
    sfx.ui();
    this.scene.hurry();
    if (S.isComplete(this.session)) this.finish();
    else if (S.needsFork(this.session)) this.showFork();
    else this.startQuestion();
  }

  // ------------------------------------------------------------ tunnels
  private async showFork(): Promise<void> {
    const s = this.session;
    if (!s || !this.hud) return;
    this.setPhase('entering');
    // open the tunnel mouths where the cage actually stops
    await this.scene.settled();
    if (this.session !== s || !this.hud) return;
    const [left, right] = S.forkChoices(s);
    this.scene.openFork(themeById(left), themeById(right));
    sfx.zone();
    const choice = (side: S.Side, theme: ThemeId) => {
      const t = themeById(theme);
      return h('button', { class: `fork-btn fork-${side === 'L' ? 'left' : 'right'}`, 'data-side': side, onclick: () => this.chooseTunnel(side) },
        side === 'L' ? h('span', { class: 'fork-arrow', html: icon('arrow') }) : null,
        themeBadge(theme, 3),
        h('span', { class: 'fork-text' }, h('b', null, t.name), h('small', null, t.blurb)),
        side === 'R' ? h('span', { class: 'fork-arrow', html: icon('arrow') }) : null,
      );
    };
    const nextShaft = (s.rec.path?.length ?? 0) + 1;
    const digsAhead = SHAFT_SIZES[nextShaft] ?? 1;
    const panel = h('div', { class: 'panel panel-fork enter' },
      h('div', { class: 'panel-head' },
        h('span', null, 'A fork in the tunnels'),
        h('span', null, `${digsAhead} dig${digsAhead > 1 ? 's' : ''} down each`),
      ),
      h('div', { class: 'fork-choices' }, choice('L', left), choice('R', right)),
      h('p', { class: 'fork-hint' }, 'Pick a cart: click, or press ← / →'),
    );
    this.dockPanel(panel);
    this.setPhase('fork');
    requestAnimationFrame(() => (panel.querySelector('.fork-left') as HTMLElement | null)?.focus({ preventScroll: true }));
  }

  private async chooseTunnel(side: S.Side): Promise<void> {
    const s = this.session;
    if (!s || this.phase !== 'fork') return;
    const theme = S.chooseTunnel(s, side);
    sfx.ui();
    this.setPhase('riding');
    this.dockPanel(h('div', { class: 'panel panel-ride enter' },
      themeBadge(theme, 3),
      h('span', { class: 'ride-text' }, `Riding to ${themeById(theme).name}…`),
      h('button', { class: 'btn btn-small', onclick: () => this.scene.hurry() }, 'Skip'),
    ));
    sfx.cart(3.2);
    await this.scene.rideTo(side === 'L' ? -1 : 1, worldSeedFor(s));
    if (this.session !== s || (this.phase as Phase) !== 'riding') return;
    this.updateShaftLine();
    this.startQuestion();
  }

  private onKey(e: KeyboardEvent): void {
    if (isModalOpen()) return;
    if (this.phase === 'reveal' && e.key === 'Enter') {
      e.preventDefault();
      this.next();
    } else if (this.phase === 'fork') {
      const k = e.key.toLowerCase();
      if (k === 'arrowleft' || k === 'a') {
        e.preventDefault();
        void this.chooseTunnel('L');
      } else if (k === 'arrowright' || k === 'd') {
        e.preventDefault();
        void this.chooseTunnel('R');
      }
    } else if (this.phase === 'riding' && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      this.scene.hurry();
    }
  }

  private async quitToTitle(): Promise<void> {
    const s = this.session;
    const practiceUnfinished = s && s.rec.mode === 'practice' && !S.isComplete(s);
    if (s && this.phase === 'question') {
      const ok = await confirmModal(
        'Leave the mine?',
        s.rec.mode === 'daily'
          ? 'This dig is already underway. Leaving now will cave it in. Your other progress is saved.'
          : 'Your practice run will be lost.',
        'Leave',
      );
      if (!ok) {
        this.inputEl?.focus();
        return;
      }
    } else if (practiceUnfinished && this.phase !== 'entering') {
      const ok = await confirmModal('Leave the mine?', 'Your practice run will be lost.', 'Leave');
      if (!ok) return;
    }
    sfx.ui();
    this.showTitle();
  }

  // ------------------------------------------------------------ results
  private finish(): void {
    const s = this.session!;
    S.finishSession(s);
    this.showResults(true);
  }

  private showResults(fresh: boolean): void {
    const s = this.session!;
    this.stopTimer();
    this.dockObserver?.disconnect();
    this.hud = null;
    const depth = S.sessionDepth(s);
    const score = S.sessionScore(s);
    const zone = zoneAt(depth);
    const tunnels = S.isTunnels(s);
    const bigDepth = h('span', { class: 'big-depth-num' }, fmt(fresh ? 0 : depth));
    if (fresh) {
      sfx.fanfare();
      this.scene.celebrate(true);
      const t0 = performance.now();
      const step = (t: number) => {
        const p = Math.min(1, (t - t0) / 1400);
        bigDepth.textContent = fmt(depth * (1 - Math.pow(1 - p, 3)));
        if (p < 1 && bigDepth.isConnected) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
      window.setTimeout(() => (bigDepth.textContent = fmt(depth)), 1600);
    }

    const rows = s.rec.rounds.map((r, i) => {
      const prompt = s.prompts[i];
      const gem = S.gemOfRound(r);
      return h('li', { class: `round-row tier-${r.tier}` },
        h('span', { class: 'round-gem' }, gem ? gemCanvas(gem, 2) : rubbleIcon(2)),
        h('span', { class: 'round-q' }, prompt?.text.replace(/^Name (an? |something you'd find at )/i, '') ?? ''),
        h('span', { class: 'round-a' }, r.answer ?? 'cave-in'),
        h('span', { class: 'round-t' }, r.tier ? TIERS[r.tier - 1].name : '—'),
        h('span', { class: 'round-p' }, `+${r.points + r.bonus}`),
      );
    });

    const cart = h('div', { class: 'cart', 'aria-label': 'Your haul' },
      s.rec.rounds.map((r) => {
        const gem = S.gemOfRound(r);
        return h('span', { class: `cart-gem tier-${r.tier}` }, gem ? gemCanvas(gem, 3) : rubbleIcon(3));
      }),
    );

    const share = async () => {
      sfx.ui();
      const ok = await copyText(shareText(s));
      this.toast(ok ? 'Copied to clipboard' : 'Could not copy');
    };

    const route = tunnels && s.rec.shafts?.length
      ? h('div', { class: 'route' },
          routeMap(s.rec.shafts as ThemeId[], s.rec.path ?? [], 3),
          h('ol', { class: 'route-legend' },
            (s.rec.shafts as ThemeId[]).map((t, i) => h('li', null, themeBadge(t, 1), `${themeById(t).name}`,
              i < (s.rec.path?.length ?? 0) ? h('span', { class: 'route-turn' }, s.rec.path![i] === 'L' ? ' then left' : ' then right') : null)),
          ),
        )
      : null;

    const screen = h('section', { class: 'screen results-screen' },
      h('div', { class: 'panel results-panel enter' },
        h('div', { class: 'results-kicker' }, `${modeTitle(s)} · surface report`),
        h('div', { class: 'results-hero' },
          h('div', { class: 'big-depth' }, bigDepth, h('small', null, 'm')),
          h('div', { class: `results-zone zone-${zone.key}` }, depth >= MAX_DEPTH ? 'True bedrock' : zone.name),
          h('div', { class: 'results-meta' },
            h('span', null, 'Score ', h('b', null, fmt(score))),
            h('span', null, 'Rank ', h('b', null, rankFor(depth))),
          ),
        ),
        route,
        h('div', { class: 'cart-wrap' }, cart),
        h('ol', { class: 'round-list' }, rows),
        h('div', { class: 'results-actions' },
          h('button', { class: 'btn btn-primary', onclick: share }, h('span', { html: icon('share') }), 'Share'),
          h('button', { class: 'btn', onclick: () => { sfx.ui(); this.startPractice(S.kindOf(s)); } }, h('span', { html: icon('pick') }), 'Practice'),
          h('button', { class: 'btn btn-small', onclick: () => { sfx.ui(); openCodex(); } }, h('span', { html: icon('gem') }), 'Codex'),
          h('button', { class: 'btn btn-small', onclick: () => { sfx.ui(); openStats(this.todayKey(), S.kindOf(s)); } }, h('span', { html: icon('stats') }), 'Stats'),
          h('button', { class: 'btn btn-small', onclick: () => { sfx.ui(); this.showTitle(); } }, h('span', { html: icon('home') }), 'Title'),
        ),
        s.rec.mode === 'daily'
          ? h('div', { class: 'next-delve' }, 'Next dig in ', h('span', { class: 'js-countdown' }, formatCountdown(msUntilNextDay(now()))))
          : null,
      ),
    );
    this.setScreen(screen, 'results');
  }
}

/** Non-linear depth gauge so the shallow strata stay visible. */
export function gaugeY(m: number): number {
  return Math.sqrt(Math.max(0, Math.min(MAX_DEPTH, m)) / MAX_DEPTH);
}

function otherAnswers(prompt: PromptDef, picked: string | null, key: string): { common: string[]; deep: string[] } {
  const entries = parseEntries(prompt).filter((e) => e.display !== picked);
  const common = entries.filter((e) => e.tier <= 2).slice(0, 3).map((e) => e.display);
  const rand = mulberry32(hashString(`${prompt.id}:${key}`));
  const deep = shuffled(entries.filter((e) => e.tier >= 5), rand).slice(0, 3).map((e) => e.display);
  return { common, deep };
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = h('textarea', { style: { position: 'fixed', opacity: '0' } }) as HTMLTextAreaElement;
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
