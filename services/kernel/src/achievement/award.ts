import type { Pool, PoolClient } from 'pg';
import type { AchievementEvidence, AchievementEvidenceResult, AchievementSource } from './contract.ts';
import { ACHIEVEMENT_SOURCES, requiredContributions } from './contract.ts';
import { achievementTransaction } from './transaction.ts';
import programReadLock from './program-read-lock.sql';
import accountEnsure from './account-ensure.sql';
import accountLock from './account-lock.sql';
import evidenceRead from './evidence-read.sql';
import evidenceInsert from './evidence-insert.sql';
import { readAchievementEvidencePrefix } from './evidence-window.ts';
import unearnedDefinitions from './award-unearned-definitions.sql';
import awardByTrigger from './award-by-trigger.sql';
import awardInsert from './award-insert.sql';
import { achievementEligibility } from './eligibility.ts';
import { admitAchievementAccountWrites, defaultAchievementNode } from './account-admission.ts';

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
  node = defaultAchievementNode,
): Promise<AchievementEvidenceResult> {
  const { accountId, source, sourceId, eventId } = evidence;
  const key = { account_id: accountId, source, source_id: sourceId };
  const previous = await findAchievementEvidenceResult(client, evidence);
  if (previous) return previous;
  if (!(await admitAchievementAccountWrites(client, [accountId], node)) || !(await eligible(client, evidence)))
    return { receipt: null, unlocks: [] };

  await programReadLock.run(client, {});
  await accountEnsure.run(client, { account_id: accountId });
  await accountLock.run(client, { account_id: accountId });
  const concurrent = await findAchievementEvidenceResult(client, evidence);
  if (concurrent) return concurrent;
  if (!(await eligible(client, evidence))) return { receipt: null, unlocks: [] };

  await evidenceInsert.run(client, {
    ...key,
    event_id: eventId,
    occurred_at: evidence.occurredAt,
    profile_safe: evidence.profileSafe,
    publication_epoch: evidence.contentPublication?.epoch ?? null,
    publication_position: evidence.contentPublication ? BigInt(evidence.contentPublication.position) : null,
  });
  const definitions = await unearnedDefinitions.run(client, {
    account_id: accountId,
    occurred_at: evidence.occurredAt,
  });
  const windows = new Map<string, typeof definitions>();
  for (const definition of definitions) {
    if (requiredContributions(definition, source) === 0) continue;
    const window = `${definition.startsOn ?? ''}/${definition.endsOn ?? ''}`;
    const group = windows.get(window);
    if (group) group.push(definition);
    else windows.set(window, [definition]);
  }
  for (const group of windows.values()) {
    const window = group[0]!;
    const prefixes = new Map<AchievementSource, Awaited<ReturnType<typeof readAchievementEvidencePrefix>>>();
    for (const qualifier of ACHIEVEMENT_SOURCES) {
      const items = Math.max(...group.map((definition) => requiredContributions(definition, qualifier)));
      if (items > 0) {
        prefixes.set(qualifier, await readAchievementEvidencePrefix(client, accountId, qualifier, items, window));
      }
    }
    for (const definition of group) {
      const proof = ACHIEVEMENT_SOURCES.map((qualifier) => ({
        source: qualifier,
        required: requiredContributions(definition, qualifier),
        evidence: prefixes.get(qualifier) ?? [],
      }));
      if (proof.some(({ required, evidence }) => evidence.length < required)) continue;
      const entries = proof.flatMap(({ source, required, evidence }) =>
        evidence.slice(0, required).map((item) => ({ ...item, source })),
      );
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
  return {
    receipt: { accountId, source, sourceId, eventId },
    unlocks: await awardByTrigger.run(client, key),
  };
}

export function recordAchievementEvidence(
  pool: Pool,
  evidence: AchievementEvidence,
  options: Readonly<{ node?: string; deadline?: number }> = {},
): Promise<AchievementEvidenceResult> {
  return achievementTransaction(
    pool,
    (client) => applyAchievementEvidence(client, evidence, achievementEligibility, options.node),
    options.deadline,
  );
}
