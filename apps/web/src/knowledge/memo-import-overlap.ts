import { documentText, documentTextWithoutSpoilers } from '@rezics/document';
import { memoCapturedAt, type MemoPage, type MemoResult, type MemoSummary } from './memo';
import { sourceLine, type ImportRow } from './memo-import-preview';

export type Candidate = {
  memo: MemoSummary;
  difference?: { file: string; saved: string };
  check?: 'same' | 'appended' | 'different' | 'unavailable' | 'changed';
};
export type Comparison = {
  checked: number;
  matches: ReadonlyMap<number, Candidate>;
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
    const plain = prefix(text.trim());
    const appended = prefix((text + '\n' + sourceLine(row)).trim());
    for (const key of new Set([plain, appended])) {
      const entries = index.get(key);
      if (entries) entries.push(row);
      else index.set(key, [row]);
    }
  }
  return index;
}

/** Retain one example per file row. Prefer a matching capture instant over a newer excerpt. */
export function compareExcerpts(
  index: ReturnType<typeof indexExcerpts>,
  page: MemoPage,
  prior?: Comparison,
): Comparison {
  const matches = new Map(prior?.matches);
  for (const memo of page.items) {
    if (!('memoId' in memo) || memo.deletedAt) continue;
    for (const row of index.get(memo.excerpt) ?? []) {
      const previous = matches.get(row.number);
      if (previous) {
        if (!row.created || previous.check === 'same' || previous.check === 'appended') continue;
        const instant = Date.parse(row.created);
        if (Date.parse(memoCapturedAt(previous.memo)) === instant || Date.parse(memoCapturedAt(memo)) !== instant)
          continue;
      }
      matches.set(row.number, { memo });
    }
  }
  return { matches, checked: (prior?.checked ?? 0) + page.items.length, next: page.next };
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
  if (saved === file) return { memo, check: 'same' };
  if (saved === (text + '\n' + sourceLine(row)).trim()) return { memo, check: 'appended' };
  // Never locate or quote a difference inside concealed content.
  if (documentTextWithoutSpoilers(original).trim() !== file || documentTextWithoutSpoilers(body).trim() !== saved)
    return { memo, check: 'different' };
  let offset = 0;
  while (file[offset] === saved[offset]) offset++;
  return { memo, check: 'different', difference: { file: passage(file, offset), saved: passage(saved, offset) } };
}
