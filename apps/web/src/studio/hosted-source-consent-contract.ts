import * as v from 'valibot';
import type { StudioResult } from './contract';
import { hostedId, hostedKey, hostedOwnerViewer, hostedPostTarget } from './hosted-contract';

const scope = { catalogueId: hostedId, target: hostedPostTarget };
const envelope = { expectedViewer: hostedOwnerViewer, idempotencyKey: hostedKey };
/** Private server-function boundary; source admission belongs to the Post operation. */
export const sourceConsentRequest = v.variant('kind', [
  v.strictObject({ ...envelope, kind: v.literal('issue'), body: v.strictObject(scope) }),
  v.strictObject({
    ...envelope,
    kind: v.literal('revoke'),
    body: v.strictObject({ ...scope, disclosureId: hostedId }),
  }),
]);
export const sourceConsentReceipt = v.strictObject({
  disclosureId: hostedId,
  state: v.picklist(['issued', 'revoked']),
  catalogueId: hostedId,
  reused: v.boolean(),
  durableInitiator: v.optional(v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/))),
});
export type SourceConsentRequest = v.InferOutput<typeof sourceConsentRequest>;
export type SourceConsentReceipt = v.InferOutput<typeof sourceConsentReceipt>;

/** A current observation cannot acknowledge an issue or revoke command. */
export const sourceConsentLookupRequest = v.strictObject({ ...scope, expectedViewer: hostedOwnerViewer });
export const sourceConsentLookupResult = v.variant('state', [
  v.strictObject({ state: v.literal('issued'), catalogueId: hostedId, disclosureId: hostedId }),
  v.strictObject({ state: v.literal('none'), catalogueId: hostedId }),
]);
export type SourceConsentLookupRequest = v.InferOutput<typeof sourceConsentLookupRequest>;
export type SourceConsentLookupResult = v.InferOutput<typeof sourceConsentLookupResult>;
export type SourceConsentLookup = (
  request: SourceConsentLookupRequest,
  signal: AbortSignal,
  csrfToken: string,
) => Promise<StudioResult<SourceConsentLookupResult>>;
