import type { Pool } from 'pg';
import { correctContributionXp, findFirstPostXpGrant } from '../progression/track.ts';
import { readFirstPostReceipt, retainFirstPostWithdrawal, type OpeningPublicationLocator } from './first-post.ts';

interface VerifiedFirstPostWithdrawal {
  accountId: string;
  publication: OpeningPublicationLocator;
  correctionEventId: string;
  reason: 'source_withdrawn';
}

type ReadWithdrawal = (locator: OpeningPublicationLocator) => Promise<VerifiedFirstPostWithdrawal | null>;

/** Seal new grants before reconciling and compensating the existing XP, if any. */
export async function correctFirstPostProgression(
  pool: Pool,
  readWithdrawal: ReadWithdrawal,
  locator: OpeningPublicationLocator,
) {
  const correction = await readWithdrawal(locator);
  if (correction === null) return null;
  const { accountId, publication, correctionEventId, reason } = correction;
  if (correctionEventId !== locator.eventId) throw new Error('Incentive correction witness does not match');
  if (!(await retainFirstPostWithdrawal(pool, accountId, publication, correctionEventId))) return null;
  const original = await readFirstPostReceipt(pool, accountId);
  if (original === null) return null;
  const grant = await findFirstPostXpGrant(pool, {
    accountId,
    actionId: original.actions.xp.actionId,
    sourceEventId: original.sourceEventId,
  });
  if (grant === null) return null;
  return correctContributionXp(pool, { accountId, actionId: correctionEventId, grantEntryId: grant.entryId, reason });
}
