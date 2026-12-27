import { retireDiscovery } from './manuscript-discovery-events.ts';
import { GrantDeniedError } from '../access/contract/index.ts';
import { principalCommandIdentity, runCommand, type CommandAuthorization } from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessCheck, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  accessCheck,
  commandAccessContext,
  purgeManuscriptEditor,
  resourceAuthorization,
  shareAdmittedAccount,
} from './access-port.ts';
import { RevisionPreconditionError } from './commands.ts';
import { lockErasureFence } from './erasure-fence.ts';
import type { RequestContext } from './model.ts';
import type { ModerationDependencies } from './moderation.ts';

const operation = 'content.manuscript.erase';

/** The author grant survives a tombstone solely to acknowledge the identical
 * committed erase. No replay can reveal a draft, restore bytes or erase twice. */
export async function eraseManuscript(
  deps: ModerationDependencies,
  actor: Actor,
  input: { catalogueId: string; documentId: string; expectedRevisionId: string },
  context: RequestContext,
) {
  const { catalogueId, documentId, expectedRevisionId } = input;
  const route = routeOf(catalogueId);
  if (route === null || routeOf(documentId) !== route || routeOf(expectedRevisionId) !== route)
    throw new RangeError('Invalid manuscript erasure address');
  if (actor.kind !== 'account' || routeOf(actor.accountId) !== route) throw new GrantDeniedError();
  const resource = { route, id: catalogueId };
  const access = { pool: deps.pool, deadline: context.deadline };
  const admission = resourceAuthorization({
    access: deps.access,
    actor,
    action: 'manuscript:erase',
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
        await accessCheck(deps.access, actor, 'manuscript:erase', resource, live),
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
             SELECT 1 FROM content.manuscript_revision_restriction h WHERE h.route=$1 AND h.mode='hard'
               AND h.revision_id IN (d.head_revision_id,book.head_revision_id) AND h.lifted_at IS NULL
           )
         FOR UPDATE OF book,d`,
        [route, catalogueId, documentId, actor.accountId],
      );
      if (!rows[0]) throw new ProblemError('not_found');
      return rows[0].erased ? 'receipt-only' : 'execute';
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
      const changed = await tx.query<{ security_revision: string }>(
        `UPDATE content.manuscript SET availability='erased', security_revision=security_revision+1,
         updated_at=transaction_timestamp()
       WHERE route=$1 AND catalogue_id=$2 AND document_id=$3 AND head_revision_id=$4 AND availability='available'
       RETURNING security_revision::text`,
        [route, catalogueId, documentId, expectedRevisionId],
      );
      if (!changed.rows[0]) throw new RevisionPreconditionError();
      if (documentId === catalogueId) await purgeManuscriptEditor(tx, resource);
      return {
        value: { securityRevision: changed.rows[0].security_revision },
        events: [
          ...(catalogueId === documentId ? await retireDiscovery(tx, catalogueId) : []),
          {
            type: 'com.rezics.content.manuscript.erasure-requested.v1',
            subject: documentId,
            data: { catalogueId, documentId },
          },
        ],
      };
    },
  );
}
