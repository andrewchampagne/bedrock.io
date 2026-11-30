# BEDROCK

A daily Top 6 trivia dig in retro pixel art. Each run is 7 billboards, each a Top 6 like *"Most populous countries"* or *"Fan-favourite Attack on Titan characters"*.

- Name what's on the board. Every find pries a slot open and digs twice as deep as the last: 100 m, 200, 400, 800, 1,600, then 3,200 m.
- The first miss (or a burned-out fuse) closes the board, reveals the rest and pays one gem. The next board starts back at 100 m.
- Boards start easy and get harder the deeper you go.
- Bedrock lies at 7,500 m, and it never ends.

## Modes

- **The Shaft**: Daily Delve (the same 7 boards for everyone, one try a day) or Practice (random, prefers boards you haven't seen).
- **The Tunnels**: Daily Tunnels or Practice.
  - After boards 2, 4 and 6 you reach a fork. Ride the left or right minecart into a new category:
    - Pop Culture
    - Film & TV
    - Music
    - Fandoms
    - Sports
    - Geography
    - History
    - Science & Nature
    - Food & Drink
    - Books & Myth
  - The fork signs are the only place players ever see categories.

## The Outfitter

The **Outfit** button on the title screen opens the Outfitter, with two tabs:
- **Miner:** headwear and pickaxe.
- **Minecart:** paint, trim, wheels and cargo.

The chosen look shows on the cage miner, the fork carts, the cart ride and the cart parked at the surface.

A few options in each slot are free. The rest unlock by digging deep in one run (practice counts) or by filling the Codex. Locked options show their hint. Newly unlocked gear gets a NEW tag, and a dot appears on the title button. The catalogue lives in `src/data/cosmetics.ts` and the unlock rules in `src/logic/cosmetics.ts`.

## Run it

```powershell
npm install
npm run dev
```

Open http://localhost:5173.

## Rules and scoring

| | |
|---|---|
| Board order | Easy, easy, medium, medium, medium, hard, hard (`DIFFICULTY_BY_DIG` in `src/config.ts`) |
| k-th find on a board | 100 × 2^(k-1) m, so a full board is 6,300 m |
| Score | Metres dug. Bedrock (7,500 m) takes roughly one full board plus a solid one, or about 4.3 finds per board. The deepest possible run is 44,100 m. |
| Fuse | 20 s per guess, relit after every find. Running out counts as the miss. |
| Gem | One per board. Its tier is the number of finds: 1 = Rubble … 6 = Motherlode. The deeper the stratum, the fancier the cut (24 gems). |
| Reload | Reloading mid-board closes that board with what you'd found. Reloading at a fork drops you back at the fork. |

How guesses are judged (`judgeGuess` in `src/logic/match.ts`):
- **Accepted straight away:** exact matches, aliases, plurals, word order and spacing, and leading "the".
- **Asks "Did you mean X?":** typos and sound-alike spellings, plus a longer phrase containing an answer ("Nile River"). Press Enter again for yes. **No, keep "…"** submits what you typed, and that counts as the miss.
- **Bounces off, no penalty:** an answer already on the board, or part of one ("Catherine", when there are three).
- **Miss:** anything else. A runner-up (ranks 7–10) shows *"Brazil is #7. Just off the board!"*

## The board bank

Boards live in **bucketed JSON dictionaries**, one file per category at `src/data/boards/<category>.json`:

```json
{ "category": "geo",
  "buckets": {
    "countries": {
      "most-populous-countries": {
        "q": "Most populous countries", "kind": "stat", "difficulty": "medium", "asOf": 2025,
        "top": ["India", "China|PRC", "United States|USA|US|America", "Indonesia", "Pakistan", "Nigeria"],
        "near": ["Brazil", "Bangladesh", "Russia", "Ethiopia"],
        "source": "UN World Population Prospects 2024" } } } }
```

| Field | What it is |
|---|---|
| `top` | Exactly 6 entries in rank order. `\|` separates aliases; the first is the display name. |
| `kind` | `stat` (measurable), `fan` (poll or consensus) or `set` (a closed group of six, such as Henry VIII's wives) |
| `difficulty` | `easy`, `medium` or `hard`. Each category should hold an even mix. |
| `near` | Runners-up |
| `asOf` | Year for volatile lists |
| `source` | Note for fact-checkers, never shown |

Buckets are hidden sub-groups that keep a category organised and varied (Tunnels never puts two boards from one bucket in the same shaft).

**Repeats are caught automatically** (`src/data/boards/validate.ts`, used by the scripts and the unit tests):
- Board ids must be unique across the bank. A raw-text scan also catches duplicate JSON keys, which `JSON.parse` would silently drop.
- **Topic fingerprints:** a question's content words, with filler like "top", "most" and "largest" removed. "Largest countries by area" and "Biggest countries by area" collide.
- **Answer overlap:** two boards sharing 4 or more of their 6 answers get flagged.
- **Per board:** exactly 6 entries, no commas, no alias shared between two slots, and every alias must land on its own slot.
- **Per category:** at least 10 boards, at least 4 of each difficulty, and an even mix.

### Adding boards

**With Claude Code (recommended):** ask for more questions ("add 9 hard sports boards", "fill out Film & TV"). The project skill `.claude/skills/top6-boards` writes them:
- It knows the format and the difficulty definitions, keeps each category's mix even, fact-checks the #6/#7 cut and runs the checks below.
- `references/examples.md` has worked examples for each difficulty and kind.

**By hand or with the API:**

```powershell
npm run boards:list -- --balance
```

```powershell
npm run boards:list -- --find river
```

```powershell
npm run boards:draft -- --category geo --count 9
```

```powershell
npm run boards:check -- content/drafts/boards-geo-1.json
```

```powershell
npm run boards:accept -- content/drafts/boards-geo-1.json
```

- `boards:list` shows what exists (`--find` searches questions and answers) and which difficulty each category is short of.
- `boards:draft` drafts with the Claude API. It needs `ANTHROPIC_API_KEY` or `ant auth login`, and each run costs a little.
- `boards:check` validates a draft against the bank.
- `boards:accept` merges the passing boards into the right category files in a stable, sorted format.

Then run `npm test`.

### How the daily 7 is chosen

`src/logic/sets.ts` simulates the schedule day by day from launch, so it's the same for everyone:
- **Difficulty:** each slot takes the first queued board of its difficulty.
- **Variety:** at least 5 categories, at most 2 boards from one category, at most 3 `fan` boards and 2 `set` boards.
- **Cooldown:** nothing repeats within 10 days.
- **Queue:** skipped boards stay at the front for tomorrow.
- **Overrides:** hand-pick a day in `src/data/schedule.json`.

## The mine

Eleven strata, each defined once in `BIOMES` (`src/render/world.ts`) and `ZONES` (`src/config.ts`):

| Stratum | From | What's down there |
|---|---|---|
| Topsoil | 0 m | Roots, pebbles |
| Clay Beds | 150 m | Banded clay, fossils |
| Granite Halls | 400 m | Speckled granite, old picks |
| Cascade Caves | 800 m | Wet slabs, moss, glowing lichen, animated underground waterfalls |
| Crystal Caverns | 1,400 m | Glowing crystal clusters |
| Glowshroom Grotto | 2,000 m | Indigo loam threaded with mycelium, giant glowing mushrooms, spores |
| Overgrown Hive | 2,800 m | Honeycomb walls of glowing honey, vines, jungle flowers, temple ruins |
| Magma Veins | 3,700 m | Lava cracks and pools, embers |
| Pearl Hollow | 4,800 m | Iridescent pearlstone, rainbow spires, floating blossom islets |
| Diamond Depths | 6,200 m | Kimberlite, geodes, big diamonds throwing prismatic light. Its floor starts cracking open onto the stars. |
| Eternal Bedrock | 7,500 m, endless | See below |

- **Caverns:** every stratum opens caverns beside the shaft, more often deeper down, and each biome furnishes them with its own set pieces. Everything is seeded per shaft, so each Tunnels shaft looks different.
- **Eternal Bedrock:** the rock breaks into floating black-glass islands with glowing rims and veins. Through the gaps you see the cosmos (`src/render/cosmos.ts`), parallax layers that barely move as you fall:
  - starfields and drifting nebulae
  - aurora ribbons and comets
  - ringed planets, spiral galaxies and a radiant core
- **No two bands alike:** every 1,000 m the sky palette and the sights change, and rune monoliths and crystal rings drift past.

## Test it

```powershell
npm test
```

Unit tests cover:
- guess judging and matching
- the doubling depth curve and bedrock difficulty
- the board bank: validation, repeats, difficulty balance, and every alias landing on its own slot
- the daily set rules over 400 simulated days
- sessions: finds, misses, timeouts, clears and reloads
- Tunnels: categories and the difficulty ramp
- the strata

```powershell
npm run test:e2e
```

- **`npm run test:e2e`:** a Playwright run using the `webapp-testing` skill. It plays a full Daily Delve and a full Daily Tunnels run, checks the resume rules, and tests mobile.
- **`tests/e2e/sweep.py`:** screenshots every screen at five viewport sizes into `tests/e2e/shots/sweep/`.

Both need `pip install playwright` and `python -m playwright install chromium`.

Dev-only helpers:
- `?date=YYYY-MM-DD` pretends it's another day.
- `window.__bedrock.debugScene.setDepthInstant(9000)` jumps the camera to any depth.

## Where things live

- **`src/data/boards/`:** the board bank.
  - one JSON per category
  - `categories.ts`: names, colours and icons
  - `validate.ts`: the rules and repeat detection
- **`src/data/gems.ts`:** the 24 gems.
- **`src/data/cosmetics.ts`:** the Outfitter's hats, pickaxes and cart parts (UI in `src/ui/outfitter.ts`).
- **`src/logic/`:** all pure and tested.
  - `match.ts`: matching and `judgeGuess`
  - `sets.ts`: the daily 7
  - `tunnels.ts`: forks and shaft boards
  - `daily.ts`, `scoring.ts`, `storage.ts`
- **`src/game/session.ts`:** one run's state: boards, every guess, depth, gems, persistence.
- **`src/render/`:** the canvas.
  - `world.ts`: strata, caverns, set pieces, bedrock islands
  - `cosmos.ts`: the backdrop behind bedrock
  - `scene.ts`: camera, waterfalls, forks, cart rides
  - plus `surface.ts`, `miner.ts`, `light.ts`, `reveal.ts`, particles and the logo
- **`src/ui/`:** app flow and the billboard (`app.ts`), modals, and generated UI textures (`chrome.ts`). The billboard styles are in `src/styles/board.css`.
- **`scripts/boards/`:** list, check, accept and draft.
- **`.claude/skills/top6-boards/`:** the question-generation skill.

The original rarity version of the game is archived in git: tag `v1-rarity` and branch `legacy/v1-rarity`.
