// The gem roster: 6 rarity tiers × 4 depth variants. You unearth a gem of
// your answer's tier; which variant depends on the stratum you're in.

export type GemShape =
  | 'lump' | 'shard' | 'nugget' | 'orechunk' | 'prism' | 'cluster' | 'round'
  | 'stepcut' | 'pear' | 'marquise' | 'cabochon' | 'trillion' | 'heart' | 'star' | 'core';

export interface GemPalette {
  o: string; // outline
  d: string; // dark
  m: string; // mid
  l: string; // light
  w: string; // highlight
  x?: string; // accent (ore flecks / fire)
}

export interface GemDef {
  id: string;
  name: string;
  tier: number; // 1..6
  variant: number; // 0..3
  shape: GemShape;
  pal: GemPalette;
  lore: string;
  /** Special render effects. */
  fx?: 'opal' | 'prism' | 'sparkle';
}

export const GEMS: readonly GemDef[] = [
  // Tier 1 · Rubble
  { id: 'pebble', name: 'Pebble', tier: 1, variant: 0, shape: 'lump', lore: 'Smooth, round and gloriously ordinary.',
    pal: { o: '#221d1b', d: '#5d5650', m: '#847b72', l: '#a9a096', w: '#d6cfc6' } },
  { id: 'coal', name: 'Coal Lump', tier: 1, variant: 1, shape: 'lump', lore: 'Keeps the lanterns burning.',
    pal: { o: '#060507', d: '#18161b', m: '#2a2730', l: '#46424e', w: '#9590a3' } },
  { id: 'flint', name: 'Flint Shard', tier: 1, variant: 2, shape: 'shard', lore: 'Strike it right and it sparks.',
    pal: { o: '#1a1512', d: '#4a3d33', m: '#6e5b4b', l: '#94806b', w: '#cdbca5' } },
  { id: 'obsidian', name: 'Obsidian Chip', tier: 1, variant: 3, shape: 'shard', lore: 'Volcanic glass, sharp as gossip.',
    pal: { o: '#050309', d: '#170f24', m: '#2a1d3e', l: '#4b3870', w: '#c2b0f0' } },

  // Tier 2 · Ore
  { id: 'copper', name: 'Copper Nugget', tier: 2, variant: 0, shape: 'nugget', lore: 'Pennies in waiting.',
    pal: { o: '#341608', d: '#8a3f1c', m: '#c4672f', l: '#e8914f', w: '#ffd3a6' } },
  { id: 'ironore', name: 'Iron Ore', tier: 2, variant: 1, shape: 'orechunk', lore: 'Rust-red and reliable.',
    pal: { o: '#1e1817', d: '#4c4140', m: '#6e605c', l: '#8d7d77', w: '#b4a49c', x: '#c25a2c' } },
  { id: 'silver', name: 'Silver Vein', tier: 2, variant: 2, shape: 'orechunk', lore: 'A bright thread through dull stone.',
    pal: { o: '#1c1d23', d: '#43454f', m: '#636673', l: '#878b99', w: '#ffffff', x: '#e4ebf5' } },
  { id: 'gold', name: 'Gold Nugget', tier: 2, variant: 3, shape: 'nugget', lore: 'The one that started every rush.',
    pal: { o: '#3a2804', d: '#a8740f', m: '#e0a923', l: '#ffd447', w: '#fff7c8' } },

  // Tier 3 · Crystal
  { id: 'quartz', name: 'Quartz Point', tier: 3, variant: 0, shape: 'prism', lore: 'Clear as a mountain spring.',
    pal: { o: '#343c4a', d: '#93a2b8', m: '#c3cfdf', l: '#e5ecf6', w: '#ffffff' } },
  { id: 'amethyst', name: 'Amethyst Cluster', tier: 3, variant: 1, shape: 'cluster', lore: "A geode's purple secret.",
    pal: { o: '#240c38', d: '#5e2a8c', m: '#8f4fd0', l: '#b98af0', w: '#efdcff' } },
  { id: 'citrine', name: 'Citrine Cluster', tier: 3, variant: 2, shape: 'cluster', lore: 'Bottled autumn sunlight.',
    pal: { o: '#422404', d: '#b8620f', m: '#f0961c', l: '#ffc04a', w: '#fff2bf' } },
  { id: 'aquamarine', name: 'Aquamarine', tier: 3, variant: 3, shape: 'prism', lore: 'Seawater, somehow, underground.',
    pal: { o: '#0b343d', d: '#2a8ea0', m: '#56c8d8', l: '#94e6ef', w: '#ebffff' } },

  // Tier 4 · Precious
  { id: 'garnet', name: 'Garnet', tier: 4, variant: 0, shape: 'round', lore: 'Deep red and old as the hills.',
    pal: { o: '#250407', d: '#6a0f1c', m: '#a01c2c', l: '#d4364a', w: '#ff9fab' } },
  { id: 'emerald', name: 'Emerald', tier: 4, variant: 1, shape: 'stepcut', lore: 'Green fire in a step cut.',
    pal: { o: '#022512', d: '#0b6a36', m: '#14a052', l: '#3fd480', w: '#c4ffdb' } },
  { id: 'sapphire', name: 'Sapphire', tier: 4, variant: 2, shape: 'pear', lore: 'A drop of midnight sky.',
    pal: { o: '#040a33', d: '#0f2690', m: '#1f4ad0', l: '#4f7cf5', w: '#c8d7ff' } },
  { id: 'ruby', name: 'Ruby', tier: 4, variant: 3, shape: 'marquise', lore: 'Burns brighter than your lamp.',
    pal: { o: '#29020b', d: '#8a0a26', m: '#d01440', l: '#ff4a6e', w: '#ffc8d3' } },

  // Tier 5 · Mythic
  { id: 'opal', name: 'Opal', tier: 5, variant: 0, shape: 'cabochon', lore: 'Every colour at once, never the same twice.', fx: 'opal',
    pal: { o: '#28303b', d: '#8fa3b8', m: '#c7d6e3', l: '#e8f0f6', w: '#ffffff', x: '#ff6ab0' } },
  { id: 'alexandrite', name: 'Alexandrite', tier: 5, variant: 1, shape: 'trillion', lore: 'Green by daylight, violet by lamplight.',
    pal: { o: '#0e2622', d: '#1b5a4c', m: '#2f9a7a', l: '#9a5ac8', w: '#ecd0ff' } },
  { id: 'tanzanite', name: 'Tanzanite', tier: 5, variant: 2, shape: 'stepcut', lore: 'Found beneath a single hillside on Earth.',
    pal: { o: '#120936', d: '#2e1a8a', m: '#4a32c8', l: '#7a62f0', w: '#d8d0ff' } },
  { id: 'painite', name: 'Painite', tier: 5, variant: 3, shape: 'trillion', lore: 'Once the rarest mineral ever catalogued.',
    pal: { o: '#260903', d: '#6a1e0c', m: '#a8401c', l: '#e0743a', w: '#ffcca0' } },

  // Tier 6 · Motherlode
  { id: 'diamond', name: 'Diamond', tier: 6, variant: 0, shape: 'round', lore: 'Pressure, patience, perfection.', fx: 'sparkle',
    pal: { o: '#26364a', d: '#8fb8d8', m: '#c8e4f5', l: '#eaf8ff', w: '#ffffff' } },
  { id: 'pinkdiamond', name: 'Pink Diamond', tier: 6, variant: 1, shape: 'heart', lore: 'A blush in the deep dark.', fx: 'sparkle',
    pal: { o: '#360920', d: '#c0407a', m: '#f07aaa', l: '#ffb4d2', w: '#fff2f8' } },
  { id: 'starstone', name: 'Starstone', tier: 6, variant: 2, shape: 'star', lore: 'Fell from the sky. Waited a million years.', fx: 'sparkle',
    pal: { o: '#382804', d: '#c8901a', m: '#ffc83a', l: '#fff07a', w: '#ffffff' } },
  { id: 'bedrockheart', name: 'Bedrock Heart', tier: 6, variant: 3, shape: 'core', lore: 'The slow pulse of the world itself.', fx: 'prism',
    pal: { o: '#08050e', d: '#3a1a6a', m: '#7a3ad0', l: '#ff7ad8', w: '#ffffff' } },
];

export function gemFor(tier: number, variant: number): GemDef {
  return GEMS.find((g) => g.tier === tier && g.variant === variant) ?? GEMS[0];
}

export function gemById(id: string): GemDef | undefined {
  return GEMS.find((g) => g.id === id);
}
