import { Type, type Static } from 'typebox';
import { COMMUNITY_ROUTED_UUID } from './literals.ts';

export const REALM_BOOK_LABEL_LIMIT = 12;
const closed = { additionalProperties: false };
const id = Type.String({ format: 'uuid', pattern: COMMUNITY_ROUTED_UUID });
const property = Type.Union([Type.Literal('schema:genre'), Type.Literal('schema:keywords')]);
const subject = Type.Object({ id, label: Type.Union([Type.String(), Type.Null()]) }, closed);

// Supply one end for a page, both for a review of exactly one pair.
export const RealmBookLabelQuerySchema = Type.Object(
  {
    property,
    bookId: Type.Optional(id),
    conceptId: Type.Optional(id),
    cursor: Type.Optional(Type.String({ minLength: 1, maxLength: 4096 })),
  },
  { ...closed, anyOf: [{ required: ['bookId'] }, { required: ['conceptId'] }] },
);
export const RealmBookLabelPageSchema = Type.Object(
  {
    realm: Type.Object(
      {
        id,
        title: Type.String(),
        address: Type.Union([Type.String(), Type.Null()]),
        visibility: Type.Union([Type.Literal('public'), Type.Literal('protected')]),
        head: id,
      },
      closed,
    ),
    canManage: Type.Boolean(),
    property,
    anchor: subject,
    direction: Type.Union([Type.Literal('concepts'), Type.Literal('books')]),
    items: Type.Array(
      Type.Object(
        {
          target: subject,
          endorsed: Type.Boolean(),
          decisionId: Type.Union([id, Type.Null()]),
        },
        closed,
      ),
      { maxItems: REALM_BOOK_LABEL_LIMIT },
    ),
    next: Type.Union([Type.String(), Type.Null()]),
  },
  closed,
);
export const RealmBookLabelChangeSchema = Type.Object(
  {
    bookId: id,
    property,
    conceptId: id,
    expectedRealmHead: id,
    expectedDecisionId: Type.Union([id, Type.Null()]),
    action: Type.Union([Type.Literal('endorse'), Type.Literal('withdraw')]),
  },
  closed,
);
export const RealmBookLabelReceiptSchema = Type.Object({ decisionId: id }, closed);

export type RealmBookLabelQuery = Static<typeof RealmBookLabelQuerySchema>;
export type RealmBookLabelPage = Static<typeof RealmBookLabelPageSchema>;
export type RealmBookLabelChange = Static<typeof RealmBookLabelChangeSchema>;
