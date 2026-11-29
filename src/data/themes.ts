// The eight themes every prompt belongs to. Themes drive daily-set variety
// and the left/right tunnel choices in Tunnels mode.

export type ThemeId = 'food' | 'wild' | 'earth' | 'science' | 'culture' | 'games' | 'everyday' | 'history';

export interface ThemeDef {
  id: ThemeId;
  name: string;
  /** Short line shown on the tunnel sign. */
  blurb: string;
  /** Sign colour (palette entry). */
  color: string;
  /** 8×8 pixel icon. */
  icon: readonly string[];
}

export const THEMES: readonly ThemeDef[] = [
  { id: 'food', name: 'Food & Drink', blurb: 'The mess hall', color: '#e0743a',
    icon: ['...##...', '..#..#..', '.######.', '#......#', '#.#..#.#', '#......#', '.######.', '........'] },
  { id: 'wild', name: 'Wild Things', blurb: 'Beasts & blooms', color: '#4fa04a',
    icon: ['...##...', '..####..', '.######.', '########', '.######.', '...##...', '...##...', '..####..'] },
  { id: 'earth', name: 'Land & Sky', blurb: 'Maps & stars', color: '#4a8ad0',
    icon: ['..####..', '.#.##.#.', '#..##..#', '########', '#..##..#', '.#.##.#.', '..####..', '........'] },
  { id: 'science', name: 'Lab Notes', blurb: 'Bones & beakers', color: '#5fc8c0',
    icon: ['..###...', '...#....', '...#....', '..###...', '.#####..', '#######.', '#######.', '.#####..'] },
  { id: 'culture', name: 'Arts & Lore', blurb: 'Songs & legends', color: '#b07bd8',
    icon: ['....##..', '....###.', '....#.##', '....#...', '..###...', '.####...', '.###....', '........'] },
  { id: 'games', name: 'Fun & Games', blurb: 'Balls & boards', color: '#e0b030',
    icon: ['.######.', '#.#..#.#', '########', '#..##..#', '########', '#.#..#.#', '.######.', '........'] },
  { id: 'everyday', name: 'Odds & Ends', blurb: 'Stuff in the shed', color: '#a89880',
    icon: ['........', '.##..##.', '.######.', '..####..', '...##...', '...##...', '...##...', '...##...'] },
  { id: 'history', name: 'Old Times', blurb: 'Kings & ruins', color: '#c05a4a',
    icon: ['#.#..#.#', '########', '.######.', '.##..##.', '.######.', '.######.', '.######.', '########'] },
];

export const themeById = (id: string): ThemeDef => THEMES.find((t) => t.id === id) ?? THEMES[0];
