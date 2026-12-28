import { documentChecklist, documentText, fromPlainText, serializeDocument } from '@rezics/document';
import { day, midnight, shiftDay } from './memo-days';
import { memoCapturedAt, type MemoSummary } from './memo';
import { weekPassage, type WeekTask, type WeekTaskLabels } from './memo-week-text';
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

export type WeekSource = {
  id: string;
  date: string;
  open: WeekTask[];
  parts: NonNullable<ReturnType<typeof weekPassage>>;
};
export type WeekPicks = Map<string, Set<number>>;

type WeekRead = Pick<MemoOperations, 'read' | 'current'>;

export async function prepareWeek(
  rows: readonly MemoSummary[],
  title: string,
  locale: string,
  operations: WeekRead,
  progress: (index: number) => void,
  labels?: WeekTaskLabels,
  planning = false,
) {
  if (!rows.length || rows.length > weekLimit) return { state: 'limit' } as const;
  const times = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const sources: WeekSource[] = [];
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
    const open: WeekTask[] = [];
    const source = weekPassage(detail, labels, planning ? open : undefined);
    if (!source) return { state: 'unsupported', index } as const;
    if (row.versionId !== detail.versionId || row.revisionId !== detail.revisionId) {
      // Offer the new head separately. A second review reads every choice again before preview.
      const { versionId, revisionId, savedAt } = detail;
      const checklist = documentChecklist(detail.body.doc);
      const excerpt = Array.from(
        source
          .map((part) => part.text)
          .join('\n')
          .slice(0, 320),
      )
        .slice(0, 160)
        .join('');
      return { state: 'stale', index, latest: { ...row, versionId, revisionId, savedAt, excerpt, checklist } } as const;
    }
    sources.push({ id: row.memoId, date: times.format(new Date(memoCapturedAt(detail))), parts: source, open });
  }
  return { state: 'ready', sources, title } as const;
}

export function weekDraft(title: string, sources: WeekSource[], picks: WeekPicks) {
  const sections = [title];
  let length = title.length;
  let tasks = false;
  for (const [index, { id, date, parts }] of sources.entries()) {
    const chosen = picks.get(id);
    const selected = chosen ? parts.filter((_, i) => chosen.has(i)) : parts;
    if (!selected.length) return { state: 'empty', index } as const;
    length += date.length + 2;
    for (const part of selected) {
      length += part.text.length + 1;
      if (length > 64_000) return { state: 'limit' } as const;
      tasks ||= part.tasks;
    }
    sections.push([date, ...selected.map((part) => part.text)].join('\n'));
  }
  const text = sections.join('\n\n');
  // A code block may expand to many ordinary paragraphs. Limit that work before allocating IDs.
  if (text.split('\n').length > 1_000) return { state: 'limit' } as const;
  const body = fromPlainText(text);
  if (documentText(body) !== text || new TextEncoder().encode(serializeDocument(body)).byteLength > 2 * 1024 * 1024)
    return { state: 'limit' } as const;
  return { state: 'ready', body, text, tasks } as const;
}
