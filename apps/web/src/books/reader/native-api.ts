import { canonicalLanguageKey } from '@rezics/definitions/language';
import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import { isPlatformClosedError } from '../../kernel/platform-closed';
import { nativeBookSelection } from './languages';
import { sameBookBody, type BookSelection } from './source';

/** Validate the third-party wire boundary against Content's installed response contract. */
export const hostedId = v.pipe(
  v.string(),
  v.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
);
const digest = v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/));
const language = v.pipe(
  v.string(),
  v.check((value) => canonicalLanguageKey(value) === value),
);
const title = v.pipe(v.string(), v.minLength(1), v.maxLength(256));
const bodyRevision = { revisionId: hostedId, sha256: digest };
export const hostedBodySchema = v.union([
  v.strictObject({ postId: hostedId, ...bodyRevision }),
  v.strictObject({ documentId: hostedId, ...bodyRevision }),
]);
export const hostedTargetSchema = v.union([
  v.strictObject({ threadId: hostedId, postId: hostedId, ...bodyRevision }),
  v.strictObject({ catalogueId: hostedId, documentId: hostedId, ...bodyRevision }),
]);
export type HostedTarget = v.InferOutput<typeof hostedTargetSchema>;

export function chapterTargetInBook(target: HostedTarget, catalogueId: string): boolean {
  return 'documentId' in target
    ? target.catalogueId === catalogueId &&
        target.documentId !== catalogueId &&
        !('postId' in target || 'threadId' in target)
    : !('catalogueId' in target);
}

export function sameHostedTarget(a: HostedTarget, b: HostedTarget) {
  return (
    sameBookBody(a, b) &&
    ('documentId' in a
      ? 'documentId' in b && a.catalogueId === b.catalogueId
      : 'postId' in b && a.threadId === b.threadId)
  );
}

const slot = {
  occurrenceId: hostedId,
  parentId: v.nullable(hostedId),
  position: v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
};
const occurrence = v.union([
  v.strictObject({ ...slot, kind: v.picklist(['part', 'chapter']), availability: v.literal('unavailable') }),
  v.strictObject({ ...slot, kind: v.literal('part'), availability: v.literal('available'), title, target: v.null() }),
  v.strictObject({
    ...slot,
    kind: v.literal('chapter'),
    availability: v.literal('available'),
    title,
    target: hostedTargetSchema,
    selectedLanguage: v.exactOptional(v.nullable(language)),
  }),
]);
const revision = {
  catalogueId: hostedId,
  revisionId: hostedId,
  kind: v.picklist(['structure', 'publication']),
  sourceRevisionId: v.nullable(hostedId),
};
const revisionSchema = v.strictObject({
  ...revision,
  title: v.exactOptional(v.pipe(v.string(), v.maxLength(512))),
});
const pageSchema = v.strictObject({
  ...revision,
  items: v.pipe(v.array(occurrence), v.maxLength(20)),
  nextCursor: v.nullable(v.pipe(v.string(), v.maxLength(4096))),
});
const metadataSchema = v.strictObject({ ...revision, occurrence });
const publishedRevision = { ...revision, kind: v.literal('publication') };
const partPathSchema = v.variant('state', [
  v.strictObject({
    ...publishedRevision,
    state: v.literal('available'),
    parts: v.pipe(
      v.array(v.strictObject({ occurrenceId: hostedId, parentId: v.nullable(hostedId), title })),
      v.minLength(1),
      v.maxLength(16),
    ),
  }),
  v.strictObject({ ...publishedRevision, state: v.literal('unavailable') }),
]);
const resolutionSchema = v.strictObject({
  ...metadataSchema.entries,
  document: v.nullable(
    v.strictObject({
      encoding: v.literal('base64'),
      canonicalBytes: v.pipe(v.string(), v.maxLength(Math.ceil(2097152 / 3) * 4)),
      sha256: digest,
      authorId: hostedId,
      licence: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
      subjectIds: v.exactOptional(
        v.pipe(
          v.array(hostedId),
          v.maxLength(128),
          v.check((ids) => new Set(ids).size === ids.length),
        ),
      ),
    }),
  ),
});
type CatalogueResource = ReturnType<KernelClient['hostedCatalogues']>;
type OccurrenceResource = ReturnType<CatalogueResource['occurrences']>;
export type HostedRevision = NonNullable<Awaited<ReturnType<CatalogueResource['get']>>['data']>;
type CatalogueRevision = HostedRevision & { hasPublicOpening?: true };
export type HostedPage = NonNullable<Awaited<ReturnType<CatalogueResource['children']['get']>>['data']>;
export type HostedMetadata = NonNullable<Awaited<ReturnType<OccurrenceResource['metadata']['get']>>['data']>;
export type HostedResolution = NonNullable<Awaited<ReturnType<OccurrenceResource['get']>>['data']>;
export type HostedPartPath = NonNullable<Awaited<ReturnType<OccurrenceResource['partPath']['get']>>['data']>;
export type HostedBodyResolution = HostedResolution & { selectedLanguage: string | null };
export type HostedLanguagePage = {
  catalogueId: string;
  revisionId: string;
  kind: 'structure' | 'publication';
  sourceRevisionId: string | null;
  occurrenceId: string;
  items: { language: string; title: string; target: HostedTarget; isDefault: boolean }[];
  nextCursor: string | null;
};
const languagesSchema = v.strictObject({
  ...revision,
  occurrenceId: hostedId,
  items: v.pipe(
    v.array(v.strictObject({ language, title, target: hostedTargetSchema, isDefault: v.boolean() })),
    v.maxLength(20),
  ),
  nextCursor: v.nullable(v.pipe(v.string(), v.maxLength(4096))),
});
const bodySchema = v.strictObject({ ...resolutionSchema.entries, selectedLanguage: v.nullable(language) });
const currentBodySchema = v.strictObject({ ...bodySchema.entries, currentStructureRevisionId: hostedId });
const entrySchema = v.strictObject({ ...revisionSchema.entries, entry: v.exactOptional(occurrence) });
export type HostedOccurrence = HostedPage['items'][number] & { selectedLanguage?: string | null };
export type HostedFailure = { state: 'denied' | 'not-found' | 'unavailable' | 'changed' };
export type HostedRead<T> = { state: 'ready'; value: T } | HostedFailure;
export type HostedQuery = Readonly<{
  kind: 'publication';
  revisionId?: string;
  parentId?: string;
  cursor?: string;
  limit?: string;
  direction?: 'previous' | 'next';
  language?: string;
  preferredLanguages?: string;
  targetPostId?: string;
  targetDocumentId?: string;
  targetRevisionId?: string;
  targetSha256?: string;
}>;
export type HostedCatalogueApi = Readonly<{
  chapterEntry?(
    id: string,
    ifReleaseId: string,
    selection: BookSelection,
  ): Promise<HostedRead<CatalogueRevision & { entry?: HostedOccurrence }>>;
  currentBody?(
    id: string,
    revisionId: string,
    currentStructureRevisionId: string,
    selection: BookSelection,
  ): Promise<HostedRead<HostedBodyResolution & { currentStructureRevisionId: string }>>;
  languages?(id: string, occurrenceId: string, query: HostedQuery): Promise<HostedRead<HostedLanguagePage>>;
  body?(id: string, occurrenceId: string, query: HostedQuery): Promise<HostedRead<HostedBodyResolution>>;
  catalogue(id: string, query: HostedQuery & { includeTitle?: '1' }): Promise<HostedRead<CatalogueRevision>>;
  children(id: string, query: HostedQuery): Promise<HostedRead<HostedPage>>;
  outline?(id: string, query: Pick<HostedQuery, 'kind' | 'revisionId' | 'limit'>): Promise<HostedRead<HostedPage>>;
  metadata(id: string, occurrenceId: string, query: HostedQuery): Promise<HostedRead<HostedMetadata>>;
  partPath(id: string, occurrenceId: string, revisionId: string): Promise<HostedRead<HostedPartPath>>;
  resolve(id: string, occurrenceId: string, query: HostedQuery): Promise<HostedRead<HostedResolution>>;
  navigate(
    id: string,
    occurrenceId: string,
    query: HostedQuery & { direction: 'previous' | 'next' },
  ): Promise<HostedRead<HostedPage>>;
}>;

/** Generated mounted operations retain the existing client's fetch and session-token handling. */
export function createHostedCatalogueApi(
  client: KernelClient,
  authorization: string | null,
  signal: AbortSignal,
  mode?: 'mounted-chapter',
): HostedCatalogueApi {
  const options = {
    ...(authorization ? { headers: { authorization } } : {}),
    fetch: { signal, cache: 'no-store', redirect: 'manual' } as const,
  };
  async function read<T>(
    operation: () => Promise<{ status: number; error: unknown; data: unknown; response?: Response }>,
    decode: (data: unknown, response?: Response) => T | null,
  ): Promise<HostedRead<T>> {
    try {
      signal.throwIfAborted();
      const result = await operation();
      signal.throwIfAborted();
      const status = result.status;
      if (status === 401 || status === 403) return { state: 'denied' };
      if (status === 404) return { state: 'not-found' };
      if (status === 400 || status === 412) return { state: 'changed' };
      if (status !== 200 || result.error) return { state: 'unavailable' };
      const value = decode(result.data, result.response);
      return value === null ? { state: 'unavailable' } : { state: 'ready', value };
    } catch (error) {
      return { state: isPlatformClosedError(error) ? 'denied' : 'unavailable' };
    }
  }
  const validRow = (row: HostedOccurrence, catalogueId: string) =>
    row.kind !== 'chapter' || row.availability !== 'available' || chapterTargetInBook(row.target, catalogueId);
  const decodePage = (data: unknown): HostedPage | null => {
    const result = v.safeParse(pageSchema, data);
    if (!result.success) return null;
    const page = result.output;
    return page.items.every((row) => validRow(row, page.catalogueId)) ? page : null;
  };
  const decodeMetadata = (data: unknown): HostedMetadata | null => {
    const result = v.safeParse(metadataSchema, data);
    return result.success && validRow(result.output.occurrence, result.output.catalogueId) ? result.output : null;
  };
  // Subject references belong only to the exact published manuscript document.
  const validResolution = (
    value: v.InferOutput<typeof resolutionSchema>,
    id: string,
    occurrenceId: string,
    query: HostedQuery,
  ) => {
    const { occurrence: row, document } = value;
    if (value.catalogueId !== id || row.occurrenceId !== occurrenceId || !validRow(row, id)) return false;
    if (document?.subjectIds === undefined) return true;
    return (
      value.kind === 'publication' &&
      value.sourceRevisionId !== null &&
      (query.revisionId === undefined || value.revisionId === query.revisionId) &&
      row.availability === 'available' &&
      row.kind === 'chapter' &&
      'documentId' in row.target &&
      document.sha256 === row.target.sha256 &&
      query.targetPostId === undefined &&
      (query.targetDocumentId === undefined || row.target.documentId === query.targetDocumentId) &&
      (query.targetRevisionId === undefined || row.target.revisionId === query.targetRevisionId) &&
      (query.targetSha256 === undefined || document.sha256 === query.targetSha256)
    );
  };
  const chapterEntry: NonNullable<HostedCatalogueApi['chapterEntry']> = (id, ifReleaseId, selection) => {
    const query = {
      kind: 'publication', includeTitle: '1', ifReleaseId, occurrenceId: selection.occurrenceId,
      ...nativeBookSelection(selection),
    } as const;
    return read<CatalogueRevision & { entry?: HostedOccurrence }>(
      () => client.hostedCatalogues({ id }).get({ ...options, query }),
      (data, response) => {
        const result = v.safeParse(entrySchema, data);
        if (!result.success) return null;
        const value = result.output;
        if (value.catalogueId !== id || value.kind !== 'publication' || value.sourceRevisionId === null) return null;
        if ((value.revisionId === ifReleaseId) !== (value.entry !== undefined)) return null;
        if (value.entry && (value.entry.occurrenceId !== selection.occurrenceId || !validRow(value.entry, id)))
          return null;
        return v.is(hostedId, response?.headers.get('rezics-manuscript-opening'))
          ? { ...value, hasPublicOpening: true }
          : value;
      },
    );
  };
  const currentBody: NonNullable<HostedCatalogueApi['currentBody']> = (id, revisionId, currentStructureRevisionId, selection) => {
    const { occurrenceId } = selection;
    const query = { kind: 'publication', revisionId, currentStructureRevisionId, ...nativeBookSelection(selection) } as const;
    return read(
      () => client.hostedCatalogues({ id }).occurrences({ occurrenceId }).body.get({ ...options, query }),
      (data) => {
        const result = v.safeParse(currentBodySchema, data);
        if (!result.success) return null;
        const value = result.output;
        return value.kind === 'publication' && value.revisionId === revisionId &&
          value.currentStructureRevisionId === currentStructureRevisionId &&
          value.sourceRevisionId === currentStructureRevisionId && validResolution(value, id, occurrenceId, query)
          ? value
          : null;
      },
    );
  };
  return {
    ...(mode === 'mounted-chapter' && { chapterEntry, currentBody }),
    languages: (id, occurrenceId, query) =>
      read(
        () =>
          client
            .hostedCatalogues({ id })
            .occurrences({ occurrenceId })
            .languages.get({ ...options, query }),
        (data) => {
          const result = v.safeParse(languagesSchema, data);
          return result.success && result.output.items.every((row) => chapterTargetInBook(row.target, id))
            ? result.output
            : null;
        },
      ),
    body: (id, occurrenceId, query) =>
      read(
        () =>
          client
            .hostedCatalogues({ id })
            .occurrences({ occurrenceId })
            .body.get({ ...options, query }),
        (data) => {
          const result = v.safeParse(bodySchema, data);
          return result.success && validResolution(result.output, id, occurrenceId, query) ? result.output : null;
        },
      ),
    catalogue: (id, query) =>
      read<CatalogueRevision>(
        () => client.hostedCatalogues({ id }).get({ ...options, query }),
        (data, response) => {
          const result = v.safeParse(revisionSchema, data);
          if (!result.success) return null;
          const revision = result.output;
          // Only the current publication's title read can advertise an original opening.
          if (
            query.kind === 'publication' &&
            query.includeTitle === '1' &&
            query.revisionId === undefined &&
            revision.catalogueId === id &&
            revision.kind === 'publication' &&
            revision.sourceRevisionId !== null &&
            v.is(hostedId, response?.headers.get('rezics-manuscript-opening'))
          )
            return { ...revision, hasPublicOpening: true };
          return revision;
        },
      ),
    children: (id, query) =>
      read(() => client.hostedCatalogues({ id }).children.get({ ...options, query }), decodePage),
    outline: (id, query) => read(() => client.hostedCatalogues({ id }).outline.get({ ...options, query }), decodePage),
    metadata: (id, occurrenceId, query) =>
      read(
        () =>
          client
            .hostedCatalogues({ id })
            .occurrences({ occurrenceId })
            .metadata.get({ ...options, query }),
        decodeMetadata,
      ),
    partPath: (id, occurrenceId, revisionId) =>
      read(
        () =>
          client
            .hostedCatalogues({ id })
            .occurrences({ occurrenceId })
            .partPath.get({ ...options, query: { revisionId } }),
        (data) => {
          const result = v.safeParse(partPathSchema, data);
          return result.success ? result.output : null;
        },
      ),
    resolve: (id, occurrenceId, query) =>
      read(
        () =>
          client
            .hostedCatalogues({ id })
            .occurrences({ occurrenceId })
            .get({ ...options, query }),
        (data) => {
          const result = v.safeParse(resolutionSchema, data);
          return result.success && validResolution(result.output, id, occurrenceId, query) ? result.output : null;
        },
      ),
    navigate: (id, occurrenceId, query) =>
      read(
        () =>
          client
            .hostedCatalogues({ id })
            .occurrences({ occurrenceId })
            .navigation.get({ ...options, query }),
        decodePage,
      ),
  };
}
