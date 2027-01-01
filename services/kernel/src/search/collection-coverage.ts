import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { readCollectionReaderCut } from '../access/collection-reader-cut.ts';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { systemClock, type KernelClock } from '../clock.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { CollectionTitleIndex, OrderedCollectionSource, WorkReceipt } from '../library/contract/index.ts';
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
  /** Without a structural Collection every mutation potentially affects the timeline. */
  source?: OrderedCollectionSource;
  previous: string | null;
  work: ScopeWork;
  prepared: ReturnType<typeof orderedSelectionInputs>;
  title?: Pick<CollectionTitleIndex, 'lineage' | 'stamp'>;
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
function checkpoint(lineage: string, reader: string, keywordBasis?: string) {
  if (!lineage || !reader) unavailable();
  const key = createHash('sha256')
    .update(JSON.stringify(keywordBasis ? [3, lineage, reader, keywordBasis] : [2, lineage, reader]))
    .digest('hex');
  return (n: bigint) => key + '.' + n;
}

async function intersects(source: OrderedCollectionSource | undefined, work: ScopeWork, ids: string[]) {
  if (!ids.length) return;
  if (!source) restart();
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
  const { pool, actor, access, clock = systemClock, deadline, work, source, previous, rating, title } = options;
  const context = { pool, deadline, ...(source && { source }), charge: work.consume.bind(work) };
  const { statements, foreign, keyword } = options.prepared;
  requireAccessDeadline(deadline);
  const reader = (await readCollectionReaderCut(access, actor, context, clock)) ?? unavailable();
  const barrier = await openCollectionBarrier(context);
  const baseline = checkpoint(barrier.lineage, reader.basis);
  if (title && (rating || title.lineage !== barrier.lineage)) restart();
  const indexed = title && changeStamp(title.stamp);
  // Before the first selection, only base changes since the structural title
  // barrier matter. A partial bridge is never a reader selection checkpoint.
  const bridge = title && checkpoint(barrier.lineage, 'title:' + reader.basis);
  // Only the seek position can be read before the fresh identity point. Verify
  // the entire checkpoint before using the suffix, including catch-up turns.
  if (previous !== null && !/^[0-9a-f]{64}\./.test(previous)) restart();
  const old = previous === null ? null : changeStamp(previous.slice(65));
  const bridging = bridge && (old === null || previous === bridge(old));
  if (!bridging && !keyword && old !== null && previous !== baseline(old)) restart();
  // A busy writer need not disrupt an established proof. We can still look back to
  // its prior barrier. No new high-water mark can be inferred from a failed try.
  const start = barrier.stamp === null ? (old ?? indexed ?? unavailable()) : changeStamp(barrier.stamp);
  if ((old !== null && start < old) || (indexed !== undefined && barrier.stamp !== null && start < indexed)) restart();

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

  async function check(from: bigint, expected: string | null, opening: boolean, structural = false) {
    const range = { ...context, after: String(from), limit: COLLECTION_CHANGE_LOOKAHEAD };
    // A conservative opening stays conservative. A pinned point must prove
    // the very same identity even when every candidate is currently excluded.
    const target = structural || expected === baseline(from) ? undefined : keyword;
    const semantic = await readCollectionChanges({
      ...range,
      statements: !structural && statements,
      ...(rating && { rating }),
      ...(target && { keyword: target }),
    });
    if (semantic.lineage !== barrier.lineage) restart();
    const { scores, keywordBasis } = semantic;
    if (!!scores !== !!rating) unavailable();
    const token = keywordBasis ? checkpoint(barrier.lineage, reader.basis, keywordBasis) : baseline;
    if (expected !== null && token(from) !== expected) restart();
    const dependency = structural ? false : target && keywordBasis ? { keyword: target } : foreign;
    const { ids, through } = collectionChangePrefix(semantic, scores, from, start, dependency);
    await intersects(source, work, ids);
    if (through === null) return token(start);
    if (!opening || (!structural && previous === null) || through <= from) unavailable();
    // Even a visitor turn that only advances change coverage needs a fresh
    // closing reader. It has no owner command and authorizes no candidate.
    if (!source || 'close' in source) await closeReader();
    requireLive();
    throw new CollectionCoverageProgress(structural ? bridge!(through) : token(through), requireLive);
  }

  // A saved selection (including a Next cursor) already covers this exact
  // title generation through its own watermark. Never jump over that prefix
  // just because the neutral reader has subsequently advanced.
  let opened: string;
  if (bridging) {
    opened = await check(old ?? indexed!, null, true, true);
    if (statements) opened = await check(start, null, true);
  } else opened = await check(old ?? start, previous, true);
  requireLive();
  async function close() {
    await check(start, opened, false);
    await closeReader();
    requireLive();
    return opened;
  }
  // Realm closure, route reauthorization and the final owner command can still
  // cross a scheduled denial or credential boundary after the last native cut.
  return { close, requireLive, reader, watermark: opened };
}
