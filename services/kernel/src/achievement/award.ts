import type { Pool, PoolClient } from 'pg';
import type { AchievementEvidence, AchievementEvidenceResult } from './contract.ts';
import { ACHIEVEMENT_SOURCES, requiredContributions } from './contract.ts';
import { achievementTransaction } from './transaction.ts';
import programReadLock from './program-read-lock.sql';
import accountEnsure from './account-ensure.sql';
import accountLock from './account-lock.sql';
import evidenceRead from './evidence-read.sql';
import evidenceInsert from './evidence-insert.sql';
import evidencePrefix from './evidence-prefix.sql';
import unearnedDefinitions from './award-unearned-definitions.sql';
import awardByTrigger from './award-by-trigger.sql';
import awardInsert from './award-insert.sql';
import { achievementEligibility } from './eligibility.ts';

export type AchievementEligibility = (client: PoolClient, evidence: AchievementEvidence) => Promise<boolean>;
type EvidenceIdentity = Pick<AchievementEvidence, 'accountId' | 'source' | 'sourceId'>;

/** An already committed result can be reconciled without admitting new evidence. */
export async function findAchievementEvidenceResult(
  connection: Pool | PoolClient,
  { accountId, source, sourceId }: EvidenceIdentity,
): Promise<AchievementEvidenceResult | null> {
  const key = { account_id: accountId, source, source_id: sourceId };
  const existing = await evidenceRead.run(connection, key);
  if (!existing) return null;
  return {
    receipt: { accountId, source, sourceId, eventId: existing.eventId },
    unlocks: await awardByTrigger.run(connection, key),
  };
}

/** The caller owns the transaction. Reconciliation occurs before current admission. */
export async function applyAchievementEvidence(
  client: PoolClient,
  evidence: AchievementEvidence,
  eligible: AchievementEligibility = achievementEligibility,
): Promise<AchievementEvidenceResult> {
  const { accountId, source, sourceId, eventId } = evidence;
  const key = { account_id: accountId, source, source_id: sourceId };
  const result = async (recordedEventId: string): Promise<AchievementEvidenceResult> => ({
    receipt: { accountId, source, sourceId, eventId: recordedEventId },
    unlocks: await awardByTrigger.run(client, key),
  });
  const previous = await findAchievementEvidenceResult(client, evidence);
  if (previous) return previous;
  if (!(await eligible(client, evidence))) return { receipt: null, unlocks: [] };

  await programReadLock.run(client, {});
  await accountEnsure.run(client, { account_id: accountId });
  await accountLock.run(client, { account_id: accountId });
  const concurrent = await findAchievementEvidenceResult(client, evidence);
  if (concurrent) return concurrent;

  await evidenceInsert.run(client, {
    ...key,
    event_id: eventId,
    occurred_at: evidence.occurredAt,
    profile_safe: evidence.profileSafe,
  });
  const definitions = (await unearnedDefinitions.run(client, { account_id: accountId })).filter(
    (definition) => requiredContributions(definition, source) > 0,
  );
  if (definitions.length > 0) {
    const prefixes = await Promise.all(
      ACHIEVEMENT_SOURCES.map((qualifier) => {
        const items = Math.max(...definitions.map((definition) => requiredContributions(definition, qualifier)));
        return items === 0 ? [] : evidencePrefix.run(client, { account_id: accountId, source: qualifier, items });
      }),
    );
    for (const definition of definitions) {
      const proof = ACHIEVEMENT_SOURCES.map((qualifier, index) =>
        prefixes[index]
          .slice(0, requiredContributions(definition, qualifier))
          .map((item) => ({ ...item, source: qualifier })),
      );
      if (
        ACHIEVEMENT_SOURCES.some(
          (qualifier, index) => proof[index].length < requiredContributions(definition, qualifier),
        )
      )
        continue;
      const entries = proof.flat();
      await awardInsert.run(client, {
        ...key,
        key: definition.key,
        version: definition.version,
        profile_safe: entries.every((entry) => entry.profileSafe),
        proof_sources: entries.map((entry) => entry.source),
        proof_ids: entries.map((entry) => entry.sourceId),
      });
    }
  }
  return result(eventId);
}

export function recordAchievementEvidence(
  pool: Pool,
  evidence: AchievementEvidence,
): Promise<AchievementEvidenceResult> {
  return achievementTransaction(pool, (client) => applyAchievementEvidence(client, evidence));
}
