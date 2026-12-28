import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { syncChanged, type SyncAdapter } from '../account-sync';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { isPublicationScopeId } from '../threads/publication-scope';
import { editMarks, issueKey, lookupMarks, MarksUnavailable, readJournal, withMarks, writeMarks } from './issue-marks';
import { positionKey } from './position-key';

type Reference = { accountId: string; threadId: string };
type Star = Reference & { savedAt: number };

const journal = (reader: string) => ['stars', positionKey(reader)];
const membership = (reader: string, id: string) => [...journal(reader), id];
const byAuthor = (reader: string, author: string) => ['star-order', positionKey(JSON.stringify([reader, author]))];
const index = (reader: string, id: string, star: Star) => [...byAuthor(reader, star.accountId), -star.savedAt, id];
const timestamp = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && Number.isFinite(new Date(value).getTime());
const size = 5;

function valid(reader: string, id: string, value: unknown): value is Star {
  const star = value as Partial<Star> | null;
  return (
    isPublicationScopeId(star?.accountId) &&
    isPublicationScopeId(star?.threadId) &&
    issueKey(reader, star.accountId, star.threadId) === id &&
    timestamp(star.savedAt) &&
    Object.keys(star).length === 3
  );
}

function encode({ accountId, threadId, savedAt }: Star) {
  return JSON.stringify({ accountId, threadId, savedAt });
}

function decode(reader: string, id: string, value: string): Star | undefined {
  if (value.length > 180) return;
  try {
    const star: unknown = JSON.parse(value);
    if (valid(reader, id, star) && encode(star) === value) return star;
  } catch {
    return;
  }
}

function replace(rows: IDBObjectStore, reader: string, id: string, prior: Star | undefined, next: Star | undefined) {
  if (prior) rows.delete(index(reader, id, prior));
  if (!next) return rows.delete(membership(reader, id));
  rows.put(next, membership(reader, id));
  rows.put({ threadId: next.threadId, savedAt: next.savedAt }, index(reader, id, next));
}

export async function readStars(db: IDBDatabase, reader: string, refs: Reference[], signal: AbortSignal) {
  signal.throwIfAborted();
  const ids = refs.map(({ accountId, threadId }) => issueKey(reader, accountId, threadId));
  const stars = await lookupMarks<unknown>(db, ids, (rows, id) => rows.get(membership(reader, id)));
  signal.throwIfAborted();
  return stars.map((star, i) => {
    if (star === undefined) return false;
    if (!valid(reader, ids[i]!, star)) throw new MarksUnavailable();
    return true;
  });
}

// Repeated saves cannot move an issue past a paging boundary.
export async function setIssueStar(
  reader: string,
  accountId: string,
  threadId: string,
  starred: boolean,
  current: () => boolean,
) {
  if (!isPublicationScopeId(accountId) || !isPublicationScopeId(threadId)) return false;
  const id = issueKey(reader, accountId, threadId);
  let changed = false;
  const ok = await writeMarks(current, (rows) => {
    const prior = rows.get(membership(reader, id));
    prior.onsuccess = () => {
      const existing: unknown = prior.result;
      if (!current() || (existing !== undefined && !valid(reader, id, existing))) return rows.transaction.abort();
      if (starred === (existing !== undefined)) return;
      replace(rows, reader, id, existing, starred ? { accountId, threadId, savedAt: Date.now() } : undefined);
      changed = true;
    };
  });
  if (ok && changed && isPublicationScopeId(reader)) syncChanged(reader, 'issue-stars');
  return ok;
}

export function issueStarAdapter(owner: string): SyncAdapter {
  if (!isPublicationScopeId(owner)) throw new MarksUnavailable();
  return {
    area: 'issue-stars',
    describe(id, value) {
      const star = decode(owner, id, value);
      if (!star) return '';
      const when = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' });
      return [m.feeds_queue_starred(), shortenIdentifier(id), when.format(star.savedAt)].join(' · ');
    },
    owner,
    read: (signal) =>
      readJournal(journal(owner), signal, (id, value) => {
        if (!valid(owner, id, value)) throw new MarksUnavailable();
        return encode(value);
      }),
    async apply(id, expected, next, signal) {
      if (!/^[a-f0-9]{64}$/u.test(id)) return false;
      const star = next === null ? undefined : decode(owner, id, next);
      if (next !== null && !star) return false;
      return withMarks((db) =>
        editMarks(
          db,
          (rows) => {
            const prior = rows.get(membership(owner, id));
            prior.onsuccess = () => {
              const existing: unknown = prior.result;
              if (
                signal.aborted ||
                (existing !== undefined && !valid(owner, id, existing)) ||
                (existing === undefined ? null : encode(existing)) !== expected
              )
                return rows.transaction.abort();
              replace(rows, owner, id, existing, star);
            };
          },
          signal,
        ),
      );
    },
    merge(id, _base, local, remote) {
      if (!local || !remote) return;
      const a = decode(owner, id, local);
      const b = decode(owner, id, remote);
      if (!a || !b) return;
      return a.savedAt >= b.savedAt ? local : remote;
    },
  };
}

export async function savedReferences(db: IDBDatabase, reader: string, authors: string[], cursor: string | undefined) {
  const before: [number, string] | null = cursor ? JSON.parse(cursor) : null;
  const pages = await lookupMarks(db, authors, (rows, author) => {
    const prefix = byAuthor(reader, author);
    const start = before ? [...prefix, -before[0], before[1]] : prefix;
    return rows.getAll(IDBKeyRange.bound(start, [...prefix, []], true, true), size + 1);
  });
  const refs = pages
    .flatMap((page, i) =>
      page.map((value) => {
        const accountId = authors[i]!;
        if (!timestamp(value?.savedAt) || !isPublicationScopeId(value.threadId)) throw new MarksUnavailable();
        const threadId: string = value.threadId;
        return { accountId, threadId, savedAt: value.savedAt as number, key: issueKey(reader, accountId, threadId) };
      }),
    )
    .sort((a, b) => b.savedAt - a.savedAt || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const items = refs.slice(0, size);
  const last = items.at(-1);
  return { items, next: refs.length > size && last ? JSON.stringify([last.savedAt, last.key]) : null };
}
