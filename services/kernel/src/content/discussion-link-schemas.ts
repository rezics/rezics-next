import { t } from 'elysia';
import type { Static } from 'typebox';

const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
const cursor = t.String({ minLength: 1, maxLength: 4096 });
const relation = t.Union([t.Literal('duplicateOf'), t.Literal('duplicate'), t.Literal('related')]);
export const LINK_WINDOW = 4;

export const DiscussionLinksQuery = t.Object({ openingRevisionId: id, cursor: t.Optional(cursor) }, closed);
export const DiscussionLinksResponse = t.Object(
  {
    realmId: id,
    threadId: id,
    openingRevisionId: id,
    canManage: t.Boolean(),
    links: t.Array(
      t.Object(
        {
          id,
          title: t.Union([t.String({ maxLength: 1024 }), t.Null()]),
          openingRevisionId: id,
          linkId: id,
          relation,
        },
        closed,
      ),
      { maxItems: LINK_WINDOW },
    ),
    nextCursor: t.Union([cursor, t.Null()]),
  },
  closed,
);

export const DiscussionLinkInput = t.Object(
  {
    targetId: id,
    openingRevisionId: id,
    targetOpeningRevisionId: id,
    relation,
    removeLinkId: t.Optional(id),
  },
  closed,
);
export const DiscussionLinkResult = t.Object({ linked: t.Boolean() }, closed);

export type LinkQuery = Static<typeof DiscussionLinksQuery>;
export type LinkPage = Static<typeof DiscussionLinksResponse>;
export type LinkInput = Static<typeof DiscussionLinkInput>;
