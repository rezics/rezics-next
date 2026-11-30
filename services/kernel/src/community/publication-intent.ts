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
import type { Actor } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import {
  PublicationConflictError,
  PublicationInputError,
  publicationAuthorization,
  type PublicationContext,
  type PublicationDependencies,
  type PublicationInput,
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
             AND i.created_at <= $12::timestamptz AND i.aborted_transaction_id IS NULL`,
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
