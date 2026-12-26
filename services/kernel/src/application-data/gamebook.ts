import {
  firstOnPage,
  headSchema,
  isSaveChange,
  isSavePage,
  isVisit,
  occurrencePattern,
  saveLimits,
  type Head,
  type SaveChange,
  type Visit,
} from '@rezics/narrata';
import type { PoolClient } from 'pg';
import { Check } from 'typebox/schema';
import type { CommandTransaction } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { createApplicationDataStore, type Owner } from './store.ts';

type Edition = { catalogueId: string; releaseId: string };
type RecordKind = 'head' | 'page' | 'last';
type Stored = Head | Visit[] | string;
const uuid = new RegExp(occurrencePattern);
export const gamebooks = createApplicationDataStore<RecordKind, Stored>({
  name: 'gamebook',
  isKey(key): key is { kind: RecordKind; id: string } {
    if (!key || typeof key !== 'object' || !('id' in key) || typeof key.id !== 'string' || !('kind' in key))
      return false;
    const [catalogue, release, first, ...extra] = key.id.split('/');
    if (!catalogue || !uuid.test(catalogue) || extra.length) return false;
    if (key.kind === 'last') return !release && key.id === catalogue;
    if (!release || !uuid.test(release)) return false;
    if (key.kind === 'head') return first === undefined;
    return (
      key.kind === 'page' &&
      !!first &&
      /^[1-9]\d{0,4}$/.test(first) &&
      Number(first) <= saveLimits.visits &&
      firstOnPage(Number(first)) === Number(first)
    );
  },
  isValue(kind, input): input is Stored {
    if (kind === 'head') return Check(headSchema, input) && (input as Head).cursor <= (input as Head).count;
    if (kind === 'last') return typeof input === 'string' && uuid.test(input);
    return Array.isArray(input) && input.length > 0 && input.length <= saveLimits.page && input.every(isVisit);
  },
});

const keys = ({ catalogueId, releaseId }: Edition) => {
  const id = catalogueId + '/' + releaseId;
  return {
    head: { kind: 'head', id } as const,
    last: { kind: 'last', id: catalogueId } as const,
    page: (first: number) => ({ kind: 'page', id: id + '/' + first }) as const,
  };
};
const empty: Head = { count: 0, cursor: 0 };

export async function readGamebook(db: Pick<PoolClient, 'query'>, owner: Owner, edition: Edition, step?: number) {
  const key = keys(edition);
  const { generation, revision, value } = await gamebooks.readRecord(db, owner, key.head);
  const head = (value ?? empty) as Head;
  if (step !== undefined && step > head.count) throw new ProblemError('conflict');
  const first = firstOnPage(step ?? head.cursor);
  const visits = first ? ((await gamebooks.readRecord(db, owner, key.page(first))).value as Visit[]) : [];
  const lastRelease = (await gamebooks.readRecord(db, owner, key.last)).value as string | null;
  const page = { generation, revision, ...head, first, visits, lastRelease };
  if (!isSavePage({ ...page, writable: false }, step)) throw new ProblemError('dependency_unavailable');
  return page;
}

/** A compare-and-set of the head locks the namespace through the page append and resume pointer.
 * A revisit moves the cursor only. No path can replace a saved visit or prune a sibling branch. */
export async function writeGamebook(
  tx: CommandTransaction,
  tokens: KeyRing,
  owner: Owner,
  edition: Edition,
  input: SaveChange,
) {
  if (!isSaveChange(input)) throw new ProblemError('invalid_request');
  const key = keys(edition);
  const { generation, expectedRevision, change } = input;
  const record = await gamebooks.readRecord(tx, owner, key.head);
  if (record.revision !== expectedRevision || record.generation !== generation) throw new ProblemError('conflict');
  const { count, cursor } = (record.value ?? empty) as Head;
  if (change.kind === 'visit') {
    if (change.visit.parent !== cursor) throw new ProblemError('conflict');
    if (count >= saveLimits.visits) throw new ProblemError('content_too_large');
  } else if (change.step > count || change.step === cursor) throw new ProblemError('invalid_request');

  const next: Head = change.kind === 'visit' ? { count: count + 1, cursor: count + 1 } : { count, cursor: change.step };
  const receipt = await gamebooks.mutateRecords(tx, tokens, owner, {
    operation: 'write',
    key: key.head,
    generation,
    expectedRevision,
    value: next,
  });
  if (change.kind === 'visit') {
    const first = firstOnPage(next.count);
    const page = await gamebooks.readRecord(tx, owner, key.page(first));
    const visits = (page.value ?? []) as Visit[];
    if (visits.length !== next.count - first || visits.some((visit, i) => visit.parent >= first + i))
      throw new ProblemError('dependency_unavailable');
    await gamebooks.mutateRecords(tx, tokens, owner, {
      operation: 'write',
      key: key.page(first),
      generation,
      expectedRevision: page.revision,
      value: [...visits, change.visit],
    });
  }
  const last = await gamebooks.readRecord(tx, owner, key.last);
  if (last.value !== edition.releaseId)
    await gamebooks.mutateRecords(tx, tokens, owner, {
      operation: 'write',
      key: key.last,
      generation,
      expectedRevision: last.revision,
      value: edition.releaseId,
    });
  return receipt;
}
