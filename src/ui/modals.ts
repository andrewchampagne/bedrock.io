// Modal dialogs: How to play, Gem Codex, Stats, Settings, Confirm.

import { CAVE_IN, TIERS, ZONES } from '../config';
import { GEMS, type GemDef } from '../data/gems';
import { gemCanvas } from '../render/gemArt';
import { currentStreak, loadCodex, loadStats, type DelveKind, type Settings } from '../logic/storage';
import { sfx } from '../audio';
import { clear, fmt, h } from './dom';
import { icon } from './icons';

interface ModalOpts {
  title: string;
  body: Node;
  cls?: string;
  onClose?: () => void;
  footer?: Node;
}

let openCount = 0;

export function isModalOpen(): boolean {
  return openCount > 0;
}

export function openModal(opts: ModalOpts): () => void {
  const root = document.getElementById('modal-root')!;
  const prevFocus = document.activeElement as HTMLElement | null;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    openCount--;
    document.removeEventListener('keydown', onKey, true);
    wrap.classList.add('closing');
    setTimeout(() => wrap.remove(), 160);
    prevFocus?.focus?.();
    opts.onClose?.();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  };
  const closeBtn = h('button', { class: 'icon-btn modal-close', 'aria-label': 'Close', html: icon('close'), onclick: () => { sfx.ui(); close(); } });
  const dialog = h('div', { class: `modal panel ${opts.cls ?? ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': opts.title },
    h('header', { class: 'modal-head' }, h('h2', { class: 'modal-title' }, opts.title), closeBtn),
    h('div', { class: 'modal-body' }, opts.body),
    opts.footer ? h('footer', { class: 'modal-foot' }, opts.footer) : null,
  );
  const wrap = h('div', { class: 'modal-wrap', onclick: (e: Event) => { if (e.target === wrap) close(); } }, dialog);
  root.appendChild(wrap);
  openCount++;
  document.addEventListener('keydown', onKey, true);
  requestAnimationFrame(() => (dialog.querySelector('.btn-primary') as HTMLElement | null ?? closeBtn).focus());
  return close;
}

// ------------------------------------------------------------ how to play
export function openHelp(onDone?: () => void): void {
  const tierRows = TIERS.map((t) =>
    h('li', { class: `tier-row tier-${t.id}` },
      h('span', { class: 'tier-swatch' }),
      h('span', { class: 'tier-name' }, t.name),
      h('span', { class: 'tier-pts' }, `${t.points} PTS`),
      h('span', { class: 'tier-depth' }, `+${fmt(t.depth)} M`),
    ),
  );
  let close: () => void = () => {};
  const go = h('button', { class: 'btn btn-primary', onclick: () => { sfx.ui(); close(); } }, h('span', { html: icon('pick') }), "LET'S DIG");
  const body = h('div', { class: 'help' },
    h('ol', { class: 'help-steps' },
      h('li', null, h('b', null, '7 DIGS A DAY. '), 'Each one is a prompt like ', h('em', null, '“Name a fruit.”'), ' Type any answer that fits.'),
      h('li', null, h('b', null, 'GO RARE. '), 'Obvious answers barely scratch the surface. The fewer people who would say it, the deeper you dig.'),
      h('li', null, h('b', null, 'MIND THE FUSE. '), '20 seconds per dig. Wrong guesses just bounce off the rock, so keep swinging. If the fuse burns out: ', h('span', { class: 'cave-in-text' }, 'CAVE-IN.')),
      h('li', null, h('b', null, 'STRIKE GEMS. '), 'Every answer unearths a gem. Deeper strata hide fancier gems. Fill your Codex.'),
      h('li', null, h('b', null, 'OR TAKE THE TUNNELS. '), 'Every other dig you reach a fork: ride the left or right cart to a new shaft with its own theme. Same scoring, same depth.'),
    ),
    h('ul', { class: 'tier-table' }, tierRows),
    h('p', { class: 'help-foot' }, 'Seven Motherlodes reach 7,000 m: true bedrock. A new Daily Delve opens at midnight.'),
  );
  close = openModal({ title: 'HOW TO DIG', body, cls: 'modal-help', onClose: onDone, footer: go });
}

// ------------------------------------------------------------ codex
function zoneRangeForVariant(v: number): string {
  if (v === 0) return `${ZONES[0].name} & ${ZONES[1].name}`;
  if (v === 1) return `${ZONES[2].name} & ${ZONES[3].name}`;
  if (v === 2) return `${ZONES[4].name} & ${ZONES[5].name}`;
  return ZONES[6].name;
}

export function openCodex(): void {
  const codex = loadCodex();
  const found = GEMS.filter((g) => codex[g.id]).length;
  const detail = h('div', { class: 'codex-detail' });
  const showDetail = (g: GemDef) => {
    clear(detail);
    const have = codex[g.id];
    detail.append(
      h('div', { class: 'codex-detail-art' }, gemCanvas(g, 6, !have)),
      h('div', { class: 'codex-detail-text' },
        h('div', { class: `tier-tag tier-${g.tier}` }, TIERS[g.tier - 1].name),
        h('h3', null, have ? g.name : '???'),
        h('p', { class: 'lore' }, have ? g.lore : 'Not yet unearthed.'),
        h('p', { class: 'where' }, h('b', null, 'FOUND IN: '), zoneRangeForVariant(g.variant)),
        have ? h('p', { class: 'where' }, h('b', null, 'DUG UP: '), `×${have.count} · first on ${have.first}`) : null,
      ),
    );
  };
  const grid = h('div', { class: 'codex-grid' },
    TIERS.map((t) =>
      h('div', { class: `codex-row tier-${t.id}` },
        h('div', { class: 'codex-row-label' }, t.name),
        GEMS.filter((g) => g.tier === t.id).map((g) => {
          const have = !!codex[g.id];
          return h('button', {
            class: `codex-cell ${have ? 'found' : 'missing'}`,
            'aria-label': have ? g.name : 'Undiscovered gem',
            onclick: () => { sfx.ui(); showDetail(g); },
          }, gemCanvas(g, 3, !have), h('span', { class: 'codex-name' }, have ? g.name : '???'));
        }),
      ),
    ),
  );
  const first = GEMS.find((g) => codex[g.id]) ?? GEMS[0];
  showDetail(first);
  openModal({
    title: `GEM CODEX · ${found}/${GEMS.length}`,
    body: h('div', { class: 'codex' }, grid, detail),
    cls: 'modal-codex',
  });
}

// ------------------------------------------------------------ stats
export function openStats(todayKey: string, kind: DelveKind = 'shaft'): void {
  let close: () => void = () => {};
  const tab = (k: DelveKind, label: string) =>
    h('button', { class: `tab${k === kind ? ' on' : ''}`, 'aria-pressed': k === kind ? 'true' : 'false', onclick: () => { if (k === kind) return; sfx.ui(); close(); openStats(todayKey, k); } }, label);
  const tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': 'Mode' }, tab('shaft', 'Daily Delve'), tab('tunnels', 'Daily Tunnels'));
  close = openModal({ title: 'MINER STATS', body: h('div', null, tabs, statsBody(todayKey, kind)), cls: 'modal-stats' });
}

function statsBody(todayKey: string, kind: DelveKind): HTMLElement {
  const s = loadStats(kind);
  const streak = currentStreak(s, todayKey);
  const avg = s.played ? Math.round(s.totalScore / s.played) : 0;
  const totalAnswers = s.tierCounts.reduce((a, b) => a + b, 0);
  const maxCount = Math.max(1, ...s.tierCounts);
  const bars = [
    ...TIERS.map((t) => ({ label: t.name, n: s.tierCounts[t.id] ?? 0, cls: `tier-${t.id}` })),
    { label: 'Cave-in', n: s.tierCounts[0] ?? 0, cls: 'tier-0' },
  ];
  const body = h('div', { class: 'stats' },
    h('div', { class: 'stat-grid' },
      statBox('PLAYED', fmt(s.played)),
      statBox('STREAK', fmt(streak), 'flame'),
      statBox('BEST STREAK', fmt(s.maxStreak)),
      statBox('BEST DEPTH', `${fmt(s.bestDepth)}m`),
      statBox('BEST SCORE', fmt(s.bestScore)),
      statBox('AVG SCORE', fmt(avg)),
    ),
    h('h3', { class: 'stats-sub' }, `WHAT YOU'VE STRUCK · ${fmt(totalAnswers)} DIGS`),
    h('ul', { class: 'bars' },
      bars.map((b) =>
        h('li', { class: `bar ${b.cls}` },
          h('span', { class: 'bar-label' }, b.label),
          h('span', { class: 'bar-track' }, h('span', { class: 'bar-fill', style: { width: `${(b.n / maxCount) * 100}%` } })),
          h('span', { class: 'bar-n' }, String(b.n)),
        ),
      ),
    ),
    s.history.length
      ? h('div', { class: 'history' },
          h('h3', { class: 'stats-sub' }, 'RECENT DELVES'),
          h('ol', { class: 'history-list' },
            s.history.slice(0, 7).map((e) =>
              h('li', null,
                h('span', { class: 'hist-no' }, `#${e.number}`),
                h('span', { class: 'hist-tiers' }, e.tiers.map((t) => h('i', { class: `pip tier-${t}` }))),
                h('span', { class: 'hist-depth' }, `${fmt(e.depth)}m`),
              ),
            ),
          ),
        )
      : h('p', { class: 'empty-note' }, `No ${kind === 'tunnels' ? 'Daily Tunnels' : 'Daily Delves'} finished yet. Your stats start with your first one.`),
    h('p', { class: 'stats-note' }, `${CAVE_IN.points} points for a cave-in. Practice runs don't count here.`),
  );
  return body;
}

function statBox(label: string, value: string, ico?: 'flame'): HTMLElement {
  return h('div', { class: 'stat-box' },
    h('div', { class: 'stat-val' }, ico ? h('span', { class: 'stat-ico', html: icon(ico) }) : null, value),
    h('div', { class: 'stat-label' }, label),
  );
}

// ------------------------------------------------------------ settings
export function openSettings(settings: Settings, apply: (s: Settings) => void): void {
  const row = (label: string, desc: string, key: 'muted' | 'crt', invert = false) => {
    const input = h('input', { type: 'checkbox', class: 'toggle-input' }) as HTMLInputElement;
    input.checked = invert ? !settings[key] : settings[key];
    input.addEventListener('change', () => {
      settings[key] = invert ? !input.checked : input.checked;
      apply(settings);
      sfx.ui();
    });
    return h('label', { class: 'setting' },
      h('span', { class: 'setting-text' }, h('b', null, label), h('small', null, desc)),
      input,
      h('span', { class: 'toggle', 'aria-hidden': 'true' }),
    );
  };
  openModal({
    title: 'SETTINGS',
    cls: 'modal-settings',
    body: h('div', { class: 'settings' },
      row('SOUND', 'Chiptune clinks, chimes and rumbles.', 'muted', true),
      row('CRT SCANLINES', 'An old-monitor glow over everything.', 'crt'),
      h('p', { class: 'settings-note' }, 'Motion follows your system “reduce motion” setting.'),
    ),
  });
}

// ------------------------------------------------------------ confirm
export function confirmModal(title: string, text: string, yes: string, no = 'KEEP DIGGING'): Promise<boolean> {
  return new Promise((resolve) => {
    let answered = false;
    let close: () => void = () => {};
    const done = (v: boolean) => {
      answered = true;
      close();
      resolve(v);
    };
    const footer = h('div', { class: 'confirm-actions' },
      h('button', { class: 'btn btn-primary', onclick: () => done(false) }, no),
      h('button', { class: 'btn btn-danger', onclick: () => done(true) }, yes),
    );
    close = openModal({
      title, body: h('p', { class: 'confirm-text' }, text), footer, cls: 'modal-confirm',
      onClose: () => { if (!answered) resolve(false); },
    });
  });
}
