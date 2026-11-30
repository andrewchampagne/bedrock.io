// The app controller: screens, the billboard loop, the fuse, Tunnels forks
// and rides, and results. The scene (canvas) and session (data) are driven
// from here.
//
// One board at a time: the player keeps naming answers from the Top 6. Each
// find pries a slot open and digs deeper (100, 200, 400 … m); the first miss
// or a burned-out fuse closes the board, reveals the rest and awards a gem.

import { BEDROCK_DEPTH, GUESS_SECONDS, MAX_DEPTH, TIERS, ZONES, zoneAt, zoneIndexAt } from '../config';
import { sfx } from '../audio';
import { categoryById, displayOf, toPromptDef, type Board } from '../data/boards';
import { GROUND_FRAC, Scene } from '../render/scene';
import { gemCanvas } from '../render/gemArt';
import { createLogo } from '../render/logo';
import { rockReveal, routeMap, rubbleIcon, themeBadge } from '../render/reveal';
import { dateKey, delveNumber, formatCountdown, msUntilNextDay } from '../logic/daily';
import { buildIndex, buildNearIndex, judgeGuess, normalize, type AnswerEntry, type PromptIndex } from '../logic/match';
import { hashString } from '../logic/rng';
import { currentStreak, loadOutfit, loadSettings, loadStats, saveOutfit, saveSettings, type Outfit, type RoundRecord, type Settings } from '../logic/storage';
import { cartLookFor, loadProgress, minerLookFor, newUnlocks, sanitizeOutfit } from '../logic/cosmetics';
import { FORK_AFTER, SHAFT_SIZES, sideArrow } from '../logic/tunnels';
import * as S from '../game/session';
import { clear, fmt, h } from './dom';
import { icon } from './icons';
import { confirmModal, isModalOpen, openCodex, openHelp, openSettings, openStats } from './modals';
import { openOutfitter } from './outfitter';
import { now } from './clock';

type Phase = 'title' | 'entering' | 'question' | 'closing' | 'reveal' | 'fork' | 'riding' | 'results';

const MISS_LINES = ['Nothing but rock.', 'Dud vein.', 'Not on this board.', "Fool's gold.", "The rock won't budge."];
const RANKS: Record<string, string> = {
  topsoil: 'Surface Scratcher', clay: 'Clay Digger', granite: 'Tunnel Rat', cascade: 'Falls Diver', crystal: 'Crystal Seeker',
  glowshroom: 'Spore Wanderer', hive: 'Hive Raider', magma: 'Magma Diver', pearl: 'Pearl Diver', diamond: 'Diamond Baron', bedrock: 'Bedrock Legend',
};

export function rankFor(depth: number): string {
  if (depth >= 25000) return 'Heart of Eternity';
  if (depth >= 15000) return 'Star Walker';
  return RANKS[zoneAt(depth).key] ?? 'Miner';
}

function modeTitle(s: S.Session): string {
  const t = S.isTunnels(s);
  if (s.rec.mode === 'daily') return t ? `Daily Tunnels #${s.rec.number}` : `Daily Delve #${s.rec.number}`;
  return t ? 'Practice Tunnels' : 'Practice Shaft';
}

/** One row per board, slots in rank order: 🟩 found, ⬛ missed. */
export function shareText(s: S.Session): string {
  const depth = S.sessionDepth(s);
  const t = S.isTunnels(s);
  const head = s.rec.mode === 'daily' ? `BEDROCK ${t ? 'Tunnels ' : ''}#${s.rec.number}` : `BEDROCK ${t ? 'Tunnels ' : ''}Practice`;
  const rows = s.rec.rounds.map((r, i) => {
    let row = '';
    for (let rank = 1; rank <= 6; rank++) row += r.found.includes(rank) ? '🟩' : '⬛';
    const fork = FORK_AFTER.indexOf(i + 1);
    if (t && fork >= 0 && s.rec.path?.[fork]) row += ` ${sideArrow(s.rec.path[fork])}`;
    return row;
  });
  const gems = S.sessionGems(s);
  return `${head} ⛏️ ${fmt(depth)}m\n${rows.join('\n')}\n${zoneAt(depth).name} · ${gems} gem${gems === 1 ? '' : 's'}`;
}

/** World seed for the shaft the session is currently in (0 = the classic). */
function worldSeedFor(s: S.Session): number {
  if (!S.isTunnels(s)) return 0;
  return (hashString(`${s.rec.seed}|${s.rec.shafts?.length ?? 1}`) % 9973) + 1;
}

const kindTag = (b: Board): string => {
  const year = b.asOf ? ` · ${b.asOf}` : '';
  if (b.kind === 'set') return 'Name all six';
  return b.kind === 'fan' ? `Fan favourites${year}` : `By the numbers${year}`;
};

interface HudRefs {
  root: HTMLElement;
  drum: HTMLElement[];
  gems: HTMLElement;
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

/** The billboard on screen and the pieces the loop updates. */
interface BoardView {
  def: Board;
  index: PromptIndex;
  near: PromptIndex | null;
  panel: HTMLElement;
  slots: HTMLElement[];
  foot: HTMLElement;
  form: HTMLElement;
  feedback: HTMLElement;
  nextChip: HTMLElement;
}

export class App {
  private ui = document.getElementById('ui')!;
  private toastEl = document.getElementById('toast')!;
  private scene: Scene;
  private settings: Settings = loadSettings();
  private outfit: Outfit = sanitizeOutfit(loadOutfit(), loadProgress());
  private session: S.Session | null = null;
  private phase: Phase = 'title';
  private hud: HudRefs | null = null;
  private board: BoardView | null = null;
  /** A "Did you mean…?" waiting for Enter (yes) or the No button. */
  private pending: { raw: string; options: AnswerEntry[] } | null = null;
  private deadline = 0;
  private timerRaf = 0;
  private lastWhole = 0;
  private fuseEl: HTMLElement | null = null;
  private timerNum: HTMLElement | null = null;
  private inputEl: HTMLInputElement | null = null;
  private revealAt = 0;
  private toastTimer = 0;
  private lastZoneShown = -1;
  private dockObserver: ResizeObserver | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.scene = new Scene(canvas);
    this.applySettings(this.settings);
    this.applyOutfit(this.outfit);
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

  // ------------------------------------------------------------ outfit
  private applyOutfit(o: Outfit): void {
    this.outfit = o;
    saveOutfit(o);
    this.scene.setOutfit(minerLookFor(o), cartLookFor(o));
    const fresh = newUnlocks(loadProgress(), o.seen).length > 0;
    document.querySelectorAll<HTMLElement>('.js-outfit').forEach((b) => b.classList.toggle('has-new', fresh));
  }

  private openOutfitter = () => {
    sfx.ui();
    openOutfitter(this.outfit, loadProgress(), (o) => this.applyOutfit(o));
  };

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

  /** Keep the cage in the open space between the HUD and the billboard. */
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
    // Opening (not just peeking) closes any board left open by a reload.
    const today = S.openDailySession(now(), kind);
    const no = today.rec.number || delveNumber(key);
    const noun = kind === 'tunnels' ? 'Tunnels' : 'Delve';
    let label = `Daily ${noun} #${no}`;
    let sub = kind === 'tunnels' ? 'Pick your way down · 7 boards' : 'Straight down · 7 boards';
    if (today.rec.finished) {
      label = `Today's ${noun.toLowerCase()} #${no}`;
      sub = 'Done for today. See your haul.';
    } else if (today.rec.rounds.length > 0 || (today.rec.path?.length ?? 0) > 0) {
      label = `Resume ${noun.toLowerCase()} #${no}`;
      sub = S.needsFork(today) ? 'Waiting at a fork' : `Board ${today.rec.rounds.length + 1} of 7 waiting`;
    }
    return h('button', {
      class: 'btn btn-primary btn-big', 'data-act': kind === 'tunnels' ? 'daily-tunnels' : 'daily',
      onclick: () => { sfx.ui(); this.startDaily(kind); },
    }, h('span', { class: 'btn-label' }, label), h('span', { class: 'btn-sub' }, sub));
  }

  private outfitButton(): HTMLElement {
    const fresh = newUnlocks(loadProgress(), this.outfit.seen).length > 0;
    return h('button', {
      class: `btn btn-small btn-outfit js-outfit${fresh ? ' has-new' : ''}`, 'data-act': 'outfitter', onclick: this.openOutfitter,
    }, h('span', { html: icon('helmet') }), 'Outfit', h('span', { class: 'new-dot', 'aria-label': 'New gear unlocked' }));
  }

  showTitle(instant = false): void {
    this.stopTimer();
    this.scene.celebrate(false);
    this.hud = null;
    this.board = null;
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
          h('p', { class: 'tagline' }, h('span', { class: 'tagline-chain left', 'aria-hidden': 'true' }), h('span', { class: 'tagline-chain right', 'aria-hidden': 'true' }), 'Dig the Top 6'),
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
              this.outfitButton(),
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
    if (S.needsFork(s)) void this.showFork();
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
    const drum = [0, 1, 2, 3, 4].map(() => h('span', { class: 'drum-d' }, '0'));
    const gemsEl = h('span', { class: 'stat-num' }, '0');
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
        h('ol', { class: 'pips', 'aria-label': 'Boards' }, pips),
        h('div', { class: 'hud-stats' },
          h('div', { class: 'hud-stat depth-stat', 'aria-label': 'Depth in metres' }, h('span', { class: 'stat-cap' }, 'Depth'), h('span', { class: 'drum' }, drum, h('small', null, 'm'))),
          h('div', { class: 'hud-stat' }, h('span', { class: 'stat-cap' }, 'Gems'), h('span', { class: 'stat-line' }, gemsEl)),
        ),
        h('div', { class: 'hud-buttons' },
          soundBtn,
          h('button', { class: 'icon-btn hud-help', 'aria-label': 'How to play', html: icon('help'), onclick: () => { if (this.phase === 'question' || this.phase === 'closing') return; sfx.ui(); openHelp(); } }),
          h('button', { class: 'icon-btn', 'aria-label': 'Back to title', html: icon('home'), onclick: () => this.quitToTitle() }),
        ),
      ),
      h('aside', { class: 'haul', 'aria-label': 'Gems dug up' }, h('div', { class: 'haul-cap' }, 'Haul'), h('ol', null, haul)),
      h('aside', { class: 'gauge', 'aria-hidden': 'true' }, h('div', { class: 'gauge-track' }, gaugeZones, gaugeMarker)),
      banner,
      dock,
    );
    this.hud = { root, drum, gems: gemsEl, pips, haul, gaugeMarker, gaugeLabel, gaugeNames, dock, banner, soundBtn, shaftLine };
    s.rec.rounds.forEach((r, i) => this.fillSlot(i, r));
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
      const cat = S.currentCategory(s);
      const n = s.rec.shafts?.length ?? 1;
      if (cat) this.hud.shaftLine.append(themeBadge(cat, 1), `Shaft ${n} · ${categoryById(cat).name}`);
    } else {
      this.hud.shaftLine.append(s.rec.mode === 'daily' ? 'Same 7 boards for everyone' : 'Random boards');
    }
  }

  /** HUD pip + haul gem for a finished board. */
  private fillSlot(i: number, r: RoundRecord): void {
    if (!this.hud) return;
    const pip = this.hud.pips[i];
    if (pip) pip.className = `${pip.className.replace(/ ?(done|current|tier-\d)/g, '')} done tier-${r.count}`;
    const slot = this.hud.haul[i];
    if (slot) {
      clear(slot);
      slot.className = `haul-slot filled tier-${r.count}`;
      const gem = S.gemOfRound(r);
      slot.appendChild(gem ? gemCanvas(gem, 2) : rubbleIcon(2));
    }
    if (this.session) this.hud.gems.textContent = String(S.sessionGems(this.session));
  }

  private updateDepth(m: number): void {
    if (!this.hud) return;
    const n = this.hud.drum.length;
    const digits = String(Math.max(0, Math.round(m))).padStart(n, '0').slice(-n);
    let lead = true;
    this.hud.drum.forEach((el, i) => {
      if (digits[i] !== '0' || i === n - 1) lead = false;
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
    if (!this.hud || (this.phase !== 'reveal' && this.phase !== 'question' && this.phase !== 'closing')) return;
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

  // ------------------------------------------------------------ the billboard
  private startQuestion(): void {
    const s = this.session;
    if (!s || !this.hud) return;
    if (S.isComplete(s)) {
      this.finish();
      return;
    }
    if (S.needsFork(s)) {
      void this.showFork();
      return;
    }
    const board = S.openBoard(s);
    if (!board) {
      this.finish();
      return;
    }
    const i = S.currentIndex(s);
    this.hud.pips.forEach((p, k) => p.classList.toggle('current', k === i));
    this.pending = null;

    const input = h('input', {
      class: 'answer-input', type: 'text', placeholder: window.innerWidth < 560 ? 'name one…' : 'name one of the six…', 'aria-label': `Top 6: ${board.q}`,
      autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', maxlength: '60',
    }) as HTMLInputElement;
    input.addEventListener('input', () => {
      sfx.key();
      if (this.pending && normalize(input.value) !== normalize(this.pending.raw)) this.clearPending();
    });
    const feedback = h('div', { class: 'feedback', 'aria-live': 'polite' });
    const fuse = h('div', { class: 'fuse-burn' }, h('span', { class: 'fuse-spark' }));
    const timerNum = h('span', { class: 'timer-num' }, String(GUESS_SECONDS));
    const nextChip = h('span', { class: 'next-chip', title: 'Depth for your next find' }, 'Next ', h('b', null, `▼${fmt(S.nextDig(s))}m`));
    const form = h('form', { class: 'answer-form', onsubmit: (e: Event) => { e.preventDefault(); this.submit(); } },
      input,
      h('button', { class: 'btn btn-primary btn-strike', type: 'submit', 'aria-label': 'Strike' }, h('span', { html: icon('pick') }), h('span', { class: 'strike-label' }, 'Strike')),
    );
    const coach = this.settings.seenHelp
      ? null
      : h('p', { class: 'coach' }, 'Name anything on the board. Every find digs twice as deep as the last. One miss and the board closes.');
    const slots = [1, 2, 3, 4, 5, 6].map((rank) =>
      h('li', { class: 'slot', 'data-rank': String(rank), 'aria-label': `Number ${rank}: boarded up` },
        h('span', { class: 'slot-plate', 'aria-hidden': 'true' }, String(rank)),
        h('span', { class: 'slot-window' },
          h('span', { class: 'slot-answer' }),
          h('span', { class: 'slot-gain' }),
          h('span', { class: 'slot-boards', 'aria-hidden': 'true' }, h('i', { class: 'plank top' }), h('i', { class: 'plank bottom' })),
        ),
      ),
    );
    const cat = S.isTunnels(s) ? S.currentCategory(s) : null;
    const foot = h('div', { class: 'board-foot' },
      h('div', { class: 'fuse-row' }, h('div', { class: 'fuse', 'aria-hidden': 'true' }, h('div', { class: 'fuse-rope' }, fuse)), nextChip),
      coach,
      form,
      feedback,
    );
    const panel = h('div', { class: `panel panel-prompt panel-board diff-${board.difficulty} kind-${board.kind} enter` },
      h('span', { class: 'board-chain left', 'aria-hidden': 'true' }),
      h('span', { class: 'board-chain right', 'aria-hidden': 'true' }),
      h('div', { class: 'panel-head' },
        h('span', { class: 'dig-no' }, `Board ${i + 1} of ${S.totalQuestions(s)}`,
          cat ? h('span', { class: 'dig-theme' }, ' · ', categoryById(cat).name) : null),
        h('span', { class: 'timer' }, h('span', { html: icon('lamp') }), timerNum),
      ),
      h('div', { class: 'board-title' },
        h('span', { class: 'board-plaque', 'aria-hidden': 'true' }, 'TOP', h('b', null, '6')),
        h('h2', { class: 'prompt-text board-q' }, board.q),
      ),
      h('div', { class: 'board-tag' }, kindTag(board)),
      h('ol', { class: 'board-slots', 'aria-label': 'The six answers' }, slots),
      foot,
    );
    const def = toPromptDef(board);
    this.board = { def: board, index: buildIndex(def), near: buildNearIndex(board.id, board.near), panel, slots, foot, form, feedback, nextChip };
    // A board resumed mid-way (same page, no reload) shows what's already up.
    for (const rank of S.foundOnBoard(s)) this.paintSlot(rank, displayOf(board.top[rank - 1]), null, 'open');

    this.dockPanel(panel);
    sfx.rumble(0.4);
    this.fuseEl = fuse;
    this.timerNum = timerNum;
    this.inputEl = input;
    this.setPhase('question');
    input.focus({ preventScroll: true });
    this.startTimer();
  }

  private startTimer(): void {
    this.stopTimer();
    this.deadline = performance.now() + GUESS_SECONDS * 1000 + 350;
    this.lastWhole = GUESS_SECONDS + 1;
    this.board?.panel.classList.remove('urgent');
    const tick = () => {
      if (this.phase !== 'question') return;
      const left = this.secondsLeft();
      if (this.fuseEl) this.fuseEl.style.width = `${(left / GUESS_SECONDS) * 100}%`;
      const whole = Math.ceil(left);
      if (whole !== this.lastWhole) {
        this.lastWhole = whole;
        if (this.timerNum) this.timerNum.textContent = String(whole);
        const urgent = whole <= 5;
        this.board?.panel.classList.toggle('urgent', urgent);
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
    return Math.max(0, Math.min(GUESS_SECONDS, (this.deadline - performance.now()) / 1000));
  }

  private stopTimer(): void {
    cancelAnimationFrame(this.timerRaf);
    this.timerRaf = 0;
  }

  private say(text: string | Node, cls = ''): void {
    if (!this.board) return;
    const fb = this.board.feedback;
    clear(fb);
    fb.className = `feedback ${cls}`.trim();
    fb.append(text);
    void fb.offsetWidth;
    fb.classList.add('bump');
  }

  private clearPending(): void {
    if (!this.pending) return;
    this.pending = null;
    if (this.board) {
      clear(this.board.feedback);
      this.board.feedback.className = 'feedback';
    }
  }

  private submit(): void {
    const s = this.session;
    const b = this.board;
    if (this.phase !== 'question' || !s || !b || !this.inputEl) return;
    const raw = this.inputEl.value.trim();
    if (!raw) return;
    // Enter again on an unchanged guess says yes to the suggestion.
    if (this.pending && normalize(this.pending.raw) === normalize(raw)) {
      this.acceptFind(this.pending.options[0], this.pending.raw);
      return;
    }
    const j = judgeGuess(b.index, raw, new Set(S.foundOnBoard(s)), b.near);
    switch (j.kind) {
      case 'empty':
        return;
      case 'hit':
        this.acceptFind(j.entry, raw);
        return;
      case 'confirm':
        this.askConfirm(raw, [j.entry]);
        return;
      case 'ambiguous':
        this.askConfirm(raw, j.options);
        return;
      case 'already':
        this.nudge(j.entry);
        return;
      case 'vague':
        sfx.ask();
        this.say('Close. Be more specific: which one?', 'ask');
        return;
      case 'miss':
        this.missBoard(raw, j.near);
        return;
    }
  }

  private askConfirm(raw: string, options: AnswerEntry[]): void {
    if (!this.board) return;
    this.pending = { raw, options };
    sfx.ask();
    const one = options.length === 1;
    const row = h('div', { class: 'ask-row' },
      one ? h('span', null, 'Did you mean ', h('b', null, options[0].display), '?') : h('span', null, 'Did you mean…'),
      ...options.map((o, k) =>
        h('button', { class: `btn btn-small${k === 0 ? ' btn-primary' : ''}`, type: 'button', 'data-ask': k === 0 ? 'yes' : 'alt', onclick: () => this.acceptFind(o, raw) },
          one ? 'Yes' : o.display, k === 0 ? h('kbd', null, ' ⏎') : null)),
      h('button', { class: 'btn btn-small', type: 'button', 'data-ask': 'no', onclick: () => this.missBoard(raw) }, one ? `No, keep “${raw}”` : 'Neither'),
    );
    this.say(row, 'ask');
    this.inputEl?.focus({ preventScroll: true });
  }

  /** Already on the board: flash it, no penalty. */
  private nudge(entry: AnswerEntry): void {
    if (!this.board || !this.inputEl) return;
    sfx.ui();
    const slot = this.board.slots[entry.tier - 1];
    slot.classList.remove('nudge');
    void slot.offsetWidth;
    slot.classList.add('nudge');
    this.say(`${entry.display} is already up. Try another.`, 'ask');
    this.inputEl.value = '';
  }

  /** Write an answer into a slot. mode 'pry' animates the boards off. */
  private paintSlot(rank: number, display: string, gain: number | null, mode: 'pry' | 'open' | 'missed', delay = 0): void {
    const slot = this.board?.slots[rank - 1];
    if (!slot) return;
    (slot.querySelector('.slot-answer') as HTMLElement).textContent = display;
    (slot.querySelector('.slot-gain') as HTMLElement).textContent = gain ? `▼${fmt(gain)}m` : '';
    slot.setAttribute('aria-label', `Number ${rank}: ${display}${mode === 'missed' ? ' (missed)' : ''}`);
    slot.style.setProperty('--delay', `${delay}ms`);
    if (mode === 'pry') {
      slot.classList.add('prying', 'fresh');
      this.board?.slots.forEach((o) => o !== slot && o.classList.remove('fresh'));
      window.setTimeout(() => {
        slot.classList.remove('prying');
        slot.classList.add('open');
      }, 720);
    } else slot.classList.add(mode);
  }

  private acceptFind(entry: AnswerEntry, raw: string): void {
    const s = this.session;
    const b = this.board;
    if (!s || !b || this.phase !== 'question') return;
    this.pending = null;
    const out = S.submitGuess(s, entry.tier, raw);
    if (out.rank === null) {
      this.nudge(entry);
      return;
    }
    const finds = S.foundOnBoard(s).length || 6;
    this.paintSlot(out.rank, entry.display, out.gain, 'pry');
    sfx.pry(finds);
    const t = TIERS[Math.min(6, finds) - 1];
    this.scene.strike(finds, [t.color, '#ffffff']);
    if (this.inputEl) this.inputEl.value = '';
    const typed = normalize(raw) !== normalize(entry.display) && !entry.keys.includes(normalize(raw));
    this.say(typed ? `+${fmt(out.gain)} m · “${entry.display}”` : `+${fmt(out.gain)} m`, 'good');
    window.setTimeout(() => {
      if (this.session !== s) return;
      sfx.rumble(Math.min(3.2, 0.6 + (out.gain / 1000) * 1.2));
      void this.scene.descend(out.depthAfter);
    }, 260);
    if (out.closed) {
      this.closeBoardUI(out.closed, 'clear');
      return;
    }
    b.nextChip.lastElementChild!.textContent = `▼${fmt(S.nextDig(s))}m`;
    b.nextChip.classList.remove('bump');
    void b.nextChip.offsetWidth;
    b.nextChip.classList.add('bump');
    this.startTimer();
    this.inputEl?.focus({ preventScroll: true });
  }

  private missBoard(raw: string, near?: { display: string; rank: number }): void {
    const s = this.session;
    if (!s || !this.board || this.phase !== 'question') return;
    this.pending = null;
    this.stopTimer();
    const out = S.submitGuess(s, null, raw);
    sfx.wrong();
    this.board.form.classList.remove('shake');
    void this.board.form.offsetWidth;
    this.board.form.classList.add('shake');
    if (near) this.say(this.board.def.kind === 'set' ? `${near.display} isn't one of the six.` : `${near.display} is #${near.rank}. Just off the board!`, 'near');
    else this.say(`“${raw}”: ${MISS_LINES[Math.floor(Math.random() * MISS_LINES.length)]}`);
    if (out.closed) this.closeBoardUI(out.closed, 'miss');
  }

  private timeout(): void {
    const s = this.session;
    if (this.phase !== 'question' || !s) return;
    this.pending = null;
    const closed = S.timeoutBoard(s, this.inputEl?.value.trim() ?? '');
    sfx.wrong();
    this.say('The fuse burned out.');
    this.closeBoardUI(closed, 'timeout');
  }

  /** The board is shut: show what was missed, then the gem. */
  private closeBoardUI(closed: S.BoardOutcome, why: 'miss' | 'timeout' | 'clear'): void {
    const s = this.session!;
    const b = this.board;
    this.stopTimer();
    this.setPhase('closing');
    if (!this.settings.seenHelp) this.applySettings({ ...this.settings, seenHelp: true });
    if (this.inputEl) {
      this.inputEl.disabled = true;
      this.inputEl.blur();
    }
    b?.foot.querySelectorAll('button').forEach((btn) => ((btn as HTMLButtonElement).disabled = true));
    const index = s.rec.rounds.length - 1;
    const r = closed.round;
    const missed = [1, 2, 3, 4, 5, 6].filter((rank) => !r.found.includes(rank));
    if (b) missed.forEach((rank, k) => this.paintSlot(rank, displayOf(b.def.top[rank - 1]), null, 'missed', 250 + k * 120));
    this.fillSlot(index, r);
    this.hud?.pips[index]?.classList.remove('current');
    if (r.count === 0) {
      sfx.caveIn();
      this.scene.caveIn();
    }
    const wait = why === 'clear' ? 900 : 650 + missed.length * 120;
    window.setTimeout(() => {
      if (this.session === s && this.phase === 'closing') this.showBoardResult(closed);
    }, wait);
  }

  /** Swap the fuse and input for the gem the board earned. */
  private showBoardResult(closed: S.BoardOutcome): void {
    const s = this.session!;
    const b = this.board;
    if (!b) return;
    const r = closed.round;
    const last = S.isComplete(s);
    const fork = S.needsFork(s);
    const tier = r.count > 0 ? TIERS[r.count - 1] : null;
    const next = h('button', { class: 'btn btn-primary btn-next', onclick: () => this.next() },
      last ? 'Surface report' : fork ? 'To the fork' : 'Next board', h('span', { html: icon('arrow') }));
    const near = b.def.near?.length
      ? h('div', { class: 'result-near' }, b.def.kind === 'set' ? 'Not on the board: ' : 'Just off the board: ', b.def.near.map(displayOf).join(' · '))
      : null;
    const strip = h('div', { class: `board-result tier-${r.count}` },
      h('div', { class: 'reveal-gem' }, closed.gem ? rockReveal(closed.gem, closed.depthAfter, 3) : rubbleIcon(4)),
      h('div', { class: 'result-body' },
        h('div', { class: 'result-head' },
          h('span', { class: 'tier-name' }, tier ? tier.name : 'Bust!'),
          h('span', { class: 'result-count' }, `${r.count} of 6`),
          h('span', { class: 'result-depth' }, `▼ ${fmt(r.depthGain)} m`),
        ),
        closed.gem
          ? h('div', { class: 'result-line' }, 'Unearthed ', h('b', null, closed.gem.name), closed.isNewGem ? h('span', { class: 'new-mark' }, ' new!') : null)
          : h('div', { class: 'result-line' }, 'Not a plank budged. No gem this time.'),
        near,
      ),
      next,
    );
    clear(b.foot);
    b.foot.append(strip);
    b.panel.classList.remove('urgent');
    this.setPhase('reveal');
    this.revealAt = performance.now();
    if (closed.gem) window.setTimeout(() => sfx.gem(r.count), 300);
    requestAnimationFrame(() => {
      next.focus({ preventScroll: true });
      this.updateFocus();
    });
  }

  private next(): void {
    if (this.phase !== 'reveal' || !this.session) return;
    if (performance.now() - this.revealAt < 350) return;
    sfx.ui();
    this.scene.hurry();
    this.board = null;
    if (S.isComplete(this.session)) this.finish();
    else if (S.needsFork(this.session)) void this.showFork();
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
    this.scene.openFork(categoryById(left), categoryById(right));
    sfx.zone();
    const choice = (side: S.Side, id: string) => {
      const c = categoryById(id);
      return h('button', { class: `fork-btn fork-${side === 'L' ? 'left' : 'right'}`, 'data-side': side, onclick: () => this.chooseTunnel(side) },
        side === 'L' ? h('span', { class: 'fork-arrow', html: icon('arrow') }) : null,
        themeBadge(id, 3),
        h('span', { class: 'fork-text' }, h('b', null, c.name), h('small', null, c.blurb)),
        side === 'R' ? h('span', { class: 'fork-arrow', html: icon('arrow') }) : null,
      );
    };
    const nextShaft = (s.rec.path?.length ?? 0) + 1;
    const digsAhead = SHAFT_SIZES[nextShaft] ?? 1;
    const panel = h('div', { class: 'panel panel-fork enter' },
      h('div', { class: 'panel-head' },
        h('span', null, 'A fork in the tunnels'),
        h('span', null, `${digsAhead} board${digsAhead > 1 ? 's' : ''} down each`),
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
    const cat = S.chooseTunnel(s, side);
    sfx.ui();
    this.setPhase('riding');
    this.dockPanel(h('div', { class: 'panel panel-ride enter' },
      themeBadge(cat, 3),
      h('span', { class: 'ride-text' }, `Riding to ${categoryById(cat).name}…`),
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
    } else if (this.phase === 'question' && e.key === 'Escape' && this.pending) {
      e.preventDefault();
      this.clearPending();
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
    if (s && (this.phase === 'question' || this.phase === 'closing')) {
      const ok = await confirmModal(
        'Leave the mine?',
        s.rec.mode === 'daily'
          ? 'This board is up. Leaving now closes it with what you have found so far. Your other progress is saved.'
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
    if (newUnlocks(loadProgress(), this.outfit.seen).length) window.setTimeout(() => this.toast('New gear in the Outfitter!', 2800), 1600);
  }

  private showResults(fresh: boolean): void {
    const s = this.session!;
    this.stopTimer();
    this.dockObserver?.disconnect();
    this.hud = null;
    this.board = null;
    const depth = S.sessionDepth(s);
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

    const rows = s.rec.rounds.map((r) => {
      const board = S.boardOfRound(r);
      const gem = S.gemOfRound(r);
      return h('li', { class: `round-row tier-${r.count}` },
        h('span', { class: 'round-gem' }, gem ? gemCanvas(gem, 2) : rubbleIcon(2)),
        h('span', { class: 'round-q', title: board?.q ?? '' }, board?.q ?? ''),
        h('span', { class: 'round-a' }, h('span', { class: 'found-pips', 'aria-label': `${r.count} of 6 found` },
          [1, 2, 3, 4, 5, 6].map((rank) => h('i', { class: r.found.includes(rank) ? 'on' : '' })))),
        h('span', { class: 'round-t' }, `${r.count}/6`),
        h('span', { class: 'round-p' }, `▼${fmt(r.depthGain)}`),
      );
    });

    const cart = h('div', { class: 'cart', 'aria-label': 'Your haul' },
      s.rec.rounds.map((r) => {
        const gem = S.gemOfRound(r);
        return h('span', { class: `cart-gem tier-${r.count}` }, gem ? gemCanvas(gem, 3) : rubbleIcon(3));
      }),
    );

    const share = async () => {
      sfx.ui();
      const ok = await copyText(shareText(s));
      this.toast(ok ? 'Copied to clipboard' : 'Could not copy');
    };

    const route = tunnels && s.rec.shafts?.length
      ? h('div', { class: 'route' },
          routeMap(s.rec.shafts, s.rec.path ?? [], 3),
          h('ol', { class: 'route-legend' },
            s.rec.shafts.map((c, i) => h('li', null, themeBadge(c, 1), `${categoryById(c).name}`,
              i < (s.rec.path?.length ?? 0) ? h('span', { class: 'route-turn' }, s.rec.path![i] === 'L' ? ' then left' : ' then right') : null)),
          ),
        )
      : null;

    const past = depth > BEDROCK_DEPTH ? `${fmt(depth - BEDROCK_DEPTH)} m into eternity` : null;
    const screen = h('section', { class: 'screen results-screen' },
      h('div', { class: 'panel results-panel enter' },
        h('div', { class: 'results-kicker' }, `${modeTitle(s)} · surface report`),
        h('div', { class: 'results-hero' },
          h('div', { class: 'big-depth' }, bigDepth, h('small', null, 'm')),
          h('div', { class: `results-zone zone-${zone.key}` }, zone.name, past ? h('small', null, ` · ${past}`) : null),
          h('div', { class: 'results-meta' },
            h('span', null, 'Gems ', h('b', null, String(S.sessionGems(s)))),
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

/** Depth gauge: the road to bedrock on a square-root scale over the top 88%
 *  so the shallow strata stay visible; endless bedrock on a log tail. */
export function gaugeY(m: number): number {
  const d = Math.max(0, m);
  if (d <= BEDROCK_DEPTH) return 0.88 * Math.sqrt(d / BEDROCK_DEPTH);
  const tail = Math.log1p((d - BEDROCK_DEPTH) / 4000) / Math.log1p((MAX_DEPTH - BEDROCK_DEPTH) / 4000);
  return 0.88 + 0.12 * Math.min(1, tail);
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
