# BEDROCK

A daily rarity-trivia dig in retro pixel art. Each run is 7 "Name a ___" prompts with 20 seconds each, and **rarer answers dig deeper**. Every answer strikes a gem, and the deeper the stratum you're in, the fancier the gems get. Hit 5,000 m and you've reached bedrock.

## Modes

- **The Shaft**: Daily Delve (the same 7 prompts for everyone, one try a day) or Practice (random, unlimited).
- **The Tunnels**: Daily Tunnels or Practice. After digs 2, 4 and 6 you reach a fork. Ride the left or right minecart to a new shaft with its own theme (Food & Drink, Wild Things, Land & Sky, Lab Notes, Arts & Lore, Fun & Games, Odds & Ends, Old Times). Scoring and depth carry straight on. In the daily version, everyone who takes the same turns sees the same prompts.

## Run it

```powershell
npm install
npm run dev
```

Open http://localhost:5173.

## Test it

```powershell
npm test
```

Unit tests cover:
- matching: typos, sound-alikes, word order, symbols, ambiguity
- the daily set rules over 400 simulated days
- tunnel determinism
- bank integrity (no duplicate answers; at least 14 prompts per theme)
- gem sprites

```powershell
npm run test:e2e
```

This is a Playwright run using the `webapp-testing` skill. It plays a full Daily Delve and a full Daily Tunnels run, checks the resume rules, and tests mobile. `tests/e2e/sweep.py` screenshots every screen at five viewport sizes into `tests/e2e/shots/sweep/`. Both need `pip install playwright` and `python -m playwright install chromium`.

Dev-only helpers: `?date=YYYY-MM-DD` pretends it's another day, and `window.__bedrock.debugScene.setDepthInstant(4000)` jumps the camera.

## Scoring

| Tier | Points | Depth | |
|---|---|---|---|
| Rubble | 10 | +50 m | what everybody says |
| Ore | 25 | +150 m | |
| Crystal | 40 | +300 m | |
| Precious | 60 | +500 m | |
| Mythic | 80 | +750 m | |
| Motherlode | 100 | +1,000 m | "one in a bedrock" |

Fast answers earn up to +10. If the fuse burns out, it's a cave-in: 0 points. Reloading mid-dig also counts as a cave-in. Reloading at a fork drops you back at the same fork.

Spelling is forgiving:
- 1 typo allowed from 4 letters, 2 from 7, 3 from 11
- sound-alike spellings ("chiwawa" → Chihuahua)
- any word order ("shark hammerhead")
- plurals, accents and leading "the"
- When two answers fit equally well, the game asks "Did you mean A or B?" instead of guessing.

## How the daily 7 is chosen

`src/logic/sets.ts` simulates the schedule day by day from launch, so it's the same for everyone and fully determined by the bank:

- Prompts wait in a queue built from seeded shuffles of the whole bank. Each day takes the first ones that keep the set varied:
  - at least 5 themes, at most 2 from any one
  - at least 2 "wide" prompts (lots of valid answers) and at most 2 "narrow" ones
  - nothing used in the last 10 days
- A skipped prompt stays at the front of the queue for tomorrow, so every prompt comes round about once per cycle.
- To hand-pick a special day, add `"YYYY-MM-DD": [7 prompt ids]` to `src/data/schedule.json`.
- Adding prompts reshapes future days only. A delve that's already saved keeps its own prompt list.

## Adding questions

**By hand:** add prompts to the files in `src/data/more/`. Each prompt has an `id`, `text`, `theme`, `breadth` and six tier strings. Entries are comma-separated, and `|` separates aliases with the display name first. Run `npm test`, which flags duplicate answers and thin themes.

**With the generator** (uses the Claude API, so it needs `ANTHROPIC_API_KEY` or `ant auth login`, and each run costs a little):

```powershell
npm run prompts:draft -- --theme history --count 6
```

```powershell
npm run prompts:check content/drafts/<file>.json
```

```powershell
npm run prompts:accept content/drafts/<file>.json
```

`prompts:draft` writes a draft for review; nothing goes live automatically. `prompts:check` validates the draft: unique ids, every tier filled, no answer listed twice, known theme and breadth. `prompts:accept` merges the passing prompts into `src/data/more/generated.json`.

Rarity tiers are estimates of how commonly people would give each answer. There's no player data behind them yet.

## Where things live

- `src/data/`:
  - `prompts.ts` and `more/`: the question bank
  - `themes.ts`: the 8 themes
  - `baseTags.ts` / `meta.ts`: theme and breadth for each prompt
  - `gems.ts`: 24 gems
- `src/logic/`:
  - `match.ts`: matching
  - `sets.ts`: the daily 7
  - `tunnels.ts`: forks and shaft prompts
  - `daily.ts`, `scoring.ts`, `storage.ts`
  - All pure and tested.
- `src/game/session.ts`: one run's state, tunnel choices, persistence.
- `src/render/`: the canvas.
  - `world.ts`: procedural strata, seeded per shaft
  - `surface.ts`: the surface
  - `miner.ts`: miner, cage, minecart, signs
  - `scene.ts`: camera, forks, the cart ride between shafts
  - `light.ts`: dithered lighting
  - `reveal.ts`: rock-crack reveal, route map
  - plus particles and the logo
  - `palette.ts`: the one UI palette
- `src/ui/`: app flow (`app.ts`), modals, generated UI textures (`chrome.ts`).
- `src/audio.ts`: chiptune effects synthesized with Web Audio.
- `scripts/`: prompt generator and checker.
