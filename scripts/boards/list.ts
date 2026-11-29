// Prints the board catalogue so you can see what exists before writing more.
//
//   npm run boards:list                         every board + balance table
//   npm run boards:list -- --category geo       one category
//   npm run boards:list -- --find river         search questions and answers
//   npm run boards:list -- --balance            just the difficulty table

import { normalize } from '../../src/logic/match';
import { DIFFICULTIES } from '../../src/data/boards/types';
import { checkBank, shortestDifficulty } from '../../src/data/boards/validate';
import { arg, isCategory, loadBank } from './lib';

function main(): void {
  const cat = arg('category');
  const find = arg('find');
  if (cat && !isCategory(cat)) {
    console.error(`Unknown category "${cat}".`);
    process.exit(1);
  }
  const { boards, balance } = checkBank(loadBank());
  if (!process.argv.includes('--balance')) {
    const needle = find ? normalize(find) : '';
    const shown = boards.filter((b) => (!cat || b.category === cat) && (!needle || normalize(`${b.q} ${b.top.join(' ')} ${b.id}`).includes(needle)));
    let lastGroup = '';
    for (const b of shown.sort((a, z) => (a.category + a.bucket + a.id).localeCompare(z.category + z.bucket + z.id))) {
      const group = `${b.category}/${b.bucket}`;
      if (group !== lastGroup) console.log(`\n[${group}]`);
      lastGroup = group;
      console.log(`  ${b.id.padEnd(42)} ${b.difficulty.padEnd(6)} ${b.kind.padEnd(4)} ${b.q}`);
    }
    console.log(`\n${shown.length} boards shown (${boards.length} in bank).`);
  }
  console.log('\ncategory   easy medium hard  total  write next');
  for (const [c, row] of Object.entries(balance)) {
    if (cat && c !== cat) continue;
    const total = DIFFICULTIES.reduce((n, d) => n + row[d], 0);
    console.log(`${c.padEnd(10)} ${String(row.easy).padStart(4)} ${String(row.medium).padStart(6)} ${String(row.hard).padStart(4)}  ${String(total).padStart(5)}  ${shortestDifficulty(row)}`);
  }
}

main();
