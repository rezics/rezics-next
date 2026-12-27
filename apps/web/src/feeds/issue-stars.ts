import { isPublicationScopeId } from '../threads/publication-scope';
import { issueKey, lookupMarks, MarksUnavailable, writeMarks } from './issue-marks';
import { positionKey } from './position-key';

const scope = (reader: string, author: string) => positionKey(JSON.stringify([reader, author]));
const sequence = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const size = 5;

export async function readStars(db: IDBDatabase, keys: string[]) {
  const flags = await lookupMarks(db, keys, (rows, key) => rows.get(['star', key]));
  return flags.map((flag) => {
    if (flag !== undefined && !sequence(flag)) throw new MarksUnavailable();
    return flag !== undefined;
  });
}

// Keep the membership key and the reverse lookup in the same transaction. A repeated
// save in another tab is a no-op and cannot move an issue past a paging boundary.
export function setIssueStar(
  reader: string,
  author: string,
  threadId: string,
  starred: boolean,
  current: () => boolean,
) {
  const key = ['star', issueKey(reader, author, threadId)];
  const count = ['sequence', positionKey(reader)];
  const index = (order: number) => ['later', scope(reader, author), -order];
  return writeMarks(current, (rows) => {
    const prior = rows.get(key);
    prior.onsuccess = () => {
      if (!current()) return rows.transaction.abort();
      const order = prior.result;
      if (order !== undefined) {
        if (!sequence(order)) return rows.transaction.abort();
        if (!starred) {
          rows.delete(key);
          rows.delete(index(order));
        }
      } else if (starred) {
        const last = rows.get(count);
        last.onsuccess = () => {
          const next = last.result === undefined ? 1 : last.result + 1;
          if (!current() || !sequence(next)) return rows.transaction.abort();
          rows.put(next, count);
          rows.add(next, key);
          rows.add({ threadId, order: next }, index(next));
        };
      }
    };
  });
}

export async function savedReferences(db: IDBDatabase, reader: string, authors: string[], cursor: string | undefined) {
  const before = cursor ? Number(cursor) : Infinity;
  const pages = await lookupMarks(db, authors, (rows, author) => {
    const prefix = ['later', scope(reader, author)];
    return rows.getAll(IDBKeyRange.bound([...prefix, -before], [...prefix, 0], true), size + 1);
  });
  const refs = pages
    .flatMap((page, i) =>
      page.map((value) => {
        const accountId = authors[i]!;
        if (!sequence(value?.order) || value.order >= before || !isPublicationScopeId(value.threadId))
          throw new MarksUnavailable();
        const threadId: string = value.threadId;
        return { accountId, threadId, order: value.order as number, key: issueKey(reader, accountId, threadId) };
      }),
    )
    .sort((a, b) => b.order - a.order);
  const items = refs.slice(0, size);
  return { items, next: refs.length > size ? String(items.at(-1)!.order) : null };
}
