import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import { classifyUnavailability } from '../access/unavailable.ts';
import {
  authoritativeTimeValue,
  isUnconfirmedCommandCommit,
  mintReadTime,
  preflightCommandReceipt,
  principalCommandIdentity,
  runCommand,
  type CommandOutcome,
} from '../command/command.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { CommunityPublicationCustodyResult } from './contract/index.ts';
import { deadlineClient, resourceAuthorization, subjectReadEligibility } from './domain-ports.ts';
import {
  openCrossHomePublicationIntent,
  readOwnCrossHomePublicationIntentReceipt,
  type PublicationIntent,
  type PublicationIntentInput,
} from './publication-intent.ts';
import { preparePublicationSubject } from './publication-preparation-subject.ts';
import type { PublicationContext, PublicationDependencies } from './publication.ts';

const PREPARING = Object.freeze({ kind: 'preparing' as const });
const UNCERTAIN = Object.freeze({ kind: 'uncertain' as const });
class PublicationCustodyUnavailable extends Error {}

type IntentReceipt = CommandOutcome<PublicationIntent>;
type DispatchValue = { intentId: string; subjectId: string; realmId: string };

async function observeRealmSource(deps: PublicationDependencies, context: PublicationContext, receipt: IntentReceipt) {
  const { intentId, realmId, realmRevisionId, subjectId, expectedHead } = receipt.value;
  const realmRoute = routeOf(realmId)!;
  return withBoundedReadOnlyTransaction(deps.pool, context.deadline, async (connection) => {
    const client = deadlineClient(connection, context.deadline);
    const at = authoritativeTimeValue(await mintReadTime(client, deps.clock));
    const result = await client.query<{ node: string; generation: string; expiry: string }>(
      `SELECT p.node, a.generation::text AS generation, i.expires_at::text AS expiry
       FROM community.publication_intent i
       JOIN core.partition p ON p.partition_no=$8 AND p.write_state='active'
         AND p.epoch=$9 AND p.epoch=i.source_epoch AND p.node=i.source_node AND p.position >= $10::bigint
       JOIN core.publication_authority_epoch a ON a.home_no=p.partition_no AND a.generation=i.source_generation
       JOIN editorial.write_basis b ON (b.partition_no,b.epoch,b.position,b.transaction_id)
         = (p.partition_no,p.epoch,$10::bigint,i.accepted_transaction_id)
       JOIN core.outbox e ON (e.partition_no,e.epoch,e.position,e.event_seq) = (b.partition_no,b.epoch,b.position,0)
         AND e.type='com.rezics.community.publication-intent.opened.v1' AND e.subject=i.realm_id::text
         AND e.payload_state='present' AND e.data=jsonb_build_object('intentId', i.intent_id)
       JOIN community.realm r ON (r.route,r.realm_id)=(i.route,i.realm_id)
         AND r.head_revision_id=i.realm_revision_id AND r.state='active' AND r.ownership_state='owned'
       JOIN community.space s ON (s.route,s.space_id)=(r.route,r.space_id) AND s.state='active'
       LEFT JOIN community.publication_head h ON (h.route,h.realm_id,h.subject_id)=(i.route,i.realm_id,i.subject_id)
       WHERE (i.route,i.intent_id)=($1,$2) AND i.realm_id=$3 AND i.realm_revision_id=$4 AND i.subject_id=$5
         AND i.expected_head IS NOT DISTINCT FROM $6::uuid AND h.publication_id IS NOT DISTINCT FROM $6::uuid
         AND i.accepted_transaction_id=$7 AND i.aborted_transaction_id IS NULL
         AND i.created_at <= $11::timestamptz AND $11::timestamptz < i.expires_at
         AND i.xmin=b.xmin AND b.xmin=e.xmin`,
      [
        realmRoute,
        intentId,
        realmId,
        realmRevisionId,
        subjectId,
        expectedHead,
        receipt.transactionId,
        receipt.partition,
        receipt.epoch,
        receipt.position.toString(),
        at,
      ],
    );
    return result.rows[0] ?? null;
  });
}

// Reserve and dispatch take the current Work partition before its topology generation.
// Realm evidence has already been observed on a separately released connection.
const lockedWorkHome = `WITH home AS MATERIALIZED (
  SELECT p.partition_no, p.node, p.epoch, p.position FROM core.partition p
  WHERE p.partition_no=$14 AND p.write_state='active' AND p.epoch=$15 AND p.position=$16::bigint
  FOR UPDATE OF p
), owner AS MATERIALIZED (
  SELECT h.node,h.epoch,h.position,a.generation FROM home h
  JOIN core.publication_authority_epoch a ON a.home_no=h.partition_no FOR SHARE OF a
)`;

/** Stage at the two current native homes. A recorded dispatch is a historical Work receipt. */
export async function stageCrossHomePublication(
  deps: PublicationDependencies,
  actor: Actor,
  input: PublicationIntentInput,
  context: PublicationContext,
): Promise<CommunityPublicationCustodyResult> {
  try {
    // Opening the same exact request reauthorizes the Realm and replays its original receipt.
    const intent = await openCrossHomePublicationIntent(deps, actor, input, context);
    if (!intent || actor.kind !== 'account') return PREPARING;
    const { intentId, realmId, realmRevisionId, subjectId, expectedHead } = intent.value;
    const route = routeOf(subjectId)!;
    const partition = partitionOf(route);
    const resource = { route, id: subjectId };
    const identity = principalCommandIdentity(actor);
    const dispatchOperandDigest = createHash('sha256')
      .update(canonicalize([identity, actor.authnEpoch, intent.value, intent.transactionId])!)
      .digest();
    const work = {
      ...identity,
      partition,
      deadline: context.deadline,
      clock: deps.clock,
      authorization: resourceAuthorization({
        access: deps.access,
        actor,
        action: 'subject:read',
        anchor: {
          resource: { ...resource, eligibility: subjectReadEligibility(resource) },
          async validate() {
            return true;
          },
        },
        context: { pool: deps.pool, deadline: context.deadline, partition },
      }),
    };
    const dispatch = {
      ...work,
      receipt: { kind: 'community.publication.dispatch-intent-subject', key: intentId, digest: dispatchOperandDigest },
    };
    const previous = await preflightCommandReceipt<DispatchValue>(deps.pool, dispatch);
    if (previous) return { kind: 'recorded', receipt: previous };

    const source = await observeRealmSource(deps, context, intent);
    if (!source) return PREPARING;
    const observeWork = () => preparePublicationSubject(deps, subjectId, { actor, deadline: context.deadline });
    const original = await observeWork();
    const originalCut = original?.components[0];
    if (!original || original.originalId !== subjectId || !originalCut || originalCut.partition !== partition)
      return PREPARING;

    const sourceFields = [
      route,
      subjectId,
      intentId,
      realmId,
      realmRevisionId,
      expectedHead,
      intent.partition,
      intent.epoch,
      source.node,
      source.generation,
      intent.position.toString(),
      intent.transactionId,
      source.expiry,
    ] as const;
    const reservation = await runCommand(
      deps.pool,
      {
        ...work,
        receipt: {
          kind: 'community.publication.reserve-intent-subject',
          key: intentId,
          digest: createHash('sha256').update(dispatchOperandDigest).update(canonicalize(sourceFields)!).digest(),
        },
      },
      async (tx, attempt) => {
        const result = await tx.query(
          `${lockedWorkHome}
           INSERT INTO community.publication_subject_reservation
             (route,subject_id,intent_id,realm_id,realm_revision_id,expected_head,
              source_partition,source_epoch,source_node,source_generation,source_position,source_transaction_id,
              expires_at,owner_epoch,owner_node,owner_generation,recorded_transaction_id,created_at)
           SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,o.epoch,o.node,o.generation,$17,$18
           FROM owner o WHERE $18::timestamptz < $13::timestamptz`,
          [
            ...sourceFields,
            partition,
            originalCut.epoch,
            originalCut.position.toString(),
            attempt.transactionId,
            authoritativeTimeValue(attempt.time),
          ],
        );
        if (result.rowCount !== 1) throw new PublicationCustodyUnavailable();
        return {
          value: { intentId, subjectId },
          events: [
            {
              type: 'com.rezics.community.publication-subject-reservation.recorded.v1',
              subject: subjectId,
              data: { subjectId },
            },
          ],
        };
      },
    );

    const authorized = await readOwnCrossHomePublicationIntentReceipt(deps, actor, input, context);
    if (
      !authorized ||
      authorized.value.intentId !== intentId ||
      authorized.transactionId !== intent.transactionId ||
      authorized.epoch !== intent.epoch ||
      authorized.position !== intent.position
    )
      return PREPARING;
    const latestSource = await observeRealmSource(deps, context, authorized);
    if (
      !latestSource ||
      latestSource.node !== source.node ||
      latestSource.generation !== source.generation ||
      latestSource.expiry !== source.expiry
    )
      return PREPARING;
    const current = await observeWork();
    const currentCut = current?.components[0];
    if (
      !current ||
      current.originalId !== subjectId ||
      current.currentId !== original.currentId ||
      !currentCut ||
      currentCut.partition !== reservation.partition ||
      currentCut.epoch !== reservation.epoch ||
      reservation.value.subjectId !== subjectId ||
      reservation.value.intentId !== intentId
    )
      return PREPARING;

    const receipt = await runCommand<DispatchValue>(deps.pool, dispatch, async (tx, attempt) => {
      const changed = await tx.query(
        `${lockedWorkHome}
         UPDATE community.publication_subject_reservation r
         SET dispatched_transaction_id=$17, dispatched_at=$18
         FROM owner o
         WHERE (r.route,r.subject_id,r.intent_id)=($1,$2,$3)
           AND (r.realm_id,r.realm_revision_id)=($4,$5) AND r.expected_head IS NOT DISTINCT FROM $6::uuid
           AND (r.source_partition,r.source_epoch,r.source_node,r.source_generation,r.source_position,r.source_transaction_id)
             = ($7,$8,$9,$10,$11,$12)
           AND r.expires_at=$13 AND (r.owner_epoch,r.owner_node,r.owner_generation)=(o.epoch,o.node,o.generation)
           AND r.recorded_transaction_id=$19 AND o.position >= $20::bigint
           AND r.dispatched_transaction_id IS NULL AND r.created_at <= $18::timestamptz AND $18::timestamptz < r.expires_at`,
        [
          ...sourceFields,
          partition,
          currentCut.epoch,
          currentCut.position.toString(),
          attempt.transactionId,
          authoritativeTimeValue(attempt.time),
          reservation.transactionId,
          reservation.position.toString(),
        ],
      );
      if (changed.rowCount !== 1) throw new PublicationCustodyUnavailable();
      await tx.query(
        `INSERT INTO community.publication_subject_candidate (route,subject_id,realm_id) VALUES ($1,$2,$3)
         ON CONFLICT (route,subject_id,realm_id) DO NOTHING`,
        [route, subjectId, realmId],
      );
      const value = { intentId, subjectId, realmId };
      return {
        value,
        events: [
          {
            type: 'com.rezics.community.publication-subject-reservation.dispatched.v1',
            subject: subjectId,
            data: value,
          },
        ],
      };
    });
    return { kind: 'recorded', receipt };
  } catch (error) {
    if (isUnconfirmedCommandCommit(error)) return UNCERTAIN;
    if (error instanceof PublicationCustodyUnavailable || classifyUnavailability(error)) return PREPARING;
    throw error;
  }
}
