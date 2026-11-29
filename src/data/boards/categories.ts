// The ten board categories. Players only ever see these on the Tunnels fork
// signs; everywhere else questions are simply drawn across all of them.

import type { CategoryId } from './types';

export interface CategoryDef {
  id: CategoryId;
  name: string;
  /** Short line shown on the tunnel sign. */
  blurb: string;
  /** Sign colour. */
  color: string;
  /** 8×8 pixel icon. */
  icon: readonly string[];
}

export const CATEGORIES: readonly CategoryDef[] = [
  { id: 'pop', name: 'Pop Culture', blurb: 'Stars & stuff', color: '#e05a8a',
    icon: ['...##...', '...##...', '########', '.######.', '..####..', '.##..##.', '##....##', '........'] },
  { id: 'screen', name: 'Film & TV', blurb: 'Reels & reruns', color: '#d04a3a',
    icon: ['#.#.#.#.', '########', '#......#', '#......#', '#......#', '########', '#.#.#.#.', '........'] },
  { id: 'music', name: 'Music', blurb: 'Hits & legends', color: '#b07bd8',
    icon: ['....##..', '....###.', '....#.##', '....#...', '..###...', '.####...', '.###....', '........'] },
  { id: 'fandom', name: 'Fandoms', blurb: 'Anime, comics, games', color: '#5fc8c0',
    icon: ['.######.', '#.#..#.#', '########', '#..##..#', '########', '#.#..#.#', '.######.', '........'] },
  { id: 'sports', name: 'Sports', blurb: 'Balls & medals', color: '#e0b030',
    icon: ['..####..', '.#.##.#.', '#..##..#', '########', '#..##..#', '.#.##.#.', '..####..', '........'] },
  { id: 'geo', name: 'Geography', blurb: 'Maps & flags', color: '#4a8ad0',
    icon: ['..####..', '.##..##.', '#.###..#', '#..####.', '#...##.#', '.##..##.', '..####..', '........'] },
  { id: 'history', name: 'History', blurb: 'Kings & ruins', color: '#c05a4a',
    icon: ['#.#..#.#', '########', '.######.', '.##..##.', '.######.', '.######.', '.######.', '########'] },
  { id: 'science', name: 'Science & Nature', blurb: 'Beasts & beakers', color: '#4fa04a',
    icon: ['..###...', '...#....', '...#....', '..###...', '.#####..', '#######.', '#######.', '.#####..'] },
  { id: 'food', name: 'Food & Drink', blurb: 'The mess hall', color: '#e0743a',
    icon: ['...##...', '..#..#..', '.######.', '#......#', '#.#..#.#', '#......#', '.######.', '........'] },
  { id: 'books', name: 'Books & Myth', blurb: 'Tales & legends', color: '#a89880',
    icon: ['........', '.##..##.', '#..##..#', '#..##..#', '#..##..#', '#..##..#', '.##..##.', '........'] },
];

export const categoryById = (id: string): CategoryDef => CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[0];
