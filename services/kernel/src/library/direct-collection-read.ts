import type { Pool } from 'pg';
import { accessCheckout, EMPTY_ACCESS_WORK } from '../access/work.ts';
import { systemClock } from '../clock.ts';
import { mintReadTime, releaseOperationalTime, type AuthoritativeTime } from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { prepareReadDecisions, type Access } from '../request/access.ts';
import { relatedReadDecisionEligibility } from '../semantic/eligibility.ts';
import { routeOf } from '../route/route.ts';
import anchors from '../semantic/public-filter-identity-points.sql';
import { accessRoot } from './access-port.ts';
import { CollectionSourceLedger } from './collection-native-work.ts';
import { withCollectionReadConnection, withCollectionReadSnapshot } from './collection-read-connection.ts';
import type { ReadCompleteCollection, WorkAllowance } from './contract/index.ts';
import { unavailable, type Anchor } from './direct-collection-proof.ts';

export type CollectionInput = ReadCompleteCollection & { pool: Pool; access: Access; clock?: () => Date };

export async function withCollectionLedger<T>(
  input: CollectionInput,
  allowance: WorkAllowance,
  read: (ledger: CollectionSourceLedger) => Promise<T>,
): Promise<T> {
  const ledger = new CollectionSourceLedger(allowance, input.deadline);
  try {
    return await read(ledger);
  } catch (error) {
    if (error instanceof Error) Object.defineProperty(error, 'work', { value: ledger.receipt(), configurable: true });
    throw error;
  }
}

/** Structural reads and guest profiles need only a live Kernel clock. A numeric
 * sample cannot authorize a Collection or supply a signed Subject observation. */
export function visitCollectionClock<T>(
  input: CollectionInput,
  allowance: WorkAllowance,
  read: (ledger: CollectionSourceLedger, time: number) => Promise<T>,
) {
  return withCollectionLedger(input, allowance, (ledger) => {
    const { clock = systemClock, deadline } = input;
    const time = clock().getTime();
    if (!Number.isFinite(time) || Date.now() >= deadline) unavailable();
    return read(ledger, time);
  });
}

export function visitCollection<T>(
  input: CollectionInput,
  allowance: WorkAllowance,
  read: (ledger: CollectionSourceLedger, at: AuthoritativeTime) => Promise<T>,
) {
  return withCollectionLedger(input, allowance, (ledger) => withCollectionTime(input, ledger, read));
}

export async function withCollectionTime<T>(
  input: CollectionInput,
  ledger: CollectionSourceLedger,
  read: (ledger: CollectionSourceLedger, at: AuthoritativeTime) => Promise<T>,
) {
  const { pool, clock = systemClock, deadline } = input;
  const at = await ledger.bounded({ nativePoints: 1, nativeRows: 1, statements: 1, bytes: 512 }, () =>
    withCollectionReadConnection(pool, deadline, (client) => mintReadTime(client, clock)),
  );
  try {
    return await read(ledger, at);
  } finally {
    releaseOperationalTime(at);
  }
}

/** Both ends share the same repeatable-read snapshot and the ordinary batch Access formula.
 * A denied key remains evidence. A missing decision, identity or home is inconclusive. */
export async function observeAnchors(
  input: CollectionInput,
  ledger: CollectionSourceLedger,
  at: AuthoritativeTime,
  ids: string[],
) {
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
