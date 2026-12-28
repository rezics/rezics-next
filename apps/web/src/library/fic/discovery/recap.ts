import type { FicItem } from '@rezics/operations/fic';
import { ficReadiness } from '../model';

type Revisit = { item: FicItem; date: string; count: number };
export type Recap = {
  year: string;
  finishes: number;
  entries: number;
  repeats: number;
  linked: number;
  undated: number;
  months: number[];
  recent: Revisit[];
  revisited: Revisit[];
  correction?: FicItem;
};

export function startYear(year: string): Recap {
  return {
    year,
    finishes: 0,
    entries: 0,
    repeats: 0,
    linked: 0,
    undated: 0,
    months: Array.from({ length: 12 }, () => 0),
    recent: [],
    revisited: [],
  };
}

/** Explicit finish dates only. Repeats are local to one independently saved version, including prior years. */
export function addYearPage(before: Recap, items: readonly FicItem[]): Recap {
  const next = { ...before, months: [...before.months], recent: [...before.recent], revisited: [...before.revisited] };
  for (const item of items) {
    let count = 0;
    let latest = '';
    let earlier = false;
    const readiness = ficReadiness(item);
    const readable = readiness === 'ready' || readiness === 'unmarked';
    for (const session of item.readings ?? []) {
      if (session.status !== 'finished') continue;
      const date = session.finishedAt;
      if (!date) {
        next.undated++;
        if (readable) next.correction ??= item;
      } else if (date.slice(0, 4) === before.year) {
        count++;
        if (latest < date) latest = date;
        const index = Number(date.slice(5, 7)) - 1;
        next.months[index] = next.months[index]! + 1;
      } else if (date.slice(0, 4) < before.year) earlier = true;
    }
    if (!count) continue;
    const repeats = earlier ? count : count - 1;
    next.finishes += count;
    next.repeats += repeats;
    next.entries++;
    if (item.postIds?.length) next.linked++;
    if (!readable) continue;
    next.recent.push({ item, date: latest, count });
    if (repeats) next.revisited.push({ item, date: latest, count: repeats });
  }
  const byDate = (a: Revisit, b: Revisit) => b.date.localeCompare(a.date);
  next.recent = next.recent.sort(byDate).slice(0, 3);
  next.revisited = next.revisited.sort((a, b) => b.count - a.count || byDate(a, b)).slice(0, 3);
  return next;
}

export const shareCounts = ['finishes', 'entries', 'repeats'] as const;
export type ShareCount = (typeof shareCounts)[number];

/** Only the year, built-in labels and approved numbers can reach the clipboard. */
export function yearText(
  recap: Recap,
  selected: readonly ShareCount[],
  labels: Record<ShareCount | 'year' | 'recordedFinishes', string>,
) {
  const lines = shareCounts.filter((name) => selected.includes(name)).map((name) => labels[name] + ' · ' + recap[name]);
  if (!lines.length) return '';
  return [labels.year + ' · ' + recap.year, labels.recordedFinishes, ...lines].join('\n');
}
