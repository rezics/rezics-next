import type { Static } from 'typebox';
import * as T from 'typebox/type';
import { Value } from 'typebox/value';
import { FicIdSchema as id, FicPointSchema, isFicPoint } from './fic.ts';

const closed = { additionalProperties: false } as const;
const text = (maxLength: number) => T.String({ minLength: 1, maxLength, pattern: '\\S' });
const chapter = T.Integer({ minimum: 1, maximum: 1_000_000 });
const remark = T.Object({ after: chapter, text: text(1000) }, closed);
const words = {
  text: text(1000),
  mention: T.Optional(id),
};
const context = {
  fandom: T.Optional(text(160)),
  characterIds: T.Optional(T.Array(id, { minItems: 1, maxItems: 4, uniqueItems: true })),
};
const recommendation = {
  ...words,
  ...context,
  kind: T.Literal('recommendation'),
  title: text(160),
  subjectId: T.Optional(id),
  source: T.Optional(text(2048)),
  sourceNotice: T.Optional(T.Object({ postId: id, revisionId: id }, closed)),
  relationship: T.Optional(text(160)),
  language: T.Optional(text(64)),
  completion: T.Optional(T.Union([T.Literal('ongoing'), T.Literal('complete')])),
  warnings: T.Optional(text(300)),
};
export const FicWordsSchema = T.Union([
  T.Object({ ...words, ...context, kind: T.Literal('request') }, closed),
  T.Object(recommendation, closed),
  T.Object({ ...words, kind: T.Literal('reply') }, closed),
]);
export type FicWords = Static<typeof FicWordsSchema>;

/** Content binds the neutral document, audience and parent in one native command. */
export const FicAttachmentSchema = T.Object(
  {
    realmId: id,
    realmRevisionId: id,
    parentRevisionId: T.Optional(id),
    waiting: T.Optional(FicPointSchema),
    words: FicWordsSchema,
    remark: T.Optional(remark),
  },
  closed,
);
export type FicAttachment = Static<typeof FicAttachmentSchema>;
export const FicDisclosureSchema = T.Union([
  T.Object({ view: T.Literal('card') }, closed),
  T.Object({ view: T.Union([T.Literal('details'), T.Literal('remark')]), revisionId: id }, closed),
]);
export type FicDisclosure = Static<typeof FicDisclosureSchema>;
export const FicPostSchema = T.Object(
  {
    postId: id,
    threadId: id,
    realmId: id,
    revisionId: id,
    authorId: id,
    createdAt: T.String(),
    parentId: T.Optional(id),
    parentRevisionId: T.Optional(id),
    kind: T.Union([T.Literal('request'), T.Literal('recommendation'), T.Literal('reply')]),
    waiting: T.Optional(FicPointSchema),
    words: T.Optional(FicWordsSchema),
    remarkAfter: T.Optional(chapter),
    remark: T.Optional(remark),
  },
  closed,
);
export type FicPost = Static<typeof FicPostSchema>;

// Only this neutral paragraph and the optional native mention enter generic Content readers.
export const ficTitle = 'REZICS Fic';
export function ficDocument(mention?: string) {
  return {
    version: 'rezics-document-v1' as const,
    profile: 'text' as const,
    doc: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { id: 'rezics-fic' },
          content: [
            { type: 'text', text: mention ? ficTitle + ' ' : ficTitle },
            ...(mention ? [{ type: 'mention', attrs: { accountId: mention } }] : []),
          ],
        },
      ],
    },
  };
}

export function isFicAttachment(input: unknown): input is FicAttachment {
  if (!Value.Check(FicAttachmentSchema, input)) return false;
  const { words, waiting, parentRevisionId, remark } = input;
  if (waiting && !isFicPoint(waiting)) return false;
  if (words.kind === 'recommendation' && (!!words.source !== !!words.sourceNotice || (words.source && words.subjectId)))
    return false;
  if (words.kind !== 'recommendation' && (waiting || remark)) return false;
  if (words.kind === 'request' && parentRevisionId) return false;
  if (words.kind === 'reply' && !parentRevisionId) return false;
  const visible = [
    waiting?.version,
    remark?.text,
    ...Object.entries(words)
      .filter(([key]) => key !== 'source')
      .map(([, value]) => value),
  ];
  return visible.every(
    (value) =>
      typeof value !== 'string' ||
      (value.isWellFormed() &&
        !/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]|(?:[a-z][a-z0-9+.-]*:)?\/\/|(?:^|\s)www\.|[\p{Letter}\d-]+\.[\p{Letter}]{2,}(?:[/?#\s]|$)/iu.test(
          value,
        )),
  );
}

type FicIdentity = Pick<FicPost, 'postId' | 'threadId' | 'revisionId' | 'authorId' | 'createdAt' | 'parentId'>;
/** Called after authorization. Never spread storage fields onto a card or return either reveal with the other. */
export function presentFicPost(identity: FicIdentity, fic: FicAttachment, query: FicDisclosure): FicPost | null {
  if (query.view !== 'card' && query.revisionId !== identity.revisionId) return null;
  const { postId, threadId, revisionId, authorId, createdAt, parentId } = identity;
  const value: FicPost = {
    postId,
    threadId,
    revisionId,
    authorId,
    createdAt,
    realmId: fic.realmId,
    ...(parentId ? { parentId } : {}),
    ...(fic.parentRevisionId ? { parentRevisionId: fic.parentRevisionId } : {}),
    kind: fic.words.kind,
    ...(fic.waiting ? { waiting: fic.waiting } : {}),
  };
  if (query.view === 'details') {
    value.words = fic.words;
    if (fic.remark) value.remarkAfter = fic.remark.after;
  }
  if (query.view === 'remark') {
    if (!fic.remark) return null;
    value.remark = fic.remark;
  }
  return value;
}
