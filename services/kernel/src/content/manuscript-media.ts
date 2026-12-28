import { documentPhotoAlts, type DocumentSnapshot } from '@rezics/document';
import { GrantDeniedError } from '../access/contract/index.ts';
import {
  authoritativeTimeValue,
  currentCommand,
  type CommandAttempt,
  type CommandTransaction,
} from '../command/command.ts';
import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { InvalidMediaClaimError, MediaUnavailableError } from './media-errors.ts';
import type { MediaDependencies } from './media.ts';
import { commandAccessContext, shareAdmittedAccount } from './access-port.ts';
import { prepareManuscriptOwner } from './manuscript-authority.ts';
import { ContentNotFoundError } from './read-errors.ts';
import { lockErasureFence } from './erasure-fence.ts';

const maxImages = 32;

/** The canonical document is the only attachment list. Include concealed images. */
export function collectManuscriptMediaIds(snapshot: DocumentSnapshot): readonly string[] {
  const ids = [...documentPhotoAlts(snapshot.doc, true).keys()];
  if (ids.length > maxImages || ids.some((id) => routeOf(id) === null)) throw new InvalidMediaClaimError();
  return ids;
}

/** Run after the new head exists. The first claim belongs to one document for its lifetime. */
export async function claimManuscriptMedia(
  tx: CommandTransaction,
  input: Readonly<{
    author: Actor;
    catalogueId: string;
    documentId: string;
    revisionId: string;
    mediaIds: readonly string[];
  }>,
): Promise<void> {
  const { author, catalogueId, documentId, revisionId, mediaIds } = input;
  const command = currentCommand(tx);
  const route = routeOf(catalogueId);
  if (
    route === null ||
    author.kind !== 'account' ||
    routeOf(author.accountId) !== route ||
    command.partition !== partitionOf(route) ||
    command.basis?.actorAccountId !== author.accountId ||
    command.basis.clientId !== author.clientId ||
    command.basis.requestedBy !== author.requestedBy ||
    command.authorization?.mode !== 'execute' ||
    command.authorization.resource.route !== route
  )
    throw new GrantDeniedError();
  if (command.authorization.action === 'manuscript:create') {
    // A newly minted book has no reservation destination until it exists.
    if (documentId !== catalogueId || command.authorization.resource.id !== author.accountId)
      throw new GrantDeniedError();
    if (mediaIds.length) throw new MediaUnavailableError();
    return;
  }
  if (command.authorization.action !== 'manuscript:revise' || command.authorization.resource.id !== catalogueId)
    throw new GrantDeniedError();
  if (mediaIds.length > maxImages || new Set(mediaIds).size !== mediaIds.length) throw new InvalidMediaClaimError();
  if (routeOf(documentId) !== route || routeOf(revisionId) !== route || mediaIds.some((id) => routeOf(id) !== route))
    throw new MediaUnavailableError();
  if (!mediaIds.length) return;

  const result = await tx.query<{ eligible: number; claimed: number }>(
    `WITH source AS MATERIALIZED (
       SELECT d.route, d.catalogue_id, d.document_id
       FROM content.manuscript d
       JOIN content.manuscript_revision r USING (route, catalogue_id, document_id)
       WHERE d.route = $1 AND d.catalogue_id = $2 AND d.document_id = $3
         AND d.author_account_id = $4 AND NOT d.author_erased
         AND d.head_revision_id = $5 AND r.revision_id = $5
         AND d.availability = 'available' AND d.visibility <> 'taken_down'
         AND r.availability = 'available' AND r.media_ids = $6::uuid[]
         AND r.recorded_transaction_id = $7
     ), eligible AS MATERIALIZED (
       SELECT m.route, m.media_id, m.claimed_at
       FROM source d JOIN content.media m ON m.route = d.route AND m.container_id = d.catalogue_id
       WHERE m.route = $1 AND m.media_id = ANY($6::uuid[]) AND m.uploader_id = $4
         AND m.purpose = 'manuscript-image' AND m.state = 'available'
         AND NOT m.erased AND NOT m.collection_pending AND NOT m.taken_down
         AND (m.claimed_document_id IS NULL OR m.claimed_document_id = d.document_id)
       ORDER BY m.media_id FOR UPDATE OF m
     ), changed AS (
       UPDATE content.media m SET claimed_at = $8, claimed_document_id = $3
       FROM eligible e
       WHERE m.route = e.route AND m.media_id = e.media_id AND e.claimed_at IS NULL
         AND (SELECT count(*) FROM eligible) = cardinality($6::uuid[])
       RETURNING m.media_id
     )
     SELECT count(*)::integer AS eligible,
       (count(claimed_at) + (SELECT count(*) FROM changed))::integer AS claimed
     FROM eligible`,
    [
      route,
      catalogueId,
      documentId,
      author.accountId,
      revisionId,
      mediaIds,
      command.transactionId,
      authoritativeTimeValue(command.time),
    ],
  );
  const row = result.rows[0];
  if (row?.eligible !== mediaIds.length || row.claimed !== mediaIds.length) throw new MediaUnavailableError();
}

/** Prepare Access before holding a connection. Lock the same book and account fence
 * for reservation and completion, including authorized receipt replays. */
export async function prepareManuscriptUpload(
  deps: MediaDependencies,
  actor: Actor,
  catalogueId: string,
  deadline: number,
  attempt: CommandAttempt,
) {
  const route = routeOf(catalogueId);
  if (actor.kind !== 'account' || route === null || routeOf(actor.accountId) !== route) throw new GrantDeniedError();
  try {
    const check = await prepareManuscriptOwner(deps, catalogueId, { actor, deadline }, attempt);
    return async (client: CommandTransaction, lock = false) => {
      if (lock) {
        const context = commandAccessContext({ pool: deps.pool, deadline }, attempt);
        if (
          !(await shareAdmittedAccount(client, actor, context)) ||
          (await lockErasureFence(client, actor.accountId)) !== null
        )
          return false;
        const result = await client.query(
          `SELECT 1 FROM content.manuscript
           WHERE route = $1 AND catalogue_id = $2 AND document_id = $2 AND author_account_id = $3
           FOR SHARE`,
          [route, catalogueId, actor.accountId],
        );
        if (result.rowCount !== 1) return false;
      }
      try {
        return await check(client);
      } catch (error) {
        if (error instanceof ContentNotFoundError) return false;
        throw error;
      }
    };
  } catch (error) {
    if (error instanceof ContentNotFoundError) throw new GrantDeniedError();
    throw error;
  }
}
