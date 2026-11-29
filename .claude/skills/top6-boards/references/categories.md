# Categories and buckets

There are ten categories, each a file at `src/data/boards/<id>.json`. Buckets are hidden sub-groups inside a category. Players never see them, so they are only for keeping the bank organised and varied. Reuse a bucket when it fits, and add a new lowercase slug when nothing does.

The topic ideas below are starting points, **not** existing boards. Always check `npm run boards:list -- --find <word>` first. Every idea still has to pass the rules in SKILL.md: one clear criterion, a clean #6/#7 cut, and guessable members.

## Who owns what

| Topic | Category · bucket |
|---|---|
| Theatre and musicals, Tony Awards | pop · `stage` |
| Grammys, charts, streaming | music |
| Oscars for a film | screen |
| Oscars for a person's career | pop · `awards` |
| Video games, anime, comics | fandom |
| Board games and toys | pop · `trends-toys` |
| A country-level ranking about a topic (most Eurovision wins, most medals) | the topic's category, not geo |

## pop · Pop Culture
Celebrities, internet culture, brands, toys, holidays and awards.
| Bucket | Topic ideas |
|---|---|
| social-media | most-subscribed YouTube channels (asOf), most-followed accounts (asOf), most-downloaded apps of a fixed year |
| celebrities | most-awarded hosts, the Kardashian-Jenner siblings (set), famous Jonas/Hemsworth/etc. families |
| brands | most valuable brands (asOf), best-selling car models of all time, fast fashion giants by revenue |
| trends-toys | best-selling toys of all time, best-selling board games, best-selling trading card games |
| awards | most Oscar wins by a film, most Grammys won (people), EGOT winners by year |

## screen · Film & TV
| Bucket | Topic ideas |
|---|---|
| movies | highest-grossing films (asOf), longest-running film franchises, Best Picture winners of a decade |
| tv-shows | main casts as sets (Friends), longest-running US sitcoms, most-watched US series finales |
| animation | highest-grossing animated films, Pixar's first six films (set), Disney princesses by debut |
| box-office | biggest opening weekends (asOf), highest-grossing directors |
| characters | James Bond actors (set if six fits), Doctor Who actors by era, famous fictional butlers |

## music · Music
| Bucket | Topic ideas |
|---|---|
| artists | best-selling music artists of all time, most Billboard Hot 100 number ones, most-streamed artists (asOf) |
| songs | longest-running Hot 100 number ones, best-selling singles of all time, most-viewed music videos (asOf) |
| albums | best-selling albums of all time, Taylor Swift's first six studio albums (set) |
| instruments | instruments of a standard orchestra section, best-selling guitar models |
| genres | members of famous bands (sets with exactly six), Eurovision's most successful countries |

## fandom · Fandoms (anime, comics, games)
The natural home of `fan` and `set` boards: favourite characters, casts and rosters.
| Bucket | Topic ideas |
|---|---|
| anime | fan-favourite characters per series (from polls), Straw Hat crew by joining order, best-selling manga (asOf) |
| video-games | best-selling video games, best-selling consoles, original Pokémon types or starters (when exactly six) |
| comics | original Avengers (set), longest-running comic series, Batman's most famous villains (only with a poll) |
| characters | Infinity Stones (set), Hogwarts staff (a defined six), Zelda dungeon items |
| franchises | highest-grossing media franchises, longest-running video game series |

## sports · Sports
| Bucket | Topic ideas |
|---|---|
| soccer | most World Cup wins (countries), Ballon d'Or record holders, top scorers in a league's history |
| basketball | NBA all-time points leaders, most NBA championships by team |
| olympics | most Olympic medals (athletes), Summer Olympics host cities by count |
| american-football | most Super Bowl wins (teams), NFL career passing yards leaders |
| records | Grand Slam singles leaders, F1 championships, cricket's highest Test run-scorers |

## geo · Geography
Mostly `stat`. Mind ties and measurement quirks at the cut.
| Bucket | Topic ideas |
|---|---|
| countries | largest by area, most populous, most neighbours, most visited by tourists (asOf) |
| cities | most populous metro areas (fixed source), most visited cities, capitals by elevation |
| natural-features | longest rivers, highest mountains, largest lakes, largest deserts, biggest islands |
| landmarks | New Seven Wonders (set only if six fits; it's seven), tallest buildings (asOf) |
| borders-flags | US states by area, Canadian provinces by population, flags with the most colours |

## history · History
| Bucket | Topic ideas |
|---|---|
| empires | largest empires by peak area, longest-lasting dynasties |
| leaders | Henry VIII's wives (set), longest-reigning British monarchs, first six US presidents (set) |
| wars | longest wars in history, deadliest wars of the 20th century (tasteful, sourced), largest battles by troop numbers |
| inventions | Apollo missions that landed on the Moon (exactly six: 11, 12, 14, 15, 16, 17), inventors with the most patents (sourced) |
| ancient | first six Roman emperors in order, largest ancient cities (sourced), longest-reigning pharaohs |

## science · Science & Nature
| Bucket | Topic ideas |
|---|---|
| space | largest planets, largest moons, nearest stars, brightest stars in the night sky |
| animals | fastest land animals, largest living animals, most popular dog breeds (AKC, asOf) |
| elements | most abundant elements in Earth's crust, noble gases (count carefully), most abundant in the human body |
| human-body | largest organs, longest bones, most common blood types (sourced) |
| plants | tallest tree species, most-produced crops worldwide |

## food · Food & Drink
| Bucket | Topic ideas |
|---|---|
| dishes | most-ordered takeaway dishes (sourced), Italian pasta shapes (only with a source) |
| drinks | most consumed beverages worldwide, best-selling soft drinks, coffee drinks on a classic menu |
| produce | most produced fruits worldwide, most consumed vegetables (sourced) |
| fast-food | largest fast-food chains by locations (asOf), McDonald's menu classics |
| sweets | best-selling chocolate bars, Willy Wonka's golden ticket children (a set of five, so it won't work) |

## books · Books & Myth
| Bucket | Topic ideas |
|---|---|
| novels | best-selling novels of all time, BBC Big Read (fan), Harry Potter books in order (first six) |
| authors | best-selling fiction authors, most-translated authors |
| mythology | Olympian gods (choose a defined six), Norse gods by fame (poll only), labours of Hercules (first six) |
| childrens-books | first six Narnia books in publication order, best-selling children's books (sourced), Mr. Men by first publication |
| fairy-tales | Disney's first six princesses (by debut), Andersen tales with the most screen adaptations (sourced). Many famous groups are 7 (dwarfs) or 3 (pigs), so count carefully. |
| words | Shakespeare's most-performed plays (RSC records), most spoken languages by total speakers (Ethnologue, asOf), longest words in a major dictionary. Avoid lists with one-letter answers ("a", "I"). |

Several ideas carry warnings ("it's seven", "watch the count"). Lists of 5 or 7 tempt you, but a board must have exactly six. Pick a defined six (e.g. "first six in order") or move on.
