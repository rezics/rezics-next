import type { Pool } from 'pg';
import { Value } from 'typebox/value';
import { deadlineClient } from '../access/authenticate.ts';
import { AccessUnavailableError, requireAccessDeadline } from '../access/unavailable.ts';
import { type CommandTransaction, DEFAULT_REQUEST_DEADLINE_MS, noEffect, runCommand } from '../command/command.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { Effect } from '../events/effects.ts';
import { coordinateSemanticEffect } from './effect-source.ts';
import {
  nativeHome,
  validGeneration,
  type CanonicalGenerationDelivery,
  type CanonicalGenerationWitness,
} from './canonical-generation-envelope.ts';
import {
  CANONICAL_GENERATION_COMMITTED,
  CANONICAL_GENERATION_CONTINUATION,
  CANONICAL_GENERATION_DELIVERED,
  SEMANTIC_EVENTS,
} from './events.ts';

export const CANONICAL_GENERATION_PAGE_SIZE = 200;
const CANONICAL_GENERATION_SOURCE_BATCH_SIZE = 32;
const CANONICAL_GENERATION_SOURCE_CONCURRENCY = 4;
export type CanonicalGenerationPageRequest = Readonly<{ after: number | null; limit: number; unannouncedOnly?: true }>;

/** Only the installed receiver may close an empty projection in the source command. */
export type EmptyCanonicalReceiver = (
  tx: CommandTransaction,
  generation: CanonicalGenerationDelivery,
) => Promise<CanonicalGenerationWitness | undefined>;

function copyPage(input: CanonicalGenerationPageRequest): CanonicalGenerationPageRequest {
  const { after, limit } = input;
  if (
    (after !== null && (!Number.isInteger(after) || after < 0 || after > 4095)) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > CANONICAL_GENERATION_PAGE_SIZE
  )
    throw new TypeError('Invalid canonical generation delivery page');
  return { after, limit, ...(input.unannouncedOnly === true && { unannouncedOnly: true as const }) };
}

/** One keyset seek over the existing <=4096 home counters, including retained empty homes.
 * The pending view excludes the installation seed and stays writable so announcement
 * rechecks the same eligibility under the home command.
 * The connection is released before the caller starts any command or foreign work.
 */
export async function readCanonicalGenerationDeliveryPage(
  pool: Pool,
  input: CanonicalGenerationPageRequest,
  { deadline }: Readonly<{ deadline: number }>,
): Promise<Readonly<{ homes: readonly CanonicalGenerationDelivery[]; after: number | null }>> {
  const { after, limit, unannouncedOnly } = copyPage(input);
  requireAccessDeadline(deadline);
  const result = await withBoundedReadConnection(
    pool,
    deadline,
    (client) =>
      deadlineClient(client, deadline).query<CanonicalGenerationDelivery>(
        `SELECT partition_no AS partition,canonical_generation::text AS generation
       FROM semantic.partition_subjects
       WHERE partition_no>$1 AND ${unannouncedOnly ? 'canonical_announcement_pending' : 'canonical_delivery_pending'}
       ORDER BY partition_no LIMIT $2`,
        [after ?? -1, limit],
      ),
    { deadlineError: () => new AccessUnavailableError('deadline') },
  );
  requireAccessDeadline(deadline);
  for (const [index, home] of result.rows.entries()) {
    if (
      !Number.isInteger(home.partition) ||
      home.partition <= (result.rows[index - 1]?.partition ?? after ?? -1) ||
      home.partition > 4095 ||
      !validGeneration(home.generation)
    )
      throw new Error('Invalid committed canonical generation inventory');
  }
  const last = result.rows.at(-1)?.partition;
  return {
    homes: result.rows,
    after: result.rows.length === limit && last !== 4095 ? last! : null,
  };
}

/** Announce the retained native generation in the same command as its marker. Recovery also
 * redelivers announced generations until the receiver commits the delivered watermark.
 * Book discovery treats this announcement as publication-only when it is the sole event.
 * Callers making other changes must include their own event in the same command. */
export async function canonicalGenerationAnnouncement(
  tx: CommandTransaction,
  partition: number,
  unannouncedOnly: boolean,
) {
  const announced = await tx.query<{ generation: string }>(
    `UPDATE semantic.pending_canonical_generation SET canonical_announced_generation=canonical_generation
     WHERE partition_no=$1
       ${unannouncedOnly ? 'AND canonical_announced_generation<canonical_generation' : ''}
     RETURNING canonical_generation::text AS generation`,
    [partition],
  );
  const row = announced.rows[0];
  return row ? [{ type: CANONICAL_GENERATION_COMMITTED, data: { partition, generation: row.generation } }] : [];
}

/** Each emitted notification uses runCommand's real home envelope.
 * The generation is re-read under that command; a sequence increment or an old event cannot
 * supply it. The native log retains the keyset continuation, so there is no second cursor table.
 * Replays may coalesce to a newer generation, but never reset Rating's existing rebuild cursor.
 *
 * The source emits at most 32 native homes per turn before handing off the next page.
 * This bounds how many relay homes a single recovery wake can place ahead of ordinary traffic.
 * One <=32-row inventory seek, <=32 single-home commands and at most one continuation.
 * An installed empty receiver adds one rank prefix check per announcement. On absence,
 * charge its zero-key rebuild and acknowledgement inside the same command. Independent
 * home commands run in groups of four, and the continuation waits for the entire page.
 */
export async function resumeCanonicalGenerationDelivery(
  pool: Pool,
  input: CanonicalGenerationPageRequest = { after: null, limit: CANONICAL_GENERATION_PAGE_SIZE },
  coverEmpty?: EmptyCanonicalReceiver,
): Promise<void> {
  const request = copyPage(input);
  const page = await readCanonicalGenerationDeliveryPage(
    pool,
    { ...request, limit: Math.min(request.limit, CANONICAL_GENERATION_SOURCE_BATCH_SIZE) },
    { deadline: Date.now() + DEFAULT_REQUEST_DEADLINE_MS },
  );
  await announcePage(pool, page.homes, request.unannouncedOnly === true, coverEmpty);
  if (page.after !== null) {
    // A crash before this commit replays the original wake; a crash after it replays this page.
    await runCommand(pool, { maintenance: true, partition: page.after }, async () => ({
      value: null,
      events: [{ type: CANONICAL_GENERATION_CONTINUATION, data: { ...request, after: page.after } }],
    }));
  }
}

async function announcePage(
  pool: Pool,
  homes: readonly CanonicalGenerationDelivery[],
  unannouncedOnly: boolean,
  coverEmpty?: EmptyCanonicalReceiver,
) {
  const announce = (home: CanonicalGenerationDelivery) =>
    runCommand(pool, { maintenance: true, partition: home.partition }, async (tx) => {
      const events = await canonicalGenerationAnnouncement(tx, home.partition, unannouncedOnly);
      const notice = events[0];
      if (notice && coverEmpty) {
        const { partition, generation } = notice.data;
        const proof = await coverEmpty(tx, { partition, generation });
        if (proof !== undefined) {
          if (
            proof.partition !== partition ||
            proof.canonicalGeneration !== generation ||
            !validGeneration(proof.revision) ||
            proof.complete !== true
          ) {
            throw new Error('Invalid empty canonical generation witness');
          }
          // The population row is locked by the announcement. Either both owners commit
          // or the original pending counter remains available for recovery.
          const ack = await tx.query(
            `UPDATE semantic.partition_subjects SET canonical_delivered_generation=$2
             WHERE partition_no=$1 AND canonical_announced_generation=$2 AND canonical_generation=$2
               AND canonical_delivered_generation<$2`,
            [partition, generation],
          );
          if (ack.rowCount !== 1) throw new Error('Canonical generation changed before acknowledgement');
          return { value: null, events: [{ type: CANONICAL_GENERATION_DELIVERED, data: notice.data }] };
        }
      }
      return events.length ? { value: null, events } : noEffect(null);
    });
  const concurrency = Math.min(CANONICAL_GENERATION_SOURCE_CONCURRENCY, Math.max(1, (pool.options.max ?? 10) - 1));
  const failures: unknown[] = [];
  for (let offset = 0; offset < homes.length; offset += concurrency) {
    const attempted = await Promise.allSettled(homes.slice(offset, offset + concurrency).map(announce));
    for (const result of attempted) if (result.status === 'rejected') failures.push(result.reason);
  }
  if (failures.length) throw failures[0];
}

/** The partial index is the durable work list. Native mutations move a home
 * back onto it atomically. The cursor only orders attempts within one process.
 * Newer changes behind it and failed commands remain visible on the next lap.
 * Scans release their connection before any of the home commands starts. */
export function createCanonicalGenerationSource(pool: Pool, coverEmpty?: EmptyCanonicalReceiver) {
  let after: number | null = null;
  async function advance() {
    const page = await readCanonicalGenerationDeliveryPage(
      pool,
      { after, limit: CANONICAL_GENERATION_SOURCE_BATCH_SIZE, unannouncedOnly: true },
      { deadline: Date.now() + DEFAULT_REQUEST_DEADLINE_MS },
    );
    after = page.after;
    await announcePage(pool, page.homes, true, coverEmpty);
    return page.homes.length;
  }
  function start() {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running: Promise<void>;
    const tick = () => {
      running = advance().then(
        (count) => {
          if (!stopped) timer = setTimeout(tick, count ? 0 : 100);
        },
        () => {
          // Only the announcing command can remove an item. Continue the
          // rotation so a damaged home cannot block unrelated deliveries.
          console.error('canonical_generation_announcement_retry');
          if (!stopped) timer = setTimeout(tick, 250);
        },
      );
    };
    tick();
    return {
      async stop() {
        stopped = true;
        if (timer) clearTimeout(timer);
        await running;
      },
    };
  }
  return { advance, start };
}

/** Startup replays unacknowledged generations, including those already
 * announced. Only its explicit continuation requires an outbox subscription. */
export function createCanonicalGenerationWakeEffect(pool: Pool, coverEmpty?: EmptyCanonicalReceiver): Effect {
  return coordinateSemanticEffect(pool, {
    name: 'semantic_canonical_generation',
    types: [CANONICAL_GENERATION_CONTINUATION],
    async run(event) {
      const home = nativeHome(event);
      if (
        event.type !== CANONICAL_GENERATION_CONTINUATION ||
        !Value.Check(SEMANTIC_EVENTS[CANONICAL_GENERATION_CONTINUATION], event.data) ||
        event.data.after !== home
      )
        throw new TypeError('Invalid canonical generation continuation');
      await resumeCanonicalGenerationDelivery(pool, event.data as CanonicalGenerationPageRequest, coverEmpty);
    },
  });
}
