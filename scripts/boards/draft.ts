// Bulk-drafts Top 6 boards with the Claude API (optional; the top6-boards
// skill does the same job inside Claude Code without an API key).
//
//   npm run boards:draft -- --category geo --count 9
//   npm run boards:draft -- --category fandom --count 6 --difficulty hard
//
// Writes content/drafts/boards-<category>-<timestamp>.json for review. Nothing
// goes live until `npm run boards:accept -- <file>`. Needs ANTHROPIC_API_KEY
// (or `ant auth login`).

import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { categoryById } from '../../src/data/boards/categories';
import { DIFFICULTIES } from '../../src/data/boards/types';
import { checkBank } from '../../src/data/boards/validate';
import { arg, DRAFTS_DIR, isCategory, loadBank } from './lib';

const BoardSchema = z.object({
  id: z.string().describe('lowercase slug, words joined by "-", unique, e.g. "longest-rivers"'),
  bucket: z.string().describe('sub-bucket slug inside the category, e.g. "countries"; reuse an existing bucket when one fits'),
  q: z.string().describe('billboard title, e.g. "Longest rivers in the world"'),
  kind: z.enum(['stat', 'fan']),
  difficulty: z.enum(DIFFICULTIES),
  asOf: z.string().optional().describe('year or season the ranking holds for, when it can change'),
  top: z.array(z.string()).describe('exactly 6 entries, rank order, aliases joined by "|"'),
  near: z.array(z.string()).describe('3-4 entries ranked 7-10'),
  source: z.string().describe('where the ranking comes from, for fact-checkers'),
});
const DraftSchema = z.object({ boards: z.array(BoardSchema) });

async function main(): Promise<void> {
  const category = arg('category');
  const count = Number(arg('count') ?? '9');
  const only = arg('difficulty');
  const model = arg('model') ?? 'claude-opus-5-5';
  if (!isCategory(category)) {
    console.error('Usage: npm run boards:draft -- --category <pop|screen|music|fandom|sports|geo|history|science|food|books> [--count 9] [--difficulty easy|medium|hard]');
    process.exit(1);
  }
  const cat = categoryById(category);
  const files = loadBank();
  const { boards, balance } = checkBank(files);
  const buckets = Object.keys(files.find((f) => f.data.category === category)?.data.buckets ?? {});
  const existing = boards.map((b) => `- ${b.q} [${b.category}/${b.difficulty}] (${b.id})`).join('\n');
  const row = balance[category];
  const mix = only ? `All ${count} should be ${only}.` : `Current mix in this category: easy ${row.easy}, medium ${row.medium}, hard ${row.hard}. Choose difficulties so the category ends up as even as possible.`;
  const skill = readFileSync('.claude/skills/top6-boards/SKILL.md', 'utf8');
  const examples = readFileSync('.claude/skills/top6-boards/references/examples.md', 'utf8');

  const client = new Anthropic();
  console.log(`Drafting ${count} "${cat.name}" boards with ${model}…`);
  const response = await client.messages.parse({
    model,
    max_tokens: 16000,
    thinking: { type: 'adaptive' },
    system: `You write Top 6 boards for BEDROCK. Follow these instructions exactly.\n\n${skill}\n\n${examples}`,
    output_config: { effort: 'high', format: zodOutputFormat(DraftSchema) },
    messages: [{
      role: 'user',
      content: `Category: ${cat.name} (id "${category}"). Existing buckets: ${buckets.join(', ')}.\nWrite ${count} new boards. ${mix}\n\nEvery board already in the bank (do not repeat or closely paraphrase any):\n${existing}`,
    }],
  });
  if (response.stop_reason === 'refusal') {
    console.error('The model declined this request.');
    process.exit(1);
  }
  const draft = response.parsed_output;
  if (!draft) {
    console.error('Could not parse the model output as a draft.');
    process.exit(1);
  }
  mkdirSync(DRAFTS_DIR, { recursive: true });
  const out = arg('out') ?? `${DRAFTS_DIR}/boards-${category}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  const boardsOut = draft.boards.map((b) => ({ ...b, category, top: b.top.map((t) => t.replace(/,/g, '').trim()), near: b.near.map((t) => t.replace(/,/g, '').trim()) }));
  writeFileSync(out, JSON.stringify({ category, model, created: new Date().toISOString(), boards: boardsOut }, null, 2) + '\n');
  console.log(`Wrote ${boardsOut.length} boards to ${out}`);
  console.log(`Fact-check it, then: npm run boards:check -- ${out}   and   npm run boards:accept -- ${out}`);
}

main().catch((err) => {
  if (err instanceof Anthropic.AuthenticationError) console.error('No valid API credentials. Set ANTHROPIC_API_KEY or run `ant auth login`.');
  else if (err instanceof Anthropic.APIError) console.error(`API error ${err.status}: ${err.message}`);
  else console.error(err);
  process.exit(1);
});
