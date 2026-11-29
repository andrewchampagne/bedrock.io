// Validates a prompt draft, and with --accept merges it into the game.
//
//   npm run prompts:check  content/drafts/food-....json
//   npm run prompts:accept content/drafts/food-....json
//
// Checks: unique ids (vs the bank and within the draft), "Name a…" text,
// every tier filled, no answer listed twice in one prompt (after the same
// normalising the game uses), a known theme and breadth. Accepting appends
// the passing prompts to src/data/more/generated.json.

import { readFileSync, writeFileSync } from 'node:fs';
import { PROMPTS } from '../src/data/prompts';
import { THEMES } from '../src/data/themes';
import { parseEntries, type PromptDef } from '../src/logic/match';

interface DraftPrompt extends PromptDef {
  theme: string;
  breadth: string;
}

const GENERATED = 'src/data/more/generated.json';
const MIN_PER_TIER = [2, 3, 4, 4, 4, 3];

function check(p: DraftPrompt, taken: Set<string>): string[] {
  const problems: string[] = [];
  if (!/^[a-z0-9]+$/.test(p.id)) problems.push(`id "${p.id}" should be lowercase letters/digits`);
  if (taken.has(p.id)) problems.push(`id "${p.id}" already exists`);
  if (!/^Name (a|an|some) /i.test(p.text)) problems.push(`text should start with "Name a…"`);
  if (!THEMES.some((t) => t.id === p.theme)) problems.push(`unknown theme "${p.theme}"`);
  if (!['wide', 'medium', 'narrow'].includes(p.breadth)) problems.push(`unknown breadth "${p.breadth}"`);
  if (!Array.isArray(p.t) || p.t.length !== 6) {
    problems.push('needs exactly 6 tiers');
    return problems;
  }
  const entries = parseEntries(p);
  for (let t = 1; t <= 6; t++) {
    const n = entries.filter((e) => e.tier === t).length;
    if (n < MIN_PER_TIER[t - 1]) problems.push(`tier ${t} has ${n} answers (want ≥${MIN_PER_TIER[t - 1]})`);
  }
  const seen = new Map<string, string>();
  for (const e of entries) {
    for (const k of e.keys) {
      const prev = seen.get(k);
      if (prev && prev !== e.display) problems.push(`"${e.display}" duplicates "${prev}" (key "${k}")`);
      seen.set(k, e.display);
    }
  }
  return problems;
}

function main(): void {
  const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
  const accept = process.argv.includes('--accept');
  if (!file) {
    console.error('Usage: npm run prompts:check <draft.json>   (add --accept to merge)');
    process.exit(1);
  }
  const draft = JSON.parse(readFileSync(file, 'utf8')) as { prompts: DraftPrompt[] };
  const taken = new Set(PROMPTS.map((p) => p.id));
  const good: DraftPrompt[] = [];
  for (const p of draft.prompts) {
    const problems = check(p, taken);
    const total = parseEntries(p).length;
    if (problems.length) {
      console.log(`✗ ${p.id} — ${p.text} (${total} answers)`);
      for (const msg of problems) console.log(`    · ${msg}`);
    } else {
      console.log(`✓ ${p.id} — ${p.text} (${total} answers, ${p.breadth})`);
      good.push(p);
      taken.add(p.id);
    }
  }
  console.log(`\n${good.length}/${draft.prompts.length} prompts pass.`);
  if (!accept) return;
  if (!good.length) {
    console.log('Nothing to merge.');
    return;
  }
  const current = JSON.parse(readFileSync(GENERATED, 'utf8')) as DraftPrompt[];
  writeFileSync(GENERATED, JSON.stringify([...current, ...good], null, 1) + '\n');
  console.log(`Merged ${good.length} prompts into ${GENERATED}. Run npm test to re-check the bank.`);
}

main();
