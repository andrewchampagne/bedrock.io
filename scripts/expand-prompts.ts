// Finds valid answers missing from existing prompts, with the Claude API.
//
//   npm run prompts:expand -- --ids cocktail,soup
//   npm run prompts:expand -- --theme food
//   npm run prompts:expand -- --all
//
// Writes a draft to content/drafts/expand-<timestamp>.json for a human to
// review (delete anything wrong). Nothing reaches the game until
// `npm run prompts:expand-accept <file>` merges it into src/data/more/extra.json.
// Needs ANTHROPIC_API_KEY (or `ant auth login`).

import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { mkdirSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { allMeta } from '../src/data/meta';
import { PROMPTS } from '../src/data/prompts';
import { normalize, parseEntries, type PromptDef } from '../src/logic/match';
import { ANSWER_RULES, GAME_INTRO, TIER_KEYS } from './promptRules';

const ExpandSchema = z.object({
  additions: z
    .array(
      z.object({
        answer: z.string().describe('A missing valid answer; alternate names after "|", display name first'),
        tier: z.enum(TIER_KEYS).describe('Rarity tier this answer belongs in'),
      }),
    )
    .describe('Valid answers NOT already in the list'),
  aliases: z
    .array(
      z.object({
        existing: z.string().describe('Display name of an answer already in the list, copied exactly'),
        add: z.array(z.string()).describe('Common alternate names or spellings for it that are not listed yet'),
      }),
    )
    .describe('Missing alternate names for answers already listed'),
});

const SYSTEM = `${GAME_INTRO}

${ANSWER_RULES}

You are now auditing EXISTING prompts for gaps. Players complain when a correct answer they typed is rejected because the list is missing it. For the prompt you are given, list every clearly valid answer a player might reasonably type that is not in the list yet, from the very common to the genuinely obscure, and place each in the tier where it belongs relative to the answers already there. Also list common alternate names or spellings of existing answers that are missing. Do not repeat anything already listed (plurals, spacing and accents are already handled). Return empty arrays if the list is already complete.`;

export interface ExpandDraftItem {
  id: string;
  text: string;
  /** New answers per tier (index 0 = tier 1). */
  add: string[][];
  aliases: Record<string, string[]>;
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function listFor(p: PromptDef): string {
  return p.t.map((tier, i) => `${TIER_KEYS[i]}: ${tier}`).join('\n');
}

async function expandOne(client: Anthropic, model: string, p: PromptDef): Promise<ExpandDraftItem> {
  const response = await client.messages.parse({
    model,
    max_tokens: 16000,
    thinking: { type: 'adaptive' },
    system: SYSTEM,
    output_config: { effort: 'high', format: zodOutputFormat(ExpandSchema) },
    messages: [{ role: 'user', content: `Prompt: ${p.text}\n\nCurrent answers by tier:\n${listFor(p)}` }],
  });
  if (response.stop_reason === 'refusal') throw new Error(`model declined ${p.id}`);
  if (response.stop_reason === 'max_tokens') console.warn(`  ! ${p.id}: output hit max_tokens and may be cut short`);
  const out = response.parsed_output;
  if (!out) throw new Error(`could not parse output for ${p.id}`);

  // drop anything the game would already accept
  const entries = parseEntries(p);
  const taken = new Set(entries.flatMap((e) => e.keys));
  const add: string[][] = TIER_KEYS.map(() => []);
  for (const a of out.additions) {
    const aliases = a.answer.replace(/,/g, '').split('|').map((s) => s.trim()).filter(Boolean);
    const fresh = aliases.filter((s) => !taken.has(normalize(s)));
    if (fresh.length !== aliases.length || !fresh.length) continue;
    fresh.forEach((s) => taken.add(normalize(s)));
    add[TIER_KEYS.indexOf(a.tier)].push(fresh.join('|'));
  }
  const byDisplay = new Map(entries.map((e) => [normalize(e.display), e.display]));
  const aliases: Record<string, string[]> = {};
  for (const a of out.aliases) {
    const display = byDisplay.get(normalize(a.existing));
    if (!display) continue;
    const fresh = a.add.map((s) => s.replace(/[,|]/g, '').trim()).filter((s) => s && !taken.has(normalize(s)));
    fresh.forEach((s) => taken.add(normalize(s)));
    if (fresh.length) aliases[display] = [...(aliases[display] ?? []), ...fresh];
  }
  return { id: p.id, text: p.text, add, aliases };
}

async function main(): Promise<void> {
  const ids = arg('ids')?.split(',').map((s) => s.trim());
  const theme = arg('theme');
  const model = arg('model') ?? 'claude-opus-5-5';
  const meta = allMeta();
  const targets = PROMPTS.filter((p) =>
    ids ? ids.includes(p.id) : theme ? meta.get(p.id)?.theme === theme : process.argv.includes('--all'),
  );
  if (!targets.length) {
    console.error('Usage: npm run prompts:expand -- (--ids a,b | --theme <theme> | --all) [--model id]');
    process.exit(1);
  }

  const client = new Anthropic();
  const items: ExpandDraftItem[] = [];
  for (const p of targets) {
    process.stdout.write(`Expanding ${p.id}… `);
    try {
      const item = await expandOne(client, model, p);
      const n = item.add.flat().length;
      const a = Object.values(item.aliases).flat().length;
      console.log(`+${n} answers, +${a} aliases`);
      if (n || a) items.push(item);
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError) throw err;
      console.log(`failed: ${err instanceof Error ? err.message : err}`);
    }
  }

  mkdirSync('content/drafts', { recursive: true });
  const file = arg('out') ?? `content/drafts/expand-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  writeFileSync(file, JSON.stringify({ model, created: new Date().toISOString(), items }, null, 2));
  console.log(`\nWrote ${items.length} prompt expansions to ${file}`);
  console.log(`Review it (delete wrong answers), then: npm run prompts:expand-accept ${file}`);
}

main().catch((err) => {
  if (err instanceof Anthropic.AuthenticationError) console.error('No valid API credentials. Set ANTHROPIC_API_KEY or run `ant auth login`.');
  else if (err instanceof Anthropic.RateLimitError) console.error('Rate limited. Try again in a minute.');
  else if (err instanceof Anthropic.APIError) console.error(`API error ${err.status}: ${err.message}`);
  else console.error(err);
  process.exit(1);
});
