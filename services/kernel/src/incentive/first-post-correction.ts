import type { Pool } from 'pg';
import { correctContributionXp, findFirstPostXpGrant, type CorrectionReason } from '../progression/track.ts';
import type { FirstPostReceipt, OpeningPublicationLocator } from './first-post.ts';

interface VerifiedFirstPostCorrection {
  accountId: string;
  publication: OpeningPublicationLocator;
  correctionEventId: string;
  reason: CorrectionReason;
}

interface CorrectionPorts {
  /** The producer attests a committed correction, including its exact opening and recipient. */
  readCorrection(locator: OpeningPublicationLocator): Promise<VerifiedFirstPostCorrection | null>;
  readFirstPost(accountId: string): Promise<FirstPostReceipt | null>;
}

/** Reconcile the existing grant before compensating it. A source correction never creates an XP grant. */
export async function correctFirstPostProgression(
  pool: Pool,
  ports: CorrectionPorts,
  locator: OpeningPublicationLocator,
) {
  const correction = await ports.readCorrection(locator);
  if (correction === null) return null;
  if (correction.correctionEventId !== locator.eventId) throw new Error('Incentive correction witness does not match');
  const original = await ports.readFirstPost(correction.accountId);
  if (
    original === null ||
    original.original.eventId !== correction.publication.eventId ||
    original.original.partition !== correction.publication.partition ||
    original.original.epoch !== correction.publication.epoch ||
    original.original.position !== correction.publication.position
  ) {
    return null;
  }
  const grant = await findFirstPostXpGrant(pool, {
    accountId: original.accountId,
    actionId: original.actions.xp.actionId,
    sourceEventId: original.sourceEventId,
  });
  if (grant === null) return null;
  return correctContributionXp(pool, {
    accountId: original.accountId,
    actionId: correction.correctionEventId,
    grantEntryId: grant.entryId,
    reason: correction.reason,
  });
}
