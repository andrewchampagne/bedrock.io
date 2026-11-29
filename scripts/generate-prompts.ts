// Drafts new BEDROCK prompts with the Claude API.
//
//   npm run prompts:draft -- --theme food --count 6
//
// Writes a draft to content/drafts/<theme>-<timestamp>.json for a human to
// review. Nothing goes into the game until `npm run prompts:accept <file>`
// validates and merges it. Needs ANTHROPIC_API_KEY (or `ant auth login`).

import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { mkdirSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { allMeta } from '../src/data/meta';
import { PROMPTS } from '../src/data/prompts';
import { THEMES, type ThemeId } from '../src/data/themes';
import { ANSWER_RULES, GAME_INTRO, PROMPT_RULES, TIER_KEYS } from './promptRules';

const DraftSchema = z.object({
  prompts: z.array(
    z.object({
      id: z.string().describe('Short lowercase slug, letters only, unique (e.g. "cheese", "volcano")'),
      text: z.string().describe('The prompt, always starting with "Name a" / "Name an" (e.g. "Name a type of cheese")'),
      breadth: z.enum(['wide', 'medium', 'narrow']).describe('wide = hundreds of valid answers, medium = dozens, narrow = a short finite list'),
      tiers: z.object({
        rubble: z.array(z.string()),
        ore: z.array(z.string()),
        crystal: z.array(z.string()),
        precious: z.array(z.string()),
        mythic: z.array(z.string()),
        motherlode: z.array(z.string()),
      }),
    }),
  ),
});

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const SYSTEM = `${GAME_INTRO}

${ANSWER_RULES}

${PROMPT_RULES}`;

async function main(): Promise<void> {
  const theme = arg('theme') as ThemeId | undefined;
  const count = Number(arg('count', '6'));
  const model = arg('model', 'claude-opus-5-5')!;
  if (!theme || !THEMES.some((t) => t.id === theme)) {
    console.error(`Usage: npm run prompts:draft -- --theme <${THEMES.map((t) => t.id).join('|')}> [--count 6]`);
    process.exit(1);
  }
  const themeDef = THEMES.find((t) => t.id === theme)!;
  const meta = allMeta();
  const existing = PROMPTS.map((p) => `- ${p.text} [${meta.get(p.id)?.theme}] (id: ${p.id})`).join('\n');

  const client = new Anthropic();
  console.log(`Drafting ${count} "${themeDef.name}" prompts with ${model}…`);
  const response = await client.messages.parse({
    model,
    max_tokens: 16000,
    thinking: { type: 'adaptive' },
    system: SYSTEM,
    output_config: { effort: 'high', format: zodOutputFormat(DraftSchema) },
    messages: [
      {
        role: 'user',
        content: `Theme: ${themeDef.name} (${themeDef.blurb}).\nWrite ${count} new prompts for this theme, each with its six tiers filled in.\n\nExisting prompts (do not duplicate):\n${existing}`,
      },
    ],
  });

  if (response.stop_reason === 'refusal') {
    console.error('The model declined this request.', response.stop_details?.explanation ?? '');
    process.exit(1);
  }
  if (response.stop_reason === 'max_tokens') console.warn('Warning: output hit max_tokens and may be cut short. Try a smaller --count.');
  const draft = response.parsed_output;
  if (!draft) {
    console.error('Could not parse the model output as a draft.');
    process.exit(1);
  }

  const prompts = draft.prompts.map((p) => ({
    id: p.id.toLowerCase().replace(/[^a-z0-9]/g, ''),
    text: p.text.trim(),
    theme,
    breadth: p.breadth,
    t: TIER_KEYS.map((k) => p.tiers[k].map((a) => a.replace(/,/g, '').trim()).filter(Boolean).join(', ')),
  }));

  mkdirSync('content/drafts', { recursive: true });
  const file = arg('out') ?? `content/drafts/${theme}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  writeFileSync(file, JSON.stringify({ theme, model, created: new Date().toISOString(), prompts }, null, 2));
  console.log(`Wrote ${prompts.length} prompts to ${file}`);
  console.log(`Review it, then: npm run prompts:check ${file}   and   npm run prompts:accept ${file}`);
}

main().catch((err) => {
  if (err instanceof Anthropic.AuthenticationError) console.error('No valid API credentials. Set ANTHROPIC_API_KEY or run `ant auth login`.');
  else if (err instanceof Anthropic.RateLimitError) console.error('Rate limited. Try again in a minute.');
  else if (err instanceof Anthropic.APIError) console.error(`API error ${err.status}: ${err.message}`);
  else console.error(err);
  process.exit(1);
});
