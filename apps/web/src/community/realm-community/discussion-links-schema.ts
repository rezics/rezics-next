import type { DiscussionLinksPage } from '@rezics/client';
import * as v from 'valibot';
import { cursor } from './classification-request';
import { id, target } from './discussion-policy-schema';
import { labelsRequest } from './public-discussion-schema';

const relation = v.picklist(['duplicateOf', 'duplicate', 'related']);
export const linkRequest = v.strictObject({
  ...labelsRequest.entries,
  directory: v.boolean(),
  cursor: v.exactOptional(cursor),
});
export const linkChange = v.strictObject({
  ...target.entries,
  key: id,
  threadId: id,
  openingRevisionId: id,
  targetId: id,
  targetOpeningRevisionId: id,
  relation,
  removeLinkId: v.exactOptional(id),
});
export type LinkChange = v.InferOutput<typeof linkChange>;
const response = v.strictObject({
  realmId: id,
  threadId: id,
  openingRevisionId: id,
  canManage: v.boolean(),
  nextCursor: v.nullable(cursor),
  links: v.pipe(
    v.array(
      v.strictObject({
        id,
        title: v.nullable(v.pipe(v.string(), v.maxLength(1024))),
        openingRevisionId: id,
        linkId: id,
        relation,
      }),
    ),
    v.maxLength(4),
  ),
});

export function matchesLinks(page: unknown, source: v.InferOutput<typeof linkRequest>): page is DiscussionLinksPage {
  return (
    v.is(response, page) &&
    page.realmId === source.realmId &&
    page.threadId === source.threadId &&
    page.openingRevisionId === source.openingRevisionId &&
    (!source.directory || !page.canManage) &&
    page.nextCursor !== source.cursor &&
    new Set(page.links.map((link) => link.linkId)).size === page.links.length &&
    new Set([source.threadId, ...page.links.map((link) => link.id)]).size === page.links.length + 1 &&
    page.links.every((link, index) => link.relation !== 'duplicateOf' || (!source.cursor && index === 0))
  );
}
