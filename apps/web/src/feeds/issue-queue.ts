import type { loadAuthorUpdates } from './actions';
import { issueKey, readMarks, withMarks } from './issue-marks';
import type { Issue } from './next-issue';
import { positionKey } from './position-key';

type Read = (accountId: string, cursor: string | null) => ReturnType<typeof loadAuthorUpdates>;
type Row = Issue & { accountId: string; key: string };
type Point = { cursor: string | null; after?: string; recent: string[] };
type Start = Point | 'unavailable' | null;
type Source = { start: Start; items: Row[]; next: Start };
const first: Point = { cursor: null, recent: [] };

async function source(
  db: IDBDatabase,
  read: Read,
  reader: string,
  accountId: string,
  start: Start,
  marked: boolean,
): Promise<Source | 'expired'> {
  for (let i = 0; i < 3 && start && start !== 'unavailable'; i++) {
    const result = await read(accountId, start.cursor);
    if (result === 'expired') return 'expired';
    if (!result) return { start: 'unavailable', items: [], next: null };
    const recent: string[] = start.cursor ? [...start.recent, positionKey(start.cursor)].slice(-8) : [];
    if (result.next && recent.includes(positionKey(result.next))) return 'expired';
    const next: Point | null = result.next ? { cursor: result.next, recent } : null;
    const after = start.after;
    const index = after ? result.items.findIndex((item) => item.threadId === after) : -1;
    if (after && index < 0) return 'expired';
    const rows = result.items.slice(index + 1).map((item) => ({
      ...item,
      accountId,
      key: issueKey(reader, accountId, item.threadId),
    }));
    const flags = await readMarks(
      db,
      rows.map((row) => row.key),
    );
    const items = rows.filter((_, index) => flags[index] === marked);
    if (items.length) return { start, items, next };
    start = next;
  }
  return { start, items: [], next: null };
}

// Reopen each contributing native page instead of carrying a title or excerpt across a move.
// A writer with a continuation and no visible head can still precede every other writer.
export function issueQueue(reader: string, authors: string[], cursor: string | undefined, marked: boolean, read: Read) {
  return withMarks(async (db) => {
    const starts: Start[] = cursor ? JSON.parse(cursor) : authors.map(() => first);
    const sources: Source[] = [];
    for (let i = 0; i < authors.length; i += 2) {
      const pair = await Promise.all(
        authors.slice(i, i + 2).map((id, j) => source(db, read, reader, id, starts[i + j] ?? null, marked)),
      );
      for (const result of pair) {
        if (result === 'expired') return 'expired' as const;
        sources.push(result);
      }
    }

    const rows: Row[] = [];
    while (rows.length < 5) {
      let earliest: Source | undefined;
      for (const writer of sources) {
        if (!writer.start || writer.start === 'unavailable') continue;
        const head = writer.items[0];
        if (!head) {
          earliest = undefined;
          break;
        }
        // Preserve the native order within one author. Subscription order breaks ties across authors.
        if (!earliest || Date.parse(head.at) < Date.parse(earliest.items[0]!.at)) earliest = writer;
      }
      if (!earliest) break;
      const item = earliest.items.shift()!;
      rows.push(item);
      earliest.start = earliest.items.length ? { ...(earliest.start as Point), after: item.threadId } : earliest.next;
    }
    const remaining = sources.map((writer) => writer.start);
    return {
      rows,
      unavailable: authors.filter((_, i) => remaining[i] === 'unavailable'),
      next: remaining.some((point) => point && point !== 'unavailable') ? JSON.stringify(remaining) : null,
    };
  });
}
