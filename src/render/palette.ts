// The one palette the UI is painted from. installChrome() writes these as CSS
// custom properties (--name), so stylesheets never invent their own colours.
// (The canvas strata keep their own per-zone ramps in world.ts.)

export const PALETTE = {
  // darks
  'ink-deep': '#050304',
  ink: '#0b0809',
  well: '#0d090a',
  coal: '#151012',
  row: '#161011',
  soot: '#1f1719',
  rule: '#2c2225',
  'rock-hi': '#43353a',
  // timber
  'wood-d': '#3d2414',
  wood: '#6b4022',
  'wood-l': '#9a6234',
  'wood-hl': '#c48a4c',
  // iron
  'iron-d': '#1c1e23',
  iron: '#33363e',
  'iron-l': '#555b67',
  'iron-hl': '#8b93a1',
  // text
  text: '#f1e6cc',
  'text-dim': '#bba586',
  'text-faint': '#7d6b55',
  chalk: '#ecebe2',
  // lamp + signals
  lamp: '#ffb547',
  'lamp-hot': '#ffe28a',
  'lamp-d': '#b8691e',
  danger: '#e8503a',
  water: '#8fd0ff',
  // rarity tiers (t0 = cave-in)
  t0: '#e8503a',
  t1: '#b3a08a',
  t2: '#ec8f4d',
  t3: '#c393ff',
  t4: '#4fe596',
  t5: '#62dcff',
  t6: '#ffe066',
  // strata: label colour / gauge colour
  'z-topsoil': '#c08a58',
  'z-clay': '#e0844e',
  'z-granite': '#c4bec0',
  'z-slate': '#9aaad8',
  'z-crystal': '#bc96ff',
  'z-magma': '#ff8a4a',
  'z-bedrock': '#d4ccf4',
  'zg-topsoil': '#7a5232',
  'zg-clay': '#b86a3a',
  'zg-granite': '#7c7779',
  'zg-slate': '#475270',
  'zg-crystal': '#6a46b8',
  'zg-magma': '#c8481c',
  'zg-bedrock': '#34323e',
} as const;

export type PaletteName = keyof typeof PALETTE;
