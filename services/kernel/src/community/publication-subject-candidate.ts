import type { Pool } from 'pg';
import { Value } from 'typebox/value';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import type { Effect } from '../events/effects.ts';
import type { CloudEvent } from '../events/log.ts';
import { deadlineFor } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { COMMUNITY_PLATFORM_IDENTITY, COMMUNITY_WORKER_STEP_MS, isCommunityUuid } from './contract/index.ts';
import { deadlineClient } from './domain-ports.ts';
import { COMMUNITY_EVENTS } from './events.ts';
import { acknowledgeAdoptedPublication } from './publication-subject-abort-ack.ts';

export const PUBLICATION_SUBJECT_DECISION_TYPES = [
  'com.rezics.community.publication.adopted.v1',
  'com.rezics.community.publication.withdrawn.v1',
  'com.rezics.community.publication.rejected.v1',
] as const;

export async function insertPublicationSubjectCandidate(
  tx: CommandTransaction,
  route: number,
  subjectId: string,
  realmId: string,
): Promise<boolean> {
  const result = await tx.query(
    `INSERT INTO community.publication_subject_candidate (route,subject_id,realm_id) VALUES ($1,$2,$3)
     ON CONFLICT (route,subject_id,realm_id) DO NOTHING`,
    [route, subjectId, realmId],
  );
  return result.rowCount === 1;
}

/** Confirm the retained original Realm decision before applying its Work key. */
export async function readPublicationSubjectDecision(pool: Pool, event: CloudEvent, deadline: number) {
  const type = event.type as (typeof PUBLICATION_SUBJECT_DECISION_TYPES)[number];
  if (!PUBLICATION_SUBJECT_DECISION_TYPES.includes(type) || !Value.Check(COMMUNITY_EVENTS()[type], event.data))
    throw new TypeError('Invalid publication candidate event');
  const decision = event.data as {
    realmId: string;
    subjectId: string;
    publicationId: string;
    verdict: string;
  };
  const realmRoute = routeOf(decision.realmId);
  const subjectRoute = routeOf(decision.subjectId);
  const source = /^urn:rezics:log:(\d+)\.([1-9][0-9]*)$/.exec(event.source);
  const epoch = Number(source?.[2]);
  if (
    realmRoute === null ||
    subjectRoute === null ||
    routeOf(decision.publicationId) !== realmRoute ||
    event.subject !== decision.realmId ||
    !isCommunityUuid(event.id) ||
    !source ||
    Number(source[1]) !== partitionOf(realmRoute) ||
    !Number.isSafeInteger(epoch) ||
    epoch > 2147483647 ||
    !/^\d{19}$/.test(event.sequence) ||
    BigInt(event.sequence) < 1n ||
    BigInt(event.sequence) > 9223372036854775807n
  )
    throw new TypeError('Invalid publication candidate event coordinate');

  const realmHome = partitionOf(realmRoute);
  // Durable delivery can execute after the source home advances its epoch.
  // The retained outbox row supplies the event epoch under the active Realm snapshot.
  const nativeDecision = await withBoundedReadOnlyTransaction(pool, deadline, async (connection) => {
    const client = deadlineClient(connection, deadline);
    const result = await client.query<{ intent_id: string | null }>(
      `SELECT i.intent_id FROM core.partition p
       JOIN core.outbox e ON (e.partition_no,e.position,e.epoch)=(p.partition_no,$3::bigint,$2)
         AND e.id=$4 AND e.type=$5 AND e.subject=$6::uuid::text
         AND e.payload_state='present' AND e.data=$7::jsonb
       JOIN community.publication d ON (d.route,d.publication_id,d.realm_id,d.subject_id,d.verdict)=($8,$9,$6,$10,$11)
       LEFT JOIN community.publication_intent i ON (i.route,i.adopted_publication_id)=(d.route,d.publication_id)
         AND d.verdict='adopt'
       WHERE p.partition_no=$1 AND p.write_state='active' AND p.epoch >= $2 AND p.position >= $3::bigint`,
      [
        realmHome,
        epoch,
        event.sequence,
        event.id,
        type,
        decision.realmId,
        JSON.stringify(event.data),
        realmRoute,
        decision.publicationId,
        decision.subjectId,
        decision.verdict,
      ],
    );
    return result.rows[0];
  });
  if (!nativeDecision) throw new CommandUnavailableError('contention', realmHome);
  return { ...decision, intentId: nativeDecision.intent_id };
}

/** An outbox-backed Realm decision can seed the private inverse slot key. */
export function createPublicationSubjectCandidateEffect(pool: Pool): Effect {
  return {
    name: 'community_publication_subject_candidate',
    types: [...PUBLICATION_SUBJECT_DECISION_TYPES],
    async run(event) {
      const deadline = deadlineFor(COMMUNITY_WORKER_STEP_MS);
      const { intentId, ...decision } = await readPublicationSubjectDecision(pool, event, deadline);
      if (intentId) {
        // A finalized dispatch already committed the private candidate at the Work home.
        await acknowledgeAdoptedPublication(pool, deadline, event, { intentId, ...decision });
        return;
      }

      await projectPublicationSubjectCandidate(pool, decision.subjectId, decision.realmId, deadline);
    },
  };
}

/** Apply the private inverse key after the Realm owner has established the original slot. */
export async function projectPublicationSubjectCandidate(
  pool: Pool,
  subjectId: string,
  realmId: string,
  deadline: number,
): Promise<void> {
  const route = routeOf(subjectId);
  if (route === null || routeOf(realmId) === null) throw new TypeError('Invalid publication candidate key');
  await runCommand(pool, { partition: partitionOf(route), ...COMMUNITY_PLATFORM_IDENTITY, deadline }, async (tx) => {
    if (!(await insertPublicationSubjectCandidate(tx, route, subjectId, realmId))) return noEffect(null);
    return {
      value: null,
      events: [
        {
          type: 'com.rezics.community.publication-subject-candidate.projected.v1',
          subject: subjectId,
          data: { subjectId },
        },
      ],
    };
  });
}
