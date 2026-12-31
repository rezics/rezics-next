import { GrantDeniedError } from '../access/contract/index.ts';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { accessCheck, createResourcePublicEligibility } from './access-port.ts';
import { prepareManuscriptOpening, prepareManuscriptTarget } from './manuscript-disclosure.ts';
import { validManuscriptSelection, type ManuscriptMediaSelection } from './manuscript-media-selection.ts';
import type { MediaDependencies } from './media.ts';
import type { ReadContext } from './model.ts';
import { ContentNotFoundError } from './read-errors.ts';

type Image = Readonly<{
  media_id: string;
  container_id: string;
  uploader_id: string | null;
  claimed_at: string | null;
}>;

/** The revision owns the reference list. Even an exact public chapter cannot
 * disclose a different image added to a later private head of the same document. */
async function requireReference(client: AccessClient, image: Image, target: ManuscriptMediaSelection, owner: boolean) {
  const result = await client.query(
    `SELECT 1 FROM content.media m
     JOIN content.manuscript_revision r ON r.route = m.route AND r.catalogue_id = m.container_id
       AND r.document_id = m.claimed_document_id
     WHERE m.route = $1 AND m.media_id = $2 AND m.container_id = $3 AND m.claimed_document_id = $4
       AND m.uploader_id = $5 AND m.purpose = 'manuscript-image' AND m.claimed_at IS NOT NULL
       AND m.state = 'available' AND NOT m.erased AND NOT m.taken_down AND NOT m.collection_pending
       AND r.revision_id = $6 AND r.body_sha256 = decode($7, 'hex') AND r.availability = 'available'
       AND m.media_id = ANY(r.media_ids)
       AND NOT EXISTS (
         SELECT 1 FROM content.manuscript_revision_restriction x
         WHERE x.route = r.route AND x.revision_id = r.revision_id AND x.lifted_at IS NULL
           AND (x.mode = 'hard' OR NOT $8)
       )`,
    [
      routeOf(image.media_id),
      image.media_id,
      target.catalogueId,
      target.documentId,
      image.uploader_id,
      target.revisionId,
      target.sha256,
      owner,
    ],
  );
  if (result.rowCount !== 1) throw new GrantDeniedError();
}

/** Finish media Access and the exact variant on the Book reader's final source
 * snapshot. A release selector always uses public membership, even for the author. */
export async function authorizeManuscriptImage(
  deps: MediaDependencies,
  context: ReadContext,
  image: Image,
  selected: ManuscriptMediaSelection | undefined,
  original: boolean,
  verifySlot: (client: AccessClient) => Promise<void>,
): Promise<boolean> {
  const { actor } = context;
  const catalogueId = image.container_id;
  const owner = actor.kind === 'account' && actor.accountId === image.uploader_id && !selected?.publicationId;
  if (original && !owner) throw new GrantDeniedError();
  if (!selected) {
    // Only the uploader may preview a pending attachment before its first save.
    if (!original || image.claimed_at !== null) throw new GrantDeniedError();
  } else if (image.claimed_at === null || selected.catalogueId !== catalogueId || !validManuscriptSelection(selected)) {
    throw new GrantDeniedError();
  }

  const resource = { route: routeOf(image.media_id)!, id: image.media_id };
  const media = await accessCheck(
    deps.access,
    actor,
    'media:read',
    {
      ...resource,
      eligibility: createResourcePublicEligibility({
        resource,
        action: 'media:read',
        async prepare() {
          return resource;
        },
        async verify({ client }) {
          await verifySlot(client);
          return !owner;
        },
      }),
    },
    { pool: deps.pool, deadline: context.deadline },
  );
  // Invoke the prepared check only inside the retained source callback. A
  // direct Media grant cannot substitute for exact Book membership.
  const verify = async (client: AccessClient) => {
    if (selected) await requireReference(client, image, selected, owner);
    await verifySlot(client);
    if (!(await media(client))) throw new GrantDeniedError();
  };
  try {
    if (!selected || selected.documentId === catalogueId) {
      const opening = await prepareManuscriptOpening(deps, catalogueId, context, owner);
      if (
        opening.value.authorId !== image.uploader_id ||
        (!owner &&
          (!selected || opening.value.revisionId !== selected.revisionId || opening.value.sha256 !== selected.sha256))
      )
        throw new GrantDeniedError();
      await opening.current(verify);
    } else {
      const { documentId, revisionId, sha256, publicationId, occurrenceId, language } = selected;
      if (!owner && (!publicationId || !occurrenceId)) throw new GrantDeniedError();
      const member =
        publicationId && occurrenceId
          ? {
              membership: { catalogueId, publicationId, occurrenceId, sourceRevisionId: revisionId },
              language: language ?? null,
            }
          : undefined;
      const guard = await prepareManuscriptTarget(
        deps,
        { catalogueId, documentId, revisionId, sha256 },
        context,
        false,
        member,
      );
      const source = await guard?.final(verify);
      if (!source || source.authorId !== image.uploader_id) throw new GrantDeniedError();
    }
    return !owner;
  } catch (error) {
    if (error instanceof ContentNotFoundError) throw new GrantDeniedError();
    throw error;
  }
}
