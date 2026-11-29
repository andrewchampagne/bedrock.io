// Shared instructions for the Claude prompt-writing scripts.

export const GAME_INTRO = `You write content for BEDROCK, a daily trivia game. Each prompt asks players to "Name a ___" and they type ONE answer in 20 seconds. Rarer valid answers score more, so every answer list is sorted into six rarity tiers by how commonly an ordinary English-speaking adult would give that answer:

- rubble: the 3-5 answers almost everyone says first
- ore: the next 6-10 common answers
- crystal: 10-20 answers a fair number of people would think of
- precious: 15-30 answers fewer people would say
- mythic: 25-50 answers that need real knowledge
- motherlode: 25-60 genuinely obscure but correct answers`;

export const ANSWER_RULES = `Rules for answers:
- Only include answers that are clearly, factually correct for the prompt. When unsure, leave it out.
- No answer may appear in two tiers. Put plurals in the singular form.
- Never use a comma inside an answer. Write accents if natural; the matcher folds them.
- Give common alternate names or spellings in the same entry separated by "|", display name first, e.g. "Aubergine|Eggplant".
- Keep it family-friendly. Avoid prompts whose answers are mostly brand names or living people.`;

export const PROMPT_RULES = `Rules for prompts:
- Prompts must have a real rarity gradient: a few obvious answers and a long tail of obscure ones.
- Do not repeat or closely paraphrase any existing prompt you are given.`;

export const TIER_KEYS = ['rubble', 'ore', 'crystal', 'precious', 'mythic', 'motherlode'] as const;
