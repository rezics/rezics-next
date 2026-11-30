import type { Pool } from 'pg';
import { withBoundedCommandConnection } from '../database/pool.ts';
import { applyContributionXpCorrection, findFirstPostXpGrant } from '../progression/track.ts';
import type { AccessClient } from '../request/access.ts';
import { readFirstPostReceipt, retainFirstPostWithdrawal, type OpeningPublicationLocator } from './first-post.ts';

interface VerifiedFirstPostWithdrawal {
  accountId: string;
  publication: OpeningPublicationLocator;
  correctionEventId: string;
  reason: 'source_withdrawn';
}

type ReadWithdrawal = (locator: OpeningPublicationLocator) => Promise<VerifiedFirstPostWithdrawal | null>;
export type FirstPostCorrectionWriter = <T>(
  accountId: string,
  apply: (client: AccessClient) => Promise<T>,
) => Promise<T | null>;

/** Seal new grants before reconciling and compensating the existing XP, if any. */
export async function correctFirstPostProgression(
  pool: Pool,
  readWithdrawal: ReadWithdrawal,
  locator: OpeningPublicationLocator,
  write: FirstPostCorrectionWriter = (_accountId, apply) =>
    withBoundedCommandConnection(pool, Date.now() + 2_000, apply),
) {
  const correction = await readWithdrawal(locator);
  if (correction === null) return null;
  const { accountId, publication, correctionEventId, reason } = correction;
  if (correctionEventId !== locator.eventId) throw new Error('Incentive correction witness does not match');
  // Commit the seal after any in-flight issuer releases it. A fresh read then sees its grant.
  if (
    !(await write(accountId, (client) => retainFirstPostWithdrawal(client, accountId, publication, correctionEventId)))
  )
    return null;
  const original = await readFirstPostReceipt(pool, accountId);
  if (original === null) return null;
  const grant = await findFirstPostXpGrant(pool, {
    accountId,
    actionId: original.actions.xp.actionId,
    sourceEventId: original.sourceEventId,
  });
  if (grant === null) return null;
  return write(accountId, (client) =>
    applyContributionXpCorrection(client, {
      accountId,
      actionId: correctionEventId,
      grantEntryId: grant.entryId,
      reason,
    }),
  );
}
