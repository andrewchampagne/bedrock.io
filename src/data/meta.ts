// Scheduling metadata (theme, breadth) for every prompt, whether the tags
// live inline on the prompt or in baseTags.ts.

import type { PromptDef } from '../logic/match';
import { BASE_TAGS, type Breadth } from './baseTags';
import { PROMPTS } from './prompts';
import type { ThemeId } from './themes';

export type { Breadth };

export interface PromptMeta {
  id: string;
  theme: ThemeId;
  breadth: Breadth;
}

type Tagged = PromptDef & { theme?: ThemeId; breadth?: Breadth };

export function metaFor(p: PromptDef): PromptMeta {
  const t = p as Tagged;
  const base = BASE_TAGS[p.id];
  return { id: p.id, theme: t.theme ?? base?.[0] ?? 'everyday', breadth: t.breadth ?? base?.[1] ?? 'medium' };
}

let cache: Map<string, PromptMeta> | null = null;

export function allMeta(): Map<string, PromptMeta> {
  if (!cache) cache = new Map(PROMPTS.map((p) => [p.id, metaFor(p)]));
  return cache;
}

export function promptsByTheme(theme: ThemeId): string[] {
  const out: string[] = [];
  for (const m of allMeta().values()) if (m.theme === theme) out.push(m.id);
  return out;
}
