// Validates the board bank, or a draft against it; --accept merges a draft.
//
//   npm run boards:check                              whole bank
//   npm run boards:check -- content/drafts/x.json     a draft vs the bank
//   npm run boards:check -- a.json b.json             several drafts vs the bank and each other
//   npm run boards:accept -- content/drafts/x.json    merge passing boards
//
// Errors block a board (bad shape, duplicate id, repeat question). Warnings
// (likely repeat by answers, thin or lopsided categories) are printed but
// don't block. `--strict` treats draft warnings as errors.

import { mkdirSync, renameSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { CATEGORY_IDS, type CategoryFile } from '../../src/data/boards/types';
import { checkBank, checkBoard, crossCheck } from '../../src/data/boards/validate';
import { draftToBoard, isCategory, loadBank, printIssues, readDraft, writeCategory } from './lib';

function checkWholeBank(): number {
  const report = checkBank(loadBank());
  const errors = report.issues.filter((i) => i.level === 'error');
  const warns = report.issues.filter((i) => i.level === 'warn');
  printIssues(errors);
  printIssues(warns);
  console.log(`\n${report.boards.length} boards · ${errors.length} errors · ${warns.length} warnings`);
  return errors.length ? 1 : 0;
}

function checkDrafts(paths: string[], accept: boolean, strict: boolean): number {
  const files = loadBank();
  const bank = checkBank(files).boards;
  const draft = { boards: paths.flatMap((f) => readDraft(f).boards) };
  const good: typeof draft.boards = [];
  const accepted = [...bank];
  for (const d of draft.boards) {
    const issues = [...checkBoard(d.id, d)];
    if (!isCategory(d.category)) issues.push({ level: 'error', id: d.id, msg: `unknown category "${d.category}" (${CATEGORY_IDS.join(', ')})` });
    if (!d.bucket || !/^[a-z0-9-]+$/.test(d.bucket)) issues.push({ level: 'error', id: d.id, msg: 'bucket must be a lowercase slug' });
    issues.push(...crossCheck([draftToBoard(d)], accepted));
    const blocking = issues.filter((i) => i.level === 'error' || (strict && i.level === 'warn'));
    console.log(`${blocking.length ? '✗' : '✓'} ${d.category}/${d.bucket}/${d.id} [${d.difficulty}] ${d.q}`);
    printIssues(issues);
    if (!blocking.length) {
      good.push(d);
      accepted.push(draftToBoard(d));
    }
  }
  console.log(`\n${good.length}/${draft.boards.length} boards pass.`);
  if (!accept) return good.length === draft.boards.length ? 0 : 1;
  if (!good.length) {
    console.log('Nothing to merge.');
    return 1;
  }
  const byCat = new Map<string, CategoryFile>(files.map((f) => [f.data.category, f.data]));
  for (const d of good) {
    const file = byCat.get(d.category) ?? { category: d.category, buckets: {} };
    byCat.set(d.category, file);
    const { id, category: _c, bucket, ...data } = d;
    file.buckets[bucket] ??= {};
    file.buckets[bucket][id] = data;
  }
  const touched = new Set(good.map((d) => d.category));
  for (const c of touched) writeCategory(byCat.get(c)!);
  console.log(`Merged ${good.length} boards into ${[...touched].map((c) => `${c}.json`).join(', ')}.`);
  const after = checkBank(loadBank());
  const errs = after.issues.filter((i) => i.level === 'error');
  if (errs.length) {
    printIssues(errs);
    return 1;
  }
  // Move fully merged drafts aside so later checks don't trip over them.
  if (good.length === draft.boards.length) {
    for (const f of paths) {
      const dest = join(dirname(f), 'accepted');
      mkdirSync(dest, { recursive: true });
      renameSync(f, join(dest, basename(f)));
      console.log(`Moved ${f} to ${join(dest, basename(f))}.`);
    }
  }
  console.log('Bank still passes. Run `npm test` to finish.');
  return 0;
}

const drafts = process.argv.slice(2).filter((a) => !a.startsWith('--'));
process.exit(drafts.length ? checkDrafts(drafts, process.argv.includes('--accept'), process.argv.includes('--strict')) : checkWholeBank());
