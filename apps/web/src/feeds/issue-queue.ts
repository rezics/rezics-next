import type { loadAuthorUpdates } from './actions';
import type { readAuthorUpdates } from './social';
import { compareVersion, issueKey, readMarks, withMarks, type ReadMark } from './issue-marks';
import { readStars, savedReferences } from './issue-stars';
import type { Issue } from './next-issue';
import { positionKey } from './position-key';

type Read = (
  accountId: string,
  selection: Parameters<typeof readAuthorUpdates>[3],
) => ReturnType<typeof loadAuthorUpdates>;
type Row = Issue & { accountId: string; key: string };
export type QueueRow = Row & { mark: ReadMark; starred: boolean };
export type IssueRef = Pick<QueueRow, 'accountId' | 'threadId' | 'key'>;
export function issueRef({ accountId, threadId, key }: QueueRow): IssueRef {
  return { accountId, threadId, key };
}
export type QueueFilter = 'all' | 'unread' | 'read' | 'changed' | 'starred';
type Point = { cursor: string | null; after?: string; recent: string[] };
type Start = Point | 'unavailable' | null;
type Source = {
  accountId: string;
  start: Start;
  items: (Row & { mark: ReadMark })[];
  next: Point | null;
  budget: number;
  through: number;
};

// Reopen each contributing native page instead of carrying a title or excerpt across a move.
export function issueQueue(
  reader: string,
  authors: string[],
  cursor: string | undefined,
  filter: QueueFilter,
  read: Read,
  signal: AbortSignal,
) {
  if (filter === 'starred') return starredIssues(reader, authors, cursor, read, signal);
  return withMarks(async (db) => {
    const starts: Start[] = cursor ? JSON.parse(cursor) : authors.map(() => ({ cursor: null, recent: [] }));
    const sources: Source[] = authors.map((accountId, index) => ({
      accountId,
      start: starts[index] ?? null,
      items: [],
      next: null,
      budget: 3,
      through: -Infinity,
    }));

    async function fill(writer: Source) {
      const { accountId } = writer;
      while (writer.budget && writer.start && writer.start !== 'unavailable') {
        const { cursor, after, recent } = writer.start;
        writer.budget--;
        const result = await read(accountId, { order: 'oldest', cursor });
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
        const last = result.items.at(-1);
        if (last) writer.through = Date.parse(last.at);
        const rows = result.items
          .slice(index + 1)
          .filter((item) => item.matches)
          .map((item) => ({
            ...item,
            accountId,
            key: issueKey(reader, accountId, item.threadId),
          }));
        const marks = await readMarks(db, reader, rows, signal);
        writer.items = rows.flatMap((row, index) => {
          const item = { ...row, mark: marks[index] };
          if (filter === 'changed') return compareVersion(item) === 'changed' ? [item] : [];
          return filter === 'all' || (item.mark !== undefined) === (filter === 'read') ? [item] : [];
        });
        if (writer.items.length) break;
        writer.start = writer.next;
      }
      return true;
    }

    for (let i = 0; i < sources.length; i += 2) {
      const pair = await Promise.all(sources.slice(i, i + 2).map(fill));
      if (pair.includes(false)) return 'expired' as const;
    }

    const rows: Source['items'] = [];
    while (rows.length < 15) {
      let earliest: Source | undefined;
      let before = Infinity;
      for (const writer of sources) {
        if (!writer.start || writer.start === 'unavailable') continue;
        const head = writer.items[0];
        // An unfinished oldest-first scan rules out earlier matches, but the next page can still tie.
        if (!head) {
          before = Math.min(before, writer.through);
          continue;
        }
        // Preserve native order within one author. Subscription order breaks ties across authors.
        if (!earliest || Date.parse(head.at) < Date.parse(earliest.items[0]!.at)) earliest = writer;
      }
      if (!earliest || !earliest.start || earliest.start === 'unavailable') break;
      if (Date.parse(earliest.items[0]!.at) >= before) break;
      const item = earliest.items.shift()!;
      rows.push(item);
      if (earliest.items.length) {
        earliest.start = { ...earliest.start, after: item.threadId };
      } else {
        earliest.start = earliest.next;
        if (rows.length < 15 && !(await fill(earliest))) return 'expired' as const;
      }
    }
    const remaining = sources.map((writer) => writer.start);
    const unavailable = authors.filter((_, i) => remaining[i] === 'unavailable');
    const visible = rows.filter((row) => !unavailable.includes(row.accountId));
    const stars = await readStars(db, reader, visible, signal);
    return {
      rows: visible.map((row, i) => ({ ...row, starred: stars[i]! })),
      unavailable,
      next: remaining.some((point) => point && point !== 'unavailable') ? JSON.stringify(remaining) : null,
    };
  });
}

// A direct thread link alone cannot establish that the author's list is still open.
async function starredIssues(
  reader: string,
  authors: string[],
  cursor: string | undefined,
  read: Read,
  signal: AbortSignal,
) {
  return withMarks(async (db) => {
    const { items, next } = await savedReferences(db, reader, authors, cursor);
    const { rows, unavailable } = await resolveReferences(items, read);
    // A second device can remove a star while the exact opening is loading.
    const stars = await readStars(db, reader, rows, signal);
    const admitted = rows.filter((_, i) => stars[i]);
    const marks = await readMarks(db, reader, admitted, signal);
    return {
      rows: admitted.map((row, i) => ({ ...row, mark: marks[i], starred: true })),
      unavailable,
      next,
    };
  });
}

export async function reopenIssue(
  reader: string,
  ref: IssueRef,
  signal: AbortSignal,
  read: Read,
): Promise<QueueRow | undefined> {
  const { rows } = await resolveReferences([ref], read);
  const row = rows[0];
  if (!row) return;
  return withMarks(async (db) => {
    const [mark] = await readMarks(db, reader, [row], signal);
    const [starred] = await readStars(db, reader, [row], signal);
    return { ...row, mark, starred: starred! };
  });
}

async function resolveReferences(items: IssueRef[], read: Read) {
  const unavailable = new Set<string>();
  const found = new Map<string, Row>();
  const sources = [...new Set(items.map((item) => item.accountId))];
  async function resolve(accountId: string) {
    try {
      const latest = await read(accountId, { order: 'newest', cursor: null });
      if (!latest || latest === 'expired') {
        unavailable.add(accountId);
        return;
      }
      for (const ref of items) {
        if (ref.accountId !== accountId) continue;
        try {
          let issue = latest.items.find((item) => item.threadId === ref.threadId);
          if (!issue) {
            const exact = await read(accountId, { threadId: ref.threadId });
            if (exact && exact !== 'expired') issue = exact.items[0];
          }
          if (issue && issue.threadId === ref.threadId) found.set(ref.key, { ...issue, accountId, key: ref.key });
          else unavailable.add(accountId);
        } catch {
          unavailable.add(accountId);
        }
      }
    } catch {
      unavailable.add(accountId);
    }
  }
  for (let i = 0; i < sources.length; i += 2) await Promise.all(sources.slice(i, i + 2).map(resolve));
  const rows = items.flatMap((ref) => found.get(ref.key) ?? []).filter((row) => row.matches);
  return { rows, unavailable: [...unavailable] };
}
