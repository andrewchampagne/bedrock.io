// Merges a reviewed expansion draft into src/data/more/extra.json.
//
//   npm run prompts:expand-accept content/drafts/expand-....json
//   npm run prompts:expand-accept content/drafts/expand-....json -- --dry
//
// Skips any answer or alias whose key is already used in that prompt (after
// the game's normalising), so the bank never gets duplicates.

import { readFileSync, writeFileSync } from 'node:fs';
import type { ExtraBank } from '../src/data/extras';
import { PROMPTS } from '../src/data/prompts';
import { normalize, parseEntries } from '../src/logic/match';
import type { ExpandDraftItem } from './expand-prompts';

const EXTRA = 'src/data/more/extra.json';

function main(): void {
  const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
  const dry = process.argv.includes('--dry');
  if (!file) {
    console.error('Usage: npm run prompts:expand-accept <draft.json> [-- --dry]');
    process.exit(1);
  }
  const draft = JSON.parse(readFileSync(file, 'utf8')) as { items: ExpandDraftItem[] };
  const bank = JSON.parse(readFileSync(EXTRA, 'utf8')) as ExtraBank;
  let answers = 0;
  let aliasCount = 0;

  for (const item of draft.items) {
    const prompt = PROMPTS.find((p) => p.id === item.id); // already includes current extras
    if (!prompt) {
      console.log(`✗ ${item.id}: no such prompt, skipped`);
      continue;
    }
    const entries = parseEntries(prompt);
    const taken = new Set(entries.flatMap((e) => e.keys));
    const displays = new Set(entries.map((e) => normalize(e.display)));
    const extra = (bank[item.id] ??= {});
    const add = (extra.add ??= ['', '', '', '', '', '']);
    const skipped: string[] = [];

    item.add.forEach((list, ti) => {
      for (const raw of list ?? []) {
        const names = raw.replace(/,/g, '').split('|').map((s) => s.trim()).filter(Boolean);
        const keys = names.map(normalize);
        if (!names.length || keys.some((k) => taken.has(k))) {
          skipped.push(raw);
          continue;
        }
        keys.forEach((k) => taken.add(k));
        add[ti] = add[ti] ? `${add[ti]}, ${names.join('|')}` : names.join('|');
        answers++;
      }
    });
    for (const [display, list] of Object.entries(item.aliases ?? {})) {
      if (!displays.has(normalize(display))) {
        skipped.push(`alias for unknown "${display}"`);
        continue;
      }
      for (const a of list) {
        const name = a.replace(/[,|]/g, '').trim();
        if (!name || taken.has(normalize(name))) {
          skipped.push(a);
          continue;
        }
        taken.add(normalize(name));
        ((extra.aliases ??= {})[display] ??= []).push(name);
        aliasCount++;
      }
    }
    console.log(`✓ ${item.id}${skipped.length ? ` (skipped duplicates: ${skipped.join(', ')})` : ''}`);
  }

  console.log(`\n${answers} answers and ${aliasCount} aliases to add.`);
  if (dry) return console.log('Dry run, nothing written.');
  writeFileSync(EXTRA, JSON.stringify(bank, null, 1) + '\n');
  console.log(`Merged into ${EXTRA}. Run npm test to re-check the bank.`);
}

main();
