import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type { KernelClock } from '../clock.ts';
import { authoritativeTimeValue, withNativeReadTime } from '../command/command.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import type { Access, AccountActor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { verifiedKernelExpiry } from './approved-identity.ts';
import viewerRead from './collection-reader-cut.sql';
import type { AccessWorkDimensions } from './contract/bounds.ts';
import { accessRoot } from './derived-access.ts';
import { accessEvidenceDeadline } from './evidence-deadline.ts';
import { privateSubjectReader } from './private-subject-reader.ts';
import { readResourceDenialFrontier } from './resource-denial-frontier.ts';
import { AccessUnavailableError, requireAccessDeadline } from './unavailable.ts';

const action = 'subject:read';

// Five viewer points, then denial source, recipient bucket and the next start and end.
// Include transaction control and a possible rollback after a failed commit.
const cutWork: AccessWorkDimensions = Object.freeze({
  candidateKeys: 0,
  identityMetadataRows: 0,
  nativePoints: 9,
  nativeRows: 32,
  emptySeeks: 5,
  witnessKeys: 2,
  statements: 5,
  bytes: 8192,
});

/** Change evidence for the ordinary private Subject reader. Every pair still needs current disclosure. */
export async function readCollectionReaderCut(
  access: Access,
  actor: AccountActor,
  context: { pool: Pool; deadline: number; charge(work: AccessWorkDimensions): void },
  clock: KernelClock,
): Promise<{ basis: string; validUntil: number } | null> {
  const { pool, deadline } = context;
  const root = accessRoot(access);
  const reader = privateSubjectReader(root, actor, pool);
  const route = routeOf(actor.accountId);
  if (!reader || route === null || !Number.isFinite(deadline)) return null;
  const until = accessEvidenceDeadline(Math.min(deadline, reader.deadline));
  const initialExpiry = verifiedKernelExpiry(root, actor, context);
  context.charge(cutWork);
  const observed = await withBoundedReadOnlyTransaction(
    pool,
    until,
    (client) =>
      withNativeReadTime(
        client,
        viewerRead,
        {
          partition_no: partitionOf(route),
          route,
          account_id: actor.accountId,
          floor: BigInt(reader.floor),
          account_version: reader.accountVersion,
        },
        { clock, name: 'access_collection_reader_cut_v1' },
        async ({ viewer }, at) => {
          const time = Date.parse(authoritativeTimeValue(at));
          if (!viewer || !Number.isFinite(time) || time >= initialExpiry) return null;
          const denial = await readResourceDenialFrontier(client, {
            subjects: [{ kind: 'account', id: actor.accountId }],
            action,
            at,
          });
          return denial && { viewer, denial, time };
        },
      ),
    { deadlineError: () => new AccessUnavailableError('deadline') },
  );
  if (!observed) return null;
  requireAccessDeadline(until);
  const { viewer, denial, time } = observed;
  const validUntil = Math.min(initialExpiry, verifiedKernelExpiry(root, actor, context), denial.validUntil ?? Infinity);
  const now = clock().getTime();
  if (!Number.isFinite(validUntil) || !Number.isFinite(now) || validUntil <= Math.max(time, now)) return null;

  // A scheduled denial can start or lift without a write. Bind its next transition independently
  // of the current credential's remaining life, which can change on every authorized request.
  const basis = createHash('sha256')
    .update(
      JSON.stringify([
        'collection-reader-v1',
        action,
        actor.accountId,
        actor.clientId,
        actor.requestedBy,
        actor.authnEpoch,
        [...new Set(actor.scopes)].sort(),
        reader.accountVersion,
        reader.floor,
        viewer,
        denial.epoch,
        denial.validUntil,
      ]),
    )
    .digest('base64url');
  return { basis, validUntil };
}
