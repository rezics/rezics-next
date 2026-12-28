import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { syncChanged, type SyncAdapter } from '../account-sync';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { isPublicationScopeId } from '../threads/publication-scope';
import { editMarks, issueKey, lookupMarks, MarksUnavailable, readJournal, withMarks, writeMarks } from './issue-marks';
import { positionKey } from './position-key';

type Reference = { accountId: string; threadId: string };
type Star = Reference & { savedAt: number | null };
type LocalStar = Star & { order: number };

const scope = (reader: string, author: string) => positionKey(JSON.stringify([reader, author]));
const journal = (reader: string) => ['stars', positionKey(reader)];
const membership = (reader: string, id: string) => [...journal(reader), id];
const index = (reader: string, author: string, order: number) => ['later', scope(reader, author), -order];
const sequence = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const size = 5;

function valid(reader: string, id: string, value: unknown): value is Star {
  const star = value as Partial<Star> | null;
  return (
    isPublicationScopeId(star?.accountId) &&
    isPublicationScopeId(star?.threadId) &&
    issueKey(reader, star.accountId, star.threadId) === id &&
    (star.savedAt === null ||
      (sequence(star.savedAt) && star.savedAt > 0 && Number.isFinite(new Date(star.savedAt).getTime())))
  );
}

function stored(reader: string, id: string, value: unknown): value is LocalStar {
  return (
    valid(reader, id, value) &&
    'order' in value &&
    sequence(value.order) &&
    (value.savedAt === null || value.order === value.savedAt)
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

function replace(
  rows: IDBObjectStore,
  reader: string,
  id: string,
  prior: LocalStar | undefined,
  next: LocalStar | undefined,
) {
  if (prior) rows.delete([...index(reader, prior.accountId, prior.order), id]);
  if (!next) return rows.delete(membership(reader, id));
  rows.put(next, membership(reader, id));
  rows.put({ threadId: next.threadId, order: next.order }, [...index(reader, next.accountId, next.order), id]);
}

// Earlier saves have a reader-specific membership and a separate reverse lookup.
// Require both halves before moving either. Never enumerate the browser's stars.
function takeEarlier(rows: IDBObjectStore, reader: string, ref: Reference, done: (order?: number) => void) {
  const key = ['star', issueKey(reader, ref.accountId, ref.threadId)];
  const before = rows.get(key);
  before.onsuccess = () => {
    const order: unknown = before.result;
    if (order === undefined) return done();
    if (!sequence(order) || !order) return rows.transaction.abort();
    const reverse = index(reader, ref.accountId, order);
    const entry = rows.get(reverse);
    entry.onsuccess = () => {
      if (entry.result?.threadId !== ref.threadId || entry.result.order !== order) return rows.transaction.abort();
      rows.delete(key);
      rows.delete(reverse);
      done(order);
    };
  };
}

export async function readStars(db: IDBDatabase, reader: string, refs: Reference[], signal: AbortSignal) {
  if (!refs.length) return [];
  const flags: boolean[] = [];
  let adopted = false;
  const ok = await editMarks(
    db,
    (rows) => {
      refs.forEach(({ accountId, threadId }, i) => {
        const id = issueKey(reader, accountId, threadId);
        const prior = rows.get(membership(reader, id));
        prior.onsuccess = () => {
          if (prior.result !== undefined) {
            if (!stored(reader, id, prior.result)) return rows.transaction.abort();
            flags[i] = true;
            return;
          }
          takeEarlier(rows, reader, { accountId, threadId }, (order) => {
            flags[i] = order !== undefined;
            if (order === undefined) return;
            replace(rows, reader, id, undefined, { accountId, threadId, savedAt: null, order });
            adopted = true;
          });
        };
      });
    },
    signal,
  );
  signal.throwIfAborted();
  if (!ok) throw new MarksUnavailable();
  if (adopted && isPublicationScopeId(reader)) syncChanged(reader, 'issue-stars');
  return flags;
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
      if (!current() || (existing !== undefined && !stored(reader, id, existing))) return rows.transaction.abort();
      if (starred === (existing !== undefined)) return;
      const savedAt = Date.now();
      replace(rows, reader, id, existing, starred ? { accountId, threadId, savedAt, order: savedAt } : undefined);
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
      const label = [m.feeds_queue_starred(), shortenIdentifier(id)];
      if (star.savedAt !== null)
        label.push(
          new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(star.savedAt),
        );
      return label.join(' · ');
    },
    owner,
    read: (signal) =>
      readJournal(journal(owner), signal, (id, value) => {
        if (!stored(owner, id, value)) throw new MarksUnavailable();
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
                (existing !== undefined && !stored(owner, id, existing)) ||
                (existing === undefined ? null : encode(existing)) !== expected
              )
                return rows.transaction.abort();
              if (!star) {
                replace(rows, owner, id, existing, undefined);
                return;
              }
              // A downloaded star can coincide with an older local save. Consolidate
              // its matching index pair without publishing anything from that pair.
              const save = (earlier?: number) =>
                replace(rows, owner, id, existing, {
                  ...star,
                  order: star.savedAt ?? earlier ?? (existing?.savedAt === null ? existing.order : 0),
                });
              if (existing) save();
              else takeEarlier(rows, owner, star, save);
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
      return (a.savedAt ?? 0) >= (b.savedAt ?? 0) ? local : remote;
    },
  };
}

export async function savedReferences(db: IDBDatabase, reader: string, authors: string[], cursor: string | undefined) {
  const before: [number, string] | null = cursor ? JSON.parse(cursor) : null;
  const pages = await lookupMarks(db, authors, (rows, author) => {
    const prefix = ['later', scope(reader, author)];
    const start = before ? [...prefix, -before[0], before[1]] : prefix;
    return rows.getAll(IDBKeyRange.bound(start, [...prefix, []], true, true), size + 1);
  });
  const refs = pages
    .flatMap((page, i) =>
      page.map((value) => {
        const accountId = authors[i]!;
        if (!sequence(value?.order) || !isPublicationScopeId(value.threadId)) throw new MarksUnavailable();
        const threadId: string = value.threadId;
        return { accountId, threadId, order: value.order as number, key: issueKey(reader, accountId, threadId) };
      }),
    )
    .sort((a, b) => b.order - a.order || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const items = refs.slice(0, size);
  const last = items.at(-1);
  return { items, next: refs.length > size && last ? JSON.stringify([last.order, last.key]) : null };
}
