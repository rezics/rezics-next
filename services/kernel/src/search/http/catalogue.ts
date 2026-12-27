import { classifyUnavailability } from '../../access/unavailable.ts';
import { ordinaryGuestCatalogue } from '../../access/anonymous-subject-read.ts';
import { BOOK_TOPIC_PROPERTIES, BOOK_TOPIC_SAMPLE_SIZE } from '../../semantic/book-topics.ts';
import type { CopyWorkListOpening, CopyWorkListPresentationResult } from '../../semantic/copy-work-reader-port.ts';
import { hasQueryAccounting, withBoundedReadOnlyTransaction } from '../../database/pool.ts';
import { composedBookSummaries } from '../composed-book-reads.ts';
import { memoizedValue } from '../../memoized.ts';
import { SearchFreshnessSchema } from '../search-context.ts';
import { chooseLabel } from '../../semantic/language.ts';
import { openBookListPresentationOnSummary, readListPresentationFacts } from '../../semantic/copy-work-application.ts';
import { hasVerifiedReleaseDigest } from '../../semantic/definition-release-read.ts';
import { compileKinds } from '../query.ts';
import {
  canBatchSummaryDecisions,
  prepareSummaryDecisions,
  readSubjectSummaries,
  summaryAuthorization,
  type SubjectSummary,
} from '../../semantic/summaries.ts';
import { CoverSummarySchema, SubjectSummarySchema } from '../../semantic/http/summaries.ts';
import { activeRelease, boundedActiveRelease } from '../../semantic/definitions.ts';
import { deadlineFor, withRequestDeadline } from '../../request/deadline.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { relatedReadEligibility } from '../../semantic/eligibility.ts';
import { routeOf } from '../../route/route.ts';
import { type Access, type AccessCheck, type Actor, type Resource } from '../../request/access.ts';
import { t } from 'elysia';
import type { Static } from 'typebox';
import type { Pool } from 'pg';
import type { PublicSearchPage } from '../service-contract.ts';
import { EmptyRecoverySchema } from './empty-recovery-schemas.ts';
import { MatchEvidenceSchema } from './match-evidence-schema.ts';

const object = { additionalProperties: false } as const;
export const geographicMatch = t.Object(
  { versionId: t.String({ format: 'uuid' }), distanceMeters: t.Optional(t.Number({ minimum: 0 })) },
  object,
);
export const FactSchema = t.Union([
  t.Object(
    { kind: t.Literal('item'), id: t.String({ format: 'uuid' }), labels: t.Record(t.String(), t.String()) },
    object,
  ),
  t.Object(
    {
      kind: t.Literal('time'),
      year: t.Integer(),
      month: t.Optional(t.Integer({ minimum: 1, maximum: 12 })),
      day: t.Optional(t.Integer({ minimum: 1, maximum: 31 })),
    },
    object,
  ),
  t.Object({ kind: t.Literal('quantity'), amount: t.String({ maxLength: 127 }), unit: t.String() }, object),
  t.Object({ kind: t.Literal('code'), value: t.String() }, object),
]);
const publicLabel = t.Object({ value: t.String(), language: t.String() }, object);
const nullableLabel = t.Union([publicLabel, t.Null()]);
function publicImage() {
  return memoizedValue(publicImage, () =>
    t.Union([
      t.Object(
        {
          ...CoverSummarySchema.anyOf[0].properties,
          aspect: t.Object({ width: t.Integer({ minimum: 1 }), height: t.Integer({ minimum: 1 }) }, object),
        },
        object,
      ),
      t.Null(),
    ]),
  );
}
function genericBase() {
  return memoizedValue(genericBase, () =>
    t.Object(
      {
        id: t.String({ format: 'uuid' }),
        kind: t.String(),
        kindLabel: publicLabel,
        title: nullableLabel,
        image: publicImage(),
        url: t.Object({ id: t.String({ format: 'uuid' }), label: nullableLabel }, object),
      },
      object,
    ),
  );
}
const kindPage = t.Object(
  {
    values: t.Array(
      t.Object(
        {
          value: t.String(),
          label: publicLabel,
          icon: t.Union([t.String(), t.Null()]),
          count: t.Optional(t.Object({ value: t.Integer({ minimum: 1 }), exact: t.Boolean() }, object)),
        },
        object,
      ),
      { maxItems: 8 },
    ),
    next: t.Union([t.String(), t.Null()]),
  },
  object,
);
export function searchHit() {
  return memoizedValue(searchHit, () =>
    t.Object(
      {
        id: t.String({ format: 'uuid' }),
        type: t.String(),
        kind: t.String(),
        base: genericBase(),
        labels: t.Record(t.String(), t.String()),
        summary: t.Union([SubjectSummarySchema, t.Null()]),
        matchEvidence: MatchEvidenceSchema,
        geo: t.Optional(geographicMatch),
        descriptions: t.Optional(t.Record(t.String(), t.String())),
        facts: t.Optional(t.Record(t.String(), t.Array(FactSchema))),
        figure: t.Ref('PublicFigure'),
      },
      object,
    ),
  );
}
export function searchResponse() {
  return memoizedValue(searchResponse, () =>
    t.Object(
      {
        subjects: t.Array(searchHit()),
        kinds: t.Optional(kindPage),
        next: t.Union([t.String(), t.Null()]),
        as_of: t.String({ format: 'date-time' }),
        freshness: t.Optional(SearchFreshnessSchema),
        emptyRecovery: t.Optional(EmptyRecoverySchema),
      },
      object,
    ),
  );
}
export type SearchHttpBase = Static<ReturnType<typeof genericBase>>;
export type SearchHttpResponse = Omit<PublicSearchPage, 'subjects'> & {
  emptyRecovery?: Static<typeof EmptyRecoverySchema>;
  subjects: (PublicSearchPage['subjects'][number] & {
    summary: SubjectSummary | null;
    kind: string;
    base: SearchHttpBase;
  })[];
};

function catalogueExpired(): ProblemError {
  return new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
}

function requireCatalogueTime(deadline: number): void {
  if (!Number.isFinite(deadline) || Date.now() >= deadline) throw catalogueExpired();
}

async function completeCatalogue<T>(deadline: number | undefined, read: (deadline: number) => Promise<T>): Promise<T> {
  const requested = deadline ?? deadlineFor(10_000);
  requireCatalogueTime(requested);
  const original = Math.min(requested, deadlineFor(Math.max(1, requested - Date.now())));
  requireCatalogueTime(original);
  return withRequestDeadline(original, async () => {
    const result = await read(original);
    requireCatalogueTime(original);
    return result;
  });
}

/** Shared native summary hydration for catalogue and suggestion responses. */
export function createCatalogueResponseAdapter({ pool, routeKey }: { pool: Pool; routeKey: Uint8Array }) {
  const readActiveRelease = (deadline: number) => boundedActiveRelease(pool, deadline, catalogueExpired);

  async function readAllowedSubjects(
    ids: readonly string[],
    deadline: number,
    authorize: (resource: Resource) => Promise<AccessCheck>,
    authority?: { access: Access; actor: Actor },
  ): Promise<ReadonlyMap<string, boolean>> {
    const keys = [...new Set(ids)];
    if (authority?.access.prepareReadDecisions) {
      const read = await prepareSummaryDecisions({ ...authority, pool, deadline });
      return withBoundedReadOnlyTransaction(pool, deadline, (client) => read(client, keys));
    }
    const checks: [string, AccessCheck][] = [];
    for (const id of keys) {
      const route = routeOf(id)!;
      const resource = { route, id };
      checks.push([id, await authorize({ ...resource, eligibility: relatedReadEligibility(resource, keys) })]);
    }
    return withBoundedReadOnlyTransaction(pool, deadline, async (client) => {
      const allowed = new Map<string, boolean>();
      for (const [id, check] of checks) allowed.set(id, await check(client));
      return allowed;
    });
  }

  /** Optional topics can spend only the time left after credits and the reserve for Search's closing proof. */
  async function readBookTopics(
    ids: string[],
    languages: readonly string[],
    release: { digest: string; head: number },
    authority: { access: Access; actor: Actor },
    original: number,
    available: () => boolean,
  ) {
    const deadline = Date.now() + 150;
    if (
      !ids.length ||
      original - deadline < 600 ||
      !available() ||
      hasQueryAccounting(pool) ||
      pool.waitingCount > 0 ||
      pool.totalCount - pool.idleCount >= (pool.options.max ?? 10) - 1
    )
      return;
    // Draw evenly from the admitted order. A rejected or unlabelled topic cannot trigger another seek.
    const width = Math.min(BOOK_TOPIC_SAMPLE_SIZE, ids.length);
    const sample = Array.from({ length: width }, (_, index) => ids[Math.floor((index * ids.length) / width)]!);
    try {
      const result = await readListPresentationFacts(
        { pool, routeKey, ...authority, deadline, coLocatedHomes: true },
        sample,
        { languages, bookTopics: { digest: release.digest, head: release.head } },
      );
      if (Date.now() < deadline && available()) return result;
    } catch (error) {
      if (classifyUnavailability(error)) return;
      if (
        error instanceof ProblemError &&
        ['semantic_not_ready', 'deadline_exceeded', 'overloaded'].includes(error.code)
      )
        return;
      throw error;
    }
  }

  async function fill<T extends { subjects: { id: string; type: string; labels: Record<string, string> }[] }>(
    page: T,
    authorize: (resource: Resource) => Promise<AccessCheck>,
    languages: readonly string[] = [],
    active: Awaited<ReturnType<typeof activeRelease>> | undefined = undefined,
    options: {
      deadline?: number;
      authority?: { access: Access; actor: Actor };
      bookPage?: object;
      bookIdentity?: boolean;
      /** Only the standalone native Books route can opt into this Summary observation. */
      shareBookOpening?: boolean;
      topicSample?: () => boolean;
    } = {},
  ): Promise<Omit<T, 'subjects'> & { subjects: (T['subjects'][number] & { summary: SubjectSummary | null })[] }> {
    return completeCatalogue(options.deadline, async (original) => {
      // Close metadata custody before native SubjectReading prepares authorization and owns its snapshot.
      const release = active === undefined ? await readActiveRelease(original) : active;
      requireCatalogueTime(original);
      const ids = page.subjects.map((subject) => subject.id);
      const read = async (ids: readonly string[], deadline: number) => {
        if (!release) return new Map<string, SubjectSummary | null>();
        const authority = options.authority;
        // Prepare request authority once per summary attempt and verify the selected IDs on its snapshot.
        const prepareBatch = authority?.access.prepareReadDecisions
          ? () => prepareSummaryDecisions({ ...authority, pool, deadline })
          : undefined;
        return readSubjectSummaries(
          {
            client: pool,
            pool,
            routeKey,
            deadline,
            release: release.release,
            authorize: summaryAuthorization(async (id, batch) => {
              requireCatalogueTime(deadline);
              const route = routeOf(id)!;
              const check = await authorize({ route, id, eligibility: relatedReadEligibility({ route, id }, batch) });
              requireCatalogueTime(deadline);
              return check;
            }, prepareBatch),
          },
          ids,
          { languages },
        );
      };
      const batch =
        options.bookPage && release
          ? composedBookSummaries({
              owner: options.bookPage,
              release: release.digest,
              languages,
              ids,
              deadline: original,
              read,
            })
          : undefined;
      const list =
        options.bookIdentity && options.authority
          ? { pool, routeKey, ...options.authority, deadline: original, coLocatedHomes: true as const }
          : undefined;
      const listOptions = { ...(languages.length ? { languages } : {}), bookCounts: [] as const };
      let opening: CopyWorkListOpening | undefined;
      let summaries: ReadonlyMap<string, SubjectSummary | null>;
      if (
        options.shareBookOpening &&
        !options.bookPage &&
        !options.topicSample &&
        list &&
        active &&
        ids.length > 0 &&
        ids.length <= 100 &&
        new Set(ids).size === ids.length &&
        page.subjects.every((row) => row.type === 'schema:Book' && !('facts' in row) && routeOf(row.id) !== null) &&
        !hasQueryAccounting(pool) &&
        canBatchSummaryDecisions(list) &&
        ordinaryGuestCatalogue(list.access, list.actor) &&
        Number.isSafeInteger(active.head) &&
        active.head > 0 &&
        hasVerifiedReleaseDigest(active.release, active.digest)
      ) {
        summaries = await readSubjectSummaries(
          {
            ...list,
            expectedBookRelease: {
              digest: active.digest,
              head: active.head,
              stale: () => new ProblemError('search_restart_required'),
            },
          },
          ids,
          {
            languages,
            async observeBookSummaries(rows) {
              if (ids.every((id) => rows.get(id)?.id === id && rows.get(id)?.type === 'schema:Book'))
                opening = await openBookListPresentationOnSummary(list, ids, listOptions);
            },
          },
        );
      } else {
        summaries = await (batch ?? read(ids, original));
      }
      // Ranked candidates can contain terms alone. Use only disclosed originals for display facts.
      // Summary has released its lease. Foreign owners and the independent List close run only now.
      async function readIdentities() {
        if (!list) return;
        try {
          if (opening) {
            const visit = await opening();
            return (await visit.finish()) ?? undefined;
          }
          const books = page.subjects.flatMap(({ id, type }) => {
            const summary = summaries.get(id);
            return (type === 'schema:Book' || type === 'bf:Instance') && summary?.id === id && summary.type === type
              ? [id]
              : [];
          });
          if (!books.length) return;
          return await readListPresentationFacts(list, books, listOptions);
        } catch (error) {
          // A changing optional credit must not hide an otherwise readable result.
          if (error instanceof ProblemError && error.code === 'semantic_not_ready') return;
          throw error;
        }
      }
      const identities = await readIdentities();
      let topics: CopyWorkListPresentationResult | undefined;
      if (
        options.topicSample &&
        !options.bookPage &&
        options.authority?.actor.kind === 'anonymous' &&
        release &&
        identities &&
        page.subjects.length <= 20
      ) {
        const eligible = page.subjects.flatMap((subject) => {
          const identity = identities.get(subject.id);
          return subject.type === 'schema:Book' &&
            !('facts' in subject) &&
            identity?.id === subject.id &&
            Object.keys(identity.facts).length < 4
            ? [subject.id]
            : [];
        });
        topics = await readBookTopics(eligible, languages, release, options.authority, original, options.topicSample);
      }
      return {
        ...page,
        subjects: page.subjects.map((subject) => {
          const row = { ...subject, summary: summaries.get(subject.id) ?? null };
          const identity = identities?.get(subject.id);
          if (identity?.id !== subject.id || 'facts' in subject) return row;
          const facts = Object.fromEntries(
            Object.entries(identity.facts).filter(
              ([property]) =>
                property === 'schema:author' ||
                property === 'schema:datePublished' ||
                (subject.type === 'bf:Instance' && property === 'schema:exampleOfWork') ||
                property === 'rezics:characterCount' ||
                property === 'rezics:chapterCount' ||
                property === 'schema:wordCount',
            ),
          );
          const topic = topics?.get(subject.id);
          if (topic?.id === subject.id) {
            for (const property of BOOK_TOPIC_PROPERTIES) {
              if (Object.keys(facts).length >= 4) break;
              const value = topic.facts[property]?.[0];
              if (value?.kind === 'item') facts[property] = [value];
            }
          }
          return Object.keys(facts).length ? { ...row, facts } : row;
        }),
      };
    });
  }
  function publicBases<
    T extends {
      subjects: { id: string; type: string; labels: Record<string, string>; summary: SubjectSummary | null }[];
    },
  >(
    page: T,
    languages: readonly string[],
    active: Awaited<ReturnType<typeof activeRelease>>,
  ): Omit<T, 'subjects'> & {
    subjects: (T['subjects'][number] & { kind: string; base: SearchHttpBase })[];
  } {
    return {
      ...page,
      subjects: page.subjects.map((subject) => {
        const title = subject.summary?.label ?? chooseLabel(subject.labels, languages) ?? null;
        return {
          ...subject,
          kind: subject.type,
          base: {
            id: subject.id,
            kind: subject.type,
            kindLabel: active
              ? compileKinds(active.release, active.digest).label(subject.type, languages)
              : { value: subject.type, language: 'und' },
            title,
            image: subject.summary?.cover
              ? {
                  ...subject.summary.cover,
                  aspect: { width: subject.summary.cover.width, height: subject.summary.cover.height },
                }
              : null,
            url: { id: subject.id, label: title },
          },
        };
      }),
    };
  }

  async function renderSelected(
    subjects: readonly string[],
    authorize: (resource: Resource) => Promise<AccessCheck>,
    languages: readonly string[] = [],
    active: Awaited<ReturnType<typeof activeRelease>> | undefined = undefined,
    deadline?: number,
  ) {
    return completeCatalogue(deadline, async (original) => {
      const release = active === undefined ? await readActiveRelease(original) : active;
      const filled = await fill(
        { subjects: selectedCataloguePublicationShells(subjects) },
        authorize,
        languages,
        release,
        { deadline: original },
      );
      return publicBases(filled, languages, release);
    });
  }

  return { fill, publicBases, readAllowedSubjects, renderSelected };
}

/** Stored selected A identities become catalogue shells; a later working B is not in this list. */
export function selectedCataloguePublicationShells(ids: readonly string[]): {
  id: string;
  type: string;
  labels: Record<string, string>;
}[] {
  return ids.map((id) => ({ id, type: '', labels: {} }));
}
