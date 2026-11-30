import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import { GrantDeniedError } from '../access/resource-access-errors.ts';
import { classifyUnavailability } from '../access/unavailable.ts';
import {
  authoritativeTimeValue,
  isUnconfirmedCommandCommit,
  preflightCommandReceipt,
  principalCommandIdentity,
  runCommand,
  type CommandOutcome,
} from '../command/command.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import type { Actor } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { deadlineClient } from './domain-ports.ts';
import { writePublicationDecision } from './publication-decision.ts';
import {
  PublicationConflictError,
  PublicationInputError,
  publicationAuthorization,
  type PublicationContext,
  type PublicationDependencies,
  type PublicationInput,
  type PublicationResult,
} from './publication.ts';

export type PublicationIntentInput = PublicationInput & Readonly<{ expectedRealmRevision: string }>;
export type PublicationIntent = Readonly<{
  intentId: string;
  realmId: string;
  realmRevisionId: string;
  subjectId: string;
  expectedHead: string | null;
}>;

const PREPARING = Object.freeze({ kind: 'preparing' as const });
const UNCERTAIN = Object.freeze({ kind: 'uncertain' as const });
class PublicationAbortUnavailable extends Error {}

function intentOperands(
  deps: PublicationDependencies,
  actor: Actor,
  input: PublicationIntentInput,
  context: PublicationContext,
) {
  if (actor.kind !== 'account' || !Number.isFinite(context.deadline) || deps.deadlineNow() >= context.deadline)
    throw new GrantDeniedError();
  const route = routeOf(input.realmId);
  const subjectRoute = routeOf(input.subjectId);
  const expectedHead = input.expectedHead ?? null;
  if (
    route === null ||
    subjectRoute === null ||
    routeOf(input.expectedRealmRevision) !== route ||
    (expectedHead !== null && routeOf(expectedHead) !== route)
  )
    throw new PublicationInputError();
  if (partitionOf(route) === partitionOf(subjectRoute)) return null;
  const identity = principalCommandIdentity(actor);
  const expected = {
    realmId: input.realmId,
    realmRevisionId: input.expectedRealmRevision,
    subjectId: input.subjectId,
    expectedHead,
  };
  return {
    expected,
    route,
    command: {
      ...identity,
      partition: partitionOf(route),
      deadline: context.deadline,
      clock: deps.clock,
      receipt: {
        kind: 'community.publication.open-adoption-intent',
        key: context.idempotencyKey,
        digest: createHash('sha256')
          .update(canonicalize([identity, actor.authnEpoch, expected])!)
          .digest(),
      },
      authorization: publicationAuthorization(deps, actor, input, context, route),
    },
  };
}

/** Record the Realm's exact adoption intent before Work custody or publication exists. */
export async function openCrossHomePublicationIntent(
  deps: PublicationDependencies,
  actor: Actor,
  input: PublicationIntentInput,
  context: PublicationContext,
): Promise<CommandOutcome<PublicationIntent> | null> {
  const operands = intentOperands(deps, actor, input, context);
  if (!operands) return null;
  const { expected, route, command } = operands;
  return runCommand(deps.pool, command, async (tx, attempt) => {
    const intentId = newId(route);
    const at = authoritativeTimeValue(attempt.time);
    const inserted = await tx.query(
      `WITH home AS MATERIALIZED (
         SELECT p.partition_no, p.node, p.epoch FROM core.partition p
         WHERE p.partition_no = $9 AND p.write_state = 'active'
         FOR UPDATE OF p
       ), owner AS MATERIALIZED (
         SELECT h.node, h.epoch, a.generation FROM home h
         JOIN core.publication_authority_epoch a ON a.home_no = h.partition_no FOR SHARE OF a
       )
       INSERT INTO community.publication_intent
         (route, intent_id, realm_id, realm_revision_id, subject_id, expected_head,
          accepted_transaction_id, source_node, source_epoch, source_generation, created_at, expires_at)
       SELECT r.route, $2::uuid, r.realm_id, r.head_revision_id, $5::uuid, $6::uuid,
              $7::uuid, owner.node, owner.epoch, owner.generation, $8::timestamptz,
              $8::timestamptz + INTERVAL '10 minutes'
       FROM community.realm r CROSS JOIN owner
       LEFT JOIN community.publication_head h
         ON h.route = r.route AND h.realm_id = r.realm_id AND h.subject_id = $5::uuid
       WHERE r.route = $1 AND r.realm_id = $3::uuid AND r.head_revision_id = $4::uuid
         AND h.publication_id IS NOT DISTINCT FROM $6::uuid`,
      [
        route,
        intentId,
        expected.realmId,
        expected.realmRevisionId,
        expected.subjectId,
        expected.expectedHead,
        attempt.transactionId,
        at,
        command.partition,
      ],
    );
    if (inserted.rowCount !== 1) throw new PublicationConflictError();
    return {
      value: { intentId, ...expected },
      events: [
        { type: 'com.rezics.community.publication-intent.opened.v1', subject: expected.realmId, data: { intentId } },
      ],
    };
  });
}

async function matchingIntentReceipt(
  deps: PublicationDependencies,
  { expected, route, command }: NonNullable<ReturnType<typeof intentOperands>>,
) {
  const source = await preflightCommandReceipt<PublicationIntent>(deps.pool, command);
  if (
    !source ||
    source.partition !== command.partition ||
    routeOf(source.value.intentId) !== route ||
    source.value.realmId !== expected.realmId ||
    source.value.realmRevisionId !== expected.realmRevisionId ||
    source.value.subjectId !== expected.subjectId ||
    source.value.expectedHead !== expected.expectedHead
  )
    return null;
  return source;
}

/** Read the original Realm receipt after fresh authorization. The caller retains the original intent. */
export async function readOwnCrossHomePublicationIntentReceipt(
  deps: PublicationDependencies,
  actor: Actor,
  input: PublicationIntentInput,
  context: PublicationContext,
) {
  const operands = intentOperands(deps, actor, input, context);
  return operands ? matchingIntentReceipt(deps, operands) : null;
}

/** Commit the exact Realm terminal receipt. A historical replay cannot discharge Work custody. */
export async function abortCrossHomePublicationIntent(
  deps: PublicationDependencies,
  actor: Actor,
  input: PublicationIntentInput,
  context: PublicationContext,
) {
  const operands = intentOperands(deps, actor, input, context);
  if (!operands) return PREPARING;
  const { expected, route, command } = operands;
  try {
    const source = await matchingIntentReceipt(deps, operands);
    if (!source) return PREPARING;
    const { intentId } = source.value;
    const receipt = await runCommand(
      deps.pool,
      {
        ...command,
        receipt: { ...command.receipt, kind: 'community.publication.abort-adoption-intent' },
      },
      async (tx, attempt) => {
        const aborted = await tx.query(
          `WITH home AS MATERIALIZED (
             SELECT p.partition_no, p.node, p.epoch FROM core.partition p
             WHERE p.partition_no = $8 AND p.write_state = 'active'
               AND p.epoch = $9 AND p.position >= $10::bigint
             FOR UPDATE OF p
           ), owner AS MATERIALIZED (
             SELECT h.node, h.epoch, a.generation FROM home h
             JOIN core.publication_authority_epoch a ON a.home_no = h.partition_no FOR SHARE OF a
           )
           UPDATE community.publication_intent i
           SET aborted_transaction_id = $11::uuid, aborted_at = $12::timestamptz
           FROM owner
           WHERE i.route = $1 AND i.intent_id = $2::uuid AND i.realm_id = $3::uuid
             AND i.realm_revision_id = $4::uuid AND i.subject_id = $5::uuid
             AND i.expected_head IS NOT DISTINCT FROM $6::uuid AND i.accepted_transaction_id = $7::uuid
             AND i.source_node = owner.node AND i.source_epoch = owner.epoch
             AND i.source_generation = owner.generation
             AND i.created_at <= $12::timestamptz
             AND i.aborted_transaction_id IS NULL AND i.adopted_transaction_id IS NULL`,
          [
            route,
            intentId,
            expected.realmId,
            expected.realmRevisionId,
            expected.subjectId,
            expected.expectedHead,
            source.transactionId,
            command.partition,
            source.epoch,
            source.position.toString(),
            attempt.transactionId,
            authoritativeTimeValue(attempt.time),
          ],
        );
        if (aborted.rowCount !== 1) throw new PublicationAbortUnavailable();
        return {
          value: { intentId },
          events: [
            {
              type: 'com.rezics.community.publication-intent.aborted.v1',
              subject: expected.realmId,
              data: { intentId },
            },
          ],
        };
      },
    );
    return { kind: 'aborted' as const, receipt };
  } catch (error) {
    if (isUnconfirmedCommandCommit(error)) return UNCERTAIN;
    if (error instanceof PublicationAbortUnavailable || classifyUnavailability(error)) return PREPARING;
    throw error;
  }
}

type HeldDispatch = { source_node: string; source_generation: string; expiry: string; dispatch_transaction_id: string };
class PublicationFinalizeUnavailable extends Error {}

async function heldWorkDispatch(
  deps: PublicationDependencies,
  source: CommandOutcome<PublicationIntent>,
  deadline: number,
) {
  const { subjectId, intentId, realmId, realmRevisionId, expectedHead } = source.value;
  const route = routeOf(subjectId)!;
  return withBoundedReadOnlyTransaction(deps.pool, deadline, async (connection) => {
    const { rows } = await deadlineClient(connection, deadline).query<HeldDispatch>(
      `SELECT r.source_node,r.source_generation,r.expires_at::text AS expiry,b.transaction_id AS dispatch_transaction_id
       FROM community.publication_subject_reservation r
       JOIN community.publication_subject_handoff h USING (route,subject_id,intent_id)
       JOIN community.publication_subject_candidate c USING (route,subject_id,realm_id)
       JOIN core.partition p ON p.partition_no=$10 AND p.write_state='active'
         AND (p.node,p.epoch)=(r.owner_node,r.owner_epoch)
       JOIN core.publication_authority_epoch a ON a.home_no=p.partition_no AND a.generation=r.owner_generation
       JOIN editorial.write_basis b ON (b.partition_no,b.transaction_id,b.epoch)
         =(p.partition_no,r.dispatched_transaction_id,p.epoch) AND b.position<=p.position
       JOIN core.outbox e ON (e.partition_no,e.epoch,e.position,e.event_seq)=(b.partition_no,b.epoch,b.position,0)
         AND e.type='com.rezics.community.publication-subject-reservation.dispatched.v1'
         AND e.subject=r.subject_id::text AND e.payload_state='present'
         AND e.data=jsonb_build_object('intentId',r.intent_id,'subjectId',r.subject_id,'realmId',r.realm_id)
       WHERE (r.route,r.subject_id,r.intent_id,r.realm_id,r.realm_revision_id)=($1,$2,$3,$4,$5)
         AND r.expected_head IS NOT DISTINCT FROM $6::uuid AND h.terminal_transaction_id IS NULL
         AND (r.source_partition,r.source_epoch,r.source_position,r.source_transaction_id)=($7,$8,$9,$11)
         AND r.xmin=b.xmin AND b.xmin=e.xmin`,
      [
        route,
        subjectId,
        intentId,
        realmId,
        realmRevisionId,
        expectedHead,
        source.partition,
        source.epoch,
        source.position.toString(),
        partitionOf(route),
        source.transactionId,
      ],
    );
    return rows[0] ?? null;
  });
}

/** Finalize one held Work dispatch under the ordinary Realm terminal lock. */
export async function finalizeCrossHomePublicationIntent(
  deps: PublicationDependencies,
  actor: Actor,
  input: PublicationIntentInput,
  context: PublicationContext,
) {
  const operands = intentOperands(deps, actor, input, context);
  if (!operands || actor.kind !== 'account') return PREPARING;
  const { expected, route, command } = operands;
  const finalize = {
    ...command,
    receipt: { ...command.receipt, kind: 'community.publication.finalize-adoption-intent' },
  };
  try {
    const replay = await preflightCommandReceipt<PublicationResult>(deps.pool, finalize);
    if (replay) return { kind: 'committed' as const, receipt: replay };
    const source = await matchingIntentReceipt(deps, operands);
    if (!source) return PREPARING;
    const dispatch = await heldWorkDispatch(deps, source, context.deadline);
    if (!dispatch) {
      const replay = await preflightCommandReceipt<PublicationResult>(deps.pool, finalize);
      return replay ? { kind: 'committed' as const, receipt: replay } : PREPARING;
    }
    const publicationId = newId(route);
    const receipt = await runCommand<PublicationResult>(deps.pool, finalize, async (tx, attempt) => {
      // A held Work handoff cannot move or release before this Realm makes its terminal choice.
      // The Work checkout has already been released. The CAS below locks only the Realm home.
      const at = authoritativeTimeValue(attempt.time);
      const result = await tx.query(
        `WITH home AS MATERIALIZED (
           SELECT p.partition_no,p.epoch FROM core.partition p
           WHERE p.partition_no=$1 AND p.write_state='active' AND (p.epoch,p.node)=($2,$3)
             AND p.position >= $4::bigint FOR UPDATE OF p
         ), owner AS MATERIALIZED (
           SELECT h.partition_no,h.epoch FROM home h
           JOIN core.publication_authority_epoch a ON a.home_no=h.partition_no AND a.generation=$5 FOR SHARE OF a
         )
         UPDATE community.publication_intent i
         SET adopted_transaction_id=$13,adopted_publication_id=$14,adopted_dispatch_transaction_id=$15
         FROM owner o
         JOIN editorial.write_basis b ON (b.partition_no,b.epoch,b.position,b.transaction_id)=
           (o.partition_no,o.epoch,$4::bigint,$12)
         WHERE (i.route,i.intent_id,i.realm_id,i.realm_revision_id,i.subject_id)=($6,$7,$8,$9,$10)
           AND i.expected_head IS NOT DISTINCT FROM $11::uuid AND i.accepted_transaction_id=$12 AND i.xmin=b.xmin
           AND (i.source_epoch,i.source_node,i.source_generation) = ($2,$3,$5)
           AND i.expires_at=$16 AND i.created_at <= $17::timestamptz AND $17::timestamptz < i.expires_at
           AND i.aborted_transaction_id IS NULL AND i.adopted_transaction_id IS NULL
           AND EXISTS (SELECT 1 FROM community.realm r WHERE (r.route,r.realm_id,r.head_revision_id)=($6,$8,$9))`,
        [
          source.partition,
          source.epoch,
          dispatch.source_node,
          source.position.toString(),
          dispatch.source_generation,
          route,
          source.value.intentId,
          expected.realmId,
          expected.realmRevisionId,
          expected.subjectId,
          expected.expectedHead,
          source.transactionId,
          attempt.transactionId,
          publicationId,
          dispatch.dispatch_transaction_id,
          dispatch.expiry,
          at,
        ],
      );
      if (result.rowCount !== 1) throw new PublicationFinalizeUnavailable();
      const decision = await writePublicationDecision(tx, {
        realmRoute: route,
        publicationId,
        realmId: expected.realmId,
        subjectId: expected.subjectId,
        verdict: 'adopt',
        expected: expected.expectedHead,
        accountId: actor.accountId,
        at,
      });
      if ('conflict' in decision) throw new PublicationFinalizeUnavailable();
      return decision;
    });
    return { kind: 'committed' as const, receipt };
  } catch (error) {
    if (isUnconfirmedCommandCommit(error)) return UNCERTAIN;
    if (
      error instanceof PublicationFinalizeUnavailable ||
      error instanceof PublicationConflictError ||
      classifyUnavailability(error)
    )
      return PREPARING;
    throw error;
  }
}
