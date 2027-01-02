import { canonicalLanguageKey } from '@rezics/definitions/language';
import * as v from 'valibot';
import type { StudioFailure, StudioResult } from './contract';
import {
  hostedChapterFor,
  hostedId,
  hostedKey,
  hostedOwnerViewer,
  hostedTarget,
  type HostedBookNative,
  type HostedPublicationPointNative,
} from './hosted-contract';
import type { HostedReleaseReaderAdmission } from './hosted-release-reader-link';

const count = v.pipe(v.string(), v.regex(/^(0|[1-9][0-9]*)$/));
/** Content's native progress, without a browser authority projection or a publication claim from readiness. */
export const activationProgress = v.strictObject({
  catalogueId: hostedId,
  stageId: hostedId,
  state: v.picklist(['checking', 'ready', 'restart', 'activated']),
  passId: hostedId,
  checkedTargetCount: count,
  totalTargetCount: count,
  candidateGenerationId: hostedId,
  publicationId: v.nullable(hostedId),
  restartRequired: v.boolean(),
});
export type ActivationProgress = v.InferOutput<typeof activationProgress>;
/** The server-function HTTP boundary admits the command envelope; native authority stays with Content. */
export const activationRequest = v.strictObject({
  kind: v.picklist(['start', 'advance', 'activate']),
  catalogueId: hostedId,
  stageId: hostedId,
  /** A response comparison operand, never a writable native authority assertion. */
  candidateGenerationId: hostedId,
  expectedViewer: hostedOwnerViewer,
  idempotencyKey: hostedKey,
  /** The stage is a path operand. Every activation command has the native strict empty body. */
  body: v.strictObject({}),
});
export type ActivationRequest = Readonly<v.InferOutput<typeof activationRequest>>;
export type ActivationKind = ActivationRequest['kind'];

const comparisonCursor = v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(2048)));
const comparisonAnchors = {
  catalogueId: hostedId,
  stageId: hostedId,
  candidateGenerationId: hostedId,
  expectedPublicationId: v.nullable(hostedId),
};
export const comparisonRequest = v.strictObject({
  ...comparisonAnchors,
  expectedViewer: hostedOwnerViewer,
  cursor: comparisonCursor,
});
export type ComparisonRequest = Readonly<v.InferOutput<typeof comparisonRequest>>;
const comparisonLanguage = v.nullable(
  v.pipe(
    v.string(),
    v.check((value) => canonicalLanguageKey(value) === value),
  ),
);
const comparisonBody = v.strictObject({
  title: v.string(),
  target: hostedTarget,
  isDefault: v.boolean(),
});
const comparisonAddress = { occurrenceId: hostedId, language: comparisonLanguage };
const comparisonItem = v.variant('change', [
  v.strictObject({ ...comparisonAddress, change: v.literal('added'), before: v.null(), after: comparisonBody }),
  v.strictObject({
    ...comparisonAddress,
    change: v.literal('replaced'),
    before: comparisonBody,
    after: comparisonBody,
  }),
  v.strictObject({ ...comparisonAddress, change: v.literal('removed'), before: comparisonBody, after: v.null() }),
  v.strictObject({
    occurrenceId: hostedId,
    language: v.null(),
    change: v.literal('unavailable'),
    before: v.null(),
    after: v.null(),
  }),
]);
const outlinePosition = v.pipe(
  v.strictObject({
    kind: v.picklist(['part', 'chapter']),
    ordinal: v.pipe(v.number(), v.safeInteger(), v.minValue(0), v.maxValue(Number.MAX_SAFE_INTEGER - 1)),
    title: v.string(),
    parentId: v.nullable(hostedId),
    parentTitle: v.nullable(v.string()),
  }),
  v.check((p) => (p.parentId === null) === (p.parentTitle === null)),
);
const outlineChange = v.pipe(
  v.strictObject({
    occurrenceId: hostedId,
    unavailable: v.boolean(),
    before: v.nullable(outlinePosition),
    after: v.nullable(outlinePosition),
  }),
  v.check((row) => row.unavailable === (!row.before && !row.after)),
);
export const comparisonPage = v.pipe(
  v.strictObject({
    ...comparisonAnchors,
    sourceRevisionId: hostedId,
    outline: v.pipe(v.array(outlineChange), v.maxLength(20)),
    items: v.pipe(v.array(comparisonItem), v.maxLength(20)),
    nextCursor: comparisonCursor,
  }),
  v.check(({ catalogueId, items }) =>
    items.every(
      ({ before, after }) =>
        (!before || hostedChapterFor(catalogueId, before.target)) &&
        (!after || hostedChapterFor(catalogueId, after.target)),
    ),
  ),
);
export type ComparisonPage = v.InferOutput<typeof comparisonPage>;
export type ComparisonBody = v.InferOutput<typeof comparisonBody>;
export type ReadComparison = (input: ComparisonRequest, signal: AbortSignal) => Promise<StudioResult<ComparisonPage>>;

export type ActivationFailure = StudioFailure & {
  reason?: 'catalogue_not_public' | 'chapter_not_eligible';
};
type ActivationResult<T> = { ok: true; value: T } | { ok: false; error: ActivationFailure };
export type ActivationCommand = (
  input: ActivationRequest,
  signal: AbortSignal,
  csrfToken: string,
) => Promise<ActivationResult<ActivationProgress>>;

/** The generated server transport and illustrative consumers share this operation boundary. */
export type ActivationOperation = (
  input: Omit<ActivationRequest, 'kind'>,
  signal: AbortSignal,
  csrfToken: string,
) => Promise<ActivationResult<unknown>>;
export type ActivationReads = Pick<HostedBookNative, 'readOwn'> &
  Pick<HostedPublicationPointNative, 'readMetadata'> & {
    admitPublic: HostedReleaseReaderAdmission;
    readComparison?: ReadComparison;
  };
export type HostedReleaseActivationOperations = ActivationReads & {
  startHostedPublicationActivation: ActivationOperation;
  advanceHostedPublicationActivationAuthority: ActivationOperation;
  activateHostedPublicationCandidate: ActivationOperation;
};
export type HostedReleaseActivationTransport = ActivationReads & { command: ActivationCommand };
