import type { ManuscriptByline } from '../../../src/content/manuscript-model.ts';
import { expect } from 'bun:test';
import { createHash } from 'node:crypto';
import { fromPlainText, serializeDocument } from '@rezics/document';
import { bundledRelease } from '@rezics/definitions/bundled';
import type {
  HostedChapterTarget,
  HostedCommandValue,
  HostedDocumentTarget,
  HostedRevisionView,
} from '../../../src/content/hosted-chapters-model.ts';
import type { HostedPublicationPreparationProgress } from '../../../src/content/hosted-publication-preparation.ts';
import type { HostedPublicationActivationProgress } from '../../../src/content/hosted-publication-activation.ts';
import { newId, routeOf } from '../../../src/route/route.ts';
import { bootstrapRelease } from '../../../src/semantic/definitions.ts';
import { createNativeContentSystemWithWriteRateOverrides, type NativeContentSystem } from './native-system.ts';
import type { ContentCredential } from './system.ts';

export const guest = { as: null };
const chapterTitle = 'The crossing';

export function manuscript(text: string, title = 'Private working title', subjectIds: string[] = []) {
  return { title, body: fromPlainText(text), licence: 'MIT', subjectIds };
}
type Input = ReturnType<typeof manuscript>;

export function documentEvidence(input: Input, authorId: string) {
  const bytes = Buffer.from(serializeDocument(input.body));
  return {
    encoding: 'base64',
    canonicalBytes: bytes.toString('base64'),
    sha256: createHash('sha256').update(bytes).digest('hex'),
    authorId,
    licence: input.licence,
  };
}

type Options = {
  as?: ContentCredential | null;
  status?: number;
  key?: string | null;
  ifMatch?: string;
};

const problems = new Map([
  [400, 'invalid_request'],
  [401, 'authentication_required'],
  [403, 'forbidden'],
  [404, 'not_found'],
  [412, 'precondition_failed'],
  [422, 'idempotency_conflict'],
]);

function journey(system: NativeContentSystem, writer: ContentCredential) {
  const authorId = writer.actor.accountId;
  const route = routeOf(authorId)!;
  const id = () => newId(route);

  async function request<T = Record<string, unknown>>(
    method: 'POST' | 'GET' | 'PUT',
    path: string,
    body?: unknown,
    options: Options = {},
  ) {
    const actor = options.as === undefined ? writer : options.as;
    const response = await system.kernel.handle(
      new Request(`https://content.test${path}`, {
        method,
        headers: {
          ...(actor ? { authorization: `Bearer ${actor.bearer}` } : {}),
          ...(method === 'GET' || options.key === null
            ? {}
            : { 'idempotency-key': JSON.stringify(options.key ?? crypto.randomUUID()) }),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(options.ifMatch === undefined ? {} : { 'if-match': options.ifMatch }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    const value: unknown = await response.json();
    expect(response.status, `${method} ${path} returned ${JSON.stringify(value)}`).toBe(options.status ?? 200);
    const code = problems.get(response.status);
    if (code) {
      expect(value).toMatchObject({ code });
      for (const field of ['body', 'canonicalBytes', 'document', 'target', 'sha256', 'items', 'occurrence'])
        expect(value).not.toHaveProperty(field);
    }
    return { value: value as T, headers: response.headers };
  }

  async function get<T = Record<string, unknown>>(path: string, options?: Options) {
    return (await request<T>('GET', path, undefined, options)).value;
  }
  async function post<T = HostedCommandValue>(path: string, body: unknown, options?: Options) {
    return (await request<T>('POST', path, body, options)).value;
  }

  function checkReceipt(target: HostedDocumentTarget, input: Input, catalogueId: string, documentId: string) {
    expect(target).toEqual({
      catalogueId,
      documentId,
      revisionId: expect.any(String),
      sha256: documentEvidence(input, authorId).sha256,
    });
    for (const value of [catalogueId, documentId, target.revisionId]) expect(routeOf(value)).toBe(route);
  }

  async function createBook(
    input: Input & { byline?: ManuscriptByline } = manuscript('A ferry leaves the harbour.', 'Across the inlet'),
  ) {
    const opening = await post<HostedDocumentTarget>('/v1/manuscripts', input, { status: 201 });
    const { catalogueId } = opening;
    checkReceipt(opening, input, catalogueId, catalogueId);
    const path = `/v1/hostedCatalogues/${catalogueId}`;
    const privatePath = `/v1/manuscripts/${catalogueId}`;
    const structure = await get<HostedRevisionView>(`${path}?kind=structure`);
    expect(structure).toMatchObject({ catalogueId, kind: 'structure' });
    expect(routeOf(structure.revisionId)).toBe(route);
    expect(structure.revisionId).not.toBe(opening.revisionId);

    async function chapter(draft: Input) {
      const target = await post<HostedDocumentTarget>(`${privatePath}/documents`, draft, { status: 201 });
      checkReceipt(target, draft, catalogueId, target.documentId);
      expect(target.documentId).not.toBe(catalogueId);
      return target;
    }

    function documentPath(documentId: string) {
      return `${privatePath}/documents/${documentId}`;
    }
    async function head(target: HostedDocumentTarget, draft: Input, visibility: 'draft' | 'published' = 'draft') {
      const { value, headers } = await request('GET', documentPath(target.documentId));
      expect(value).toEqual({
        ...draft,
        ...target,
        authorId,
        ...(target.documentId === catalogueId ? { byline: input.byline ?? null, accountLabel: '@author' } : {}),
        visibility,
        headRevisionId: target.revisionId,
        ...(visibility === 'published' ? { publishedRevisionId: target.revisionId, openingChanged: false } : {}),
      });
      expect(headers.get('cache-control')).toBe('private, no-store');
      const validator = headers.get('etag');
      expect(validator).toBe(JSON.stringify(target.revisionId));
      return validator!;
    }

    async function visibility(previous: HostedDocumentTarget, state: 'draft' | 'published') {
      const ifMatch = await head(previous, input, state === 'published' ? 'draft' : 'published');
      const { value } = await request<HostedDocumentTarget>(
        'PUT',
        `${privatePath}/visibility`,
        { visibility: state },
        { ifMatch },
      );
      checkReceipt(value, input, catalogueId, catalogueId);
      expect(value.revisionId).not.toBe(previous.revisionId);
      await head(value, input, state);
      return value;
    }

    function append(expectedRevisionId: string, occurrenceId: string, target: HostedChapterTarget, options?: Options) {
      return post(
        `${path}:appendRootChapter`,
        { expectedRevisionId, occurrenceId, target, title: chapterTitle },
        options,
      );
    }

    function pin(expectedRevisionId: string, occurrenceId: string, target: HostedChapterTarget, options?: Options) {
      return post(
        `${path}:updateDraftPoint`,
        { expectedRevisionId, occurrenceId, target, title: chapterTitle },
        options,
      );
    }

    function occurrence(occurrenceId: string, publicationId?: string) {
      const selection = publicationId ? `?kind=publication&revisionId=${publicationId}` : '';
      return `${path}/occurrences/${occurrenceId}${selection}`;
    }

    async function read(occurrenceId: string, target: HostedChapterTarget, draft: Input, publicationId?: string) {
      const result = await get(occurrence(occurrenceId, publicationId), guest);
      expect(result).toMatchObject({
        catalogueId,
        kind: 'publication',
        revisionId: publicationId ?? expect.any(String),
        occurrence: { occurrenceId, kind: 'chapter', availability: 'available', title: chapterTitle },
      });
      expect(result.occurrence).toHaveProperty('target', target);
      expect(result.document).toEqual({
        ...documentEvidence(draft, 'documentId' in target && input.byline ? input.byline.subjectId : authorId),
        ...('documentId' in target
          ? {
              byline: input.byline
                ? { subjectId: input.byline.subjectId, label: input.byline.label }
                : { label: '@author' },
              subjectIds: draft.subjectIds,
            }
          : {}),
      });
      expect(JSON.stringify(result)).not.toContain(draft.title);
    }

    async function withheld(occurrenceId: string, position: number, publicationId: string) {
      const result = await get(occurrence(occurrenceId, publicationId), guest);
      expect(result.occurrence).toEqual({
        occurrenceId,
        parentId: null,
        position,
        kind: 'chapter',
        availability: 'unavailable',
      });
      expect(result.document).toBeNull();
    }

    async function prepare(expectedRevisionId: string, gamebookEntryId?: string) {
      const stageId = id();
      const stage = `${path}/publicationPreparations/${stageId}`;
      let progress = await post<HostedPublicationPreparationProgress>(
        `${path}:prepareRelease`,
        {
          stageId,
          expectedRevisionId,
          expectedPublicationId: null,
          mode: 'whole',
          ...(gamebookEntryId ? { gamebookEntryId } : {}),
        },
        { status: 202 },
      );
      expect(progress).toMatchObject({ catalogueId, stageId, candidateReady: false });
      for (let page = 0; !progress.candidate?.coverageComplete; page++) {
        if (page === 16) throw new Error('Small manuscript candidate never completed coverage');
        progress = await post<HostedPublicationPreparationProgress>(`${stage}:advance`, { stepId: id() });
      }
      const sealed = await post<HostedPublicationPreparationProgress>(`${stage}:seal`, {});
      expect(sealed).toMatchObject({ catalogueId, stageId, candidateReady: true });
      const start = await post<HostedPublicationActivationProgress>(`${stage}:startActivation`, {});
      expect(start).toMatchObject({ catalogueId, stageId, state: 'checking', publicationId: null });
      return stage;
    }

    async function activate(stage: string) {
      const checked = await post<HostedPublicationActivationProgress>(`${stage}:advanceActivation`, {});
      expect(checked).toMatchObject({ state: 'ready', restartRequired: false, publicationId: null });
      await get(path, { ...guest, status: 404 });
      const key = crypto.randomUUID();
      const commit = () => post<HostedPublicationActivationProgress>(`${stage}:activate`, {}, { key });
      const result = await commit();
      expect(result).toMatchObject({ catalogueId, state: 'activated', publicationId: expect.any(String) });
      expect(await commit()).toEqual(result);
      expect(routeOf(result.publicationId!)).toBe(route);
      return result.publicationId!;
    }

    return {
      catalogueId,
      path,
      privatePath,
      opening,
      structure,
      chapter,
      documentPath,
      head,
      visibility,
      append,
      pin,
      occurrence,
      read,
      withheld,
      prepare,
      activate,
    };
  }

  return { system, authorId, id, request, get, post, checkReceipt, createBook };
}

export type ManuscriptJourney = ReturnType<typeof journey>;

/**
 * Each case owns a migrated database clone and a real Auth host. Create all content and release
 * evidence through the mounted API. See manuscript-journey.md for the native fixture boundaries.
 */
export async function withManuscriptJourney(
  run: (fixture: ManuscriptJourney) => Promise<void>,
  options: { manuscriptScopesOnly?: boolean } = {},
) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
  const system = await createNativeContentSystemWithWriteRateOverrides(
    { databaseUrl },
    JSON.stringify({ 'new-account': { write: { maximum: 100_000, seconds: 86_400 } } }),
  );
  try {
    await bootstrapRelease(system.database.pool, bundledRelease);
    const { author } = system.actors;
    const writer = options.manuscriptScopesOnly
      ? await system.auth.issue({
          accountId: author.actor.accountId,
          clientId: system.auth.ordinaryClient.id,
          scopes: ['manuscript:create', 'manuscript:read', 'manuscript:revise'],
        })
      : author;
    if (options.manuscriptScopesOnly)
      expect(writer.actor.scopes.some((scope) => /^(thread|post|reaction|board):/.test(scope))).toBe(false);
    await run(journey(system, writer));
  } finally {
    await system.close();
  }
}
