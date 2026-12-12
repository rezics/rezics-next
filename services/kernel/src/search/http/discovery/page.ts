import { memoizedValue } from '../../../memoized.ts';
import { searchContextBytes } from '../../review-context-schemas.ts';
import { REVIEW_CONTEXT_LIMITS } from '../../review-context.ts';
import { workContextBytes, WORK_CONTEXT_LIMITS } from '../../work-context.ts';
import { FollowDiscoverySchema } from '../../collection-context-http.ts';
import { SearchFreshnessSchema } from '../../search-context.ts';
import { RealmEntryPageSchema } from '../../../community/realm-discovery-entry-contract.ts';
import type { Static } from 'typebox';
import type { DiscoveryPage, DiscoveryUnionHit } from '../../discovery.ts';
import { EmptyRecoverySchema } from '../empty-recovery-schemas.ts';
import { t } from 'elysia';
import { Compile } from 'typebox/compile';
import { closed, continuation, evidenceOf, unavailable } from './primitives.ts';
import {
  viewerFacts,
  admitCollectionFollows,
  admitSubjectViewerFacts,
  admitAccountFollows,
} from './viewer-overlays.ts';
import { SubjectHitSchema, admitSubjectHit } from './subject.ts';
import { AccountHitSchema, admitAccountHit } from './account.ts';
import { CollectionHitSchema, admitCollectionHit } from './collection.ts';
import { ReviewHitSchema, admitReviewHit } from './review.ts';
import { TemplateHitSchema, admitTemplateHit } from './template.ts';
import { RealmHitSchema, admitRealmHit, admitRealmEntries } from './realm.ts';
function count() {
  return memoizedValue(count, () =>
    t.Union([
      t.Object({ kind: t.String(), value: t.Integer({ minimum: 0 }), exact: t.Literal(true) }, closed),
      t.Object({ kind: t.String(), value: t.Integer({ minimum: 1 }), exact: t.Literal(false) }, closed),
      t.Object({ kind: t.String(), unavailable: t.Literal(true) }, closed),
    ]),
  );
}
const applicability = t.Union([t.Literal('all'), t.Literal('partial'), t.Literal('none'), t.Literal('unknown')]);
const PAGE_HITS_LIMIT = 100;
/** The owner-tagged key and non-null native summary close together; no Account Subject shell. */
export function DiscoveryPageSchema() {
  return memoizedValue(DiscoveryPageSchema, () =>
    t.Object(
      {
        realmEntries: t.Optional(RealmEntryPageSchema),
        hits: t.Array(
          t.Union([
            SubjectHitSchema(),
            AccountHitSchema(),
            CollectionHitSchema(),
            ReviewHitSchema(),
            RealmHitSchema(),
            TemplateHitSchema(),
          ]),
          {
            maxItems: PAGE_HITS_LIMIT,
          },
        ),
        kinds: t.Object(
          {
            values: t.Array(
              t.Object(
                {
                  id: t.String(),
                  labels: t.Record(t.String(), t.String()),
                  icon: t.String(),
                  count: t.Optional(count()),
                },
                closed,
              ),
              { maxItems: 8 },
            ),
            omitted: t.Optional(
              t.Array(
                t.Object(
                  {
                    id: t.String(),
                    labels: t.Record(t.String(), t.String()),
                    state: t.Union([t.Literal('preparing'), t.Literal('unavailable')]),
                  },
                  closed,
                ),
                { maxItems: 4 },
              ),
            ),
            next: continuation(),
          },
          closed,
        ),
        applicability: t.Optional(t.Object({ type: applicability, statement: applicability }, closed)),
        next: continuation(),
        as_of: t.String({ format: 'date-time' }),
        freshness: t.Optional(SearchFreshnessSchema),
        viewerFacts: t.Optional(viewerFacts()),
        collectionFollows: t.Optional(FollowDiscoverySchema),
        accountFollows: t.Optional(FollowDiscoverySchema),
        emptyRecovery: t.Optional(EmptyRecoverySchema),
        bookDisclosureChecked: t.Optional(t.Literal(true)),
      },
      closed,
    ),
  );
}

/** A standalone filter directory exposes configured labels independently of population reads. */
export function DiscoveryKindDirectorySchema() {
  return memoizedValue(DiscoveryKindDirectorySchema, () => {
    const { kinds, as_of } = DiscoveryPageSchema().properties;
    const metadata = t.Omit(kinds.properties.values.items, ['count'], closed);
    return t.Object(
      { kinds: t.Object({ ...kinds.properties, values: t.Array(metadata, { maxItems: 8 }) }, closed), as_of },
      closed,
    );
  });
}

export type DiscoveryKindDirectoryHttpPage = Static<ReturnType<typeof DiscoveryKindDirectorySchema>>;
export type DiscoveryHttpPage = Static<ReturnType<typeof DiscoveryPageSchema>>;

function pageEnvelopeCheck() {
  return memoizedValue(pageEnvelopeCheck, () => {
    const fields = DiscoveryPageSchema().properties;
    // Each hit is checked once against its indicated owner's closed schema below.
    return Compile(t.Object({ ...fields, hits: t.Array(t.Unknown(), { maxItems: PAGE_HITS_LIMIT }) }, closed));
  });
}

/** Each family closes its schema and native identity before page/cursor admission. */
export function admitDiscoveryHit(value: unknown): asserts value is DiscoveryUnionHit {
  const kind = (value as { summary?: { kind?: unknown } } | null)?.summary?.kind;
  switch (kind) {
    case 'subject':
      return admitSubjectHit(value);
    case 'account':
      return admitAccountHit(value);
    case 'collection':
      return admitCollectionHit(value);
    case 'review':
      return admitReviewHit(value);
    case 'template':
      return admitTemplateHit(value);
    case 'realm':
      return admitRealmHit(value);
    default:
      return unavailable();
  }
}

/** Run before cursor signing as well as at the wire boundary. Empty pages still carry metadata. */
export function admitDiscoveryPage(value: unknown): asserts value is DiscoveryPage {
  if (!pageEnvelopeCheck().Check(value)) unavailable();
  const page = value as DiscoveryHttpPage;
  const identities = new Set<string>();
  let contextBytes = 0;
  let reviewBytes = 0;
  for (const hit of page.hits) {
    admitDiscoveryHit(hit);
    if (hit.summary.kind === 'review' && hit.summary.value.searchContext) {
      reviewBytes += searchContextBytes(hit.summary.value.searchContext);
      if (reviewBytes > REVIEW_CONTEXT_LIMITS.pageBytes) unavailable();
    }
    if ('workContext' in hit && hit.workContext) contextBytes += workContextBytes(hit.workContext);
    if (contextBytes > WORK_CONTEXT_LIMITS.pageBytes) unavailable();
    const identity = JSON.stringify([hit.key.owner, hit.key.kind, hit.key.route, hit.key.id]);
    if (identities.has(identity)) unavailable();
    identities.add(identity);
  }
  admitCollectionFollows(page);
  admitAccountFollows(page);
  admitRealmEntries(page);
  admitSubjectViewerFacts(page);
  const kinds = new Set<string>();
  for (const kind of page.kinds.values) {
    if (kinds.has(kind.id) || (kind.count && kind.count.kind !== kind.id)) unavailable();
    if (kind.count && 'value' in kind.count && !Number.isSafeInteger(kind.count.value)) unavailable();
    kinds.add(kind.id);
  }
  const omitted = new Set<string>();
  for (const kind of page.kinds.omitted ?? []) {
    if (omitted.has(kind.id) || kinds.has(kind.id)) unavailable();
    omitted.add(kind.id);
  }
}

/** Admit and detach the exact data that can cross the Discovery wire. */
export function discoveryHttpPage(page: DiscoveryPage): DiscoveryHttpPage {
  let wire: DiscoveryPage;
  try {
    wire = structuredClone(page);
  } catch {
    return unavailable();
  }
  admitDiscoveryPage(wire);
  for (const hit of wire.hits) hit.matchEvidence ??= evidenceOf(hit);
  for (const key of ['viewerFacts', 'collectionFollows', 'accountFollows'] as const)
    if (wire[key] === undefined) delete wire[key];
  return wire as DiscoveryHttpPage;
}
