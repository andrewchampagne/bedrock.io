# Example boards

These are worked examples covering every difficulty and kind, followed by bad boards with their fixes. Each one is shown as a draft entry, which means it carries its own `category` and `bucket`. Each also explains why it got its difficulty, because difficulty is the call people get wrong most often.

## Contents
- Easy: stat (planets), set (Friends)
- Medium: stat (populous countries), fan (BBC Big Read), set (Infinity Stones)
- Hard: stat (largest moons), fan (Attack on Titan), set (Henry VIII's wives)
- Bad → fixed: vague criterion, tie at the cut, too many candidates, alias collision, volatile list with no date

---

## Easy

### Stat · Largest planets in the Solar System
```json
{
  "category": "science", "bucket": "space", "id": "largest-planets",
  "q": "Largest planets in the Solar System",
  "kind": "stat", "difficulty": "easy",
  "top": ["Jupiter", "Saturn", "Uranus", "Neptune", "Earth", "Venus"],
  "near": ["Mars", "Mercury"],
  "source": "By diameter (NASA). By mass Neptune and Uranus swap, which changes nothing in play."
}
```
- **Why easy:** there are only eight planets and most people can list them, so nearly everyone clears 4 or more.
- **Note:** the order changes depending on the measure, but the six don't. That is fine, because only membership affects scoring.

### Set · The six friends of *Friends*
```json
{
  "category": "screen", "bucket": "tv-shows", "id": "friends-main-six",
  "q": "The six friends of Friends",
  "kind": "set", "difficulty": "easy",
  "top": ["Rachel Green|Rachel|Rach", "Monica Geller|Monica", "Phoebe Buffay|Phoebe", "Joey Tribbiani|Joey", "Chandler Bing|Chandler", "Ross Geller|Ross"],
  "near": ["Gunther", "Janice", "Mike Hannigan", "Richard Burke"]
}
```
- **Why easy:** one of the most widely watched sitcoms ever, and the six are its whole premise.
- **Note:** "Geller" is shared by Ross and Monica, so it is **not** an alias for either of them. First names are unique, so they are aliases.

---

## Medium

### Stat · Most populous countries
```json
{
  "category": "geo", "bucket": "countries", "id": "most-populous-countries",
  "q": "Most populous countries",
  "kind": "stat", "difficulty": "medium", "asOf": 2025,
  "top": ["India", "China|PRC|People's Republic of China", "United States|USA|US|America|United States of America", "Indonesia", "Pakistan", "Nigeria"],
  "near": ["Brazil", "Bangladesh", "Russia", "Ethiopia"],
  "source": "UN World Population Prospects 2024, 2025 estimates"
}
```
- **Why medium:** India, China and the US are easy. Indonesia, Pakistan and Nigeria are where most players stop or guess Brazil or Russia, which both appear in `near`. That puts a typical player at 2–4.
- **Note:** it is dated with `asOf` because populations shift. The #6/#7 gap (Nigeria vs Brazil) is about 25 million, a clean cut.

### Fan · BBC's Big Read
```json
{
  "category": "books", "bucket": "novels", "id": "bbc-big-read-top-novels",
  "q": "The UK's best-loved novels (BBC Big Read)",
  "kind": "fan", "difficulty": "medium", "asOf": 2003,
  "top": ["The Lord of the Rings|Lord of the Rings|LOTR", "Pride and Prejudice", "His Dark Materials|Northern Lights|The Golden Compass", "The Hitchhiker's Guide to the Galaxy|Hitchhiker's Guide|Hitchhikers Guide to the Galaxy", "Harry Potter and the Goblet of Fire|Goblet of Fire|Harry Potter", "To Kill a Mockingbird"],
  "near": ["Winnie-the-Pooh", "Nineteen Eighty-Four|1984", "The Lion the Witch and the Wardrobe", "Jane Eyre"],
  "source": "BBC The Big Read public vote, 2003 (ranks 1–10)"
}
```
- **Why medium:** a reader names Lord of the Rings, Pride and Prejudice, Harry Potter and Mockingbird. His Dark Materials and Hitchhiker's are what separate players.
- **Note:** the fan board is anchored to a real published poll, so the cut is a fact rather than a debate. "Harry Potter" is a safe alias because no other Potter book is on the board. The title's comma is dropped from "The Lion the Witch and the Wardrobe" because entries can't contain commas.

### Set · The Infinity Stones
```json
{
  "category": "fandom", "bucket": "franchises", "id": "infinity-stones",
  "q": "The Infinity Stones",
  "kind": "set", "difficulty": "medium",
  "top": ["Space Stone|Space|Tesseract", "Mind Stone|Mind", "Reality Stone|Reality|Aether", "Power Stone|Power|Orb", "Time Stone|Time|Eye of Agamotto", "Soul Stone|Soul"],
  "near": ["Infinity Gauntlet", "Mjolnir", "Stormbreaker", "Ego Stone"],
  "source": "Marvel Cinematic Universe; listed in order of first on-screen appearance"
}
```
- **Why medium:** Marvel viewers know Time, Space, Mind and Power. Soul and Reality trip people up.
- **Note:** the bare words ("Space", "Time") are aliases because players will type them alone. The objects that house the stones are aliases too, since fans think of the Tesseract *as* the Space Stone.

---

## Hard

### Stat · Largest moons in the Solar System
```json
{
  "category": "science", "bucket": "space", "id": "largest-moons",
  "q": "Largest moons in the Solar System",
  "kind": "stat", "difficulty": "hard",
  "top": ["Ganymede", "Titan", "Callisto", "Io", "The Moon|Moon|Luna|Earth's Moon", "Europa"],
  "near": ["Triton", "Titania", "Rhea", "Oberon"],
  "source": "Mean diameters (NASA): Europa 3,122 km at #6, Triton 2,707 km at #7"
}
```
- **Why hard:** everyone has the Moon, and many have Titan or Europa. Ganymede and Callisto are for space fans, who clear it easily.
- **Note:** this is what a clean cut looks like: #6 beats #7 by over 400 km, and no source disagrees.

  Compare *"Longest rivers in the world"*, where the Yellow River (#6, 5,464 km) beats the Ob–Irtysh (#7, 5,410 km) by about 1% and older sources swap them. A cut that close is acceptable only when current sources agree. Put the #7 first in `near` so a player who names it at least sees "just off the board".

### Fan · Attack on Titan favourites
```json
{
  "category": "fandom", "bucket": "anime", "id": "aot-fan-favourites",
  "q": "Fan-favourite Attack on Titan characters",
  "kind": "fan", "difficulty": "hard",
  "top": ["Levi Ackerman|Levi|Captain Levi", "Eren Yeager|Eren|Eren Jaeger", "Mikasa Ackerman|Mikasa", "Armin Arlert|Armin", "Erwin Smith|Erwin|Commander Erwin", "Hange Zoë|Hange|Hanji|Hanji Zoe"],
  "near": ["Jean Kirstein", "Reiner Braun", "Sasha Blouse", "Historia Reiss"],
  "source": "Fan consensus across official and fan polls; Levi tops nearly all of them. Jean is the closest call at #7."
}
```
- **Why hard:** a fan clears it in seconds, while someone who hasn't watched the show gets 0–1. That is exactly the shape a hard board should have.
- **Note:** Levi and Mikasa are both Ackermans, so "Ackerman" is **not** an alias. Romanisation variants (Yeager/Jaeger, Hange/Hanji) are aliases.

### Set · Henry VIII's six wives
```json
{
  "category": "history", "bucket": "leaders", "id": "henry-viii-wives",
  "q": "Henry VIII's six wives",
  "kind": "set", "difficulty": "hard",
  "top": ["Catherine of Aragon|Katherine of Aragon|Aragon", "Anne Boleyn|Boleyn", "Jane Seymour|Seymour", "Anne of Cleves|Cleves", "Catherine Howard|Katherine Howard|Howard", "Catherine Parr|Katherine Parr|Parr"],
  "near": ["Elizabeth I", "Mary I", "Elizabeth Woodville"]
}
```
- **Why hard:** most people know Anne Boleyn and maybe Catherine of Aragon. History buffs get all six.
- **Note:** three Catherines and two Annes, so the first names are **never** aliases. The surnames and "of X" parts are unique, so they are. If a player types just "Catherine", the game asks them to be more specific and does not count a miss.

---

## Bad → fixed

### Vague criterion
- **Bad:** "Biggest countries". Population or area? Players who think "population" will type Indonesia and be marked wrong.
- **Fixed:** "Largest countries by area" (stat, **easy**), with top = Russia, Canada, United States, China, Brazil, Australia; near = India, Argentina, Kazakhstan, Algeria.

  The US/China order depends on whether water counts, but both are in the six, so mention it in `source` and move on.

### Tie at the cut
- **Bad:** "Men with the most Grand Slam singles titles". Djokovic 24, Nadal 22, Federer 20, Sampras 14, Emerson 12, then Laver **and** Borg on 11. Rank 6 is a tie, so one of them is wrongly a miss.
- **Fixed:** "Women with the most Grand Slam singles titles": Margaret Court 24, Serena Williams 23, Steffi Graf 22, Helen Wills Moody 19, Chris Evert 18, Martina Navratilova 18. Next is Billie Jean King on 12. The tie sits *inside* the six, which is harmless, and there's a 6-title gap at the cut.

### Too many candidates (fan)
- **Bad:** "Most iconic Nintendo characters". Mario, Link, Pikachu, Donkey Kong, Kirby, Samus… or Luigi? Yoshi? Zelda? Bowser? Ten defensible answers for six slots means fair guesses become misses.
- **Fixed:** drop it, or anchor it to something countable or official (a published poll with ranked results, or a closed set such as a specific game's starting roster that really has six).

### Alias collision
- **Bad:** `"Ross Geller|Ross|Geller"` and `"Monica Geller|Monica|Geller"`. A guess of "Geller" matches whichever slot comes first.
- **Fixed:** keep the surname out of both. `boards:check` rejects the collision outright, so it can't slip through.

### Volatile with no date
- **Bad:** "Most-followed Instagram accounts" with no `asOf`. The order around ranks 5–8 changes every few months.
- **Fixed:** add `"asOf": <year>`, name the source, and keep it only if the six are well clear of #7. Otherwise choose a settled topic.
