// Removes boards from the bank by id (to replace or retire them).
//
//   npm run boards:remove -- some-board-id another-id
//
// Rewrites the affected category files in the standard format and re-checks
// the bank. Removed boards are printed in draft form, so they're easy to
// restore or rework.

import { checkBank } from '../../src/data/boards/validate';
import { loadBank, printIssues, writeCategory } from './lib';

function main(): number {
  const ids = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  if (!ids.length) {
    console.error('Usage: npm run boards:remove -- <board-id> [<board-id> …]');
    return 1;
  }
  const files = loadBank();
  const removed: unknown[] = [];
  const touched = new Set<string>();
  for (const id of ids) {
    let found = false;
    for (const f of files) {
      for (const [bucket, boards] of Object.entries(f.data.buckets)) {
        if (!boards[id]) continue;
        removed.push({ category: f.data.category, bucket, id, ...boards[id] });
        delete boards[id];
        touched.add(f.data.category);
        found = true;
      }
    }
    if (!found) console.log(`! no board with id "${id}"`);
  }
  for (const f of files) if (touched.has(f.data.category)) writeCategory(f.data);
  if (removed.length) {
    console.log(`Removed ${removed.length} board(s):\n${JSON.stringify({ boards: removed }, null, 2)}`);
  }
  const errs = checkBank(loadBank()).issues.filter((i) => i.level === 'error');
  printIssues(errs);
  return errs.length ? 1 : 0;
}

process.exit(main());
