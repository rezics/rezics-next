import { createHash } from 'node:crypto';
import type { FilterDocument } from '@rezics/filter';
import type { Pool } from 'pg';
import { readCollectionReaderCut } from '../access/collection-reader-cut.ts';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { systemClock, type KernelClock } from '../clock.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { OrderedCollectionSource, WorkReceipt } from '../library/contract/index.ts';
import { readCollectionRatingChanges } from '../rating/collection-changes.ts';
import type { Access, AccountActor } from '../request/access.ts';
import { openCollectionBarrier, readCollectionChanges } from '../semantic/collection-changes.ts';
import { COLLECTION_CHANGE_LOOKAHEAD, changeStamp, collectionChangePrefix } from './collection-change-prefix.ts';
import type { ScopeWork } from './scope-work.ts';

type Options = Readonly<{
  pool: Pool;
  actor: AccountActor;
  access: Access;
  deadline: number;
  clock?: KernelClock;
  source: OrderedCollectionSource;
  previous: string | null;
  work: ScopeWork;
  filter?: FilterDocument;
  text?: boolean;
  rating?: 'global' | Readonly<{ realm: string }>;
}>;

/** Only a verified, sealed prefix can move. The caller must still reauthorize and win the owner CAS. */
export class CollectionCoverageProgress extends Error {
  readonly watermark: string;

  constructor(
    watermark: string,
    readonly requireLive: () => void,
  ) {
    super('More Collection changes to verify');
    this.watermark = watermark;
  }
}

function restart(): never {
  throw new ProblemError('search_restart_required');
}

function unavailable(): never {
  throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
}

/** The store separately checks exact request and source bytes. This key binds the reader's
 * changing decision inputs and the physical capture lineage, including for an empty result. */
function checkpoint(lineage: string, reader: string) {
  if (!lineage || !reader) unavailable();
  const key = createHash('sha256')
    .update(JSON.stringify([1, lineage, reader]))
    .digest('hex');
  return {
    encode: (n: bigint) => key + '.' + n,
    decode(value: string): bigint {
      if (!value.startsWith(key + '.')) restart();
      return changeStamp(value.slice(key.length + 1));
    },
  };
}

function dependencies(filter?: FilterDocument) {
  let statements = false;
  let foreign = false;
  function visit(doc: FilterDocument) {
    if ('and' in doc) doc.and.forEach(visit);
    else if ('or' in doc) doc.or.forEach(visit);
    else if ('not' in doc) visit(doc.not);
    else if ('statement' in doc) {
      statements = true;
      // A canonical alias or a relation target can change outside the member set.
      // Without a retained list of those dependencies require a quiet Semantic cut.
      const s = doc.statement;
      if ('in' in s || s.qualifiers?.some((qualifier) => 'in' in qualifier)) foreign = true;
    }
  }
  if (filter) visit(filter);
  return { statements, foreign };
}

async function intersects(source: OrderedCollectionSource, work: ScopeWork, ids: string[]) {
  if (!ids.length) return;
  const result = await source.affected(ids, work.remaining()).catch((error: unknown) => {
    if (error instanceof Error && 'work' in error && error.work) work.native(error.work as WorkReceipt);
    throw error;
  });
  work.native(result.work);
  if (result.affected) restart();
  if (result.affected !== false) unavailable();
}

/** No new candidate work or disclosure until every earlier change has been classified.
 * Retain only an opening barrier. A visible maximum cannot fence a delayed writer. */
export async function openCollectionCoverage(options: Options) {
  const { pool, actor, access, clock = systemClock, deadline, work, source, previous, rating } = options;
  const context = { pool, deadline, source, charge: work.consume.bind(work) };
  const { statements, foreign } = dependencies(options.filter);
  requireAccessDeadline(deadline);
  const reader = (await readCollectionReaderCut(access, actor, context, clock)) ?? unavailable();
  const barrier = await openCollectionBarrier(context);
  const token = checkpoint(barrier.lineage, reader.basis);
  const old = previous === null ? null : token.decode(previous);
  // A busy writer need not disrupt an established proof. We can still look back to
  // its prior barrier. No new high-water mark can be inferred from a failed try.
  const start = barrier.stamp === null ? (old ?? unavailable()) : changeStamp(barrier.stamp);
  if (old !== null && start < old) restart();

  let until = reader.validUntil;
  let lastCut = reader;
  function requireLive() {
    requireAccessDeadline(deadline);
    const now = clock().getTime();
    if (!Number.isFinite(until) || !(lastCut.latest <= now && now < until)) unavailable();
  }

  async function check(from: bigint, opening: boolean) {
    const range = { ...context, after: String(from), limit: COLLECTION_CHANGE_LOOKAHEAD };
    const semantic = await readCollectionChanges({ ...range, statements: statements || !!options.text });
    if (semantic.lineage !== barrier.lineage) restart();
    const scores = rating ? await readCollectionRatingChanges({ ...range, rating }) : undefined;
    const { ids, through } = collectionChangePrefix(semantic, scores, from, start, foreign);
    await intersects(source, work, ids);
    if (through === null) return;
    if (!opening || previous === null || through <= from) unavailable();
    requireLive();
    throw new CollectionCoverageProgress(token.encode(through), requireLive);
  }

  await check(old ?? start, true);
  requireLive();
  async function close() {
    await check(start, false);
    const current = (await readCollectionReaderCut(access, actor, context, clock)) ?? unavailable();
    if (current.basis !== reader.basis) restart();
    if (current.latest < reader.latest) unavailable();
    lastCut = current;
    until = Math.min(current.validUntil, reader.validUntil);
    requireLive();
    return token.encode(start);
  }
  // Realm closure, route reauthorization and the final owner command can still
  // cross a scheduled denial or credential boundary after the last native cut.
  return { close, requireLive, reader };
}
