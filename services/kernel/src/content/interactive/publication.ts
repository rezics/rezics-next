import canonicalize from 'canonicalize';
import { attachedDocumentPhotoAlts, documentTextWithoutSpoilers } from '@rezics/document';
import {
  isInteractiveAttachment,
  type InteractiveAttachment,
  type InteractivePresentation,
  type InteractiveTarget,
} from '@rezics/operations/interactive-post';
import type { CommandTransaction } from '../../command/command.ts';
import { jsonObjectParameter } from '../../database/json.ts';
import { discoveryText, type ValidatedContentDocument } from '../document.ts';
import type { ContentCommandValue } from '../model.ts';
import { query } from '../video/database.ts';
import { conflict, invalid, route } from '../video/model.ts';
import { getPackage } from './objects/model.ts';
import claim from './claim.sql';
import packageState from './package-state.sql';
import publish from './publish.sql';

/** Serialize publication, review, withdrawal and package suspension in this order. */
export async function lockVersion(
  db: CommandTransaction,
  id: string,
  owner: string,
  threadId: string,
  target: InteractiveTarget,
) {
  if (route(id) !== route(threadId)) conflict('The package belongs to a different discussion');
  const row = await getPackage(db, id, owner, true);
  if (
    row.state !== 'sealed' ||
    row.thread_id !== threadId ||
    (row.post_id
      ? target.kind !== 'edit' || target.postId !== row.post_id
      : canonicalize(row.target) !== canonicalize(target))
  )
    conflict('This package does not belong to the selected Post');
  const [status] = (await query<{ suspended: boolean; held: boolean }>(db)(packageState, { route: route(id), id }))
    .rows;
  if (!status || status.suspended) conflict('This package is suspended');
  return { row, held: status.held };
}

export function candidateText(document: ValidatedContentDocument, media: readonly string[], cover?: string) {
  const text = discoveryText(documentTextWithoutSpoilers(document.snapshot));
  if (!text || !/[\p{L}\p{N}]/u.test(text)) invalid('Supply a readable text version outside spoilers');
  if (cover && !attachedDocumentPhotoAlts(document.snapshot.doc, media, false).get(cover)?.trim())
    invalid('Choose an attached image with visible alternative text for the cover');
  return [...text.slice(0, 320)].slice(0, 160).join('');
}

type Pair = {
  owner: string;
  value: ContentCommandValue;
  place: string;
  target: InteractiveTarget;
  title: string | null;
  subject: string | null;
  media: readonly string[];
  document: ValidatedContentDocument;
  draft: boolean;
  visibility: string;
  at: string;
};

/** Called only inside the Post command. A failed media claim or stale head also
 * rolls back the package binding and the single-use review decision. */
export async function claimPresentation(
  db: CommandTransaction,
  attachment: InteractiveAttachment,
  pair: Pair,
): Promise<InteractivePresentation> {
  if (!isInteractiveAttachment(attachment) || !['draft', 'published'].includes(pair.visibility)) invalid();
  const { packageVersionId: id, coverImageId: cover, approvalId: approval } = attachment;
  const { value, owner, place, target, title, document, media, subject, draft, at } = pair;
  candidateText(document, media, cover);
  const { row, held } = await lockVersion(db, id, owner, value.threadId, target);
  const key = { id, route: route(id), post: value.itemId };
  if (pair.visibility === 'published') {
    if (
      !approval ||
      route(approval) !== key.route ||
      !(
        await query(db)(publish, {
          ...key,
          approval,
          revision: value.revisionId,
          owner,
          place,
          thread: value.threadId,
          target: jsonObjectParameter(target),
          title,
          draft,
          digest: Buffer.from(document.sha256, 'hex'),
          licence: document.licence,
          subject,
          subjects: document.subjectIds,
          media: [...media],
          cover: cover ?? null,
          at,
        })
      ).rowCount
    )
      conflict('An approval for this exact text, package and destination is required');
  } else if (approval || (held && !row.post_id)) {
    conflict('Withdraw the candidate before moving it to a draft');
  }
  if (!row.post_id && (await query(db)(claim, key)).rowCount !== 1) conflict();
  return {
    kind: 'web',
    version: 1,
    packageVersionId: id,
    byteCount: row.output_bytes,
    ...(cover ? { coverImageId: cover } : {}),
  };
}
