import { previousChapterOrder, type ChapterOrder } from './chapter-number';
import { nativeBookPreference, nativeBookSelection, type BookLanguagePreference } from './languages';
import { checkDocument, type DocumentSnapshot } from '@rezics/document';
import {
  BOOK_ANCESTOR_LIMIT,
  BOOK_CONTENTS_LIMIT,
  bookAddressWithinBounds,
  bookPageMatches,
  sameSelection,
  type BookAncestor,
  type BookBodySelection,
  type BookChapterAddress,
  type BookContentsAddress,
  type BookContentsPage,
  type BookNavigation,
  type BookOccurrence,
  type BookPublication,
  type BookReadRequest,
  type BookReadResult,
  type BookSelection,
} from './source';
import {
  chapterTargetInBook,
  type HostedTarget,
  type HostedCatalogueApi,
  type HostedFailure,
  type HostedMetadata,
  type HostedOccurrence,
  type HostedPage,
  type HostedQuery,
  type HostedRead,
  type HostedResolution,
  type HostedRevision,
} from './native-api';

export const HOSTED_BOOK_PAGE_LIMIT = 20;
export const HOSTED_BOOK_CURSOR_LIMIT = 4096;

/** Publication revision IDs are release selectors, never substitutes for source structure IDs. */
export function bookPublicationFromNative(revision: HostedRevision): BookPublication | null {
  return revision.kind === 'publication' && revision.sourceRevisionId !== null
    ? {
        id: revision.catalogueId,
        releaseRevisionId: revision.revisionId,
        structureRevisionId: revision.sourceRevisionId,
      }
    : null;
}

export function nativeBookRequestWithinBounds(request: BookReadRequest): boolean {
  const address = request.address;
  return (
    bookAddressWithinBounds(address) &&
    !!address.publication.releaseRevisionId &&
    request.limit === BOOK_CONTENTS_LIMIT &&
    request.ancestorLimit === BOOK_ANCESTOR_LIMIT &&
    (request.around === undefined || (address.kind === 'contents' && address.cursor === null)) &&
    (request.outlineWindow !== 'last' ||
      (address.kind === 'contents' && address.cursor === null && request.around === undefined)) &&
    request.locale.length > 0 &&
    request.locale.length <= 64 &&
    (address.kind !== 'contents' || address.cursor === null || address.cursor.length <= HOSTED_BOOK_CURSOR_LIMIT)
  );
}

class FailedRead extends Error {
  constructor(readonly result: HostedFailure) {
    super(result.state);
  }
}
function requireValue<T>(result: HostedRead<T>): T {
  if (result.state !== 'ready') throw new FailedRead(result);
  return result.value;
}
function requireCondition(condition: unknown): asserts condition {
  if (!condition) throw new FailedRead({ state: 'unavailable' });
}
export function sameRevision(a: HostedRevision, b: HostedRevision) {
  return (
    a.catalogueId === b.catalogueId &&
    a.revisionId === b.revisionId &&
    a.kind === b.kind &&
    a.sourceRevisionId === b.sourceRevisionId
  );
}
export function bodyFromHostedTarget(target: HostedTarget): BookBodySelection {
  return {
    ...('documentId' in target ? { documentId: target.documentId } : { postId: target.postId }),
    revisionId: target.revisionId,
    sha256: target.sha256,
  };
}
export function bookSelectionFromNative(row: HostedOccurrence, catalogueId: string): BookSelection | null {
  return row.availability === 'available' && row.kind === 'chapter' && chapterTargetInBook(row.target, catalogueId)
    ? {
        occurrenceId: row.occurrenceId,
        ...(row.selectedLanguage ? { bodyLanguage: row.selectedLanguage } : {}),
        body: bodyFromHostedTarget(row.target),
      }
    : null;
}
function contents(
  publication: BookPublication,
  parentOccurrenceId: string | null,
  selection: BookSelection | null,
  languagePreference?: BookLanguagePreference,
): BookContentsAddress {
  return {
    kind: 'contents',
    publication,
    parentOccurrenceId,
    selection,
    cursor: null,
    ...(languagePreference ? { languagePreference } : {}),
  };
}
function chapter(
  publication: BookPublication,
  selection: BookSelection,
  languagePreference?: BookLanguagePreference,
): BookChapterAddress {
  return { kind: 'chapter', publication, selection, ...(languagePreference ? { languagePreference } : {}) };
}

/** Preserve unavailable slots without supplying a title or a target that Content withheld. */
export function mapHostedBookOccurrence(
  row: HostedOccurrence,
  publication: BookPublication,
  selected: BookSelection | null,
  languagePreference?: BookLanguagePreference,
): BookOccurrence {
  const base = { occurrenceId: row.occurrenceId, parentOccurrenceId: row.parentId, position: row.position };
  if (row.availability === 'unavailable') return { ...base, kind: 'unavailable', title: '' };
  if (row.kind === 'part')
    return {
      ...base,
      title: row.title,
      kind: 'container',
      contents: contents(publication, row.occurrenceId, selected, languagePreference),
    };
  const selection = bookSelectionFromNative(row, publication.id);
  requireCondition(selection);
  return { ...base, title: row.title, kind: 'chapter', chapter: chapter(publication, selection, languagePreference) };
}

/** A single nearest slot. An inaccessible slot never becomes a skip or a known publication end. */
export function mapHostedBookNavigation(
  page: HostedPage,
  publication: BookPublication,
  occurrenceId: string,
  languagePreference?: BookLanguagePreference,
): BookNavigation {
  requireCondition(page.items.length <= 1);
  const row = page.items[0];
  if (!row) return { state: page.nextCursor === null ? 'end' : 'unavailable' };
  requireCondition(row.kind === 'chapter' && row.occurrenceId !== occurrenceId);
  const selection = bookSelectionFromNative(row, publication.id);
  return selection && row.availability === 'available'
    ? { state: 'available', title: row.title, address: chapter(publication, selection, languagePreference) }
    : { state: 'unavailable' };
}

/** Decode only the exact, admitted canonical bytes. No current Post head or JSON reserialization fallback. */
export async function verifiedHostedBookBytes(
  resolution: HostedResolution,
  selection: BookSelection,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const body = resolution.document;
  if (
    !body ||
    ('selectedLanguage' in resolution && resolution.selectedLanguage !== (selection.bodyLanguage ?? null)) ||
    (body.byline !== undefined && !('documentId' in selection.body)) ||
    (body.byline?.subjectId !== undefined && body.authorId !== body.byline.subjectId) ||
    body.encoding !== 'base64' ||
    body.sha256 !== selection.body.sha256 ||
    !sameSelection(bookSelectionFromNative(resolution.occurrence, resolution.catalogueId), selection) ||
    body.canonicalBytes.length > Math.ceil(2097152 / 3) * 4
  )
    return null;
  try {
    const binary = atob(body.canonicalBytes);
    if (binary.length > 2097152 || btoa(binary) !== body.canonicalBytes) return null;
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    const digest = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
    return digest === selection.body.sha256 ? bytes : null;
  } catch {
    return null;
  }
}

export function parseHostedBookDocument(bytes: Uint8Array<ArrayBuffer>): DocumentSnapshot | null {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const document: unknown = JSON.parse(text);
    return checkDocument(document) ? document : null;
  } catch {
    return null;
  }
}

export async function decodeHostedBookDocument(
  resolution: HostedResolution,
  selection: BookSelection,
): Promise<DocumentSnapshot | null> {
  const bytes = await verifiedHostedBookBytes(resolution, selection);
  return bytes && parseHostedBookDocument(bytes);
}

/**
 * One bounded reader observation over admitted native reads. No descendant expansion, row hydration,
 * neighbour search, refill or body/head substitution. The host owns the title and admission lifetime.
 */
/** Start independent reads together without changing their failure precedence. */
async function parallelInOrder<T, U>(first: Promise<T>, second: Promise<U>): Promise<[T, U]> {
  const [value, later] = await Promise.all([
    first,
    second.then(
      (value) => ({ ok: true, value }) as const,
      (error: unknown) => ({ ok: false, error }) as const,
    ),
  ]);
  if (!later.ok) throw later.error;
  return [value, later.value];
}

type ChapterImageSource =
  | { threadId: string }
  | (Extract<HostedTarget, { documentId: string }> & {
      publicationId: string;
      occurrenceId: string;
      language?: string;
    });

export async function readHostedBook(
  api: HostedCatalogueApi,
  request: BookReadRequest,
  publicationTitle: string,
  signal: AbortSignal,
  current: () => boolean = () => true,
  expectedCurrent?: Readonly<{ releaseRevisionId: string; structureRevisionId: string }>,
  readChapterImages?: (document: DocumentSnapshot, target: ChapterImageSource) => Promise<void>,
): Promise<BookReadResult> {
  try {
    requireCondition(
      nativeBookRequestWithinBounds(request) && publicationTitle.length > 0 && publicationTitle.length <= 512,
    );
    const address = request.address;
    const publication = address.publication;
    const selectedQuery = { kind: 'publication', revisionId: publication.releaseRevisionId! } as const;
    const live = () => {
      signal.throwIfAborted();
      requireCondition(current());
    };
    async function read<T>(operation: () => Promise<HostedRead<T>>) {
      live();
      const value = requireValue(await operation());
      live();
      return value;
    }
    const matchesFrozen = (value: HostedRevision) =>
      value.kind === 'publication' &&
      value.catalogueId === publication.id &&
      value.revisionId === publication.releaseRevisionId &&
      value.sourceRevisionId === publication.structureRevisionId;
    // The route's expectation only chooses the order of work. Each invocation needs
    // a fresh Content description proving the entire selection before it can serve both roles.
    const expectSame =
      address.kind === 'chapter' &&
      expectedCurrent !== undefined &&
      expectedCurrent.releaseRevisionId === publication.releaseRevisionId &&
      expectedCurrent.structureRevisionId === publication.structureRevisionId;
    async function describe(
      selected: () => Promise<HostedRevision>,
      head: () => Promise<HostedRevision>,
    ): Promise<[HostedRevision, HostedRevision]> {
      if (!expectSame) return parallelInOrder(selected(), head());
      let observed: HostedRevision;
      try {
        observed = await head();
      } catch (error) {
        // A retained failure has precedence. Its success cannot override a rejected head.
        await selected();
        throw error;
      }
      return [matchesFrozen(observed) ? observed : await selected(), observed];
    }
    async function readFrozen() {
      const frozen = await read(() => api.catalogue(publication.id, selectedQuery));
      requireCondition(matchesFrozen(frozen));
      return frozen;
    }
    async function readCurrent() {
      const now = await read(() => api.catalogue(publication.id, { kind: 'publication' }));
      requireCondition(
        now.kind === 'publication' && now.catalogueId === publication.id && now.sourceRevisionId !== null,
      );
      return now;
    }
    const [frozen, now] = await describe(readFrozen, readCurrent);
    if (
      expectedCurrent &&
      (now.revisionId !== expectedCurrent.releaseRevisionId ||
        now.sourceRevisionId !== expectedCurrent.structureRevisionId)
    )
      return { state: 'changed' };
    const currentQuery = { kind: 'publication', revisionId: now.revisionId } as const;
    // Metadata and body observations use the same occurrence identity and release authority fence.
    async function occurrence<T extends HostedMetadata>(
      occurrenceId: string,
      revision: HostedRevision,
      operation: () => Promise<HostedRead<T>>,
    ): Promise<T> {
      const value = await read(operation);
      requireCondition(sameRevision(value, revision) && value.occurrence.occurrenceId === occurrenceId);
      return value;
    }
    async function metadata(occurrenceId: string, revision: HostedRevision, query: HostedQuery) {
      return occurrence(occurrenceId, revision, () => api.metadata(publication.id, occurrenceId, query));
    }
    async function ancestors(
      parentId: string | null,
      revision: HostedRevision = now,
      query: HostedQuery = currentQuery,
    ): Promise<BookAncestor[]> {
      const path: BookAncestor[] = [];
      const seen = new Set<string>();
      while (parentId !== null) {
        requireCondition(path.length < request.ancestorLimit && !seen.has(parentId));
        seen.add(parentId);
        const value = await metadata(parentId, revision, query);
        const row = value.occurrence;
        requireCondition(row.availability === 'available' && row.kind === 'part');
        path.push({
          occurrenceId: row.occurrenceId,
          title: row.title,
          contents: contents(publication, row.occurrenceId, address.selection, address.languagePreference),
        });
        parentId = row.parentId;
      }
      return path.reverse();
    }
    async function chapterAncestors(parentId: string | null, revision: HostedRevision): Promise<BookAncestor[]> {
      if (parentId === null) return [];
      const path = await read(() => api.partPath(publication.id, parentId, revision.revisionId));
      requireCondition(sameRevision(path, revision) && path.state === 'available');
      const parts = path.parts;
      requireCondition(
        parts.length <= request.ancestorLimit &&
          parts.at(-1)?.occurrenceId === parentId &&
          new Set(parts.map(({ occurrenceId }) => occurrenceId)).size === parts.length &&
          parts.every((part, index) => part.parentId === (index === 0 ? null : parts[index - 1]!.occurrenceId)),
      );
      return parts.map(({ occurrenceId, title }) => ({
        occurrenceId,
        title,
        contents: contents(publication, occurrenceId, address.selection, address.languagePreference),
      }));
    }
    async function selectedOccurrence(selection: BookSelection, exact: HostedMetadata) {
      requireCondition(sameSelection(bookSelectionFromNative(exact.occurrence, publication.id), selection));
      const currentOccurrence = sameRevision(now, frozen)
        ? exact
        : await metadata(selection.occurrenceId, now, {
            ...currentQuery,
            ...(selection.bodyLanguage ? { language: selection.bodyLanguage } : {}),
          });
      requireCondition(
        currentOccurrence.occurrence.kind === 'chapter' && currentOccurrence.occurrence.availability === 'available',
      );
      return currentOccurrence.occurrence;
    }
    let result: BookReadResult;
    if (address.kind === 'chapter') {
      const selection = address.selection;
      const exact = await occurrence(selection.occurrenceId, frozen, () =>
        api.body
          ? api.body(publication.id, selection.occurrenceId, { ...selectedQuery, ...nativeBookSelection(selection) })
          : api.resolve(publication.id, selection.occurrenceId, selectedQuery),
      );
      // Disclosure can close after metadata admission. A withheld slot is the same refusal at either read.
      if (
        exact.occurrence.kind === 'chapter' &&
        exact.occurrence.availability === 'unavailable' &&
        exact.document === null &&
        (!('selectedLanguage' in exact) || exact.selectedLanguage === null)
      )
        return { state: 'denied' };
      const document = await decodeHostedBookDocument(exact, selection);
      live();
      requireCondition(
        document && exact.occurrence.availability === 'available' && exact.occurrence.kind === 'chapter',
      );
      let row = exact.occurrence;
      let currentLocationUnavailable = false;
      try {
        row = await selectedOccurrence(selection, exact);
      } catch (error) {
        if (!(error instanceof FailedRead) || error.result.state === 'changed') throw error;
        // Frozen bytes already passed their own current target gate. Current placement is independent context.
        currentLocationUnavailable = true;
      }
      requireCondition(row.availability === 'available');
      let order: ChapterOrder = {};
      async function navigation(direction: 'previous' | 'next'): Promise<BookNavigation> {
        try {
          const response = await read(() =>
            api.navigate(publication.id, selection.occurrenceId, {
              ...selectedQuery,
              ...nativeBookPreference(address.languagePreference),
              direction,
              limit: '1',
            }),
          );
          requireCondition(sameRevision(response, frozen));
          const step = mapHostedBookNavigation(
            response,
            publication,
            selection.occurrenceId,
            address.languagePreference,
          );
          if (direction === 'previous') order = previousChapterOrder(response);
          return step;
        } catch (error) {
          if (!(error instanceof FailedRead) || error.result.state === 'denied' || error.result.state === 'changed')
            throw error;
          return { state: 'unavailable' };
        }
      }
      const pathRead = chapterAncestors(row.parentId, currentLocationUnavailable ? frozen : now);
      // The ancestor chain and both frozen neighbors are independent after body admission.
      // Keep the earlier ancestor failure precedence even when a neighbor fails first.
      const [path, [previous, next]] = await parallelInOrder(
        pathRead,
        parallelInOrder(navigation('previous'), navigation('next')),
      );
      requireCondition(
        previous.state !== 'available' ||
          next.state !== 'available' ||
          previous.address.selection.occurrenceId !== next.address.selection.occurrenceId,
      );
      if (readChapterImages) {
        live();
        const { target } = exact.occurrence;
        await readChapterImages(
          document,
          'documentId' in target
            ? {
                ...target,
                publicationId: exact.revisionId,
                occurrenceId: selection.occurrenceId,
                ...(selection.bodyLanguage ? { language: selection.bodyLanguage } : {}),
              }
            : { threadId: target.threadId },
        );
      }
      result = {
        state: 'ready',
        page: {
          kind: 'chapter',
          address,
          publicationTitle,
          currentStructureRevisionId: now.sourceRevisionId!,
          currentReleaseRevisionId: now.revisionId,
          title: exact.occurrence.title,
          ...(exact.document?.byline ? { byline: exact.document.byline } : {}),
          ...order,
          ancestors: path,
          language: selection.bodyLanguage ?? null,
          ...(currentLocationUnavailable ? { currentLocationUnavailable: true as const } : {}),
          ...(!sameRevision(now, frozen) ? { releaseParentOccurrenceId: exact.occurrence.parentId } : {}),
          direction: 'auto',
          body: { document },
          ...('documentId' in selection.body && exact.document
            ? { manuscript: { licence: exact.document.licence, subjectIds: exact.document.subjectIds ?? [] } }
            : {}),
          contents: contents(publication, row.parentId, address.selection, address.languagePreference),
          previous,
          next,
        },
      };
    } else {
      const response = await read(() =>
        api.children(publication.id, {
          ...selectedQuery,
          ...nativeBookPreference(address.languagePreference),
          limit: String(HOSTED_BOOK_PAGE_LIMIT),
          ...(request.around ? { around: request.around } : {}),
          ...(request.outlineWindow && {
            outlineWindow: request.outlineWindow === true ? ('1' as const) : request.outlineWindow,
          }),
          ...(address.parentOccurrenceId === null ? {} : { parentId: address.parentOccurrenceId }),
          ...(address.cursor === null ? {} : { cursor: address.cursor }),
        }),
      );
      requireCondition(sameRevision(response, frozen) && response.items.length <= HOSTED_BOOK_PAGE_LIMIT);
      requireCondition(response.items.every((row) => row.parentId === address.parentOccurrenceId));
      requireCondition(new Set(response.items.map((row) => row.occurrenceId)).size === response.items.length);
      requireCondition(
        response.items.every((row, index) => index === 0 || row.position > response.items[index - 1]!.position),
      );
      let title = publicationTitle;
      let path: BookAncestor[] = [];
      if (address.parentOccurrenceId !== null) {
        if (request.outlineWindow) {
          const parts = await chapterAncestors(address.parentOccurrenceId, frozen);
          title = parts.at(-1)!.title;
          path = parts.slice(0, -1);
        } else {
          const parent = await metadata(address.parentOccurrenceId, now, currentQuery);
          requireCondition(parent.occurrence.availability === 'available' && parent.occurrence.kind === 'part');
          title = parent.occurrence.title;
          path = await ancestors(parent.occurrence.parentId);
        }
      }
      const rows = response.items.map((row) =>
        mapHostedBookOccurrence(row, publication, address.selection, address.languagePreference),
      );
      let selected: BookContentsPage['selected'] = null;
      if (address.selection !== null) {
        try {
          const exact = await metadata(address.selection.occurrenceId, frozen, {
            ...selectedQuery,
            ...nativeBookSelection(address.selection),
          });
          const row = await selectedOccurrence(address.selection, exact);
          requireCondition(row.availability === 'available');
          selected = {
            state:
              row.parentId === address.parentOccurrenceId &&
              rows.some((item) => 'chapter' in item && sameSelection(item.chapter.selection, address.selection))
                ? 'here'
                : 'moved',
            chapter: chapter(publication, address.selection, address.languagePreference),
            contents: contents(publication, row.parentId, address.selection, address.languagePreference),
          };
        } catch (error) {
          if (!(error instanceof FailedRead) || error.result.state === 'denied' || error.result.state === 'changed')
            throw error;
          selected = { state: 'unavailable' };
        }
      }
      requireCondition(
        response.nextCursor === null ||
          (response.nextCursor.length > 0 &&
            response.nextCursor.length <= HOSTED_BOOK_CURSOR_LIMIT &&
            response.nextCursor !== address.cursor),
      );
      result = {
        state: 'ready',
        page: {
          kind: 'contents',
          address,
          publicationTitle,
          currentStructureRevisionId: now.sourceRevisionId!,
          currentReleaseRevisionId: now.revisionId,
          title,
          ancestors: path,
          ...(response.previousCursor !== undefined ? { previousCursor: response.previousCursor } : {}),
          rows,
          selected,
          continuation:
            response.nextCursor === null ? { state: 'end' } : { state: 'more', cursor: response.nextCursor },
        },
      };
    }
    // Observe both identities again after content, navigation and any image reads.
    const confirm = async (observed: Promise<HostedRevision>, expected: HostedRevision) => {
      const value = await observed;
      if (!sameRevision(value, expected)) throw new FailedRead({ state: 'changed' });
      return value;
    };
    await describe(
      () =>
        confirm(
          read(() => api.catalogue(publication.id, selectedQuery)),
          frozen,
        ),
      () =>
        confirm(
          read(() => api.catalogue(publication.id, { kind: 'publication' })),
          now,
        ),
    );
    live();
    return result.state === 'ready' && bookPageMatches(request, result.page) ? result : { state: 'unavailable' };
  } catch (error) {
    return error instanceof FailedRead ? error.result : { state: 'unavailable' };
  }
}
