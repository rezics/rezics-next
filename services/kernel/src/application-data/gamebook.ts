import { registerTrash } from '../command/trash.ts';
import { memoizedValue } from '../memoized.ts';
import {
  firstOnPage,
  isChoiceHint,
  isHead,
  reviseStory,
  SaveRejected,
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
import { shareAccount } from '../access/account-share.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { applicationDataLimits as limits } from './contract.ts';
import namespaceRead from './namespace-read.sql';
import namespaceLock from './namespace-lock.sql';
import gamebookTrash from './gamebook-trash.sql';
import gamebookList from './gamebook-list.sql';
import gamebookHints from './gamebook-choice-hints.sql';
import gamebookAncestors from './gamebook-ancestors.sql';
import gamebookLatest from './gamebook-latest.sql';
import type { CommandTransaction } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { createApplicationDataStore, type Owner } from './store.ts';

type Edition = { catalogueId: string; releaseId: string };
// Keep administrative metadata off the public save shape. Each edition holds its creation generation.
type DatedHead = { head: Head; active: string; updatedAt: string };
type Records = { head: DatedHead; page: { visits: Visit[] } };
function isDatedHead(value: unknown): value is DatedHead {
  return (
    !!value &&
    typeof value === 'object' &&
    'head' in value &&
    isHead(value.head) &&
    'active' in value &&
    typeof value.active === 'string' &&
    value.active.length === value.head.cursor &&
    /^[01]*$/.test(value.active) &&
    'updatedAt' in value &&
    typeof value.updatedAt === 'string' &&
    Number.isFinite(Date.parse(value.updatedAt))
  );
}
function namespace(owner: Owner) {
  return { route: owner.route, account_id: owner.id, app: 'gamebook' };
}

type RecordKind = keyof Records;
type Stored = Records[RecordKind];
export function gamebookResources() {
  return memoizedValue(gamebookResources, () => {
    const uuid = new RegExp(occurrencePattern);
    const gamebooks = createApplicationDataStore<RecordKind, Stored>({
      name: 'gamebook',
      reserveBytes(value) {
        if (!('head' in value)) return 0;
        // Visiting another saved branch changes the active prefix, the cursor and possibly the language.
        // Charge their maximum compact JSON size up front. All three fields contain only ASCII.
        const { head, active } = value;
        const flags = head.count - active.length;
        const digits = String(head.count).length - String(head.cursor).length;
        const language =
          saveLimits.language - (head.language?.length ?? 0) + (head.language ? 0 : ',"language":""'.length);
        return flags + digits + language;
      },
      isKey(key): key is { kind: RecordKind; id: string } {
        if (!key || typeof key !== 'object' || !('id' in key) || typeof key.id !== 'string' || !('kind' in key))
          return false;
        const [catalogue, release, first, ...extra] = key.id.split('/');
        if (!catalogue || !uuid.test(catalogue) || extra.length) return false;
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
        if (kind === 'head') return isDatedHead(input);
        if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== 1)
          return false;
        if (!('visits' in input) || !Array.isArray(input.visits)) return false;
        return input.visits.length > 0 && input.visits.length <= saveLimits.page && input.visits.every(isVisit);
      },
    });
    return { uuid, gamebooks };
  });
}

const keys = ({ catalogueId, releaseId }: Edition) => {
  const id = catalogueId + '/' + releaseId;
  return {
    head: { kind: 'head', id } as const,
    page: (first: number) => ({ kind: 'page', id: id + '/' + first }) as const,
  };
};
const empty: Head = { count: 0, cursor: 0 };

// readRecord validates the key and its corresponding product value before projecting it.
async function stored<K extends RecordKind>(db: Pick<PoolClient, 'query'>, owner: Owner, key: { kind: K; id: string }) {
  const { gamebooks } = gamebookResources();
  const { value, revision, generation } = await gamebooks.readRecord(db, owner, key);
  return { value: value as Records[K] | null, revision, generation };
}

type ReadDb = Pick<PoolClient, 'query'>;

export async function listGamebooks(db: ReadDb, owner: Owner, before?: string) {
  const state = await nativeSourceQuery(db, namespaceRead, namespace(owner));
  const rows = await nativeSourceQuery(db, gamebookList, {
    route: owner.route,
    account_id: owner.id,
    before: before ?? '9007199254740992',
  });
  // The first eight heads and a continuation are enough to resume without disclosing chapter text or marker names.
  const items = rows.slice(0, 8).map(({ record_id, revision, value }) => {
    if (!isDatedHead(value) || !gamebooksKey(record_id)) throw new ProblemError('dependency_unavailable');
    const [catalogueId, releaseId] = record_id.split('/');
    const { head, updatedAt } = value;
    return {
      catalogueId: catalogueId!,
      releaseId: releaseId!,
      generation: head.epoch ?? 0,
      revision,
      count: head.count,
      cursor: head.cursor,
      language: head.language ?? null,
      bookmarks: head.markers?.length ?? 0,
      endings: head.endings?.length ?? 0,
      updatedAt,
    };
  });
  return {
    items,
    before: rows.length > 8 ? rows[7]!.position : null,
    usedBytes: state?.used_bytes ?? 0,
    usedRecords: state?.record_count ?? 0,
    maxBytes: limits.bytes,
    maxRecords: limits.records,
  };
}

function gamebooksKey(id: string) {
  const { uuid } = gamebookResources();
  const parts = id.split('/');
  return parts.length === 2 && parts.every((part) => uuid.test(part));
}

export async function readGamebook(db: ReadDb, owner: Owner, edition: Edition, step?: number) {
  const key = keys(edition);
  const record = await stored(db, owner, key.head);
  const { epoch, ...head } = record.value?.head ?? empty;
  if (step !== undefined && step > head.count) throw new ProblemError('conflict');
  const first = firstOnPage(step ?? head.cursor);
  const visits = first ? ((await stored(db, owner, key.page(first))).value?.visits ?? []) : [];
  const latest = await nativeSourceQuery(db, gamebookLatest, {
    route: owner.route,
    account_id: owner.id,
    catalogue: edition.catalogueId,
  });
  const lastRelease = latest ? latest.record_id.slice(edition.catalogueId.length + 1) : null;
  const page = {
    generation: epoch ?? record.generation,
    revision: record.revision,
    ...head,
    first,
    visits,
    lastRelease,
  };
  if (!isSavePage({ ...page, writable: false }, step)) throw new ProblemError('dependency_unavailable');
  return page;
}

export async function readGamebookHints(
  db: ReadDb,
  owner: Owner,
  edition: Edition,
  query: { keys: string; generation: number; revision: number },
) {
  const requested = [...new Set(query.keys.split(','))];
  if (requested.length > 24 || !requested.every(isChoiceHint)) throw new ProblemError('invalid_request');
  const key = keys(edition);
  const record = await stored(db, owner, key.head);
  if ((record.value?.head.epoch ?? record.generation) !== query.generation || record.revision !== query.revision)
    throw new ProblemError('conflict');
  if (!record.value?.active.length) return { chosen: [] as string[] };
  const chosen = await nativeSourceQuery(db, gamebookHints, {
    route: owner.route,
    account_id: owner.id,
    edition: key.head.id,
    active: record.value.active,
    keys: requested,
  });
  return { chosen: chosen.map(({ key }) => key) };
}

/** One bit per visit in the active prefix, represented as text for SQL substring access.
 * Only an explicit jump to an abandoned branch reads historical parent columns. Appending,
 * rewinding, ordinary reads and map requests never walk the account's save pages. */
async function activePath(
  db: ReadDb,
  owner: Owner,
  edition: string,
  current: DatedHead | null,
  change: SaveChange['change'],
) {
  const active = current?.active ?? '';
  const count = current?.head.count ?? 0;
  if (change.kind === 'marker') return active;
  if (change.kind === 'visit') return active.padEnd(count, '0') + '1';
  if (change.kind === 'import') {
    if (!change.trial.cursor) return '';
    const selected = Array<string>(change.trial.cursor).fill('0');
    for (let n = change.trial.cursor; n; n = change.trial.visits[n - 1]!.parent) selected[n - 1] = '1';
    return ''.padEnd(count, '0') + selected.join('');
  }
  if (change.kind !== 'revisit') throw new ProblemError('invalid_request');
  const target = change.step;
  if (!target || active[target - 1] === '1') return active.slice(0, target);
  const pages = await nativeSourceQuery(db, gamebookAncestors, {
    route: owner.route,
    account_id: owner.id,
    edition,
    target,
  });
  const parent = new Map<number, number>();
  for (const row of pages) {
    if (!Array.isArray(row.parents) || typeof row.page_start !== 'number')
      throw new ProblemError('dependency_unavailable');
    for (const [index, step] of row.parents.entries()) {
      if (typeof step !== 'number' || !Number.isInteger(step) || step < 0 || step >= row.page_start + index)
        throw new ProblemError('dependency_unavailable');
      parent.set(row.page_start + index, step);
    }
  }
  const selected = Array<string>(target).fill('0');
  for (let at = target; at;) {
    selected[at - 1] = '1';
    const next = parent.get(at);
    if (next === undefined) throw new ProblemError('dependency_unavailable');
    at = next;
  }
  return selected.join('');
}

/** The namespace generation is the birth generation of a future save. Existing editions keep
 * their own generation when a neighbour moves to Trash. A late first write cannot resurrect a deletion. */
async function trashGamebook(tx: CommandTransaction, owner: Owner, key: ReturnType<typeof keys>, input: SaveChange) {
  await shareAccount(tx, owner.id);
  const state = await nativeSourceQuery(tx, namespaceLock, namespace(owner));
  if (!state || state.generation >= 2147483647 || Number(state.change_no) >= Number.MAX_SAFE_INTEGER)
    throw new ProblemError('conflict');
  const record = await stored(tx, owner, key.head);
  if (!record.value || record.revision !== input.expectedRevision || record.value.head.epoch !== input.generation)
    throw new ProblemError('conflict');
  const episode = await registerTrash(tx, {
    route: owner.route,
    ownerId: owner.id,
    kind: 'gamebook_save',
    id: key.head.id,
    parentId: 'gamebook',
  });
  await nativeSourceQuery(tx, gamebookTrash, {
    route: owner.route,
    account_id: owner.id,
    edition: key.head.id,
    episode: episode.deletionId,
  });
  return { generation: state.generation + 1, revision: 0 };
}

/** A compare-and-set of the head locks the namespace through every page append. Import maps
 * temporary positions to new siblings at the opening. No operation replaces a saved visit. */
export async function writeGamebook(
  tx: CommandTransaction,
  tokens: KeyRing,
  owner: Owner,
  edition: Edition,
  input: SaveChange,
  now: Date,
) {
  if (!isSaveChange(input)) throw new ProblemError('invalid_request');
  const key = keys(edition);
  if (input.change.kind === 'trash') return trashGamebook(tx, owner, key, input);
  const record = await stored(tx, owner, key.head);
  const generation = record.generation;
  const current = record.value?.head ?? { ...empty, epoch: generation };
  if (record.revision !== input.expectedRevision || current.epoch !== input.generation)
    throw new ProblemError('conflict');
  let updated: ReturnType<typeof reviseStory>;
  try {
    updated = reviseStory(current, input);
  } catch (error) {
    if (!(error instanceof SaveRejected)) throw error;
    throw new ProblemError(
      error.reason === 'conflict' ? 'conflict' : error.reason === 'limit' ? 'content_too_large' : 'invalid_request',
    );
  }
  const { head, appended } = updated;
  const active = await activePath(tx, owner, key.head.id, record.value, input.change);
  const { gamebooks } = gamebookResources();
  const receipt = await gamebooks.mutateRecords(tx, tokens, owner, {
    operation: 'write',
    key: key.head,
    generation,
    expectedRevision: record.revision,
    value: { head, active, updatedAt: now.toISOString() },
  });
  let index = 0;
  while (index < appended.length) {
    const count = current.count + index + 1;
    const first = firstOnPage(count);
    const page = await stored(tx, owner, key.page(first));
    const visits = page.value?.visits ?? [];
    if (visits.length !== count - first || visits.some((visit, i) => visit.parent >= first + i))
      throw new ProblemError('dependency_unavailable');
    const next = appended.slice(index, index + saveLimits.page - visits.length);
    await gamebooks.mutateRecords(tx, tokens, owner, {
      operation: 'write',
      key: key.page(first),
      generation,
      expectedRevision: page.revision,
      value: { visits: [...visits, ...next] },
    });
    index += next.length;
  }
  return { generation: input.generation, revision: receipt.revision };
}
