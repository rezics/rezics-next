import type { DocumentSnapshot } from '@rezics/document';
import { bodySchema } from '../books/reader/native-api';
import { bodyFromHostedTarget, decodeHostedBookDocument } from '../books/reader/native-mapper';
import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { StudioFailure, StudioResult } from './contract';
import {
  hostedCommand,
  sameHostedTarget,
  type HostedDraftBodyRequest,
  hostedChapterFor,
  hostedDraftPointRequest,
  hostedRootAppendRequest,
  hostedPublicationPointRequest,
  hostedBindLanguage,
  hostedChapterWindowPage,
  hostedChapterWindowRequest,
  type HostedChapterWindowPage,
  type HostedChapterWindowRequest,
  hostedDraftLanguageMetadata,
  hostedDraftLanguageRequest,
  hostedDraftLanguagePage,
  type HostedDraftLanguageRequest,
  type HostedDraftLanguages,
  type HostedPublicationPointNative,
  type HostedDraftPointNative,
  type HostedRootAppendNative,
  hostedCreate,
  hostedId,
  hostedHistoryPage,
  hostedHistoryRequest,
  type HostedHistoryPage,
  hostedKey,
  hostedOwnerBookResponse,
  sameHostedViewer,
  type HostedOwnerBinding,
  type HostedOwnerViewer,
  hostedOwnerInventoryResponse,
  hostedPage,
  hostedOutlineWindowPage,
  hostedOutlineWindowRequest,
  type HostedOutlineWindowNative,
  type HostedOutlineWindowRequest,
  type HostedOutlineWindowPage,
  hostedPublish,
  hostedGamebookReview,
  hostedRevise,
  hostedRevision,
  hostedSelection,
  type HostedBook,
  type HostedBookNative,
  type HostedPlacement,
  type HostedSelection,
} from './hosted-contract';
import { gamebookFailure } from './gamebook-release';
import { hostedBookStructure } from './hosted-structure';

type Response = { status: number; data?: unknown; error?: unknown };
export const hostedFailure = (kind: StudioFailure['kind'], message: string): StudioResult<never> => ({
  ok: false,
  error: { kind, message },
});
/** Uses the existing credential-bearing client and its read-your-writes session-token handling. */
export function createHostedBookNative(
  client: KernelClient,
  locale = getLocale(),
): HostedBookNative &
  Required<Pick<HostedBookNative, 'reviewGamebook'>> &
  HostedOutlineWindowNative &
  HostedRootAppendNative &
  HostedDraftPointNative &
  HostedPublicationPointNative & {
    readChapterWindow(
      input: HostedChapterWindowRequest,
      signal: AbortSignal,
    ): Promise<StudioResult<HostedChapterWindowPage>>;
    readDraftBody(input: HostedDraftBodyRequest, signal: AbortSignal): Promise<StudioResult<DocumentSnapshot>>;
    readDraftLanguages(
      input: HostedDraftLanguageRequest,
      signal: AbortSignal,
    ): Promise<StudioResult<HostedDraftLanguages>>;
  } {
  const options = { locale };
  const unavailable = () => hostedFailure('unavailable', m.studio_book_structure_unavailable({}, options));
  const uncertain = () => hostedFailure('uncertain', m.studio_book_may_committed({}, options));

  function failure(status: number, mutation: boolean): StudioResult<never> {
    if (status === 401 || status === 403) return hostedFailure('denied', m.studio_book_denied({}, options));
    if (status === 404)
      return {
        ok: false,
        error: {
          kind: 'unavailable',
          message: m.studio_book_chapter_unavailable({}, options),
          ...(!mutation && { notFound: true as const }),
        },
      };
    if (status === 409)
      return hostedFailure('stale', 'The book inventory continuation is no longer valid. Reopen your books.');
    if (status === 412) return hostedFailure('stale', m.studio_book_stale({}, options));
    if (status === 400 || status === 413 || status === 422)
      return hostedFailure('invalid', m.studio_book_rejected({}, options));
    return mutation ? uncertain() : unavailable();
  }

  const fetchOptions = (signal: AbortSignal) => ({ signal, cache: 'no-store' as const, redirect: 'manual' as const });
  const queryOptions = (signal: AbortSignal, query: Record<string, string>) => ({ query, fetch: fetchOptions(signal) });
  const commandOptions = (signal: AbortSignal, key: string) => ({
    headers: { 'idempotency-key': JSON.stringify(key) },
    fetch: fetchOptions(signal),
  });
  async function readOutlineWindow(
    input: HostedOutlineWindowRequest,
    signal: AbortSignal,
  ): Promise<StudioResult<HostedOutlineWindowPage>> {
    const missing = () =>
      hostedFailure('unavailable', 'This exact book outline page could not be read. Retry this page.');
    const parsed = v.safeParse(hostedOutlineWindowRequest, input);
    if (!parsed.success) return hostedFailure('invalid', 'The exact book outline address is invalid. Reopen the book.');
    if (signal.aborted) return missing();
    const { revision, cursor } = parsed.output;
    try {
      const response = await client.hostedCatalogues({ id: revision.catalogueId }).outline.get(
        queryOptions(signal, {
          kind: revision.kind,
          revisionId: revision.revisionId,
          limit: '20',
          ...(cursor === null ? {} : { cursor }),
        }),
      );
      if (signal.aborted) return missing();
      if (
        (response.status === 400 || response.status === 409 || response.status === 412) &&
        response.response?.headers.has('Retry-After')
      )
        return missing();
      if (response.status === 400 || response.status === 409)
        return hostedFailure('stale', 'This outline continuation is no longer valid. Reopen the exact book version.');
      if (response.error || response.status !== 200) return failure(response.status, false);
      const page = v.safeParse(hostedOutlineWindowPage, response.data);
      if (!page.success) return missing();
      if (
        page.output.catalogueId !== revision.catalogueId ||
        page.output.kind !== revision.kind ||
        page.output.revisionId !== revision.revisionId ||
        page.output.sourceRevisionId !== revision.sourceRevisionId
      )
        return missing();
      return { ok: true, value: page.output };
    } catch {
      return missing();
    }
  }
  async function read(input: HostedSelection, signal: AbortSignal): Promise<StudioResult<HostedBook>> {
    try {
      const selection = v.parse(hostedSelection, input);
      if (signal.aborted) return unavailable();
      const resource = client.hostedCatalogues({ id: selection.catalogueId });
      const query = { kind: selection.kind, ...(selection.revisionId ? { revisionId: selection.revisionId } : {}) };
      const response = await resource.get(queryOptions(signal, query));
      if (response.error || response.status !== 200) return failure(response.status, false);
      const revision = v.parse(hostedRevision, response.data);
      if (
        revision.catalogueId !== selection.catalogueId ||
        revision.kind !== selection.kind ||
        (selection.revisionId && revision.revisionId !== selection.revisionId) ||
        (revision.kind === 'structure' ? revision.sourceRevisionId !== null : revision.sourceRevisionId === null)
      )
        return unavailable();
      const placements: HostedPlacement[] = [];
      const defaultLanguages: Record<string, string | null> = {};
      const ids = new Set<string>();
      const cursors = new Set<string>();
      let cursor: string | null = null;
      do {
        if (signal.aborted) return unavailable();
        // Select once, then bind every opaque continuation to that exact immutable revision.
        const pageResponse: Response = await resource.outline.get(
          queryOptions(signal, {
            kind: revision.kind,
            revisionId: revision.revisionId,
            limit: '20',
            ...(cursor === null ? {} : { cursor }),
          }),
        );
        if (signal.aborted) return unavailable();
        if (pageResponse.error || pageResponse.status !== 200) return failure(pageResponse.status, false);
        const page = v.parse(hostedPage, pageResponse.data);
        if (
          page.catalogueId !== revision.catalogueId ||
          page.revisionId !== revision.revisionId ||
          page.kind !== revision.kind ||
          page.sourceRevisionId !== revision.sourceRevisionId
        )
          return unavailable();
        for (const item of page.items) {
          if (item.availability !== 'available')
            return hostedFailure('unavailable', m.studio_chapter_missing({}, options));
          if (ids.has(item.occurrenceId) || placements.length >= 512) return unavailable();
          ids.add(item.occurrenceId);
          if (item.kind === 'chapter' && item.selectedLanguage !== undefined)
            defaultLanguages[item.occurrenceId] = item.selectedLanguage;
          const address = {
            occurrenceId: item.occurrenceId,
            parentId: item.parentId,
            position: item.position,
            title: item.title,
          };
          placements.push(
            item.kind === 'chapter'
              ? {
                  ...address,
                  kind: 'chapter',
                  target: item.target,
                  ...(item.chapterRole ? { chapterRole: item.chapterRole } : {}),
                }
              : { ...address, kind: 'part' },
          );
        }
        cursor = page.nextCursor;
        if (cursor !== null) {
          if (!page.items.length || cursors.has(cursor)) return unavailable();
          cursors.add(cursor);
        }
      } while (cursor !== null);
      if (signal.aborted) return unavailable();
      const book = { revision, placements, defaultLanguages };
      // The common tree model checks parents, dense sibling positions and depth. Comparing
      // its preorder also rejects a stream that reopens an already completed subtree.
      const structure = hostedBookStructure(book);
      if (
        revision.gamebookEntryId &&
        !placements.some((item) => item.kind === 'chapter' && item.occurrenceId === revision.gamebookEntryId)
      )
        return unavailable();
      if (structure.placements.some((item, index) => item.occurrenceId !== placements[index]!.occurrenceId))
        return unavailable();
      return { ok: true, value: book };
    } catch {
      return unavailable();
    }
  }
  async function listHistory(
    catalogueId: string,
    cursor: string | null,
    signal: AbortSignal,
  ): Promise<StudioResult<HostedHistoryPage>> {
    const unavailableHistory = () => hostedFailure('unavailable', 'Book history is unavailable. Retry this page.');
    const input = v.safeParse(hostedHistoryRequest, { catalogueId, cursor });
    if (!input.success) return hostedFailure('invalid', 'The book history address is invalid. Reopen the book.');
    if (signal.aborted) return unavailableHistory();
    try {
      const response = await client
        .hostedCatalogues({ id: catalogueId })
        .history.get(queryOptions(signal, { limit: '20', ...(cursor === null ? {} : { cursor }) }));
      if (signal.aborted) return unavailableHistory();
      if (response.status === 401 || response.status === 403)
        return hostedFailure('denied', 'Your current session cannot browse this book history. Reopen the book.');
      if (response.status !== 200 && response.response?.headers.has('Retry-After')) return unavailableHistory();
      if (response.status === 400 || response.status === 409)
        return hostedFailure('stale', 'This history continuation is no longer valid. Restart history.');
      if (response.error || response.status !== 200) return unavailableHistory();
      const parsed = v.safeParse(hostedHistoryPage, response.data);
      if (!parsed.success || parsed.output.catalogueId !== catalogueId) return unavailableHistory();
      const page = parsed.output;
      const ids = new Set<string>();
      for (const entry of page.items) {
        // A mixed-catalogue or mislabelled response must never become a selectable exact version.
        if (
          entry.catalogueId !== catalogueId ||
          ids.has(entry.revisionId) ||
          (entry.kind === 'structure'
            ? entry.sourceRevisionId !== null || entry.isCurrentRelease
            : entry.sourceRevisionId === null || entry.isCurrentDraft)
        )
          return unavailableHistory();
        ids.add(entry.revisionId);
      }
      return { ok: true, value: page };
    } catch {
      return unavailableHistory();
    }
  }
  async function listOwn(accountId: string, cursor: string | null, signal: AbortSignal, expected?: HostedOwnerBinding) {
    const listUnavailable = () => hostedFailure('unavailable', m.studio_books_service_unavailable({}, options));
    if (signal.aborted) return listUnavailable();
    try {
      const response = await client.accounts({ accountId }).hostedCatalogues.get(
        queryOptions(signal, {
          scope: expected?.scope.kind ?? 'all-homes',
          limit: '20',
          ...(cursor === null ? {} : { cursor }),
        }),
      );
      if (signal.aborted) return listUnavailable();
      if (response.status === 401 || response.status === 403 || response.status === 404)
        return hostedFailure('denied', m.arc_entry_books_denied({}, options));
      if (response.status !== 200 && response.response?.headers.has('Retry-After')) return listUnavailable();
      if (cursor !== null && (response.status === 400 || response.status === 409))
        return hostedFailure('stale', m.arc_entry_books_page_stale({}, options));
      if ([400, 409, 412, 413, 422].includes(response.status))
        return hostedFailure('invalid', m.studio_books_service_unavailable({}, options));
      if (response.error || response.status !== 200) return listUnavailable();
      const parsed = v.safeParse(hostedOwnerInventoryResponse, response.data);
      if (!parsed.success) return listUnavailable();
      const page = parsed.output;
      if (page.viewer.accountId !== accountId || (expected && !sameHostedViewer(page.viewer, expected.viewer)))
        return hostedFailure('denied', m.studio_books_ended({}, options));
      if (expected && (page.scope.kind !== expected.scope.kind || page.scope.route !== expected.scope.route))
        return hostedFailure('denied', m.arc_entry_books_scope_changed({}, options));
      return { ok: true as const, value: page };
    } catch {
      return listUnavailable();
    }
  }
  async function readOwn(
    accountId: string,
    catalogueId: string,
    signal: AbortSignal,
    expectedViewer?: HostedOwnerViewer,
  ) {
    if (signal.aborted) return unavailable();
    try {
      const response = await client
        .accounts({ accountId })
        .hostedCatalogues({ id: catalogueId })
        .get({ fetch: fetchOptions(signal) });
      if (signal.aborted) return unavailable();
      if (response.error || response.status !== 200) return failure(response.status, false);
      const parsed = v.safeParse(hostedOwnerBookResponse, response.data);
      if (!parsed.success || parsed.output.item.catalogueId !== catalogueId) return unavailable();
      const owned = parsed.output;
      if (owned.viewer.accountId !== accountId || (expectedViewer && !sameHostedViewer(owned.viewer, expectedViewer)))
        return hostedFailure('denied', 'The author session changed. Reopen the book.');
      return { ok: true as const, value: owned };
    } catch {
      return unavailable();
    }
  }
  async function command(
    catalogueId: string,
    kind: HostedSelection['kind'],
    sourceRevisionId: string | null,
    signal: AbortSignal,
    send: () => Promise<Response>,
  ): Promise<StudioResult<HostedBook>> {
    if (signal.aborted) return unavailable();
    try {
      const response = await send();
      if (response.status === 400 && kind === 'publication')
        return gamebookFailure(response.error, locale) ?? failure(response.status, true);
      if (response.error || (response.status !== 200 && response.status !== 201)) return failure(response.status, true);
      const result = v.parse(hostedCommand, response.data);
      if (result.catalogueId !== catalogueId) return uncertain();
      // Read the acknowledged revision with the same client's session token, never guess from submitted bytes.
      const admitted = await read({ catalogueId, revisionId: result.revisionId, kind }, signal);
      if (!admitted.ok || admitted.value.revision.sourceRevisionId !== sourceRevisionId) return uncertain();
      return admitted;
    } catch {
      return uncertain();
    }
  }
  return {
    async readDraftBody(input, signal) {
      const { catalogueId, revisionId, occurrenceId, expectedViewer, language, target } = input;
      const owner = await readOwn(expectedViewer.accountId, catalogueId, signal, expectedViewer);
      if (!owner.ok) return owner.error.notFound ? hostedFailure('denied', owner.error.message) : owner;
      if (!hostedChapterFor(catalogueId, target)) return unavailable();
      try {
        const response = await client
          .hostedCatalogues({ id: catalogueId })
          .occurrences({ occurrenceId })
          .body.get({
            query: {
              kind: 'structure',
              revisionId,
              ...(language ? { language } : {}),
              ...('documentId' in target ? { targetDocumentId: target.documentId } : { targetPostId: target.postId }),
              targetRevisionId: target.revisionId,
              targetSha256: target.sha256,
            },
            fetch: fetchOptions(signal),
          });
        if (signal.aborted) return unavailable();
        if (response.error || response.status !== 200) return failure(response.status, false);
        const parsed = v.safeParse(bodySchema, response.data);
        if (!parsed.success) return unavailable();
        const resolution = parsed.output;
        const row = resolution.occurrence;
        if (
          resolution.kind !== 'structure' ||
          resolution.catalogueId !== catalogueId ||
          resolution.revisionId !== revisionId ||
          resolution.sourceRevisionId !== null ||
          row.occurrenceId !== occurrenceId
        )
          return unavailable();
        if (row.availability !== 'available' || row.kind !== 'chapter') return failure(404, false);
        if (resolution.selectedLanguage !== language || !sameHostedTarget(row.target, target)) return unavailable();
        const body = await decodeHostedBookDocument(resolution, {
          occurrenceId,
          ...(language ? { bodyLanguage: language } : {}),
          body: bodyFromHostedTarget(target),
        });
        return body && !signal.aborted ? { ok: true, value: body } : unavailable();
      } catch {
        return unavailable();
      }
    },
    async readChapterWindow(input, signal) {
      const parsed = v.safeParse(hostedChapterWindowRequest, input);
      if (!parsed.success) return hostedFailure('invalid', m.studio_book_rejected({}, options));
      const { catalogueId, revisionId, expectedViewer, query } = parsed.output;
      const owner = await readOwn(expectedViewer.accountId, catalogueId, signal, expectedViewer);
      if (!owner.ok) return owner;
      if (owner.value.item.headRevisionId !== revisionId)
        return hostedFailure('stale', m.studio_book_stale({}, options));
      try {
        const response = await client.hostedCatalogues({ id: catalogueId }).outline.chapters.get({
          query: {
            revisionId,
            ...('around' in query
              ? query
              : {
                  ...('fromChapter' in query
                    ? { fromChapter: String(query.fromChapter) }
                    : { throughChapter: String(query.throughChapter) }),
                  ...(query.search && { search: query.search }),
                }),
          },
          fetch: fetchOptions(signal),
        });
        if (signal.aborted) return unavailable();
        if (response.error || response.status !== 200) return failure(response.status, false);
        const page = v.safeParse(hostedChapterWindowPage, response.data);
        if (!page.success || page.output.catalogueId !== catalogueId || page.output.revisionId !== revisionId)
          return unavailable();
        const { items, firstChapter, lastChapter } = page.output;
        if ('around' in query && !items.some((item) => item.occurrenceId === query.around)) return failure(404, false);
        if (
          ('fromChapter' in query && firstChapter !== query.fromChapter) ||
          ('throughChapter' in query && lastChapter !== query.throughChapter)
        )
          return unavailable();
        return { ok: true, value: page.output };
      } catch {
        return unavailable();
      }
    },
    async readDraftLanguages(input, signal) {
      const parsed = v.safeParse(hostedDraftLanguageRequest, input);
      if (!parsed.success) return hostedFailure('invalid', m.studio_book_rejected({}, options));
      const { catalogueId, revisionId, occurrenceId, expectedViewer, query } = parsed.output;
      const owner = await readOwn(expectedViewer.accountId, catalogueId, signal, expectedViewer);
      if (!owner.ok)
        return parsed.output.frozen && owner.error.notFound ? hostedFailure('denied', owner.error.message) : owner;
      if (!parsed.output.frozen && owner.value.item.headRevisionId !== revisionId)
        return hostedFailure('stale', m.studio_book_language_changed({}, options));
      const occurrence = client.hostedCatalogues({ id: catalogueId }).occurrences({ occurrenceId });
      const selection = { kind: 'structure' as const, revisionId };
      try {
        if ('language' in query) {
          const response = await occurrence.metadata.get({
            query: { ...selection, ...(query.language ? { language: query.language } : {}) },
            fetch: fetchOptions(signal),
          });
          if (signal.aborted) return unavailable();
          if (response.error || response.status !== 200) return failure(response.status, false);
          if (
            parsed.output.frozen &&
            response.data?.catalogueId === catalogueId &&
            response.data.revisionId === revisionId &&
            response.data.occurrence.occurrenceId === occurrenceId &&
            (response.data.occurrence.availability === 'unavailable' || response.data.occurrence.kind !== 'chapter')
          )
            return failure(404, false);
          const result = v.safeParse(hostedDraftLanguageMetadata, response.data);
          if (
            !result.success ||
            result.output.catalogueId !== catalogueId ||
            result.output.revisionId !== revisionId ||
            result.output.occurrence.occurrenceId !== occurrenceId ||
            !hostedChapterFor(catalogueId, result.output.occurrence.target)
          )
            return unavailable();
          return { ok: true, value: result.output };
        }
        const response = await occurrence.languages.get({
          query: { ...selection, limit: '20', ...(query.cursor ? { cursor: query.cursor } : {}) },
          fetch: fetchOptions(signal),
        });
        if (signal.aborted) return unavailable();
        if (response.error || response.status !== 200) return failure(response.status, false);
        const page = v.safeParse(hostedDraftLanguagePage, response.data);
        if (
          !page.success ||
          page.output.catalogueId !== catalogueId ||
          page.output.revisionId !== revisionId ||
          page.output.occurrenceId !== occurrenceId ||
          (query.cursor !== null && page.output.nextCursor === query.cursor) ||
          page.output.items.some((row) => !hostedChapterFor(catalogueId, row.target)) ||
          new Set(page.output.items.map((row) => row.language)).size !== page.output.items.length
        )
          return unavailable();
        return { ok: true, value: page.output };
      } catch {
        return unavailable();
      }
    },
    async readMetadata(input, signal) {
      if (signal.aborted) return unavailable();
      try {
        const response = await client.hostedCatalogues({ id: input.catalogueId }).get(
          queryOptions(signal, {
            kind: input.kind,
            ...(input.revisionId ? { revisionId: input.revisionId } : {}),
          }),
        );
        if (response.error || response.status !== 200) return failure(response.status, false);
        const result = v.safeParse(hostedRevision, response.data);
        if (
          !result.success ||
          result.output.catalogueId !== input.catalogueId ||
          result.output.kind !== input.kind ||
          (input.revisionId && result.output.revisionId !== input.revisionId) ||
          (input.kind === 'structure'
            ? result.output.sourceRevisionId !== null
            : result.output.sourceRevisionId === null)
        )
          return unavailable();
        return { ok: true, value: result.output };
      } catch {
        return unavailable();
      }
    },
    async writePublicationPoint(input, signal) {
      if (!v.is(hostedPublicationPointRequest, input)) return failure(400, true);
      if (signal.aborted) return unavailable();
      try {
        const resource = client.hostedCatalogues({ id: input.catalogueId });
        const response =
          input.kind === 'publish'
            ? await resource.$publishChapter.post(input.body, commandOptions(signal, input.idempotencyKey))
            : await resource.$replacePublishedChapter.post(input.body, commandOptions(signal, input.idempotencyKey));
        if (response.status === 400) return gamebookFailure(response.error, locale) ?? failure(response.status, true);
        if (response.error || response.status !== 200) return failure(response.status, true);
        const result = v.safeParse(hostedCommand, response.data);
        if (!result.success || result.output.catalogueId !== input.catalogueId) return uncertain();
        return { ok: true, value: result.output };
      } catch {
        return uncertain();
      }
    },
    async writeDraftPoint(input, signal) {
      if (!v.is(hostedDraftPointRequest, input)) return failure(400, true);
      if (signal.aborted) return unavailable();
      const { catalogueId, idempotencyKey } = input;
      try {
        const resource = client.hostedCatalogues({ id: catalogueId });
        const response =
          input.kind === 'insert'
            ? await resource.$insertDraftPoint.post(input.body, commandOptions(signal, idempotencyKey))
            : input.kind === 'update'
              ? await resource.$updateDraftPoint.post(input.body, commandOptions(signal, idempotencyKey))
              : input.kind === 'move'
                ? await resource.$moveDraftPoint.post(input.body, commandOptions(signal, idempotencyKey))
                : await resource.$removeDraftPoint.post(input.body, commandOptions(signal, idempotencyKey));
        if (response.error || response.status !== 200) return failure(response.status, true);
        const receipt = v.safeParse(hostedCommand, response.data);
        if (!receipt.success || receipt.output.catalogueId !== catalogueId) return uncertain();
        return { ok: true, value: receipt.output };
      } catch {
        return uncertain();
      }
    },
    async appendRootChapter(input, signal) {
      if (!v.is(hostedRootAppendRequest, input)) return failure(400, true);
      const { catalogueId, body, idempotencyKey } = input;
      if (signal.aborted) return unavailable();
      try {
        const response = await client
          .hostedCatalogues({ id: catalogueId })
          .$appendRootChapter.post(body, commandOptions(signal, idempotencyKey));
        if (response.error || response.status !== 200) return failure(response.status, true);
        const receipt = v.safeParse(hostedCommand, response.data);
        if (!receipt.success || receipt.output.catalogueId !== catalogueId) return uncertain();
        return { ok: true, value: receipt.output };
      } catch {
        return uncertain();
      }
    },
    readOutlineWindow,
    read,
    listHistory,
    listOwn,
    readOwn,
    async create(input, key, signal) {
      const body = v.safeParse(hostedCreate, input);
      if (!body.success || !v.is(hostedKey, key)) return failure(400, true);
      return command(body.output.postId, 'structure', null, signal, () =>
        client.hostedCatalogues.post(body.output, commandOptions(signal, key)),
      );
    },
    async bindLanguage(catalogueId, occurrenceId, input, key, signal) {
      const body = v.safeParse(hostedBindLanguage, input);
      if (!body.success || !v.is(hostedId, catalogueId) || !v.is(hostedId, occurrenceId) || !v.is(hostedKey, key))
        return failure(400, true);
      if (body.output.target && !hostedChapterFor(catalogueId, body.output.target)) return failure(400, true);
      const { makeDefault, ...binding } = body.output;
      return command(catalogueId, 'structure', null, signal, () =>
        client
          .hostedCatalogues({ id: catalogueId })
          .occurrences({ occurrenceId })
          .$bindLanguage.post(
            { ...binding, ...(makeDefault === undefined ? {} : { makeDefault }) },
            commandOptions(signal, key),
          ),
      );
    },
    async revise(catalogueId, input, key, signal) {
      const body = v.safeParse(hostedRevise, input);
      if (!body.success || !v.is(hostedId, catalogueId) || !v.is(hostedKey, key)) return failure(400, true);
      if (body.output.placements.some((item) => item.kind === 'chapter' && !hostedChapterFor(catalogueId, item.target)))
        return failure(400, true);
      return command(catalogueId, 'structure', null, signal, () =>
        client.hostedCatalogues({ id: catalogueId }).$revise.post(body.output, commandOptions(signal, key)),
      );
    },
    async reviewGamebook(catalogueId, input, signal) {
      const body = v.safeParse(hostedGamebookReview, input);
      if (!body.success || signal.aborted) return unavailable();
      try {
        const response = await client
          .hostedCatalogues({ id: catalogueId })
          .$reviewGamebook.post(body.output, { fetch: fetchOptions(signal) });
        if (signal.aborted) return unavailable();
        if (response.status === 400) return gamebookFailure(response.error, locale) ?? failure(400, false);
        if (response.error || response.status !== 200) return failure(response.status, false);
        const result = v.parse(hostedCommand, response.data);
        if (result.catalogueId !== catalogueId || result.revisionId !== input.expectedRevisionId) return unavailable();
        return { ok: true, value: true };
      } catch {
        return unavailable();
      }
    },
    async publish(catalogueId, input, key, signal) {
      const body = v.safeParse(hostedPublish, input);
      if (!body.success || !v.is(hostedId, catalogueId) || !v.is(hostedKey, key)) return failure(400, true);
      return command(catalogueId, 'publication', body.output.expectedRevisionId, signal, () =>
        client.hostedCatalogues({ id: catalogueId }).$publish.post(body.output, commandOptions(signal, key)),
      );
    },
  };
}
