import { documentText, documentTextWithoutSpoilers } from '@rezics/document';
import { taskLayout } from './memo-import-tasks';
import type { MemoPage, MemoResult, MemoSummary } from './memo';
import { copyTexts, type ImportRow } from './memo-import-preview';

export type Candidate = {
  memo: MemoSummary;
  difference?: { file: string; saved: string };
  check?: 'tasks' | 'markers' | 'titled' | 'same' | 'appended' | 'different' | 'unavailable' | 'changed';
};
export type Matches = {
  current: Candidate;
  position: number;
  total: number;
  later: MemoSummary[];
  // First unretained page, inside the already compared part of the active list.
  resume: string | null;
  interrupted?: boolean;
};
export type Comparison = {
  checked: number;
  matches: ReadonlyMap<number, Matches>;
  next: string | null;
};

// Match the Kernel's UTF-16 bound before taking 160 Unicode code points.
function prefix(text: string) {
  return Array.from(text.slice(0, 320)).slice(0, 160).join('');
}

/** Index once per review. A previous copy may have included the optional source line. */
export function indexExcerpts(rows: ImportRow[]) {
  const index = new Map<string, ImportRow[]>();
  for (const row of rows) {
    if (!row.preview) continue;
    const text = documentText(row.preview.body);
    const keys = copyTexts(row, text).map((variant) => prefix(variant.trim()));
    for (const key of new Set(keys)) {
      const entries = index.get(key);
      if (entries) entries.push(row);
      else index.set(key, [row]);
    }
  }
  return index;
}

/** Keep a window of references in active order. Never split a page at the window boundary. */
export function compareExcerpts(
  index: ReturnType<typeof indexExcerpts>,
  page: MemoPage,
  prior?: Comparison,
): Comparison {
  const matches = new Map(prior?.matches);
  const additions = new Map<number, MemoSummary[]>();
  for (const memo of page.items) {
    if (!('memoId' in memo) || memo.deletedAt) continue;
    for (const row of index.get(memo.excerpt) ?? []) {
      const list = additions.get(row.number);
      if (list) list.push(memo);
      else additions.set(row.number, [memo]);
    }
  }
  for (const [number, found] of additions) {
    const previous = matches.get(number);
    if (!previous) {
      matches.set(number, {
        current: { memo: found[0]! },
        position: 1,
        total: found.length,
        later: found.slice(1),
        resume: null,
      });
      continue;
    }
    const fits = !previous.resume && previous.later.length + found.length < 20;
    matches.set(number, {
      ...previous,
      total: previous.total + found.length,
      later: fits ? [...previous.later, ...found] : previous.later,
      resume: fits ? null : (previous.resume ?? prior!.next),
    });
  }
  return { matches, checked: (prior?.checked ?? 0) + page.items.length, next: page.next };
}

/** Read at most one deferred page. An intervening empty page still advances the cursor. */
export function refill(matches: Matches, row: ImportRow, page: MemoPage): Matches {
  const found = compareExcerpts(indexExcerpts([row]), page).matches.get(row.number);
  const later = found ? [found.current.memo, ...found.later] : [];
  const remaining = matches.total - matches.position - later.length;
  if (remaining < 0 || (remaining && !page.next) || later.some((memo) => memo.memoId === matches.current.memo.memoId))
    return { ...matches, current: { memo: matches.current.memo, check: 'changed' }, resume: null };
  return { ...matches, later, resume: remaining ? page.next : null, interrupted: false };
}

// Materialize a small window. A substring alone can retain an entire private document.
function passage(text: string, offset: number) {
  const start = Math.max(0, offset - 36);
  const end = offset + 84;
  const part = text.slice(start, end).replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/u, '');
  return [start ? '…' : '', ...part, end < text.length ? '…' : ''].join('');
}

export function compareText(row: ImportRow, memo: MemoSummary, result: MemoResult): Candidate {
  if (result.state !== 'detail') return { memo, check: result.state === 'missing' ? 'changed' : 'unavailable' };
  const { memoId, versionId, revisionId, body } = result.detail;
  if (memo.memoId !== memoId || memo.versionId !== versionId || memo.revisionId !== revisionId)
    return { memo, check: 'changed' };
  const original = row.preview!.body;
  const text = documentText(original);
  const file = text.trim();
  const saved = documentText(body).trim();
  const match = copyTexts(row, text).findIndex((variant) => saved === variant.trim());
  if (match >= 2) return { memo, check: 'markers' };
  if (match >= 0) {
    if (taskLayout(original) !== taskLayout(body)) return { memo, check: 'tasks' };
    return { memo, check: match === 0 ? 'same' : row.browser ? 'titled' : 'appended' };
  }
  // Never locate or quote a difference inside concealed content.
  if (documentTextWithoutSpoilers(original).trim() !== file || documentTextWithoutSpoilers(body).trim() !== saved)
    return { memo, check: 'different' };
  let offset = 0;
  while (file[offset] === saved[offset]) offset++;
  return { memo, check: 'different', difference: { file: passage(file, offset), saved: passage(saved, offset) } };
}
