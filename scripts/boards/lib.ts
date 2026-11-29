// Disk helpers for the board scripts: load category files with their raw
// text (for the duplicate-key scan), read drafts, and write category files
// in one stable, diff-friendly format.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CATEGORY_IDS, type Board, type BoardData, type CategoryFile, type CategoryId } from '../../src/data/boards/types';
import type { BankFile } from '../../src/data/boards/validate';

export const BOARDS_DIR = 'src/data/boards';
export const DRAFTS_DIR = 'content/drafts';

export function loadBank(): BankFile[] {
  return readdirSync(BOARDS_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((name) => {
      const raw = readFileSync(join(BOARDS_DIR, name), 'utf8');
      return { name, raw, data: JSON.parse(raw) as CategoryFile };
    });
}

/** A draft board: a board plus where it should live. */
export interface DraftBoard extends BoardData {
  id: string;
  category: CategoryId;
  bucket: string;
}

export interface Draft {
  boards: DraftBoard[];
  [k: string]: unknown;
}

export function readDraft(file: string): Draft {
  const d = JSON.parse(readFileSync(file, 'utf8')) as Draft;
  if (!Array.isArray(d.boards)) throw new Error(`${file}: expected { "boards": [...] }`);
  return d;
}

export const draftToBoard = (d: DraftBoard): Board => ({ ...d });

const FIELD_ORDER: (keyof BoardData)[] = ['q', 'kind', 'difficulty', 'asOf', 'top', 'near', 'source'];
const j = (v: unknown) => JSON.stringify(v);

/** Stable formatting: buckets and ids sorted, one field per line, lists inline. */
export function formatCategory(file: CategoryFile): string {
  const lines: string[] = ['{', `  "category": ${j(file.category)},`, '  "buckets": {'];
  const buckets = Object.keys(file.buckets).sort();
  buckets.forEach((bucket, bi) => {
    const boards = file.buckets[bucket];
    const ids = Object.keys(boards).sort();
    if (!ids.length) {
      lines.push(`    ${j(bucket)}: {}${bi < buckets.length - 1 ? ',' : ''}`);
      return;
    }
    lines.push(`    ${j(bucket)}: {`);
    ids.forEach((id, ii) => {
      const b = boards[id];
      const fields = FIELD_ORDER.filter((k) => b[k] !== undefined);
      lines.push(`      ${j(id)}: {`);
      fields.forEach((k, fi) => lines.push(`        ${j(k)}: ${j(b[k])}${fi < fields.length - 1 ? ',' : ''}`));
      lines.push(`      }${ii < ids.length - 1 ? ',' : ''}`);
    });
    lines.push(`    }${bi < buckets.length - 1 ? ',' : ''}`);
  });
  lines.push('  }', '}', '');
  return lines.join('\n');
}

export function writeCategory(file: CategoryFile): void {
  writeFileSync(join(BOARDS_DIR, `${file.category}.json`), formatCategory(file));
}

export function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

export const isCategory = (c: string | undefined): c is CategoryId => !!c && (CATEGORY_IDS as readonly string[]).includes(c);

export function printIssues(issues: { level: string; id: string; msg: string }[]): void {
  for (const i of issues) console.log(`  ${i.level === 'error' ? '✗' : '!'} ${i.id}: ${i.msg}`);
}
