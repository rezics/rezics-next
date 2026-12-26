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
// Every live application_data.record is a JSON object, including page and pointer records.
type Records = { head: Head; page: { visits: Visit[] }; last: { releaseId: string } };
type RecordKind = keyof Records;
type Stored = Records[RecordKind];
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
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== 1) return false;
    if (kind === 'last')
      return 'releaseId' in input && typeof input.releaseId === 'string' && uuid.test(input.releaseId);
    if (!('visits' in input) || !Array.isArray(input.visits)) return false;
    return input.visits.length > 0 && input.visits.length <= saveLimits.page && input.visits.every(isVisit);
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

// readRecord validates the key and its corresponding product value before projecting it.
async function stored<K extends RecordKind>(db: Pick<PoolClient, 'query'>, owner: Owner, key: { kind: K; id: string }) {
  const { value, revision, generation } = await gamebooks.readRecord(db, owner, key);
  return { value: value as Records[K] | null, revision, generation };
}

export async function readGamebook(db: Pick<PoolClient, 'query'>, owner: Owner, edition: Edition, step?: number) {
  const key = keys(edition);
  const { generation, revision, value } = await stored(db, owner, key.head);
  const head = value ?? empty;
  if (step !== undefined && step > head.count) throw new ProblemError('conflict');
  const first = firstOnPage(step ?? head.cursor);
  const visits = first ? ((await stored(db, owner, key.page(first))).value?.visits ?? []) : [];
  const lastRelease = (await stored(db, owner, key.last)).value?.releaseId ?? null;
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
  const record = await stored(tx, owner, key.head);
  if (record.revision !== expectedRevision || record.generation !== generation) throw new ProblemError('conflict');
  const { count, cursor } = record.value ?? empty;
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
    const page = await stored(tx, owner, key.page(first));
    const visits = page.value?.visits ?? [];
    if (visits.length !== next.count - first || visits.some((visit, i) => visit.parent >= first + i))
      throw new ProblemError('dependency_unavailable');
    await gamebooks.mutateRecords(tx, tokens, owner, {
      operation: 'write',
      key: key.page(first),
      generation,
      expectedRevision: page.revision,
      value: { visits: [...visits, change.visit] },
    });
  }
  const last = await stored(tx, owner, key.last);
  if (last.value?.releaseId !== edition.releaseId)
    await gamebooks.mutateRecords(tx, tokens, owner, {
      operation: 'write',
      key: key.last,
      generation,
      expectedRevision: last.revision,
      value: { releaseId: edition.releaseId },
    });
  return receipt;
}
