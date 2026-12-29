import { checkDocument, type DocumentSnapshot } from '@rezics/document';
import * as v from 'valibot';
import { editionDocumentDigest } from '../content-editions/edition-digest';
import {
  hostedDocumentTarget,
  hostedId,
  hostedRoute,
  openingPublication,
  validOpeningSelection,
} from './hosted-contract';

const title = v.pipe(
  v.string(),
  v.maxLength(512),
  v.check(
    (value) => value.trim().length > 0 && !value.includes('\0') && value.isWellFormed() && [...value].length <= 256,
  ),
);

export const manuscriptByline = v.strictObject({
  claimId: hostedId,
  subjectId: hostedId,
  label: title,
});
export type ManuscriptByline = v.InferOutput<typeof manuscriptByline>;

export const chapterInput = v.strictObject({
  title,
  body: v.custom<DocumentSnapshot>(checkDocument),
  licence: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
  subjectIds: v.pipe(
    v.array(hostedId),
    v.maxLength(128),
    v.check((ids) => new Set(ids).size === ids.length),
    v.readonly(),
  ),
});

export const manuscriptInput = v.strictObject({
  ...chapterInput.entries,
  byline: v.exactOptional(v.nullable(manuscriptByline)),
});

export const manuscriptView = v.strictObject({
  accountLabel: v.exactOptional(v.pipe(v.string(), v.minLength(1), v.maxLength(1024))),
  ...hostedDocumentTarget.entries,
  ...manuscriptInput.entries,
  title: v.union([title, v.literal('')]),
  authorId: hostedId,
  headRevisionId: hostedId,
  ...openingPublication,
  visibility: v.picklist(['draft', 'published']),
});

export type ManuscriptView = v.InferOutput<typeof manuscriptView>;

/** A pinned revision can predate the current head. Only a head read follows the latest save. */
export async function manuscriptViewIssue(
  view: ManuscriptView,
  accountId: string,
  { catalogueId, documentId, revisionId }: { catalogueId: string; documentId: string; revisionId?: string },
): Promise<'denied' | 'stale' | null> {
  if (view.authorId !== accountId || (documentId !== catalogueId && view.visibility !== 'draft')) return 'denied';
  const home = hostedRoute(accountId);
  if (
    (documentId !== catalogueId && (view.byline !== undefined || view.accountLabel !== undefined)) ||
    view.catalogueId !== catalogueId ||
    view.documentId !== documentId ||
    view.revisionId !== (revisionId ?? view.headRevisionId) ||
    !validOpeningSelection(view, view.headRevisionId) ||
    [view.catalogueId, view.documentId, view.revisionId, view.headRevisionId].some((id) => hostedRoute(id) !== home) ||
    (await editionDocumentDigest(view.body)) !== view.sha256
  )
    return 'stale';
  return null;
}
