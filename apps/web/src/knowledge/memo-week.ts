import { documentText, fromPlainText } from '@rezics/document';
import { day, midnight, shiftDay } from './memo-days';
import { memoCapturedAt, type MemoSummary } from './memo';
import { savedMemoText } from './memo-selection';
import type { MemoOperations } from './memo-workspace';

export const weekLimit = 10;

export function weekThrough(end: string) {
  const start = shiftDay(end, -6);
  return { from: midnight(start < '0001-01-02' ? '0001-01-02' : start), until: midnight(end, true) };
}

export function periodLabel(range: ReturnType<typeof weekThrough>, locale: string) {
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  return dates.formatRange(new Date(day(range.from)), new Date(day(range.until, -1)));
}

type WeekRead = Pick<MemoOperations, 'read' | 'current'>;

export async function prepareWeek(
  rows: readonly MemoSummary[],
  title: string,
  locale: string,
  operations: WeekRead,
  progress: (index: number) => void,
) {
  if (!rows.length || rows.length > weekLimit) return { state: 'limit' } as const;
  const times = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const sections = [title];
  let length = title.length;
  // Read each chosen head once. Never expand a timeline excerpt or a concealed passage.
  for (const [index, row] of rows.entries()) {
    if (!operations.current()) return;
    progress(index);
    const read = await operations.read({ kind: 'read', memoId: row.memoId, resolveLinks: false });
    if (!operations.current() || read.state === 'retired') return;
    if (read.state !== 'detail') return { state: read.state === 'missing' ? 'missing' : 'retry', index } as const;
    const { detail } = read;
    if (row.memoId !== detail.memoId || memoCapturedAt(detail) !== memoCapturedAt(row))
      return { state: 'missing', index } as const;
    const source = savedMemoText(row, detail);
    if (source.state === 'stale') {
      // Offer the new head separately. A second review reads every choice again before preview.
      const current = savedMemoText(detail, detail);
      if (current.state !== 'ready') return { state: 'unsupported', index } as const;
      const { versionId, revisionId, savedAt } = detail;
      const excerpt = Array.from(current.text.slice(0, 320)).slice(0, 160).join('');
      return { state: 'stale', index, latest: { ...row, versionId, revisionId, savedAt, excerpt } } as const;
    }
    if (source.state !== 'ready') return { state: source.state, index } as const;
    const section = times.format(new Date(memoCapturedAt(detail))) + '\n' + source.text;
    length += section.length + 2;
    if (length > 64_000) return { state: 'limit' } as const;
    sections.push(section);
  }
  const text = sections.join('\n\n');
  // A code block may expand to many ordinary paragraphs. Limit that work before allocating IDs.
  if (text.split('\n').length > 1_000) return { state: 'limit' } as const;
  const body = fromPlainText(text);
  if (documentText(body) !== text) return { state: 'limit' } as const;
  return { state: 'ready', body, text } as const;
}
