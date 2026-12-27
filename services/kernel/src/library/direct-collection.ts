/** One direct Collection read. The second observation repeats native admission and all negative
 * evidence, including occurrences that contributed no Search candidate. No retained permission. */
import type { Pool } from 'pg';
import { accessCheckout, EMPTY_ACCESS_WORK } from '../access/work.ts';
import { systemClock } from '../clock.ts';
import { mintReadTime, releaseOperationalTime, type AuthoritativeTime } from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import { prepareReadDecisions, type Access } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { relatedReadDecisionEligibility } from '../semantic/eligibility.ts';
import { readSelectedPublicIdentityOutput } from '../semantic/identity-public-output-capture.ts';
import anchors from '../semantic/public-filter-identity-points.sql';
import { accessRoot } from './access-port.ts';
import { CollectionSourceLedger, NativeCollectionWork } from './collection-native-work.ts';
import { withCollectionReadConnection, withCollectionReadSnapshot } from './collection-read-connection.ts';
import { requireCanonicalGeneration } from './collection-source.ts';
import {
  authorizeNativeCollectionMetadata,
  readNativeCollectionMetadata,
  type NativeCollectionMetadata,
} from './collection-source-native.ts';
import {
  type CompleteCollectionPopulation,
  type ReadCompleteCollection,
  type WorkAllowance,
} from './contract/index.ts';
import admission from './direct-collection-admission.sql';
import supports from './direct-collection-supports.sql';
import { requireLibraryDomain } from './domain-binding.ts';
import { readPublicDisclosureRows } from './public-collection-members.ts';
import {
  admitPopulation,
  completeCollection,
  curatedSupports,
  digest,
  eligiblePopulation,
  unavailable,
  type Observation,
  type Anchor,
} from './direct-collection-proof.ts';

type Input = ReadCompleteCollection & { pool: Pool; access: Access; clock?: () => Date };

async function curated(
  input: Input,
  ledger: CollectionSourceLedger,
  metadata: NativeCollectionMetadata,
  count: number,
) {
  const { pool, deadline, collectionId } = input;
  const state = await requireCanonicalGeneration(pool, metadata, deadline, ledger);
  const limit = count + 1;
  const rows = await ledger.bounded(
    {
      candidateKeys: limit,
      nativeRows: 16 + 10 * limit,
      nativePoints: 4 + limit,
      witnessKeys: limit,
      emptySeeks: 2 + limit,
      statements: 1,
      bytes: Buffer.byteLength(supports.sql) + 512 + 512 * limit,
    },
    () =>
      withCollectionReadConnection(pool, deadline, (client) =>
        nativeSourceQuery(client, supports, {
          route: metadata.route,
          collection_id: collectionId,
          revision: metadata.revision,
          generation: state.generation,
          source_generation: metadata.sourceGeneration,
          limit,
        }),
      ),
    (rows) => ({
      candidateKeys: rows[0]?.occurrence === null ? 0 : Math.min(limit, rows.length),
      emptySeeks: 2 + Math.min(limit, rows.filter((row) => row.terminal === null).length),
    }),
  );
  return {
    source: digest([state.generation, state.basis.digest, metadata.revision]),
    supports: curatedSupports(rows, state.generation, count),
  };
}

async function published(
  input: Input,
  ledger: CollectionSourceLedger,
  metadata: NativeCollectionMetadata,
  count: number,
) {
  const { pool, deadline, collectionId } = input;
  const native = requireLibraryDomain().nativePublicOutput;
  if (!native) unavailable();
  const page = await ledger.run((allowance) =>
    readSelectedPublicIdentityOutput(
      pool,
      {
        collectionId,
        sourceGeneration: metadata.sourceGeneration,
        accountFree: metadata.curatorAccountId === null,
        after: null,
        limit: count,
      },
      { deadline, allowance },
      native,
    ),
  );
  if (page.status === 'changed') throw new ProblemError('stale_cursor');
  if (page.status !== 'ready' || page.more || page.rows.length !== count) unavailable();
  if (page.generation !== metadata.outputGeneration || page.epoch !== metadata.stamp.epoch)
    throw new ProblemError('stale_cursor');
  const work = new NativeCollectionWork(ledger.allowance(), deadline);
  try {
    const rows = await readPublicDisclosureRows(pool, deadline, metadata.route, collectionId, page, work);
    return {
      source: digest([page.generation, page.digest, page.epoch, metadata.outputPublication]),
      supports: rows.map((row, i) => ({ ...row, occurrence: page.rows[i]!.original })),
    };
  } finally {
    ledger.take(work.receipt());
  }
}

async function observeSource(
  input: Input,
  ledger: CollectionSourceLedger,
  at: AuthoritativeTime,
): Promise<Observation> {
  const { pool, deadline, access, actor, collectionId, limit } = input;
  const route = routeOf(collectionId);
  if (route === null) throw new ProblemError('not_found');
  const { metadata } = await ledger.run((allowance) =>
    readNativeCollectionMetadata(pool, { route, collectionId }, { deadline, allowance }),
  );
  if (!metadata || metadata.state !== 'active') throw new ProblemError('not_found');
  const { authorized } = await ledger.run((allowance) =>
    authorizeNativeCollectionMetadata(pool, metadata, { actor, access, at, deadline, allowance }),
  );
  if (!authorized) throw new ProblemError('not_found');
  if (metadata.createdAt === null) throw new ProblemError('unsupported_query');
  const curator = metadata.curatorAccountId;
  const current = await ledger.bounded(
    { nativePoints: 3, nativeRows: 8, emptySeeks: 2, statements: 1, bytes: Buffer.byteLength(admission.sql) + 512 },
    () =>
      withCollectionReadConnection(pool, deadline, (client) =>
        nativeSourceQuery(client, admission, {
          route,
          collection_id: collectionId,
          source_generation: metadata.sourceGeneration,
          revision: metadata.revision,
          incarnation: metadata.incarnation,
          curator_id: curator,
          curator_route: curator ? routeOf(curator) : null,
        }),
      ),
  );
  if (!current) throw new ProblemError('stale_cursor');
  const { manual, count } = admitPopulation(metadata, current, limit);
  const population = await (manual ? curated : published)(input, ledger, metadata, count);
  return {
    source: digest([
      collectionId,
      actor.kind === 'account'
        ? [actor.accountId, actor.clientId, actor.requestedBy, actor.authnEpoch, actor.scopes]
        : null,
      metadata.incarnation,
      metadata.stamp.epoch,
      metadata.sourceGeneration,
      metadata.visibility,
      metadata.authority,
      population.source,
    ]),
    supports: population.supports,
  };
}

/** Both ends share the same repeatable-read snapshot and the ordinary batch Access formula.
 * A denied key remains evidence. A missing decision, identity or home is inconclusive. */
async function observeAnchors(input: Input, ledger: CollectionSourceLedger, at: AuthoritativeTime, ids: string[]) {
  const { pool, deadline, actor } = input;
  if (!ids.length) return new Map<string, Anchor>();
  const routes = ids.map((id) => routeOf(id) ?? unavailable());
  return ledger.authorize(async (work) => {
    const checks = await prepareReadDecisions(accessRoot(input.access), {
      actor,
      actions: new Set(['subject:read']),
      time: at,
      context: { pool, deadline, work, time: at },
    });
    return accessCheckout(work, () =>
      withCollectionReadSnapshot(pool, deadline, async (client) => {
        // One home, privacy head, Subject, selection, redirect and revision point per unique key.
        // Access accounts separately for the viewer formula and its public eligibility callback.
        const bound = {
          ...EMPTY_ACCESS_WORK,
          points: 6 * ids.length,
          rows: 8 + 18 * ids.length,
          witnesses: ids.length,
          bytes: 256 + 1024 * ids.length,
          emptySeeks: 2 * ids.length,
        };
        const rows = await work.run(
          'library.collection.anchor',
          bound,
          () =>
            nativeSourceQuery(client, anchors, {
              routes,
              ids,
              book_terms: false,
              book_access_deadline: null,
              verified_book_release: null,
            }),
          (rows) =>
            rows.length !== ids.length
              ? bound
              : {
                  ...bound,
                  emptySeeks: rows.reduce(
                    (n, row) => n + Number(row.redirect === null) + Number(!row.selection_ready),
                    0,
                  ),
                },
        );
        if (rows.length !== ids.length) unavailable();
        const decisions = await checks.decide(
          client,
          {
            action: 'subject:read',
            resourceType: 'semantic.subject',
            ids,
            eligibility: relatedReadDecisionEligibility(),
          },
          at,
        );
        const result = new Map<string, Anchor>();
        for (const row of rows) {
          const id = row.id;
          if (
            !id ||
            row.route !== routeOf(id) ||
            result.has(id) ||
            row.current_revision === null ||
            row.securityRevision === null ||
            typeof decisions[id]?.allowed !== 'boolean'
          )
            unavailable();
          result.set(id, {
            // A privileged read cannot make a hidden original a public catalogue witness.
            allowed: row.visibility === 'visible' && decisions[id]!.allowed,
            redirect: row.redirect,
            evidence: [row.epoch, row.securityRevision, row.visibility, row.current_revision, row.currentRelease],
          });
        }
        return result;
      }),
    );
  });
}

export async function readCompleteCollection(input: Input): Promise<CompleteCollectionPopulation> {
  const { pool, clock = systemClock, deadline } = input;
  return completeCollection(input.allowance, async (allowance: WorkAllowance) => {
    const ledger = new CollectionSourceLedger(allowance, deadline);
    try {
      const at = await ledger.bounded({ nativePoints: 1, nativeRows: 1, statements: 1, bytes: 512 }, () =>
        withCollectionReadConnection(pool, deadline, (client) => mintReadTime(client, clock)),
      );
      try {
        const observation = await observeSource(input, ledger, at);
        const ids = [...new Set(observation.supports.flatMap(({ original, terminal }) => [original, terminal]))];
        const population = eligiblePopulation(observation, await observeAnchors(input, ledger, at, ids));
        return { ...population, work: ledger.receipt() };
      } finally {
        releaseOperationalTime(at);
      }
    } catch (error) {
      if (error instanceof Error) Object.defineProperty(error, 'work', { value: ledger.receipt(), configurable: true });
      throw error;
    }
  });
}
