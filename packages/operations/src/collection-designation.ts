import { Type as t, type Static } from 'typebox';

const closed = { additionalProperties: false } as const;
const id = t.String({ pattern: '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$' });
const revision = t.Union([id, t.Null()]);
const targetRevision = t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });

export const designationPurposes = ['collection', 'playlist', 'series', 'album', 'release', 'order'] as const;
export type DesignationPurpose = (typeof designationPurposes)[number];
const purpose = t.Enum(designationPurposes);
const issuer = t.Union([
  t.Object({ kind: t.Literal('global') }, closed),
  t.Object({ kind: t.Literal('agent'), id, label: t.String() }, closed),
]);

/** A declaration covers this list only. A missing declaration makes no claim about its contents. */
export const CollectionDesignationSchema = t.Object(
  {
    targetRevision,
    revision,
    designation: t.Union([t.Object({ purpose, issuer }, closed), t.Null()]),
    canManage: t.Boolean(),
    purposes: t.Array(purpose, { uniqueItems: true, maxItems: designationPurposes.length }),
  },
  closed,
);
export type CollectionDesignation = Static<typeof CollectionDesignationSchema>;

/** Read both revisions before writing. Only the server can determine the issuer. */
export const CollectionDesignationChangeSchema = t.Object(
  { targetRevision, revision, purpose: t.Union([purpose, t.Null()]) },
  closed,
);
export type CollectionDesignationChange = Static<typeof CollectionDesignationChangeSchema>;
