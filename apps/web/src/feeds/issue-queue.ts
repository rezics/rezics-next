import type { loadAuthorUpdates } from './actions';
import { issueKey, readMarks, withMarks } from './issue-marks';
import type { Issue } from './next-issue';
import { positionKey } from './position-key';

type Read = (accountId: string, cursor: string | null) => ReturnType<typeof loadAuthorUpdates>;
type Row = Issue & { accountId: string; key: string };
type Point = { cursor: string | null; after?: string; recent: string[] };
type Start = Point | 'unavailable' | null;
type Source = { accountId: string; start: Start; items: Row[]; next: Point | null; budget: number };

// Reopen each contributing native page instead of carrying a title or excerpt across a move.
export function issueQueue(reader: string, authors: string[], cursor: string | undefined, marked: boolean, read: Read) {
  return withMarks(async (db) => {
    const starts: Start[] = cursor ? JSON.parse(cursor) : authors.map(() => ({ cursor: null, recent: [] }));
    const sources: Source[] = authors.map((accountId, index) => ({
      accountId,
      start: starts[index] ?? null,
      items: [],
      next: null,
      budget: 3,
    }));

    async function fill(writer: Source) {
      const { accountId } = writer;
      while (writer.budget && writer.start && writer.start !== 'unavailable') {
        const { cursor, after, recent } = writer.start;
        writer.budget--;
        const result = await read(accountId, cursor);
        if (result === 'expired') return false;
        if (!result) {
          writer.start = 'unavailable';
          break;
        }
        const history: string[] = cursor ? [...recent, positionKey(cursor)].slice(-8) : [];
        if (result.next && history.includes(positionKey(result.next))) return false;
        writer.next = result.next ? { cursor: result.next, recent: history } : null;
        const index = after ? result.items.findIndex((item) => item.threadId === after) : -1;
        if (after && index < 0) return false;
        const rows = result.items.slice(index + 1).map((item) => ({
          ...item,
          accountId,
          key: issueKey(reader, accountId, item.threadId),
        }));
        const flags = await readMarks(
          db,
          rows.map((row) => row.key),
        );
        writer.items = rows.filter((_, index) => flags[index] === marked);
        if (writer.items.length) break;
        writer.start = writer.next;
      }
      return true;
    }

    for (let i = 0; i < sources.length; i += 2) {
      const pair = await Promise.all(sources.slice(i, i + 2).map(fill));
      if (pair.includes(false)) return 'expired' as const;
    }

    const rows: Row[] = [];
    while (rows.length < 5) {
      let earliest: Source | undefined;
      for (const writer of sources) {
        if (!writer.start || writer.start === 'unavailable') continue;
        const head = writer.items[0];
        // An unfinished writer without a visible head can still precede every other writer.
        if (!head) {
          earliest = undefined;
          break;
        }
        // Preserve native order within one author. Subscription order breaks ties across authors.
        if (!earliest || Date.parse(head.at) < Date.parse(earliest.items[0]!.at)) earliest = writer;
      }
      if (!earliest || !earliest.start || earliest.start === 'unavailable') break;
      const item = earliest.items.shift()!;
      rows.push(item);
      if (earliest.items.length) {
        earliest.start = { ...earliest.start, after: item.threadId };
      } else {
        earliest.start = earliest.next;
        if (rows.length < 5 && !(await fill(earliest))) return 'expired' as const;
      }
    }
    const remaining = sources.map((writer) => writer.start);
    const unavailable = authors.filter((_, i) => remaining[i] === 'unavailable');
    return {
      rows: rows.filter((row) => !unavailable.includes(row.accountId)),
      unavailable,
      next: remaining.some((point) => point && point !== 'unavailable') ? JSON.stringify(remaining) : null,
    };
  });
}
