import { t } from 'elysia';
import { memoizedValue } from '../memoized.ts';
import { HostedPostTargetSchema, HostedIdSchema } from './hosted-chapters-schemas.ts';

const closed = { additionalProperties: false } as const;

/** Exact selected opening. The path Post UUID must equal `target.postId`. */
export function RevisionDisclosureTargetSchema() {
  return memoizedValue(RevisionDisclosureTargetSchema, () => HostedPostTargetSchema);
}

/** Intended Book catalogue Post. Catalogue ownership never admits the source command. */
export function RevisionDisclosureCatalogueIdSchema() {
  return memoizedValue(RevisionDisclosureCatalogueIdSchema, () => HostedIdSchema);
}

export function RevisionDisclosureQuerySchema() {
  return memoizedValue(RevisionDisclosureQuerySchema, () => {
    const { threadId, revisionId, sha256 } = RevisionDisclosureTargetSchema().properties;
    return t.Object({ catalogueId: RevisionDisclosureCatalogueIdSchema(), threadId, revisionId, sha256 }, closed);
  });
}

export function RevisionDisclosureStatusSchema() {
  return memoizedValue(RevisionDisclosureStatusSchema, () =>
    t.Union([
      t.Object({ state: t.Literal('issued'), disclosureId: HostedIdSchema, catalogueId: HostedIdSchema }, closed),
      t.Object({ state: t.Literal('none'), catalogueId: HostedIdSchema }, closed),
    ]),
  );
}

/**
 * Issue names the intended Book and the exact private opening. Membership, draft
 * bytes and privileged access controls are not request fields.
 */
export function RevisionDisclosureIssueSchema() {
  return memoizedValue(RevisionDisclosureIssueSchema, () =>
    t.Object(
      {
        catalogueId: RevisionDisclosureCatalogueIdSchema(),
        target: RevisionDisclosureTargetSchema(),
      },
      closed,
    ),
  );
}

/**
 * Revoke names the issued grant and repeats the exact source tuple and Book.
 * The route binds those fields to the stored grant; membership is not a field.
 */
export function RevisionDisclosureRevokeSchema() {
  return memoizedValue(RevisionDisclosureRevokeSchema, () =>
    t.Object(
      {
        disclosureId: HostedIdSchema,
        catalogueId: RevisionDisclosureCatalogueIdSchema(),
        target: RevisionDisclosureTargetSchema(),
      },
      closed,
    ),
  );
}

/** Original command receipt. Initiator secrets, source bytes and grants stay out. */
export function RevisionDisclosureReceiptSchema() {
  return memoizedValue(RevisionDisclosureReceiptSchema, () =>
    t.Object(
      {
        disclosureId: HostedIdSchema,
        state: t.Union([t.Literal('issued'), t.Literal('revoked')]),
        catalogueId: RevisionDisclosureCatalogueIdSchema(),
        reused: t.Boolean(),
        durableInitiator: t.Optional(t.String({ pattern: '^[0-9a-f]{64}$' })),
      },
      closed,
    ),
  );
}
