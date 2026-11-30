// The Outfitter's catalogue: every hat, pickaxe and minecart part a miner can
// wear or ride. The first option in each slot is the default and is always
// free; the rest are free basics or rewards for digging deep / finding gems.
//
// Hat rects are [x, y, w, h, colour] relative to the miner's feet-centre, the
// same frame as the body rects in render/miner.ts (head spans y -14..-11, the
// helmet lamp sits at x 3, y -17..-16 for every hat).

export type Requirement =
  | { kind: 'free' }
  | { kind: 'depth'; m: number }
  | { kind: 'tier'; tier: number }
  | { kind: 'gems'; n: number };

export interface CosmeticBase {
  id: string;
  name: string;
  req: Requirement;
}

export type HatRect = readonly [number, number, number, number, string];

export interface HatDef extends CosmeticBase {
  /** Outlined shape, drawn with the body. */
  rects: readonly HatRect[];
  /** Single highlight pixels drawn on top, not outlined: [x, y, colour]. */
  dots?: readonly (readonly [number, number, string])[];
}

export interface PickDef extends CosmeticBase {
  handle: string;
  head: string;
  edge: string;
}

export interface PaintDef extends CosmeticBase {
  base: string;
  shadow: string;
}

export interface TrimDef extends CosmeticBase {
  rim: string;
  rivet: string;
}

export interface WheelDef extends CosmeticBase {
  hub: string;
  /** The turning spoke pixel; null = a solid wheel with a fixed cap. */
  spoke: string | null;
  cap?: string;
}

export interface CargoDef extends CosmeticBase {
  /** 16×4 heap drawn on the cart's rim; '.' is empty. null = no cargo. */
  rows: readonly string[] | null;
  pal: Record<string, string>;
}

const FREE: Requirement = { kind: 'free' };

// ------------------------------------------------------------ headwear
export const HATS: readonly HatDef[] = [
  {
    id: 'hardhat', name: 'Hard Hat', req: FREE,
    rects: [[-2, -17, 5, 1, '#f0b42e'], [-3, -16, 6, 1, '#f0b42e'], [-3, -15, 7, 1, '#c98c1e']],
  },
  {
    id: 'cap', name: "Miner's Cap", req: FREE,
    rects: [[-2, -17, 4, 1, '#6a5640'], [-3, -16, 6, 1, '#5a4a3a'], [-3, -15, 8, 1, '#3e3226']],
    dots: [[-1, -17, '#8a7458']],
  },
  {
    id: 'widebrim', name: 'Wide Brim', req: FREE,
    rects: [[-1, -18, 3, 1, '#8a5a34'], [-2, -17, 5, 1, '#8a5a34'], [-2, -16, 5, 1, '#3a2418'], [-5, -15, 10, 1, '#6a4226']],
    dots: [[0, -18, '#a8754a']],
  },
  {
    id: 'copperpot', name: 'Copper Pot Helm', req: { kind: 'depth', m: 400 },
    rects: [[-2, -18, 5, 1, '#e08a4a'], [-3, -17, 7, 2, '#c06a34'], [-4, -15, 9, 1, '#8a4422']],
    dots: [[-1, -18, '#ffc08a'], [-2, -16, '#5a2a14'], [1, -16, '#5a2a14']],
  },
  {
    id: 'glowshroom', name: 'Glowshroom Cap', req: { kind: 'depth', m: 2000 },
    rects: [[-1, -19, 3, 1, '#3a5ad8'], [-3, -18, 7, 1, '#3a5ad8'], [-4, -17, 9, 2, '#3a5ad8'], [-4, -15, 9, 1, '#26349a']],
    dots: [[-2, -17, '#9ff3ff'], [0, -18, '#9ff3ff'], [1, -16, '#9ff3ff'], [-3, -16, '#6ad8ff']],
  },
  {
    id: 'goldhelm', name: 'Gold Helmet', req: { kind: 'tier', tier: 5 },
    rects: [[0, -19, 1, 1, '#e8463a'], [-1, -18, 3, 1, '#ffd84a'], [-2, -17, 5, 1, '#ffd84a'], [-3, -16, 6, 1, '#ffd84a'], [-3, -15, 7, 1, '#c8961a']],
    dots: [[-1, -17, '#fff2a8'], [-2, -16, '#fff2a8']],
  },
  {
    id: 'crystalcrown', name: 'Crystal Crown', req: { kind: 'gems', n: 12 },
    rects: [[-2, -18, 1, 2, '#e0c050'], [0, -19, 1, 3, '#e0c050'], [2, -18, 1, 2, '#e0c050'], [-2, -16, 5, 2, '#e0c050']],
    dots: [[-2, -18, '#62dcff'], [0, -19, '#c393ff'], [2, -18, '#4fe596'], [-1, -15, '#8a6a1e'], [1, -15, '#8a6a1e']],
  },
  {
    id: 'bedrockhelm', name: 'Bedrock Helm', req: { kind: 'depth', m: 7500 },
    rects: [[-2, -18, 5, 1, '#1a1428'], [-3, -17, 7, 2, '#1a1428'], [-3, -15, 7, 1, '#8a5cff']],
    dots: [[-1, -17, '#b48cff'], [0, -18, '#6a3cd8'], [1, -16, '#6a3cd8'], [-2, -16, '#3a2a5a']],
  },
];

// ------------------------------------------------------------ pickaxe
export const PICKS: readonly PickDef[] = [
  { id: 'iron', name: 'Iron', req: FREE, handle: '#9a6434', head: '#9aa3b0', edge: '#e0e6ee' },
  { id: 'stone', name: 'Stone', req: FREE, handle: '#8a5a30', head: '#6e6a66', edge: '#a8a29a' },
  { id: 'copper', name: 'Copper', req: FREE, handle: '#9a6434', head: '#c06a34', edge: '#f0a46a' },
  { id: 'amethyst', name: 'Amethyst', req: { kind: 'depth', m: 1400 }, handle: '#6a4a2a', head: '#8a4ad0', edge: '#e0b8ff' },
  { id: 'magma', name: 'Magma', req: { kind: 'depth', m: 3700 }, handle: '#3a2a2a', head: '#c8401c', edge: '#ffd04a' },
  { id: 'gold', name: 'Gold', req: { kind: 'tier', tier: 4 }, handle: '#7a4a24', head: '#e0a820', edge: '#fff0a0' },
  { id: 'diamond', name: 'Diamond', req: { kind: 'depth', m: 6200 }, handle: '#6a4a2a', head: '#4ad0e8', edge: '#e8ffff' },
  { id: 'starmetal', name: 'Starmetal', req: { kind: 'tier', tier: 6 }, handle: '#2a2240', head: '#3a2a7a', edge: '#ffe066' },
];

// ------------------------------------------------------------ minecart
export const PAINTS: readonly PaintDef[] = [
  { id: 'iron', name: 'Iron Grey', req: FREE, base: '#4a505c', shadow: '#2e323b' },
  { id: 'rust', name: 'Rust Red', req: FREE, base: '#8a3428', shadow: '#561e18' },
  { id: 'pine', name: 'Pine Green', req: FREE, base: '#2f6a3c', shadow: '#1c4226' },
  { id: 'cobalt', name: 'Cobalt', req: FREE, base: '#2f4f9a', shadow: '#1c3066' },
  { id: 'honey', name: 'Honey Gold', req: { kind: 'depth', m: 2800 }, base: '#c8901c', shadow: '#8a5a10' },
  { id: 'pearl', name: 'Pearl', req: { kind: 'depth', m: 4800 }, base: '#c8b8d8', shadow: '#8a7aa0' },
  { id: 'obsidian', name: 'Obsidian', req: { kind: 'depth', m: 7500 }, base: '#241c3a', shadow: '#0e0a1a' },
];

export const TRIMS: readonly TrimDef[] = [
  { id: 'iron', name: 'Iron', req: FREE, rim: '#8a93a3', rivet: '#6d7584' },
  { id: 'copper', name: 'Copper', req: FREE, rim: '#e08a4a', rivet: '#a8582a' },
  { id: 'brass', name: 'Brass', req: { kind: 'tier', tier: 3 }, rim: '#e8c46a', rivet: '#b08a34' },
  { id: 'gold', name: 'Gold', req: { kind: 'tier', tier: 5 }, rim: '#ffe066', rivet: '#e0a820' },
  { id: 'diamond', name: 'Diamond', req: { kind: 'gems', n: 18 }, rim: '#bff6ff', rivet: '#62dcff' },
];

export const WHEELS: readonly WheelDef[] = [
  { id: 'spoked', name: 'Spoked', req: FREE, hub: '#5d636f', spoke: '#b8c0cc' },
  { id: 'solid', name: 'Solid', req: FREE, hub: '#3a3f48', spoke: null, cap: '#8a93a3' },
  { id: 'red', name: 'Red Rims', req: FREE, hub: '#a8302a', spoke: '#ffd0c0' },
  { id: 'goldhub', name: 'Gold Hubs', req: { kind: 'gems', n: 6 }, hub: '#c8961a', spoke: '#fff2a8' },
  { id: 'crystal', name: 'Crystal', req: { kind: 'depth', m: 1400 }, hub: '#7a4ad0', spoke: '#e0c8ff' },
];

export const CARGOS: readonly CargoDef[] = [
  { id: 'empty', name: 'Empty', req: FREE, rows: null, pal: {} },
  {
    id: 'coal', name: 'Coal', req: FREE,
    rows: ['.....oo...oo....', '...ooaxo.oaao...', '.ooabbaaoaxbaoo.', 'oabbbbbbbbbbbbao'],
    pal: { o: '#0b0c10', a: '#46424e', b: '#22202a', x: '#9590a3' },
  },
  {
    id: 'ore', name: 'Copper Ore', req: { kind: 'depth', m: 150 },
    rows: ['.....oo...oo....', '...ooaxo.oaao...', '.ooaxbaaoabxaoo.', 'oabbbxbbbbbbxbao'],
    pal: { o: '#1a1210', a: '#8a7a6a', b: '#5a4a40', x: '#f0904a' },
  },
  {
    id: 'shrooms', name: 'Glowshrooms', req: { kind: 'depth', m: 2000 },
    rows: ['..rr.......rr...', '.rxrr.....rrxr..', '..s...rr...s....', '..s..rxrr..s....'],
    pal: { r: '#3a5ad8', x: '#9ff3ff', s: '#d8d0c0' },
  },
  {
    id: 'gems', name: 'Gem Pile', req: { kind: 'gems', n: 10 },
    rows: ['.....oo...oo....', '...ooxao.oayo...', '.ooazbaaoaxbzoo.', 'oabbybbxbbzbbyao'],
    pal: { o: '#120b10', a: '#5a4a60', b: '#3a3040', x: '#62dcff', y: '#c393ff', z: '#4fe596' },
  },
];

// ------------------------------------------------------------ slots
export type SlotKey = 'hat' | 'pick' | 'paint' | 'trim' | 'wheels' | 'cargo';
export type OutfitTab = 'miner' | 'cart';

export interface SlotDef {
  key: SlotKey;
  label: string;
  tab: OutfitTab;
  options: readonly CosmeticBase[];
}

export const SLOTS: readonly SlotDef[] = [
  { key: 'hat', label: 'Headwear', tab: 'miner', options: HATS },
  { key: 'pick', label: 'Pickaxe', tab: 'miner', options: PICKS },
  { key: 'paint', label: 'Paint', tab: 'cart', options: PAINTS },
  { key: 'trim', label: 'Trim', tab: 'cart', options: TRIMS },
  { key: 'wheels', label: 'Wheels', tab: 'cart', options: WHEELS },
  { key: 'cargo', label: 'Cargo', tab: 'cart', options: CARGOS },
];
