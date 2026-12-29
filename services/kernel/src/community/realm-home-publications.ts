import { memoizedValue } from '../memoized.ts';
import { t } from 'elysia';
import { AccessUnavailableError, requireAccessDeadline } from '../access/unavailable.ts';
import { SubjectSummarySchema } from '../semantic/adapters/public-summary-schema.ts';
import { readSubjectSummaryObservation } from './domain-ports.ts';
import type { SubjectSummary } from '../semantic/summaries.ts';
import { REALM_CATEGORY_KEYS, realmCategoryMatches, type RealmCategory } from './realm-categories.ts';
import { readRealmCategoryIdentity } from './realm-category-identity.ts';
import {
  preparePublicationPage,
  type PublicationDependencies,
  type PublicationHead,
  type PublicationReadContext,
} from './publication.ts';

export const REALM_HOME_PUBLICATION_LIMIT = 12;
export type RealmHomePublication = Readonly<{ publication: PublicationHead; summary: SubjectSummary }>;
export type RealmHomePublicationPage = Readonly<{
  items: readonly RealmHomePublication[];
  next: string | null;
  category?: Readonly<{ id: string; key: RealmCategory }>;
}>;

const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
function categoryKeySchema() {
  return memoizedValue(categoryKeySchema, () =>
    t.Unsafe<RealmCategory>(t.Union(REALM_CATEGORY_KEYS.map((key) => t.Literal(key)))),
  );
}
export function RealmHomePublicationQuerySchema() {
  return memoizedValue(RealmHomePublicationQuerySchema, () =>
    t.Object(
      {
        cursor: t.Optional(t.String({ maxLength: 4096 })),
        languages: t.Optional(t.Array(t.String({ minLength: 1, maxLength: 64 }), { maxItems: 16 })),
        category: t.Optional(categoryKeySchema()),
      },
      closed,
    ),
  );
}
export function RealmHomePublicationPageSchema() {
  return memoizedValue(RealmHomePublicationPageSchema, () =>
    t.Object(
      {
        items: t.Array(
          t.Object(
            {
              publication: t.Object(
                {
                  realmId: id,
                  subjectId: id,
                  publicationId: id,
                  verdict: t.Literal('adopt'),
                  subjectRevisionId: t.Null(),
                  publishedAt: t.String({ format: 'date-time' }),
                },
                closed,
              ),
              summary: SubjectSummarySchema,
            },
            closed,
          ),
          { maxItems: REALM_HOME_PUBLICATION_LIMIT },
        ),
        next: t.Union([t.String(), t.Null()]),
        category: t.Optional(t.Object({ id, key: categoryKeySchema() }, closed)),
      },
      closed,
    ),
  );
}

type RealmHomePublicationQuery = {
  cursor?: string;
  languages?: readonly string[];
  category?: RealmCategory;
};

/** Home and category pages hydrate one indexed window of up to twelve adopted heads.
 * Sparse windows advance by the final examined head so current Subject type and
 * access can be applied without an unbounded scan or a copied type index.
 */
export function createRealmHomePublicationObservationReader(deps: PublicationDependencies) {
  return async (
    realmId: string,
    context: PublicationReadContext,
    query: RealmHomePublicationQuery = {},
  ): Promise<RealmHomePublicationObservation | null> => {
    requireAccessDeadline(context.deadline);
    const selection = await preparePublicationPage(
      deps,
      realmId,
      context,
      {
        limit: REALM_HOME_PUBLICATION_LIMIT,
        ...(query.cursor === undefined ? {} : { cursor: query.cursor }),
      },
      query.category,
    );
    if (!selection) return null;
    const categoryKey = query.category;
    const category =
      categoryKey === undefined
        ? null
        : await readRealmCategoryIdentity(deps.pool, realmId, categoryKey, context.deadline);
    if (categoryKey !== undefined && !category) return null;
    const ids = [...new Set(selection.page.items.map((item) => item.subjectId))];
    const observation = ids.length
      ? await readSubjectSummaryObservation(
          { pool: deps.pool, access: deps.access, routeKey: deps.routeKey, ...context },
          ids,
          { languages: query.languages ?? [] },
        )
      : null;
    // Semantic owns the source/label/media projection and each native home
    // witness. Publication owns exact selected heads and the container binding.
    // Both protocols release their connections before the other authority runs.
    const items: RealmHomePublication[] = [];
    for (const publication of selection.page.items) {
      const summary = observation?.summaries.get(publication.subjectId);
      if (!summary || (categoryKey !== undefined && !realmCategoryMatches(categoryKey, summary))) continue;
      items.push({ publication, summary });
    }
    return {
      page: {
        items,
        next: selection.page.next,
        ...(category ? { category: { id: category.id, key: category.key } } : {}),
      },
      async current() {
        requireAccessDeadline(context.deadline);
        if (observation && !(await observation.current())) return false;
        if (categoryKey !== undefined) {
          const latest = await readRealmCategoryIdentity(deps.pool, realmId, categoryKey, context.deadline);
          if (latest?.id !== category?.id) return false;
        }
        return selection.current();
      },
    };
  };
}

export type RealmHomePublicationObservation = Readonly<{
  page: RealmHomePublicationPage;
  current: () => Promise<boolean>;
}>;

export function createRealmHomePublicationReader(deps: PublicationDependencies) {
  const observe = createRealmHomePublicationObservationReader(deps);
  return async (
    realmId: string,
    context: PublicationReadContext,
    query: RealmHomePublicationQuery = {},
  ): Promise<RealmHomePublicationPage | null> => {
    const observation = await observe(realmId, context, query);
    if (!observation) return null;
    if (!(await observation.current())) throw new AccessUnavailableError('contention');
    requireAccessDeadline(context.deadline);
    return observation.page;
  };
}

export function realmHomePublicationResponse(page: RealmHomePublicationPage) {
  return {
    items: page.items.map(({ publication, summary }) => ({
      publication: { ...publication, publishedAt: new Date(publication.publishedAt).toISOString() },
      summary,
    })),
    next: page.next,
    ...(page.category === undefined ? {} : { category: page.category }),
  };
}
