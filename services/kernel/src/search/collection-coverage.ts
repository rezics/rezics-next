import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { readCollectionReaderCut } from '../access/collection-reader-cut.ts';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { systemClock, type KernelClock } from '../clock.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { OrderedCollectionSource, WorkReceipt } from '../library/contract/index.ts';
import type { Access, Actor } from '../request/access.ts';
import { openCollectionBarrier, readCollectionChanges } from '../semantic/collection-changes.ts';
import { COLLECTION_CHANGE_LOOKAHEAD, changeStamp, collectionChangePrefix } from './collection-change-prefix.ts';
import type { orderedSelectionInputs } from './collection-order.ts';
import type { ScopeWork } from './scope-work.ts';

type Options = Readonly<{
  pool: Pool;
  actor: Actor;
  access: Access;
  deadline: number;
  clock?: KernelClock;
  source: OrderedCollectionSource;
  previous: string | null;
  work: ScopeWork;
  prepared: ReturnType<typeof orderedSelectionInputs>;
  rating?: 'global' | Readonly<{ realm: string }>;
}>;

/** Only a verified, sealed prefix can move. The caller must still reauthorize and win the episode CAS. */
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
    .update(JSON.stringify([2, lineage, reader]))
    .digest('hex');
  return {
    encode: (n: bigint) => key + '.' + n,
    decode(value: string): bigint {
      if (!value.startsWith(key + '.')) restart();
      return changeStamp(value.slice(key.length + 1));
    },
  };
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
  const { statements, foreign } = options.prepared;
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
    if (!Number.isFinite(until) || !(lastCut.latest <= now && now < until) || !lastCut.current()) unavailable();
  }

  async function closeReader() {
    const current = (await readCollectionReaderCut(access, actor, context, clock)) ?? unavailable();
    if (current.basis !== reader.basis) restart();
    if (current.latest < reader.latest) unavailable();
    lastCut = current;
    until = Math.min(current.validUntil, reader.validUntil);
  }

  async function check(from: bigint, opening: boolean) {
    const range = { ...context, after: String(from), limit: COLLECTION_CHANGE_LOOKAHEAD };
    const semantic = await readCollectionChanges({ ...range, statements, ...(rating && { rating }) });
    if (semantic.lineage !== barrier.lineage) restart();
    const { scores } = semantic;
    if (!!scores !== !!rating) unavailable();
    const { ids, through } = collectionChangePrefix(semantic, scores, from, start, foreign);
    await intersects(source, work, ids);
    if (through === null) return;
    if (!opening || previous === null || through <= from) unavailable();
    // Even a visitor turn that only advances change coverage needs a fresh
    // closing reader. It has no owner command and authorizes no candidate.
    if ('close' in source) await closeReader();
    requireLive();
    throw new CollectionCoverageProgress(token.encode(through), requireLive);
  }

  await check(old ?? start, true);
  requireLive();
  async function close() {
    await check(start, false);
    await closeReader();
    requireLive();
    return token.encode(start);
  }
  // Realm closure, route reauthorization and the final owner command can still
  // cross a scheduled denial or credential boundary after the last native cut.
  return { close, requireLive, reader };
}
