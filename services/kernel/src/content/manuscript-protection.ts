import {
  authoritativeTimeValue,
  principalCommandIdentity,
  runCommand,
  type CommandAuthorization,
  type CommandTransaction,
} from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { GrantDeniedError } from '../access/contract/index.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { globalContextAnchor } from '../semantic/context.ts';
import { readAccountCommandState, resourceAuthorization } from './access-port.ts';
import { moderationReadSnapshot } from './moderation-read-connection.ts';
import { RevisionPreconditionError } from './commands.ts';
import type { RequestContext } from './model.ts';
import type { ModerationDependencies } from './moderation.ts';

type Target = {
  catalogue_id: string;
  available: boolean;
  visibility: 'draft' | 'published' | 'taken_down';
  head_revision_id: string;
};
type Restriction = Readonly<
  { documentId: string; reason: string } & (
    | { expectedRevisionId?: string }
    | { revisionId: string; mode: 'public' | 'hard' }
  )
>;

export const manuscriptDecisionType = 'com.rezics.content.manuscript.restricted.v1';

/** The Global grant check uses the account observed at authentication.
 * Revisit the reviewer's own home after case hydration, outside the source checkout. */
export async function manuscriptReviewerCurrent(
  deps: Pick<ModerationDependencies, 'pool'>,
  { actor, deadline }: { actor: Actor; deadline: number },
) {
  if (actor.kind !== 'account') return false;
  const route = routeOf(actor.accountId);
  if (route === null) return false;
  const { value } = await moderationReadSnapshot(deps.pool, route, deadline, async (client) => {
    const account = await readAccountCommandState(client, route, actor.accountId);
    return (
      account?.kind === 'actor' &&
      account.state === 'active' &&
      !account.fenced &&
      BigInt(actor.authnEpoch) >= account.minimumAuthnEpoch
    );
  });
  return value;
}

async function lockTarget(tx: CommandTransaction, route: number, id: string) {
  const { rows } = await tx.query<Target>(
    `SELECT d.catalogue_id, d.visibility, d.head_revision_id,
       d.availability='available' AND book.availability='available' AS available
     FROM content.manuscript d JOIN content.manuscript book USING (route,catalogue_id,author_account_id)
     WHERE d.route=$1 AND d.document_id=$2 AND book.document_id=book.catalogue_id
       AND NOT d.author_erased AND NOT book.author_erased
       AND NOT EXISTS (SELECT 1 FROM content.erasure_fence f
         WHERE f.route=d.route AND f.account_id=d.author_account_id AND f.closed_at IS NOT NULL)
     FOR UPDATE OF d FOR SHARE OF book`,
    [route, id],
  );
  if (!rows[0]) throw new ProblemError('not_found');
  return rows[0];
}

async function changeSecurity(tx: CommandTransaction, route: number, id: string, visibility: Target['visibility']) {
  const { rows } = await tx.query<{ revision: string }>(
    `UPDATE content.manuscript SET visibility=$3,security_revision=security_revision+1,updated_at=transaction_timestamp()
     WHERE route=$1 AND document_id=$2 RETURNING security_revision::text AS revision`,
    [route, id, visibility],
  );
  return rows[0]!.revision;
}

export async function restrictManuscript(
  deps: ModerationDependencies,
  actor: Actor,
  input: Restriction,
  context: RequestContext,
) {
  const { documentId, reason } = input;
  const route = routeOf(documentId);
  const exact = 'revisionId' in input ? { revisionId: input.revisionId, mode: input.mode } : null;
  const expected = 'expectedRevisionId' in input ? input.expectedRevisionId : undefined;
  if (actor.kind !== 'account') throw new GrantDeniedError();
  if (
    route === null ||
    !reason?.trim() ||
    Array.from(reason).length > 1024 ||
    (exact &&
      (routeOf(exact.revisionId) !== route || !['hard', 'public'].includes(exact.mode) || expected !== undefined)) ||
    (expected !== undefined && routeOf(expected) !== route)
  )
    throw new RangeError('Invalid manuscript restriction');
  const operation = exact ? 'content.manuscript.restrict-revision' : 'content.manuscript.takedown';
  const admission = resourceAuthorization({
    access: deps.access,
    actor,
    action: 'moderation:takedown',
    anchor: globalContextAnchor,
    context: { pool: deps.pool, deadline: context.deadline, partition: partitionOf(route) },
  });
  let target: Target;
  const authorization: CommandAuthorization = {
    ...admission,
    async authorize(tx, attempt, proof) {
      const mode = await admission.authorize(tx, attempt, proof);
      target = await lockTarget(tx, route, documentId);
      if (!target.available) throw new ProblemError('not_found');
      return mode;
    },
  };
  return runCommand(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      authorization,
      clock: deps.clock,
      partition: partitionOf(route),
      deadline: context.deadline,
      receipt: { kind: operation, key: context.idempotencyKey, digest: requestDigest(operation, actor, input) },
    },
    async (tx, command) => {
      if (expected !== undefined && target.head_revision_id !== expected) throw new RevisionPreconditionError();
      if (!exact && target.visibility === 'taken_down') throw new ProblemError('conflict');
      if (exact) {
        const revision = await tx.query<{ held: boolean }>(
          `SELECT EXISTS (SELECT FROM content.manuscript_revision_restriction h
           WHERE h.route=r.route AND h.revision_id=r.revision_id AND h.lifted_at IS NULL) AS held
         FROM content.manuscript_revision r
         WHERE route=$1 AND catalogue_id=$2 AND document_id=$3 AND revision_id=$4 AND availability='available'`,
          [route, target.catalogue_id, documentId, exact.revisionId],
        );
        if (!revision.rowCount) throw new ProblemError('not_found');
        if (revision.rows[0]!.held) throw new ProblemError('conflict');
      }
      const securityRevision = await changeSecurity(tx, route, documentId, exact ? target.visibility : 'taken_down');
      const decisionId = newId(route);
      const at = authoritativeTimeValue(command.time);
      await tx.query(
        `INSERT INTO content.moderation_decision
       (route,decision_id,target_kind,target_id,action,statement,decider_account_id,security_revision,
        decided_at,recorded_transaction_id,manuscript_revision_id,prior_visibility)
       VALUES ($1,$2,'manuscript',$3,'takedown',$4,$5,$6,$7,$8,$9,$10)`,
        [
          route,
          decisionId,
          documentId,
          reason,
          actor.accountId,
          securityRevision,
          at,
          command.transactionId,
          exact?.revisionId ?? null,
          exact ? null : target.visibility,
        ],
      );
      if (exact)
        await tx.query(
          `INSERT INTO content.manuscript_revision_restriction
       (route,decision_id,catalogue_id,document_id,revision_id,mode,security_revision,restricted_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [route, decisionId, target.catalogue_id, documentId, exact.revisionId, exact.mode, securityRevision, at],
        );
      const value = { targetId: documentId, securityRevision };
      return {
        value,
        events: [{ type: manuscriptDecisionType, subject: documentId, data: { targetKind: 'manuscript', ...value } }],
      };
    },
  );
}

/** Only called inside the independently authorized appeal resolution. Never
 * publish a prior draft or let reversal of one hold remove another. */
export async function restoreManuscript(
  tx: CommandTransaction,
  id: string,
  decisionId: string,
  revisionId: string | null,
  at: string,
) {
  const route = routeOf(id)!;
  const target = await lockTarget(tx, route, id);
  // The decision can be reversed after author-requested erasure. Neither
  // a terminal document nor a child of a terminal Book can be restored.
  if (!target.available) return null;
  let visibility = target.visibility;
  if (revisionId !== null) {
    const lifted = await tx.query(
      `UPDATE content.manuscript_revision_restriction SET lifted_at=$5
       WHERE route=$1 AND decision_id=$2 AND document_id=$3 AND revision_id=$4 AND lifted_at IS NULL`,
      [route, decisionId, id, revisionId, at],
    );
    if (!lifted.rowCount) throw new ProblemError('conflict');
  } else {
    const { rows } = await tx.query<{ decision_id: string; prior_visibility: 'draft' | 'published' }>(
      `SELECT decision_id,prior_visibility FROM content.moderation_decision
       WHERE route=$1 AND target_kind='manuscript' AND target_id=$2 AND prior_visibility IS NOT NULL
       ORDER BY security_revision DESC LIMIT 1`,
      [route, id],
    );
    if (visibility !== 'taken_down' || rows[0]?.decision_id !== decisionId) throw new ProblemError('conflict');
    visibility = rows[0].prior_visibility;
  }
  const securityRevision = await changeSecurity(tx, route, id, visibility);
  return {
    type: 'com.rezics.content.manuscript.restored.v1',
    subject: id,
    data: { targetKind: 'manuscript', targetId: id, securityRevision },
  } as const;
}
