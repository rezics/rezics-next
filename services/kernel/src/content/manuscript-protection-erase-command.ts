import { registerTrash, consumeTrash } from '../command/trash.ts';
import { GrantDeniedError } from '../access/contract/index.ts';
import { principalCommandIdentity, runCommand, type CommandAuthorization } from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessCheck, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { accessCheck, commandAccessContext, resourceAuthorization, shareAdmittedAccount } from './access-port.ts';
import { RevisionPreconditionError } from './commands.ts';
import { lockErasureFence } from './erasure-fence.ts';
import type { RequestContext } from './model.ts';
import type { ModerationDependencies } from './moderation.ts';

export async function eraseManuscript(
  deps: ModerationDependencies,
  actor: Actor,
  input: { catalogueId: string; documentId: string; expectedRevisionId: string },
  context: RequestContext,
) {
  return changeManuscript(deps, actor, input, context);
}

export function restoreManuscript(
  deps: ModerationDependencies,
  actor: Actor,
  input: { catalogueId: string; documentId: string; deletionId: string },
  context: RequestContext,
) {
  return changeManuscript(deps, actor, input, context);
}

/** Both directions require the current author's rights and the same parent locks.
 * Withdrawal retains editorial grants, the public selection, discovery opt-in and all pins.
 */
async function changeManuscript(
  deps: ModerationDependencies,
  actor: Actor,
  input: { catalogueId: string; documentId: string } & ({ expectedRevisionId: string } | { deletionId: string }),
  context: RequestContext,
) {
  const { catalogueId, documentId } = input;
  const restoring = 'deletionId' in input;
  const operation = restoring ? 'content.manuscript.restore' : 'content.manuscript.trash';
  const route = routeOf(catalogueId);
  if (route === null || routeOf(documentId) !== route || (!restoring && routeOf(input.expectedRevisionId) !== route))
    throw new RangeError('Invalid manuscript erasure address');
  if (actor.kind !== 'account' || routeOf(actor.accountId) !== route) throw new GrantDeniedError();
  const resource = { route, id: catalogueId };
  const access = { pool: deps.pool, deadline: context.deadline };
  const admission = resourceAuthorization({
    access: deps.access,
    actor,
    action: 'manuscript:delete',
    anchor: {
      resource,
      async validate(client) {
        const owner = await client.query(
          `SELECT 1 FROM content.manuscript WHERE route=$1 AND catalogue_id=$2 AND document_id=$2
           AND author_account_id=$3 AND NOT author_erased`,
          [route, catalogueId, actor.accountId],
        );
        return !!owner.rowCount;
      },
    },
    context: { ...access, partition: partitionOf(route) },
  });
  let checks: AccessCheck[];
  const authorization: CommandAuthorization = {
    ...admission,
    async prepare(attempt) {
      const proof = await admission.prepare!(attempt);
      const live = commandAccessContext(access, attempt);
      checks = [
        await accessCheck(deps.access, actor, 'manuscript:delete', resource, live),
        await accessCheck(deps.access, actor, 'manuscript:read', resource, live),
        await accessCheck(deps.access, actor, 'manuscript:revise', resource, live),
      ];
      return proof;
    },
    async authorize(tx, attempt, proof) {
      if ((await admission.authorize(tx, attempt, proof)) !== 'execute') throw admission.denied();
      if (!(await shareAdmittedAccount(tx, actor, commandAccessContext(access, attempt)))) throw admission.denied();
      if ((await lockErasureFence(tx, actor.accountId)) !== null) throw admission.denied();
      for (const check of checks) if (!(await check(tx, attempt.time))) throw admission.denied();
      const { rows } = await tx.query<{ erased: boolean }>(
        `SELECT d.availability='erased' AS erased
         FROM content.manuscript d JOIN content.manuscript book USING (route,catalogue_id,author_account_id)
         WHERE d.route=$1 AND d.catalogue_id=$2 AND d.document_id=$3 AND d.author_account_id=$4
           AND book.document_id=$2 AND NOT book.author_erased AND NOT d.author_erased
           AND (book.availability='available' OR d.document_id=$2)
           AND 'taken_down' NOT IN (book.visibility,d.visibility)
           AND NOT EXISTS (
             SELECT 1 FROM content.manuscript_revision_restriction h WHERE h.route=$1 AND (h.mode='hard' OR $5)
               AND h.revision_id IN (d.head_revision_id,book.head_revision_id,d.published_revision_id,book.published_revision_id) AND h.lifted_at IS NULL
           )
         FOR UPDATE OF book,d`,
        [route, catalogueId, documentId, actor.accountId, restoring],
      );
      if (!rows[0]) throw new ProblemError('not_found');
      return rows[0].erased === restoring ? 'execute' : 'receipt-only';
    },
  };
  return runCommand(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      authorization,
      clock: deps.clock,
      deadline: context.deadline,
      partition: partitionOf(route),
      receipt: { kind: operation, key: context.idempotencyKey, digest: requestDigest(operation, actor, input) },
    },
    async (tx) => {
      if (restoring) {
        const restored = await tx.query<{ security_revision: string }>(
          `UPDATE content.manuscript SET availability='available', security_revision=security_revision+1,
             updated_at=transaction_timestamp()
           WHERE route=$1 AND catalogue_id=$2 AND document_id=$3 AND availability='erased' AND NOT author_erased
           RETURNING security_revision::text`,
          [route, catalogueId, documentId],
        );
        if (
          !restored.rows[0] ||
          !(await consumeTrash(tx, {
            route,
            ownerId: actor.accountId,
            kind: 'manuscript',
            id: documentId,
            deletionId: input.deletionId,
          }))
        )
          throw new ProblemError('not_found');
        return {
          value: { securityRevision: restored.rows[0].security_revision },
          events: [
            {
              type: 'com.rezics.content.manuscript.untrashed.v1',
              subject: documentId,
              data: { catalogueId, documentId },
            },
          ],
        };
      }
      const changed = await tx.query<{ security_revision: string }>(
        `UPDATE content.manuscript SET availability='erased', security_revision=security_revision+1,
         updated_at=transaction_timestamp()
       WHERE route=$1 AND catalogue_id=$2 AND document_id=$3 AND head_revision_id=$4 AND availability='available'
       RETURNING security_revision::text`,
        [route, catalogueId, documentId, input.expectedRevisionId],
      );
      if (!changed.rows[0]) throw new RevisionPreconditionError();
      await registerTrash(tx, {
        route,
        ownerId: actor.accountId,
        kind: 'manuscript',
        id: documentId,
        parentId: catalogueId,
      });
      return {
        value: { securityRevision: changed.rows[0].security_revision },
        events: [
          {
            type: 'com.rezics.content.manuscript.trashed.v1',
            subject: documentId,
            data: { catalogueId, documentId },
          },
        ],
      };
    },
  );
}
