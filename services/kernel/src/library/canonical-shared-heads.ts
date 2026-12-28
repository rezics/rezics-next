import { memoizedValue } from '../memoized.ts';
import { randomUUID } from 'node:crypto';
import { sumBounds } from '@rezics/bounds';
import { LifecycleDeniedError } from '../access/contract/errors.ts';
import { classifyUnavailability } from '../access/unavailable.ts';
import { runOperationalTransaction } from '../command/operational.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { correlateSql } from '../database/pg-parameters.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { identityScopeAddress } from '../semantic/identity-scoped-observations.ts';
import type { WorkContext } from '../work/registry.ts';
import { selectedCost, SELECTED_COST } from '../work/selected-runtime-cost.ts';
import headers from './canonical-shared-heads.sql';
import { CANONICAL_SOURCE_RECEIVING_COST } from './canonical-source-bounds.ts';
import { canonicalObservationDigest } from './canonical-source-store.ts';
import { canonicalWakeCost, enqueueCanonicalWake } from './canonical-source-wake.ts';
import { workStepDeadline } from './collection-command-work.ts';
import { CollectionSourceLedger } from './collection-native-work.ts';
import { withCollectionReadConnection } from './collection-read-connection.ts';
import { readNativeCollectionWorkingMetadata } from './collection-source-native.ts';
import cut from './direct-collection-cut.sql';
import { readCuratedHead, cutCost } from './direct-collection-head.ts';
import seed from './collection-title-seed.sql';
import { accountSourceIdentity, nativeSourceFence } from './native-source-fence.ts';

const width = 20;
type Cursor = { updatedAt: string; route: number; collectionId: string };
export type SharedSweep = { root: string; sequence: number; cutoff: string; after: Cursor };

export function sharedSweep(root: string, at: Date, lane: 'recent' | 'recovery'): SharedSweep {
  // Scheduling time bounds discovery only. The full pass also covers slow
  // commits, downtime and changes to a registration without a header edit.
  return {
    root,
    sequence: 0,
    cutoff: at.toISOString(),
    after: {
      updatedAt: lane === 'recent' ? new Date(at.getTime() - 120_000).toISOString() : '-infinity',
      route: -1,
      collectionId: '00000000-0000-0000-0000-000000000000',
    },
  };
}

// Only a skip optimization. Use the same point proof as the read path to
// avoid one owner transaction for every already-current shared Collection.
function currentHeadsStatement() {
  return memoizedValue(
    currentHeadsStatement,
    () => `SELECT x.id, x.fence, r."captureId", r."committedRevision",
       EXISTS (SELECT 1 FROM library.collection_title_index t
         WHERE (t.route,t.collection_id)=(x.route,x.id)) AS scheduled,
       r.basis->>'sourceFence' AS published, r.basis->'identity'->>'digest' AS observation
FROM jsonb_to_recordset($1::jsonb) AS x(id uuid, route integer, owner uuid, visibility text,
  generation text, revision integer, incarnation text, epoch integer, fence text, source text, identity jsonb)
CROSS JOIN LATERAL (
  ${correlateSql(cut, {
    route: 'x.route',
    collection_id: 'x.id',
    owner_id: 'x.owner',
    visibility: 'x.visibility',
    source_generation: 'x.generation',
    revision: 'x.revision',
    incarnation: 'x.incarnation',
    epoch: 'x.epoch',
    source_fence: 'x.fence',
    source_key: 'x.source',
    scope_id: "'collection-source'",
    identity: 'x.identity',
  })}
) r`,
  );
}
type Current = {
  id: string;
  fence: string;
  captureId: string;
  committedRevision: string;
  published: string;
  observation: string;
  scheduled: boolean;
};

export async function discoverSharedHeads(context: WorkContext, { after, cutoff }: SharedSweep) {
  const deadline = workStepDeadline();
  // Charge the full raw prefix before filtering. Each cut pays eight
  // possible point misses, including the negative consumer-fence probe.
  const scan = {
    ...selectedCost(16 * width + 8, 2 * width + 1, 1, statementBytes(headers) + 512 * (width + 1)),
    candidateKeys: width,
  };
  const current = currentHeadsStatement();
  const points = selectedCost(44 * width, 9 * width, 1, statementBytes(current) + 6144 * width);
  const ledger = new CollectionSourceLedger(
    { reservationId: randomUUID(), remaining: sumBounds(scan, points) },
    deadline,
  );
  return withCollectionReadConnection(context.pool, deadline, async (client) => {
    const rows = await ledger.bounded(scan, () =>
      nativeSourceQuery(client, headers, {
        after_time: after.updatedAt,
        after_route: after.route,
        after_id: after.collectionId,
        cutoff,
        batch: width,
      }),
    );
    const candidates = rows.flatMap(
      ({ collectionId, route, owner, visibility, generation, revision, incarnation, epoch }) => {
        if (!owner || !epoch || !incarnation || routeOf(owner) !== route || routeOf(collectionId) !== route) return [];
        const source = {
          route,
          collectionId,
          curatorAccountId: owner,
          incarnation,
          sourceGeneration: generation,
          authority: 'curated',
          stamp: { epoch },
          factFence: null,
          outputGeneration: null,
        } as const;
        const identity = accountSourceIdentity(source);
        const address = identityScopeAddress({ source: { kind: 'library', identity }, scopeId: 'collection-source' });
        return [
          {
            id: collectionId,
            route,
            owner,
            visibility,
            generation,
            revision,
            incarnation,
            epoch,
            fence: nativeSourceFence(source),
            source: address.source,
            identity,
          },
        ];
      },
    );
    const pending = new Set(candidates.map((x) => x.id));
    if (pending.size) {
      const { rows: matches } = await ledger.bounded(points, () =>
        client.query<Current>(current, [JSON.stringify(candidates)]),
      );
      for (const row of matches) {
        if (
          row.scheduled &&
          row.published === row.fence &&
          row.observation === canonicalObservationDigest(row.captureId, row.committedRevision)
        )
          pending.delete(row.id);
      }
    }
    // Never checkpoint an owner or an authority observation. A full page
    // always owes another seek, including when every header was skipped.
    const last = rows.at(-1);
    const next =
      last && rows.length === width
        ? { updatedAt: last.updatedAt, route: last.route, collectionId: last.collectionId }
        : null;
    return { ids: [...pending], next };
  });
}

/** One bounded native attempt. Rediscover the current owner before the
 * operational fence and repeat the exact shared header under that fence. */
export async function wakeSharedHead(context: WorkContext, collectionId: string, deadline = workStepDeadline()) {
  const route = routeOf(collectionId);
  if (route === null) throw new TypeError('Invalid shared Collection locator');
  if (Date.now() >= deadline) return;
  const command = sumBounds(
    canonicalWakeCost(),
    selectedCost(cutCost.nativeRows, cutCost.nativePoints, 1, cutCost.bytes),
    selectedCost(16, 7, 1, statementBytes(seed) + 512),
  );
  const ledger = new CollectionSourceLedger(
    {
      reservationId: randomUUID(),
      remaining: sumBounds(CANONICAL_SOURCE_RECEIVING_COST().metadata, command),
    },
    deadline,
  );
  try {
    const { metadata } = await ledger.run((allowance) =>
      readNativeCollectionWorkingMetadata(context.pool, { route, collectionId }, { deadline, allowance }),
    );
    const owner = metadata?.curatorAccountId;
    if (
      !metadata ||
      !owner ||
      routeOf(owner) !== route ||
      metadata.state !== 'active' ||
      metadata.membershipKind !== 'curated' ||
      metadata.authority !== 'curated' ||
      metadata.builtinKind !== null ||
      (metadata.visibility !== 'public' && metadata.visibility !== 'unlisted')
    )
      return;
    await ledger.bounded(command, () =>
      runOperationalTransaction(
        context.pool,
        {
          mode: 'work-step',
          kind: 'library.canonicalSource.shared',
          partition: partitionOf(route),
          accounts: [owner],
          workClient: context.client,
          deadline,
          clock: context.clock,
          attemptLimit: 1,
        },
        async (tx) => {
          // A complete head that predates the title order still needs a first appointment.
          // The scheduled locator grants no membership or reader authority.
          const head = await readCuratedHead(tx, metadata, true);
          if (head) {
            await nativeSourceQuery(tx, seed, {
              route,
              collection_id: collectionId,
              owner,
              generation: head.generation,
              basis: head.basis.digest,
              build: randomUUID(),
            });
            return;
          }
          await enqueueCanonicalWake(tx, metadata, 0, () => {
            if (Date.now() >= deadline) throw new ProblemError('dependency_unavailable');
          });
        },
      ),
    );
  } catch (error) {
    // One moved, busy or closed home must not strand later keys. The next
    // sweep will re-observe the header, including after a lost enqueue.
    if (
      error instanceof LifecycleDeniedError ||
      classifyUnavailability(error) ||
      (error instanceof ProblemError &&
        (error.code === 'partition_unavailable' || error.code === 'dependency_unavailable'))
    )
      return;
    throw error;
  }
}

export async function runSharedSegment(
  input: SharedSweep,
  discover: (sweep: SharedSweep) => ReturnType<typeof discoverSharedHeads>,
  wake: (collectionId: string) => Promise<void>,
  resume: (sweep: SharedSweep) => Promise<void>,
) {
  let sweep = input;
  for (let examined = 0; examined < 100; examined += width) {
    const { ids, next } = await discover(sweep);
    if (ids.length > width) throw new TypeError('Shared Source page exceeds the funded prefix');
    for (const id of ids) await wake(id);
    if (!next) return;
    sweep = { ...sweep, after: next };
  }
  await resume({ ...sweep, sequence: sweep.sequence + 1 });
}

/** The cursor is the only new retained input. Reserve the standalone SDK
 * transaction even after a whole segment of skips or a replay. */
export async function continueSourceSweep(input: { root: string; sequence: number }, context: WorkContext) {
  if (Buffer.byteLength(JSON.stringify(input)) > 4096) throw new TypeError('Invalid Source sweep locator');
  const cost = sumBounds(SELECTED_COST().transaction, SELECTED_COST().enqueue, SELECTED_COST().rollback);
  const ledger = new CollectionSourceLedger({ reservationId: randomUUID(), remaining: cost }, workStepDeadline());
  await ledger.bounded(cost, () =>
    context.client.enqueue(
      {
        workflowName: 'library.canonicalSourceSweepSegment',
        queueName: 'maintenance',
        workflowID: `library.canonicalSourceSweep:${input.root}:${input.sequence}`,
        workflowIDReusePolicy: 'return-existing',
      },
      input,
    ),
  );
}
