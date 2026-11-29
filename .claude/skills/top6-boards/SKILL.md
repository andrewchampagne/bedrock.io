---
name: top6-boards
description: Write new Top 6 trivia boards (a question plus its ranked top-6 answers) for the BEDROCK mining game and merge them into the bucketed JSON bank in src/data/boards/. Use this whenever the user wants more questions, boards, trivia or "top 6" lists for the game, for example "make 10 more questions", "add some anime ones", "we need more hard sports boards", "fill out the history category", "write a board about Taylor Swift albums", or when a category is thin or lopsided in difficulty. Also use it to fix, re-rank or re-difficulty existing boards. It handles drafting, difficulty balancing, fact-checking, duplicate detection and merging.
---

# Writing Top 6 boards for BEDROCK

BEDROCK is a retro mining trivia game. Each question is a **billboard with six boarded-up slots**, for example "Most populous countries". The player types guesses against a 20-second fuse:
- Every correct guess pries one slot open and digs the miner deeper: 100 m, then 200 m, 400 m and so on, up to 3,200 m.
- The **first wrong guess ends the question**.
- Close spellings get a "Did you mean …?" prompt, but anything not on the board counts as a miss.

So a board succeeds when a player who knows the topic can actually name the six, and when the line between #6 and #7 is clear. A board fails when a player names something reasonable and it's marked wrong. Most of the rules below come from that one goal: **wrong answers must feel fair**.

## The bank

Boards live in `src/data/boards/<category>.json`, one file per category. Inside each file, boards sit in hidden sub-buckets, keyed by a unique slug id:

```json
{ "category": "geo",
  "buckets": {
    "countries": {
      "most-populous-countries": {
        "q": "Most populous countries",
        "kind": "stat",
        "difficulty": "medium",
        "asOf": 2025,
        "top": ["India", "China|PRC", "United States|USA|US|America", "Indonesia", "Pakistan", "Nigeria"],
        "near": ["Brazil", "Bangladesh", "Russia", "Ethiopia"],
        "source": "UN World Population Prospects 2024, 2025 estimates"
      } } } }
```

| Field | What it is |
|---|---|
| id (the key) | A kebab-case topic slug, unique across the whole bank: `longest-rivers`, `aot-fan-favourites`. |
| `q` | The billboard title. Under 60 characters, written like a sign: "Longest rivers in the world". Leave off "Name…" and "Top 6…" because the board already says TOP 6. When the measure isn't obvious, put it in the title ("Largest countries by area"). |
| `kind` | `stat`: a measurable ranking. `fan`: a poll or broad consensus (favourite characters, best-loved books). `set`: a closed group of exactly six (Henry VIII's wives, the Infinity Stones). The game labels these "By the numbers", "Fan favourites" and "Name all six". |
| `difficulty` | `easy`, `medium` or `hard`. See the next section. |
| `top` | **Exactly 6** entries in rank order. For a `set`, use the canonical order (chronological, or order of appearance). |
| `near` | 3–4 runners-up (ranks 7–10). The game shows them as "just off the board", and writing them makes you check the cut. For a `set`, or a list with fewer than ten real candidates (there are only seven continents), use the common wrong guesses instead. |
| `asOf` | The year (or season) the ranking holds for. Required whenever the list can change. |
| `source` | Where the ranking comes from, for whoever fact-checks next. It is never shown to players. |

Players never see categories or buckets except on the Tunnels fork signs. Buckets are for organisation and variety: Tunnels never serves two boards from the same bucket in one shaft. So spread each difficulty across several buckets, not just the category as a whole. Reuse an existing bucket when it fits. Create a new lowercase slug only for a genuinely different sub-topic you expect to hold two or more boards (e.g. `stage` for Broadway, `rugby`). `references/categories.md` has the map, with topic ideas for every bucket.

Year-specific boards are fine and don't collide with all-time ones: the repeat check keeps years, so "Biggest box-office hits of 2022" and "Highest-grossing films" are different topics.

## Difficulty, and why the mix matters

The game ramps difficulty as the miner goes deeper: **questions 1–2 are easy, 3–5 medium, 6–7 hard**. Tunnels mode picks boards by category *and* difficulty. Players choose a category at each fork, so every category needs enough of each difficulty. The validator warns when a category has fewer than 4 of any difficulty, or when the counts differ by more than 2.

Judge difficulty by asking how many of the six a casual adult would name in a row, with 20 seconds per guess:

- **easy:** most people get 4 or more. Household knowledge such as the biggest planets or the six Friends. These open the run, so they should feel good.
- **medium:** a typical player gets 2–4. You need a broad general knowledge, or the top few are famous and the tail takes some thought.
- **hard:** fans and experts can clear it, while casual players get 0–2. Hard is **not** unknowable: an Attack on Titan fan should breeze through the AoT board. Avoid boards where even experts would guess at #5 and #6.

When you write a batch for a category, write toward whatever difficulty it is short of (`boards:list` shows this as "write next"). If the user doesn't say otherwise, split a batch evenly into thirds. When unsure between two difficulties, pick the harder one; an easy board that plays hard frustrates players more than the reverse.

The audience is general English-speaking players, US and UK alike. A board that is household knowledge in one country but not the other, such as the Premier League's Big Six or the most populous US states, should be rated for the player from the *other* side, which usually means one level harder.

## Workflow

1. **See what exists.** Run `npm run boards:list -- --balance` for the difficulty table, and `npm run boards:list -- --category <id>` for a category's boards. Before you commit to an idea, run `npm run boards:list -- --find <word>` to check that nothing similar exists. The checker catches identical topics and boards sharing 4 or more answers, but only you can catch the same question in different words ("Biggest nations by land size" vs "Largest countries by area").
2. **Draft** to a file in `content/drafts/`, creating the folder if needed. Any name works; `boards-<category>-<n>.json` keeps them tidy. Start from `assets/draft-template.json`. A draft is a flat list, and each board names its `category` and `bucket`. Read `references/examples.md` first: it has worked examples of all three difficulties and kinds, plus bad boards with their fixes.
3. **Fact-check each board** before running the checker, because the checker can't tell whether a board is true:
   - Restate the criterion in one sentence, then re-derive the six from what you know.
   - Spend most of your effort on the **#6/#7 boundary**. Order inside the six barely matters to gameplay (a guess scores if it's anywhere on the board), but swapping #6 and #7 makes a correct answer score as a miss.
   - If two things tie at the cut, or you can't confidently say what #5–#7 are, change the criterion (narrower scope, a different measure, a fixed year) or drop the board. If you have web search, use it for anything volatile.
4. **Check:** run `npm run boards:check -- <draft>`. Fix every ✗. Treat every "likely repeat" warning seriously: change the topic, not just the wording.
5. **Merge:** run `npm run boards:accept -- <draft>`. This merges the passing boards into the right category files in a stable, sorted format and re-checks the bank. A fully merged draft is moved to `content/drafts/accepted/`, so later checks of `content/drafts/` only see work in progress.
6. **Run `npm test`.** The unit tests guard bank integrity and confirm the daily schedule and Tunnels still have enough boards of each difficulty.
7. **Report** what you added, as id · difficulty · title per board, plus the updated balance table, and flag any board you were unsure about.

To **replace or retire** a board (stale stats, a tie that appeared at the cut, too many `set` boards in a category), run `npm run boards:remove -- <id>`. It prints the removed board in draft form, so you can rework it into a new draft and accept it again. Keep the category's difficulty mix even when you swap.

For big batches (20 or more), split the work by category and run one subagent per category, each following this skill.
- Drafts written at the same time can't see each other. Check them together before accepting: `npm run boards:check -- a.json b.json …` compares every draft against the bank *and* against each other.
- Accept the drafts one at a time, because each accept rewrites a category file. To draft without Claude Code, `npm run boards:draft -- --category <id> --count 9` does the same through the Claude API. Treat its output exactly like your own draft: fact-check it, check it, then accept it.

## What makes a board good

- **One clear criterion.** "Biggest countries" doesn't say population or area. "Best movies" has no answer. Name the measure, the scope (world, US, all-time, a season) and whether things like inflation adjustment apply.
- **A clean cut.** Rank 6 should clearly beat rank 7. Ties inside the six are fine; a tie *across* the cut is not.
- **Stable, or dated.** Prefer all-time records, fixed years, closed sets and settled history. Use volatile lists (follower counts, current-season stats, streaming charts) sparingly, always with `asOf`, and only when the top six is unlikely to shift soon.
- **Guessable members.** Each of the six should be something a fan could actually type: main characters rather than background ones, and common names rather than catalogue numbers.
- **Fan boards need real consensus.** Base them on a published poll, naming it in `source`, or on near-universal agreement. If thoughtful fans would argue about 10 candidates for 6 slots, players will name a "wrong" one and feel cheated. Turn it into a `set` or a `stat` board, or skip it.
- **Generous aliases.** The matcher already handles case, accents, leading "the", plurals, word order, spacing and small typos (with a confirm prompt), so don't list those. Do list:
  - nicknames and short forms ("Levi", "Cap")
  - real names behind titles ("Tony Stark" for Iron Man)
  - abbreviations ("USA", "UK", "DRC")
  - former or other-language names ("Burma", "Huang He")
  - natural suffixes people type ("Nile River", "Mount Everest")
  - common surname-only forms for famous people
- **No shared aliases inside a board.** If two entries share a surname or first name (Mikasa and Levi Ackerman; Ross and Monica Geller; three Catherines), leave the shared part out of both. Otherwise one guess would match the wrong slot.
- **Watch famous namesakes off the board.** A surname alias ("Hepburn" for Audrey) makes any guess containing it ("Katharine Hepburn") ask "Did you mean Audrey Hepburn?". Drop the surname alias when a famous namesake exists, or put the namesake in `near`.
- **How guesses land:**
  - Exact names, aliases, plurals and word order hit straight away.
  - Typos and phrases containing an answer ("Nile River") ask "Did you mean…?".
  - A guess that is only *part* of an answer ("Catherine", "Demon Slayer" when the board has two Demon Slayer films) asks the player to be more specific and doesn't cost the board, so shared prefixes are safe.
  - `near` entries are matched fuzzily too, so a near entry also swallows guesses close to it, which is usually what you want.
  - To test tricky guesses before accepting, call `judgeGuess` from `src/logic/match.ts` in a small `tsx` script.
- **Use `near` to catch near-misses.** An exact match on a `near` entry beats a "Did you mean…?" prompt, so sequels and look-alikes one typo away from an answer (*Moana* vs *Moana 2*, *Terminator* vs *Terminator 2*, Iran vs Iraq) belong in `near`. Otherwise the game offers the board answer instead. On `set` boards near entries show as "not one of the six"; on ranked boards they show their rank, so order them 7, 8, 9, 10.
- **Display name first:** the form you'd print on the billboard, usually the full common name. Never put a comma inside an entry; `|` separates aliases.
- **Two characters minimum** for every answer and alias. The game ignores one-character guesses as stray keypresses, so a board of single letters ("E, T, A, O, I, N") can never be played. The checker rejects them.
- **Family-friendly and respectful.** Wars and empires are fine history topics. Skip rankings that mock real people, ghoulish casualty leaderboards of recent tragedies, and anything you wouldn't put on a mine's tally board for a school trip.
- **Spread out.** Within a category, rotate buckets and mix kinds. Geography and science lean `stat`; Fandoms, Film & TV and Music can carry more `fan` and `set` boards.
- **Avoid answer sets the bank already has.** Boards whose answers are big countries, the Beatles, or Marvel heroes overlap easily with boards in other categories, and the checker flags 5+ shared answers anywhere. Even when the questions differ ("biggest music markets" vs "largest economies"), players feel the repeat, so choose a different angle.
- **Rankings are the heart of the game.** Aim for at least half of each category to be `stat` or `fan`; `set` boards are seasoning, not the meal. The target is for the category as a whole: if no honest *easy* ranking exists for a topic, the easy tier can lean on sets and the rankings sit in medium and hard. The daily schedule never serves more than two `set` boards, so a set-heavy category gets picked less. When reliable sales figures are hard to find, a published poll (`fan`, with the poll named in `source`) is usually the way to get a real ranking.
