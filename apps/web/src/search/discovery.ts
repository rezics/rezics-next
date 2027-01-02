import { COLLECTION_TYPE, parseCollectionCapabilities, type CollectionCapability } from '@rezics/definitions/contract';
import { parseRetryAfterDeadline } from '../kernel/retry-after';
import { coverCrop } from '../media/cover-crop';
import { accountContext } from './account-context/schema';
import { resultFreshness } from './search-context/observation';
import { realmEntryPage, realmEntryPresentation } from './realm-entry/contract';
import * as v from 'valibot';
import {
  collectionCurator,
  collectionPreview,
  collectionFollows,
  collectionFollowSource,
} from './collection-context/schema';
import { searchContextSource, searchReviewContext, validReviewContextBinding } from './review-context';
import { BOOK_TAG_LIMIT, isCalendarDate } from '@rezics/filter';
import type { KernelClient } from '@rezics/client';
import { GLOBAL, PUBLIC_RATING_SCALE, QUESTION } from '../features/pages/subject-ratings';
import { readSearchPage } from './search-request';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { currentEvidenceMatches, evidencePageWithinLimit, matchEvidenceSchema } from './match-evidence';
import { admitWorkContext, isWorkContextShape } from './work-context/admission';
import { quantityAmount } from './quantity-amount';

type NativeSearchResponse = NonNullable<Awaited<ReturnType<KernelClient['subjects']['$search']['post']>>['data']>;
type NativePage = Extract<NativeSearchResponse, { subjects: unknown }>;
type NativeHit = NativePage['subjects'][number];
type NativeDiscoveryHit = Extract<NativeSearchResponse, { hits: unknown }>['hits'][number];
type NativeWorkContext = NonNullable<Extract<NativeDiscoveryHit, { summary: { kind: 'subject' } }>['workContext']>;

// Validate unknown wire data before allowing it to reach the page.
const textMap = v.record(v.string(), v.string());
const cover = v.object({
  media: v.string(),
  width: v.number(),
  height: v.number(),
  placeholder: v.object({ thumbhash: v.string(), color: v.string() }),
  variants: v.array(v.object({ format: v.picklist(['avif', 'webp']), width: v.number() })),
  ...coverCrop,
  focalPoint: v.nullable(v.object({ x: v.number(), y: v.number() })),
  credit: v.nullable(
    v.object({
      rightsHolder: v.string(),
      via: v.exactOptional(v.object({ name: v.string(), url: v.string() })),
      license: v.exactOptional(v.string()),
      obligations: v.exactOptional(v.pipe(v.array(v.string()), v.maxLength(16))),
    }),
  ),
});
const publicCover = v.object({
  ...cover.entries,
  credit: v.object({
    rightsHolder: v.string(),
    via: v.object({ name: v.string(), url: v.string() }),
    license: v.string(),
    obligations: v.array(v.string()),
  }),
});
const label = v.object({ value: v.string(), language: v.string() });
export const catalogueBase: v.GenericSchema<NativeHit['base']> = v.object({
  id: v.string(),
  kind: v.string(),
  kindLabel: label,
  title: v.nullable(label),
  image: v.nullable(
    v.object({
      ...publicCover.entries,
      aspect: v.object({ width: v.number(), height: v.number() }),
    }),
  ),
  url: v.object({ id: v.string(), label: v.nullable(label) }),
});
const subjectSummary: v.GenericSchema<NonNullable<NativeHit['summary']>> = v.object({
  id: v.string(),
  type: v.string(),
  types: v.array(v.string()),
  label: v.nullable(label),
  description: v.exactOptional(label),
  creativeWork: v.boolean(),
  cover: v.nullable(publicCover),
});
const accountSummary = v.strictObject({
  context: v.exactOptional(accountContext),
  id: v.string(),
  accountKind: v.picklist(['actor', 'organization']),
  handle: v.nullable(v.string()),
  displayName: v.nullable(v.string()),
  automated: v.boolean(),
  operatorId: v.nullable(v.string()),
  avatar: v.nullable(cover),
  verifiedAgent: v.nullable(v.object({ id: v.string(), label: v.string(), type: v.string() })),
});
const itemFact = v.object({ kind: v.literal('item'), id: v.string(), labels: textMap });
const cardItem = v.strictObject({ ...itemFact.entries, id: v.pipe(v.string(), v.uuid()) });
const fact: v.GenericSchema<NonNullable<NativeHit['facts']>[string][number]> = v.variant('kind', [
  itemFact,
  v.pipe(
    v.object({
      kind: v.literal('time'),
      year: v.pipe(v.number(), v.integer()),
      month: v.exactOptional(v.pipe(v.number(), v.integer())),
      day: v.exactOptional(v.pipe(v.number(), v.integer())),
    }),
    v.check((value) => isCalendarDate(value)),
  ),
  v.object({ kind: v.literal('quantity'), amount: quantityAmount, unit: v.string() }),
  v.object({ kind: v.literal('code'), value: v.string() }),
]);
const displayRating = v.pipe(
  v.number(),
  v.finite(),
  v.minValue(PUBLIC_RATING_SCALE.min),
  v.maxValue(PUBLIC_RATING_SCALE.max),
);
const figure: v.GenericSchema<NativeHit['figure']> = v.strictObject({
  questionId: v.literal(QUESTION),
  populationId: v.literal(GLOBAL),
  scale: v.strictObject({
    min: v.pipe(v.number(), v.integer()),
    max: v.pipe(v.number(), v.integer()),
    displayStep: v.pipe(v.number(), v.integer(), v.minValue(1)),
  }),
  count: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(Number.MAX_SAFE_INTEGER)),
  state: v.picklist(['ready', 'insufficient_data', 'updating']),
  mean: v.nullable(displayRating),
  score: v.nullable(displayRating),
});
const catalogueFields = {
  matchEvidence: v.exactOptional(matchEvidenceSchema),
  labels: v.exactOptional(textMap),
  aliases: v.exactOptional(v.record(v.string(), v.array(v.string()))),
  descriptions: v.exactOptional(textMap),
  facts: v.exactOptional(v.record(v.string(), v.pipe(v.array(fact), v.maxLength(3)))),
  bookTags: v.exactOptional(
    v.pipe(
      v.array(cardItem),
      v.minLength(1),
      v.maxLength(BOOK_TAG_LIMIT),
      v.check((items) => new Set(items.map(({ id }) => id)).size === items.length),
    ),
  ),
  editionDetails: v.exactOptional(
    v.pipe(
      v.strictObject({
        'schema:translator': v.exactOptional(cardItem),
        'schema:publisher': v.exactOptional(cardItem),
        'wdt:P437': v.exactOptional(cardItem),
      }),
      v.check((items) => Object.keys(items).length > 0),
    ),
  ),
  figure: v.exactOptional(figure),
  listPresentation: v.exactOptional(
    v.object({
      imageAspect: v.picklist(['portrait', 'landscape', 'square']),
      keyFacts: v.pipe(v.array(v.string()), v.maxLength(4)),
    }),
  ),
};
const contextSubject = v.object({
  id: v.pipe(v.string(), v.minLength(1)),
  labels: textMap,
  aliases: v.exactOptional(v.record(v.string(), v.array(v.string()))),
});
const contextList = v.strictObject({
  items: v.pipe(v.array(contextSubject), v.maxLength(3)),
  next: v.boolean(),
});
const characterPersonContexts = v.strictObject({ credits: contextList, appearances: contextList });
// The HTTP route owns full wire validation. Keep its released generated union here and
// separately admit the optional capability against the matching Subject row.
const workContext: v.GenericSchema<NativeWorkContext> = v.custom<NativeWorkContext>(isWorkContextShape);
const catalogueCard = v.pipe(
  v.object({
    id: v.string(),
    type: v.string(),
    summary: v.nullable(subjectSummary),
    ...catalogueFields,
    labels: textMap,
    matchEvidence: v.optional(matchEvidenceSchema, { state: 'unavailable' }),
  }),
  v.check(
    ({ id, type, summary, matchEvidence, bookTags, editionDetails }) =>
      (!bookTags || type === 'schema:Book') &&
      (!editionDetails || type === 'bf:Instance') &&
      (summary === null || (summary.id === id && summary.type === type)) &&
      currentEvidenceMatches(matchEvidence, id),
  ),
);

export function parseCatalogueCard(value: unknown) {
  const parsed = v.safeParse(catalogueCard, value);
  return parsed.success ? parsed.output : undefined;
}

const freshness = v.optional(
  v.fallback(
    v.strictObject({
      state: v.picklist(['current', 'catching-up', 'unavailable']),
    }),
    { state: 'unavailable' as const },
  ),
);
const emptyRecoveryAction = v.variant('kind', [
  v.strictObject({ kind: v.literal('edit-query') }),
  v.strictObject({ kind: v.literal('remove-type') }),
  v.strictObject({ kind: v.literal('remove-kind'), value: v.pipe(v.string(), v.maxLength(128)) }),
  v.strictObject({
    kind: v.literal('remove-facet'),
    property: v.pipe(v.string(), v.maxLength(128)),
    value: v.pipe(v.string(), v.maxLength(128)),
  }),
  v.strictObject({ kind: v.literal('remove-range'), property: v.pipe(v.string(), v.maxLength(128)) }),
]);
const emptyRecovery = v.strictObject({
  status: v.picklist(['ready', 'preparing', 'unavailable']),
  alternatives: v.pipe(
    v.array(
      v.strictObject({
        query: v.pipe(v.string(), v.maxLength(128)),
        label: v.pipe(v.string(), v.maxLength(128)),
      }),
    ),
    v.maxLength(3),
  ),
  actions: v.pipe(v.array(emptyRecoveryAction), v.maxLength(8)),
});
const cataloguePage = v.object({
  subjects: v.pipe(v.array(catalogueCard), v.maxLength(100)),
  next: v.nullable(v.string()),
  as_of: v.string(),
  freshness,
  emptyRecovery: v.exactOptional(emptyRecovery),
});
const route = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(65535));
const resourceId = v.pipe(v.string(), v.minLength(1));
const publicCollectionCard = v.variant('membershipKind', [
  v.strictObject({
    kind: v.literal('collection'),
    id: resourceId,
    destination: v.pipe(v.string(), v.minLength(1)),
    title: v.pipe(v.string(), v.minLength(1)),
    description: v.nullable(v.string()),
    visibility: v.literal('public'),
    revision: v.pipe(v.number(), v.integer(), v.minValue(0)),
    sourceGeneration: v.pipe(v.string(), v.regex(/^[0-9]{1,20}$/)),
    presentationKind: v.nullable(v.string()),
    presentationKindSource: v.picklist(['mixed', 'owner']),
    cover: v.nullable(cover),
    coverSource: v.picklist(['owner', 'member', 'none', 'pending']),
    curator: collectionCurator,
    preview: collectionPreview,
    membershipKind: v.literal('curated'),
    type: v.literal(COLLECTION_TYPE),
    subjectOwner: v.literal('library'),
    capabilities: v.custom<CollectionCapability[]>((value) => parseCollectionCapabilities(value) !== null),
    memberCount: v.nullable(v.pipe(v.number(), v.integer(), v.minValue(0))),
    orderEpoch: v.pipe(v.number(), v.integer(), v.minValue(0)),
    createdAt: v.string(),
    updatedAt: v.string(),
  }),
  v.strictObject({
    kind: v.literal('collection'),
    id: resourceId,
    destination: v.pipe(v.string(), v.minLength(1)),
    title: v.pipe(v.string(), v.minLength(1)),
    description: v.nullable(v.string()),
    visibility: v.literal('public'),
    revision: v.pipe(v.number(), v.integer(), v.minValue(0)),
    sourceGeneration: v.pipe(v.string(), v.regex(/^[0-9]{1,20}$/)),
    presentationKind: v.nullable(v.string()),
    presentationKindSource: v.picklist(['mixed', 'owner']),
    cover: v.nullable(cover),
    coverSource: v.picklist(['owner', 'member', 'none', 'pending']),
    curator: collectionCurator,
    preview: collectionPreview,
    membershipKind: v.literal('dynamic'),
    outputGeneration: v.pipe(v.string(), v.minLength(1)),
  }),
]);
const publicCollectionSummary = v.strictObject({
  id: resourceId,
  title: v.pipe(v.string(), v.minLength(1)),
  description: v.nullable(v.string()),
  card: publicCollectionCard,
});
const reviewSubject = v.strictObject({
  id: resourceId,
  title: v.exactOptional(v.nullable(v.string())),
});
const reviewAuthor = v.strictObject({
  displayName: v.nullable(v.string()),
  handle: v.nullable(v.string()),
});
const publicReviewSummary = v.strictObject({
  id: resourceId,
  kind: v.literal('review'),
  title: v.nullable(v.string()),
  author: v.exactOptional(reviewAuthor),
  excerpt: v.exactOptional(v.pipe(v.string(), v.maxLength(640))),
  subject: v.exactOptional(v.nullable(reviewSubject)),
  source: v.exactOptional(searchContextSource),
  searchContext: v.exactOptional(searchReviewContext),
});
const templateText = (minimum: number, maximum: number) =>
  v.pipe(
    v.string(),
    v.check((value) => {
      const length = [...value].length;
      return length >= minimum && length <= maximum;
    }),
  );
const publicTemplateSummary = v.strictObject({
  id: resourceId,
  title: templateText(1, 120),
  description: templateText(0, 2000),
  templateKind: v.picklist(['board', 'document']),
  language: v.pipe(v.string(), v.maxLength(35), v.regex(/^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$/)),
  tags: v.pipe(v.array(templateText(1, 48)), v.maxLength(12)),
});
const publicRealmSummary = v.strictObject({
  presentation: v.exactOptional(realmEntryPresentation),
  id: resourceId,
  title: v.pipe(v.string(), v.minLength(1)),
  address: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(64))),
  summary: v.exactOptional(v.string()),
});
// Only credited-name requests carry this: the credited Person and the matched statement's qualifiers.
// Unknown fields are dropped so an additive kernel field cannot make the whole page unavailable.
const creditMatch = v.object({
  statementId: resourceId,
  property: v.string(),
  targetId: resourceId,
  name: v.object({ language: v.string(), value: v.string() }),
  qualifiers: v.array(v.object({ property: v.string(), value: v.string() })),
});
const hit = v.union([
  v.object({
    key: v.strictObject({ owner: v.literal('semantic'), kind: v.string(), route, id: resourceId }),
    summary: v.object({ kind: v.literal('subject'), value: subjectSummary }),
    ...catalogueFields,
    contexts: v.exactOptional(characterPersonContexts),
    workContext: v.exactOptional(workContext),
    creditMatch: v.exactOptional(creditMatch),
  }),
  v.object({
    key: v.strictObject({ owner: v.literal('accounts'), kind: v.literal('account'), route, id: resourceId }),
    summary: v.object({ kind: v.literal('account'), value: accountSummary }),
    matchEvidence: v.exactOptional(matchEvidenceSchema),
  }),
  v.strictObject({
    key: v.strictObject({ owner: v.literal('library'), kind: v.literal('collection'), route, id: resourceId }),
    summary: v.strictObject({ kind: v.literal('collection'), value: publicCollectionSummary }),
    matchEvidence: v.exactOptional(matchEvidenceSchema),
  }),
  v.strictObject({
    key: v.strictObject({ owner: v.literal('content'), kind: v.literal('review'), route, id: resourceId }),
    summary: v.strictObject({ kind: v.literal('review'), value: publicReviewSummary }),
    matchEvidence: v.exactOptional(matchEvidenceSchema),
  }),
  v.strictObject({
    key: v.strictObject({ owner: v.literal('templates'), kind: v.literal('template'), route, id: resourceId }),
    summary: v.strictObject({ kind: v.literal('template'), value: publicTemplateSummary }),
    matchEvidence: v.exactOptional(matchEvidenceSchema),
  }),
  v.strictObject({
    key: v.strictObject({ owner: v.literal('community'), kind: v.literal('realm'), route, id: resourceId }),
    summary: v.strictObject({ kind: v.literal('realm'), value: publicRealmSummary }),
    matchEvidence: v.exactOptional(matchEvidenceSchema),
  }),
]);
const count = v.union([
  v.object({
    kind: v.string(),
    value: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(Number.MAX_SAFE_INTEGER)),
    exact: v.literal(true),
  }),
  v.object({
    kind: v.string(),
    value: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(Number.MAX_SAFE_INTEGER)),
    exact: v.literal(false),
  }),
  v.object({ kind: v.string(), unavailable: v.literal(true) }),
]);
const kind = v.object({ id: v.string(), labels: textMap, icon: v.string(), count: v.exactOptional(count) });
const omittedKind = v.strictObject({
  id: v.string(),
  labels: textMap,
  state: v.picklist(['preparing', 'unavailable']),
});
const kinds = v.object({
  values: v.pipe(v.array(kind), v.maxLength(8)),
  omitted: v.exactOptional(v.pipe(v.array(omittedKind), v.maxLength(4))),
  next: v.nullable(v.string()),
});
const positiveKindCount = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(Number.MAX_SAFE_INTEGER));
const catalogueKinds = v.object({
  values: v.pipe(
    v.array(
      v.object({
        value: v.string(),
        label: v.object({ value: v.string(), language: v.string() }),
        icon: v.nullable(v.string()),
        count: v.exactOptional(
          v.union([
            v.object({ value: positiveKindCount, exact: v.literal(true) }),
            v.object({ value: positiveKindCount, exact: v.literal(false) }),
          ]),
        ),
      }),
    ),
    v.maxLength(8),
  ),
  next: v.nullable(v.string()),
}) satisfies v.GenericSchema<NonNullable<NativePage['kinds']>>;
const kindPage = v.object({ kinds, as_of: v.string() });
const directoryPage = v.strictObject({
  kinds: v.strictObject({
    ...kinds.entries,
    values: v.pipe(v.array(v.strictObject({ id: v.string(), labels: textMap, icon: v.string() })), v.maxLength(8)),
  }),
  as_of: v.pipe(v.string(), v.isoTimestamp()),
});
const viewerQuestion = v.strictObject({
  id: resourceId,
  revision: v.pipe(v.number(), v.integer(), v.minValue(1)),
  grain: v.string(),
  scale: v.strictObject({
    min: v.number(),
    max: v.number(),
    displayStep: v.pipe(v.number(), v.integer(), v.minValue(1)),
  }),
  meaning: v.string(),
});
const viewerEntry = v.variant('state', [
  v.strictObject({
    state: v.literal('present'),
    incarnationId: v.nullable(resourceId),
    entryState: v.nullable(v.string()),
    audience: v.picklist(['private', 'public']),
    revision: v.pipe(v.number(), v.integer(), v.minValue(0)),
  }),
  v.strictObject({ state: v.literal('absent') }),
  v.strictObject({ state: v.literal('unavailable'), reason: v.literal('scope') }),
]);
const viewerVote = v.variant('state', [
  v.strictObject({
    state: v.literal('present'),
    questionId: resourceId,
    questionRevision: v.pipe(v.number(), v.integer(), v.minValue(1)),
    audience: v.picklist(['private', 'public']),
    units: v.pipe(v.number(), v.integer()),
    revision: v.pipe(v.number(), v.integer(), v.minValue(1)),
  }),
  v.strictObject({
    state: v.literal('absent'),
    questionId: resourceId,
    questionRevision: v.pipe(v.number(), v.integer(), v.minValue(1)),
  }),
  v.strictObject({ state: v.literal('unavailable'), reason: v.picklist(['scope', 'question']) }),
]);
const viewerFact = v.strictObject({
  rowKey: v.string(),
  subjectId: resourceId,
  resolvedSubjectId: v.exactOptional(resourceId),
  entry: viewerEntry,
  vote: viewerVote,
});
const viewerFacts = v.union([
  v.null(),
  v.strictObject({
    state: v.literal('current'),
    question: v.nullable(viewerQuestion),
    rows: v.pipe(v.array(viewerFact), v.maxLength(100)),
  }),
  v.strictObject({
    state: v.literal('unavailable'),
    reason: v.picklist(['identity', 'currentness', 'response_limit']),
    retryable: v.boolean(),
  }),
]);
const page = v.object({
  realmEntries: v.exactOptional(realmEntryPage),
  hits: v.pipe(v.array(hit), v.maxLength(100)),
  kinds,
  applicability: v.exactOptional(
    v.strictObject({
      type: v.picklist(['all', 'partial', 'none', 'unknown']),
      statement: v.picklist(['all', 'partial', 'none', 'unknown']),
    }),
  ),
  next: v.nullable(v.string()),
  as_of: v.string(),
  freshness,
  viewerFacts: v.exactOptional(viewerFacts),
  collectionFollows: v.exactOptional(collectionFollows),
  accountFollows: v.exactOptional(collectionFollows),
  emptyRecovery: v.exactOptional(emptyRecovery),
});

export type DiscoveryPage = v.InferOutput<typeof page>;
export type EmptyRecovery = NonNullable<DiscoveryPage['emptyRecovery']>;
export type CatalogueSearchPage = v.InferOutput<typeof cataloguePage> & { kinds?: DiscoveryKinds };
export type DiscoveryKinds = v.InferOutput<typeof kinds>;
export type DiscoveryHit = DiscoveryPage['hits'][number];
export type DiscoveryCreditMatch = v.InferOutput<typeof creditMatch>;
export type AccountDiscoverySummary = v.InferOutput<typeof accountSummary>;
export type PublicCollectionSummary = v.InferOutput<typeof publicCollectionSummary>;
export type PublicReviewSummary = v.InferOutput<typeof publicReviewSummary>;
export type PublicRealmSummary = v.InferOutput<typeof publicRealmSummary>;
export type PublicDiscoveryHit = Extract<
  DiscoveryHit,
  { summary: { kind: 'collection' | 'review' | 'realm' | 'template' } }
>;
export type DiscoveryViewerFact = v.InferOutput<typeof viewerFact>;
export type DiscoveryViewerQuestion = v.InferOutput<typeof viewerQuestion>;
export type DiscoveryRequest = Parameters<KernelClient['subjects']['$search']['post']>[0] & {
  representation: 'discovery-v1';
  languages: string[];
  spoilerThreshold?: 0 | 1 | 2;
};
export type DiscoveryState =
  | {
      status:
        | 'loading'
        | 'unavailable'
        | 'not-ready'
        | 'preparing'
        | 'closed'
        | 'restart'
        | 'invalid'
        | 'unsupported'
        | 'denied';
      retryAt?: number;
    }
  | { status: 'ready'; page: DiscoveryPage };

export function discoveryKey(hit: DiscoveryHit): string {
  const { owner, kind, route, id } = hit.key;
  return JSON.stringify([owner, kind, route, id]);
}

function normalizeMissingEvidence(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const pageValue = value as Record<string, unknown>;
  const normalizeHit = (raw: unknown) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
    const hit = raw as Record<string, unknown>;
    if (hit.matchEvidence !== undefined) return hit;
    const summary = hit.summary as { kind?: unknown } | null | undefined;
    const semantic = summary?.kind === 'subject';
    return { ...hit, matchEvidence: semantic ? { state: 'unavailable' } : { state: 'unsupported' } };
  };
  if (Array.isArray(pageValue.hits)) return { ...pageValue, hits: pageValue.hits.map(normalizeHit) };
  return value;
}

/** Retain native order and full owner-kind-route-id identity. Incomplete owner summaries fail the whole page. */
export function parseDiscoveryPage(value: unknown): DiscoveryPage | undefined {
  const parsed = v.safeParse(page, normalizeMissingEvidence(value));
  if (!parsed.success) return;
  const result = { ...parsed.output, freshness: resultFreshness(parsed.output.freshness, parsed.output.as_of) };
  if (result.emptyRecovery && new TextEncoder().encode(JSON.stringify(result.emptyRecovery)).byteLength > 16_384)
    return;
  if (!evidencePageWithinLimit(result.hits.map((hit) => hit.matchEvidence ?? { state: 'unavailable' }))) return;
  let reviewBytes = 0;
  const hits: DiscoveryPage['hits'] = result.hits.map((hit) => {
    if (hit.summary.kind !== 'subject' || !('workContext' in hit) || hit.workContext === undefined) return hit;
    const context = admitWorkContext(hit.workContext, hit.summary.value);
    if (context) return { ...hit, workContext: context };
    const { workContext: _retiredContext, ...currentHit } = hit;
    return currentHit;
  });
  result.hits = hits;
  for (const hit of result.hits) {
    if (hit.key.id !== hit.summary.value.id) return;
    const matchEvidence = hit.matchEvidence ?? {
      state: hit.summary.kind === 'subject' ? 'unavailable' : 'unsupported',
    };
    if (!currentEvidenceMatches(matchEvidence, hit.key.id)) return;
    switch (hit.summary.kind) {
      case 'subject':
        if (hit.key.owner !== 'semantic' || hit.key.kind !== hit.summary.value.type) return;
        const subject = hit as Extract<DiscoveryHit, { summary: { kind: 'subject' } }>;
        if (subject.bookTags && hit.key.kind !== 'schema:Book') return;
        if (subject.editionDetails && hit.key.kind !== 'bf:Instance') return;
        if (subject.facts && Object.keys(subject.facts).length > 4) return;
        const contexts = subject.contexts;
        if (contexts && [contexts.credits, contexts.appearances].some((list) => list.next && list.items.length !== 3))
          return;
        break;
      case 'account':
        if (hit.key.owner !== 'accounts' || hit.key.kind !== 'account' || matchEvidence.state !== 'unsupported') return;
        if (hit.summary.value.context) {
          const context = hit.summary.value.context;
          if (
            new TextEncoder().encode(JSON.stringify(context)).byteLength > 8192 ||
            (context.biography.state === 'available' &&
              new TextEncoder().encode(context.biography.text).byteLength > 1024)
          )
            return;
        }
        break;
      case 'collection':
        if (
          hit.key.owner !== 'library' ||
          hit.key.kind !== 'collection' ||
          matchEvidence.state !== 'unsupported' ||
          hit.summary.value.card.id !== hit.key.id ||
          hit.summary.value.card.title !== hit.summary.value.title ||
          hit.summary.value.card.description !== hit.summary.value.description ||
          new TextEncoder().encode(
            JSON.stringify({ curator: hit.summary.value.card.curator, preview: hit.summary.value.card.preview }),
          ).byteLength > 4096 ||
          (hit.summary.value.card.curator.state === 'available' &&
            hit.summary.value.card.curator.destination !== null &&
            !/^\/@[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(hit.summary.value.card.curator.destination)) ||
          (hit.summary.value.card.preview.state === 'available' &&
            new Set(hit.summary.value.card.preview.members.map((member) => member.id)).size !==
              hit.summary.value.card.preview.members.length)
        )
          return;
        break;
      case 'review':
        if (
          hit.key.owner !== 'content' ||
          hit.key.kind !== 'review' ||
          hit.summary.value.kind !== 'review' ||
          !validReviewContextBinding(hit.summary.value) ||
          matchEvidence.state !== 'unsupported'
        )
          return;
        if (hit.summary.value.searchContext) {
          reviewBytes += new TextEncoder().encode(JSON.stringify(hit.summary.value.searchContext)).byteLength;
          if (reviewBytes > 128 * 1024) return;
        }
        break;
      case 'template':
        if (
          hit.key.owner !== 'templates' ||
          hit.key.kind !== 'template' ||
          hit.key.route !== Number.parseInt(hit.key.id.slice(24, 28), 16) ||
          matchEvidence.state !== 'unsupported'
        )
          return;
        break;
      case 'realm':
        if (hit.key.owner !== 'community' || hit.key.kind !== 'realm' || matchEvidence.state !== 'unsupported') return;
        break;
    }
  }
  if (result.collectionFollows?.state === 'current') {
    const rows = result.collectionFollows.rows;
    const collections = result.hits.flatMap((hit) =>
      hit.summary.kind === 'collection' ? [hit.summary.value.card] : [],
    );
    const accountRoute = Number.parseInt(result.collectionFollows.accountId.slice(24, 28), 16);
    if (
      !Number.isFinite(accountRoute) ||
      accountRoute >>> 4 !== result.collectionFollows.partition ||
      rows.length !== collections.length ||
      rows.some((row, index) => {
        const card = collections[index]!;
        return (
          row.targetType !== 'collection' || row.targetId !== card.id || row.source !== collectionFollowSource(card)
        );
      })
    )
      return;
  }
  if (result.accountFollows?.state === 'current') {
    const follows = result.accountFollows;
    const targets = result.hits.flatMap((hit) =>
      hit.summary.kind === 'account' && hit.summary.value.context?.followTarget.state === 'available'
        ? [hit.summary.value.context.followTarget]
        : [],
    );
    const home = Number.parseInt(follows.accountId.slice(24, 28), 16);
    if (
      home >>> 4 !== follows.partition ||
      follows.rows.length !== targets.length ||
      new Set(targets.map((target) => target.id)).size !== targets.length ||
      follows.rows.some(
        (row, index) =>
          row.targetType !== 'subject' || row.targetId !== targets[index]!.id || row.source !== targets[index]!.source,
      )
    )
      return;
  }
  const realms = result.hits.filter((hit) => hit.summary.kind === 'realm');
  for (const hit of realms) {
    if (hit.summary.kind !== 'realm') continue;
    const value = hit.summary.value,
      presentation = value.presentation;
    if (
      presentation &&
      (presentation.identity.id !== value.id ||
        (presentation.visibility === 'protected' &&
          (presentation.joinPolicy === 'open' || presentation.avatar.state !== 'none')) ||
        (presentation.avatar.state === 'available' && presentation.avatar.realmId !== value.id))
    )
      return;
  }
  if (result.realmEntries) {
    if (
      result.realmEntries.rows.length !== realms.length ||
      new TextEncoder().encode(JSON.stringify(result.realmEntries)).byteLength > 65536
    )
      return;
    for (const [index, row] of result.realmEntries.rows.entries()) {
      const hit = realms[index]!;
      if (hit.summary.kind !== 'realm') return;
      const value = hit.summary.value;
      if (
        !value.presentation ||
        row.id !== hit.key.id ||
        (row.destination.kind === 'realm' &&
          (row.destination.realmId !== value.id || row.destination.address !== value.address)) ||
        (row.entry === 'allowed' && row.destination.kind === 'unavailable') ||
        (row.entry === 'preview') !== (value.presentation.visibility === 'protected') ||
        (value.presentation.joinPolicy !== 'open' && (row.admission === 'allowed' || row.admission === 'sign-in')) ||
        (row.entry === 'preview'
          ? row.destination.kind !== 'realm' || row.admission !== 'unavailable' || row.follow.state !== 'unavailable'
          : result.realmEntries.reader === null
            ? row.follow.state !== 'sign-in'
            : row.follow.state === 'sign-in' || (row.follow.state === 'current' && row.follow.action === 'sign-in'))
      )
        return;
    }
  }
  if (result.viewerFacts && result.viewerFacts !== null && result.viewerFacts.state === 'current') {
    const subjects = result.hits.filter((hit) => hit.summary.kind === 'subject');
    if (
      result.viewerFacts.rows.length !== subjects.length ||
      result.viewerFacts.rows.some(
        (row, index) => row.subjectId !== subjects[index]!.key.id || row.rowKey !== discoveryKey(subjects[index]!),
      )
    )
      return;
    for (const row of result.viewerFacts.rows) {
      if (row.vote.state === 'unavailable') continue;
      const question = result.viewerFacts.question;
      if (!question || row.vote.questionId !== question.id || row.vote.questionRevision !== question.revision) return;
      if (
        row.vote.state === 'present' &&
        (row.vote.units < question.scale.min ||
          row.vote.units > question.scale.max ||
          (row.vote.units - question.scale.min) % question.scale.displayStep !== 0)
      )
        return;
    }
  }
  if (new Set(result.hits.map(discoveryKey)).size !== result.hits.length || !validKinds(result.kinds)) return;
  return result;
}

function validKinds(value: DiscoveryKinds): boolean {
  const available = new Set(value.values.map((kind) => kind.id));
  const omitted = value.omitted ?? [];
  return (
    available.size === value.values.length &&
    new Set(omitted.map((kind) => kind.id)).size === omitted.length &&
    omitted.every((kind) => !available.has(kind.id)) &&
    value.values.every((kind) => !kind.count || kind.count.kind === kind.id)
  );
}

/**
 * Preserve native order and nullable summaries. Incoherent evidence or repeated rendered keys
 * make the whole catalogue page unavailable without synthesizing or fetching replacement rows.
 */
export function parseCatalogueSearchPage(value: unknown): CatalogueSearchPage | undefined {
  let directory: DiscoveryKinds | undefined;
  if (value !== null && typeof value === 'object' && !Array.isArray(value) && 'kinds' in value) {
    const parsedKinds = v.safeParse(catalogueKinds, value.kinds);
    if (!parsedKinds.success) return;
    directory = {
      next: parsedKinds.output.next,
      values: parsedKinds.output.values.map(({ value: id, label, icon, count }) => ({
        id,
        labels: { [label.language]: label.value },
        icon: icon ?? 'catalogue',
        ...(count ? { count: { kind: id, ...count } } : {}),
      })),
    };
    if (!validKinds(directory)) return;
  }
  const parsed = v.safeParse(cataloguePage, value);
  if (!parsed.success) return;
  if (
    parsed.output.emptyRecovery &&
    new TextEncoder().encode(JSON.stringify(parsed.output.emptyRecovery)).byteLength > 16_384
  )
    return;

  const { subjects } = parsed.output;
  if (!evidencePageWithinLimit(subjects.map((hit) => hit.matchEvidence))) return;
  if (new Set(subjects.map(({ type, id }) => `${type}:${id}`)).size !== subjects.length) return;
  return { ...parsed.output, ...(directory ? { kinds: directory } : {}) };
}

function problemCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return;
  if ('code' in error && typeof error.code === 'string') return error.code;
  return 'value' in error ? problemCode(error.value) : undefined;
}

type Failure = Exclude<DiscoveryState, { status: 'ready' }>;
export function discoveryFailure(status: number, error: unknown): Failure {
  const code = problemCode(error);
  if (status === 409) return { status: 'restart' };
  if (code === 'platform_closed') return { status: 'closed' };
  if (status === 503 && (code === 'index_not_ready' || code === 'semantic_not_ready')) return { status: 'not-ready' };
  if (status === 202 || (status === 503 && code === 'preparing')) return { status: 'preparing' };
  if (status === 401 || status === 403) return { status: 'denied' };
  if (status === 422) return { status: 'unsupported' };
  if (status === 400) return { status: 'invalid' };
  return { status: 'unavailable' };
}

type Response = { status: number; data?: unknown; error?: unknown; headers?: HeadersInit | undefined };
export type DiscoverySender = (request: DiscoveryRequest) => Promise<Response>;

/** Only ranked queries with a submitted cursor may restart here. */
async function readDiscoveryPage(
  request: DiscoveryRequest,
  send: DiscoverySender,
  restartRating: boolean,
): Promise<{ discovery: DiscoveryState; restarted: boolean }> {
  try {
    const { response, restarted } =
      restartRating && request.sort === 'rating'
        ? await readSearchPage(request, send)
        : { response: await send(request), restarted: false };
    if (response.error || response.status !== 200) {
      const discovery = discoveryFailure(response.status, response.error ?? response.data);
      if (discovery.status === 'preparing' || discovery.status === 'not-ready') {
        const deadline = parseRetryAfterDeadline(new Headers(response.headers ?? {}).get('retry-after'), Date.now());
        if (deadline !== undefined) discovery.retryAt = deadline;
      }
      return { discovery, restarted };
    }
    const result = parseDiscoveryPage(response.data);
    return { discovery: result ? { status: 'ready', page: result } : { status: 'unavailable' }, restarted };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error;
    return { discovery: { status: isPlatformClosedError(error) ? 'closed' : 'unavailable' }, restarted: false };
  }
}

export function readDiscovery(
  request: DiscoveryRequest,
  send: DiscoverySender,
  { restartRating = true }: { restartRating?: boolean } = {},
) {
  return readDiscoveryPage(request, send, restartRating);
}

/** Mutation reconciliation reads exactly one complete native page. A retired cut requires an explicit restart. */
export async function readDiscoveryMutationPage(
  request: DiscoveryRequest,
  send: (request: DiscoveryRequest, signal: AbortSignal) => ReturnType<DiscoverySender>,
  signal: AbortSignal,
): Promise<DiscoveryState> {
  signal.throwIfAborted();
  const result = await readDiscoveryPage(request, (body) => send(body, signal), false);
  signal.throwIfAborted();
  return result.discovery;
}

export type DiscoveryKindsState =
  | (Failure & { retryable?: boolean })
  | { status: 'ready'; kinds: DiscoveryKinds; asOf: string };

/** A kind cursor traverses the same admitted request independently of the hit cursor. */
export async function readDiscoveryKinds(
  request: DiscoveryRequest,
  cursor: string,
  send: DiscoverySender,
): Promise<DiscoveryKindsState> {
  const { cursor: _hitCursor, kindPage: previous, ...conditions } = request;
  return readKindMetadata(
    cursor,
    () => send({ ...conditions, kindPage: { limit: previous?.limit ?? 8, cursor } }),
    kindPage,
  );
}

/** A filter picker needs the configured choices independently of any result population. */
export function readDiscoveryKindDirectory(languages: string[], cursor: string | undefined, send: DiscoverySender) {
  return readKindMetadata(
    cursor,
    () =>
      send({
        representation: 'discovery-v1',
        languages,
        kindPage: { metadataOnly: true, limit: 8, ...(cursor === undefined ? {} : { cursor }) },
      }),
    directoryPage,
  );
}

async function readKindMetadata(
  cursor: string | undefined,
  send: () => Promise<Response>,
  schema: v.GenericSchema<{ kinds: DiscoveryKinds; as_of: string }>,
): Promise<DiscoveryKindsState> {
  try {
    const response = await send();
    if (response.error || response.status !== 200) {
      const failure = discoveryFailure(response.status, response.error ?? response.data);
      return failure.status === 'unavailable' ? { ...failure, retryable: true } : failure;
    }
    const parsed = v.safeParse(schema, response.data);
    if (
      !parsed.success ||
      !validKinds(parsed.output.kinds) ||
      parsed.output.kinds.next === cursor ||
      (parsed.success && parsed.output.kinds.next !== null && parsed.output.kinds.values.length === 0)
    )
      return { status: 'unavailable', retryable: false };
    return {
      status: 'ready',
      kinds: {
        values: parsed.output.kinds.values.map(({ count: _count, ...metadata }) => metadata),
        ...(parsed.output.kinds.omitted ? { omitted: parsed.output.kinds.omitted } : {}),
        next: parsed.output.kinds.next,
      },
      asOf: parsed.output.as_of,
    };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error;
    if (isPlatformClosedError(error)) return { status: 'closed' };
    if (error instanceof TypeError) return { status: 'unavailable', retryable: true };
    throw error;
  }
}

export function isCatalogueHit(hit: DiscoveryHit): hit is Extract<DiscoveryHit, { summary: { kind: 'subject' } }> {
  return hit.summary.kind === 'subject';
}

export function isAccountHit(hit: DiscoveryHit): hit is Extract<DiscoveryHit, { summary: { kind: 'account' } }> {
  return hit.summary.kind === 'account';
}

export function isPublicDiscoveryHit(hit: DiscoveryHit): hit is PublicDiscoveryHit {
  return (
    hit.summary.kind === 'collection' ||
    hit.summary.kind === 'review' ||
    hit.summary.kind === 'realm' ||
    hit.summary.kind === 'template'
  );
}
