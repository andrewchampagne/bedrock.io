// Theme + breadth tags for the original 47 prompts in prompts.ts. (Newer
// prompts carry their tags inline.) breadth = how many valid answers exist:
// wide (huge open category), medium, narrow (a short finite list).

import type { ThemeId } from './themes';

export type Breadth = 'wide' | 'medium' | 'narrow';

export const BASE_TAGS: Record<string, readonly [ThemeId, Breadth]> = {
  fruit: ['food', 'wide'],
  vegetable: ['food', 'wide'],
  cheese: ['food', 'medium'],
  spice: ['food', 'medium'],
  pasta: ['food', 'medium'],
  breakfast: ['food', 'wide'],
  bread: ['food', 'medium'],
  dessert: ['food', 'wide'],
  sandwich: ['food', 'medium'],

  dog: ['wild', 'wide'],
  sea: ['wild', 'wide'],
  tree: ['wild', 'wide'],
  bird: ['wild', 'wide'],
  mammal: ['wild', 'wide'],
  flower: ['wild', 'wide'],
  insect: ['wild', 'wide'],
  reptile: ['wild', 'medium'],

  africa: ['earth', 'narrow'],
  state: ['earth', 'narrow'],
  capital: ['earth', 'medium'],
  europe: ['earth', 'narrow'],
  space: ['earth', 'narrow'],
  river: ['earth', 'medium'],
  rock: ['earth', 'medium'],
  asia: ['earth', 'narrow'],
  gemstone: ['earth', 'medium'],
  constellation: ['earth', 'narrow'],

  element: ['science', 'medium'],
  bone: ['science', 'narrow'],
  dinosaur: ['science', 'narrow'],

  instrument: ['culture', 'medium'],
  language: ['culture', 'medium'],
  greekgod: ['culture', 'narrow'],
  dance: ['culture', 'medium'],
  shakespeare: ['culture', 'narrow'],
  superpower: ['culture', 'medium'],
  color: ['culture', 'wide'],

  boardgame: ['games', 'medium'],
  sport: ['games', 'wide'],
  cardgame: ['games', 'medium'],

  utensil: ['everyday', 'wide'],
  clothing: ['everyday', 'wide'],
  job: ['everyday', 'wide'],
  tool: ['everyday', 'wide'],
  currency: ['everyday', 'narrow'],
  beach: ['everyday', 'wide'],
};
