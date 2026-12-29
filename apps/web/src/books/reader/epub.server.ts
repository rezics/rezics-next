import {
  packageTextEpub,
  prepareTextEpub,
  UnsupportedEpubContent,
  type EpubEntry,
  type EpubPublication,
} from '@rezics/document/epub-publication';
import { configuredKernelOrigin, kernelClient } from '../../kernel/client';
import { readWithin } from '../../kernel/read-deadline';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { readHostedDiscovery } from './discovery';
import { hostedEpubOffer, hostedEpubSelection, type HostedEpubBinding, type HostedEpubOffer } from './epub-offer';
import { hostedEpubMediaType, hostedEpubSourceType } from './epub-format';
import { createHostedCatalogueApi, sameHostedTarget, type HostedPage, type HostedRead } from './native-api';
import { nativeBookSelection } from './languages';
import { bookSelectionFromNative, parseHostedBookDocument, verifiedHostedBookBytes } from './native-mapper';

const maxChapters = 8;
const maxChapterBytes = 256 * 1024;
const maxChapterBase64Length = Math.ceil(maxChapterBytes / 3) * 4;
const licence = 'CC0-1.0';
const headers = {
  'cache-control': 'private, no-store',
  vary: 'Accept',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex',
};
type ExportEnv = Partial<SessionEnv> & HostedEpubBinding;

class ExportRefused extends Error {
  constructor(readonly status: 404 | 503) {
    super('EPUB source could not be admitted');
  }
}

function available<T>(read: HostedRead<T>): T {
  if (read.state === 'ready') return read.value;
  throw new ExportRefused(read.state === 'unavailable' ? 503 : 404);
}

function exportAuthorization(request: Request, authorId: string): string {
  const authorization = viewerCredential(request);
  if (!authorization || (!request.headers.has('authorization') && sessionSubject(request) !== authorId))
    throw new ExportRefused(404);
  // The native owner read authenticates explicit credentials against the exact author account.
  return authorization;
}

function exactPublication(
  page: Pick<HostedPage, 'kind' | 'catalogueId' | 'revisionId' | 'sourceRevisionId'>,
  offer: HostedEpubOffer,
  sourceRevisionId: string,
): boolean {
  return (
    page.kind === 'publication' &&
    page.catalogueId === offer.catalogueId &&
    page.revisionId === offer.release &&
    page.sourceRevisionId === sourceRevisionId
  );
}

// One configured CC0 release per isolate. Keep only its rendered files or its finished archive.
// Never retain a credential, request, response, source snapshot or authorization decision.
type RenderedBook = { key: string; expires: number } & (
  | { prepared: ReturnType<typeof prepareTextEpub> }
  | { archive: Uint8Array<ArrayBuffer> }
);
let rendered: RenderedBook | undefined;

async function readExport(
  offer: HostedEpubOffer,
  locale: string,
  authorization: string,
  signal: AbortSignal,
  delivery: 'directory' | 'source' | 'archive',
) {
  const client = kernelClient(locale);
  const reader = createHostedCatalogueApi(client, authorization, signal);
  const { catalogueId, release, authorId, editionSubjectId } = offer;
  const query = { kind: 'publication', revisionId: release } as const;
  const { outline, body } = reader;
  if (!outline || !body) throw new ExportRefused(503);
  const ownerPoint = client.accounts({ accountId: authorId }).hostedCatalogues({ id: catalogueId });
  const requireCurrentOwner = async () => {
    const result = await ownerPoint.get({
      headers: { authorization },
      fetch: { signal, cache: 'no-store', redirect: 'manual' },
    });
    if (result.status === 401 || result.status === 403 || result.status === 404) throw new ExportRefused(404);
    if (result.status !== 200 || result.error || !result.data) throw new ExportRefused(503);
    const { viewer, item } = result.data;
    const visibility = item.threadId === null ? item.visibility : item.postVisibility;
    if (
      viewer.accountId !== authorId ||
      item.catalogueId !== catalogueId ||
      item.publicationId !== release ||
      visibility !== 'published' ||
      item.title?.trim() !== offer.title
    )
      throw new ExportRefused(404);
  };
  const requireCurrentEdition = async (sourceRevisionId: string) => {
    if (!editionSubjectId) return;
    const page = available(await readHostedDiscovery(client, authorization, editionSubjectId, undefined, signal));
    if (!page.items.some((item) => exactPublication(item, offer, sourceRevisionId))) throw new ExportRefused(404);
  };

  await requireCurrentOwner();
  const page = available(await outline(catalogueId, { ...query, limit: '20' }));
  const sourceRevisionId = page.sourceRevisionId;
  if (!sourceRevisionId || !exactPublication(page, offer, sourceRevisionId)) throw new ExportRefused(404);
  await requireCurrentEdition(sourceRevisionId);
  if (page.nextCursor !== null || page.items.filter(({ kind }) => kind === 'chapter').length > maxChapters)
    throw new UnsupportedEpubContent('Publication exceeds the initial export bounds');
  if (page.items.some(({ availability }) => availability !== 'available')) throw new ExportRefused(404);

  // The ordered outline includes the pinned targets, verified body digests and language selections.
  const outlineKey = JSON.stringify(page);
  const key = JSON.stringify(offer) + outlineKey;
  if (rendered && rendered.expires <= Date.now()) rendered = undefined;
  const hit = delivery !== 'source' && rendered?.key === key ? rendered : undefined;
  const contents: EpubEntry[] = [];
  const chapters: Array<() => Promise<void>> = [];
  const parts = new Map<string, EpubEntry[]>();
  const occurrences = new Set<string>();
  for (const row of page.items) {
    signal.throwIfAborted();
    const parent = row.parentId === null ? contents : parts.get(row.parentId);
    if (row.availability !== 'available' || !parent || occurrences.has(row.occurrenceId)) throw new ExportRefused(404);
    occurrences.add(row.occurrenceId);
    if (row.kind === 'part') {
      const children: EpubEntry[] = [];
      parent.push({ kind: 'part', title: row.title, children });
      parts.set(row.occurrenceId, children);
      continue;
    }

    const selection = bookSelectionFromNative(row, catalogueId);
    if (!selection) throw new ExportRefused(404);
    // Reserve the reading position before any asynchronous chapter read.
    const index = parent.length++;
    chapters.push(async () => {
      const exact = available(
        await body(catalogueId, row.occurrenceId, {
          ...query,
          ...nativeBookSelection(selection),
        }),
      );
      const { document, occurrence } = exact;
      if (
        !exactPublication(exact, offer, sourceRevisionId) ||
        occurrence.availability !== 'available' ||
        occurrence.kind !== 'chapter' ||
        occurrence.parentId !== row.parentId ||
        occurrence.position !== row.position ||
        !sameHostedTarget(row.target, occurrence.target) ||
        occurrence.title !== row.title ||
        exact.selectedLanguage !== (selection.bodyLanguage ?? null) ||
        !document ||
        // The private owner point proves ownership of this Book. A manuscript's
        // public pen name is a Subject, not another account with export rights.
        (document.byline?.subjectId
          ? !('documentId' in row.target) ||
            row.target.catalogueId !== catalogueId ||
            document.authorId !== document.byline.subjectId
          : document.authorId !== authorId) ||
        document.licence !== licence
      )
        throw new ExportRefused(404);
      if (document.canonicalBytes.length > maxChapterBase64Length)
        throw new UnsupportedEpubContent('Chapter exceeds the EPUB size limit');
      const bytes = await verifiedHostedBookBytes(exact, selection);
      if (!bytes) throw new ExportRefused(404);
      if (bytes.byteLength > maxChapterBytes) throw new UnsupportedEpubContent('Chapter exceeds the EPUB size limit');
      if (hit) return; // These exact bytes already passed document validation and rendering.
      const snapshot = parseHostedBookDocument(bytes);
      if (!snapshot) throw new ExportRefused(404);
      if (snapshot.profile !== 'text') throw new UnsupportedEpubContent('Non-text document');
      parent[index] = {
        kind: 'chapter',
        title: row.title,
        language: selection.bodyLanguage ?? offer.language,
        document: snapshot,
      };
    });
  }

  if (!chapters.length) throw new UnsupportedEpubContent('Publication has no chapters');
  for (let offset = 0; offset < chapters.length; offset += 2) {
    signal.throwIfAborted();
    await Promise.all(chapters.slice(offset, offset + 2).map((read) => read()));
  }
  const publication: EpubPublication = {
    identifier: `urn:uuid:${release}`,
    title: offer.title,
    language: offer.language,
    rights: licence,
    contents,
  };
  let next: RenderedBook | undefined;
  if (delivery !== 'source') {
    next = hit ?? { key, expires: Date.now() + 60_000, prepared: prepareTextEpub(publication) };
    if (delivery === 'archive' && 'prepared' in next)
      next = { key, expires: next.expires, archive: packageTextEpub(next.prepared) };
  }
  // Recheck the exact publication, Edition association and author before releasing any representation.
  const final = available(await outline(catalogueId, { ...query, limit: '20' }));
  if (JSON.stringify(final) !== outlineKey) throw new ExportRefused(404);
  await requireCurrentEdition(sourceRevisionId);
  await requireCurrentOwner();
  signal.throwIfAborted();
  if (!next) return publication;
  // A concurrent directory read must not replace the finished ZIP with its input files.
  if ('archive' in next || rendered?.key !== key || !('archive' in rendered)) rendered = next;
  return 'archive' in next ? next.archive : null;
}

/** Use the download's complete admission for the one Edition explicitly offered to the directory. */
export async function admitsHostedEpubAcquisition(
  request: Request,
  offer: HostedEpubOffer,
  locale: string,
  signal: AbortSignal,
): Promise<boolean> {
  if (!offer.editionSubjectId) return false;
  try {
    await readExport(offer, locale, exportAuthorization(request, offer.authorId), signal, 'directory');
    return true;
  } catch {
    signal.throwIfAborted();
    return false;
  }
}

export async function hostedBookEpubResponse(request: Request, env: ExportEnv): Promise<Response> {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { ...headers, allow: 'GET' } });
  const selection = hostedEpubSelection(new URL(request.url));
  const offer = selection && hostedEpubOffer(env, selection);
  if (!offer || !selection || selection.editionSubjectId !== offer.editionSubjectId)
    return new Response(null, { status: 404, headers });

  try {
    return await readWithin(
      async (signal) => {
        const stale = await prepareSession(request, env);
        if (stale) throw new ExportRefused(404);
        const authorization = exportAuthorization(request, offer.authorId);
        signal.throwIfAborted();
        if (!configuredKernelOrigin()) throw new ExportRefused(503);
        const source = request.headers.get('accept') === hostedEpubSourceType;
        const result = await readExport(offer, selection.locale, authorization, signal, source ? 'source' : 'archive');
        if (source && result && !(result instanceof Uint8Array))
          return Response.json(result, { headers: { ...headers, 'content-type': hostedEpubSourceType } });
        if (!(result instanceof Uint8Array)) throw new ExportRefused(503);
        return new Response(result, {
          headers: {
            ...headers,
            'content-type': hostedEpubMediaType,
            'content-disposition': `attachment; filename="${offer.release}.epub"`,
            'content-length': String(result.byteLength),
          },
        });
      },
      request.signal,
      15_000,
    );
  } catch (error) {
    const status = error instanceof ExportRefused ? error.status : error instanceof UnsupportedEpubContent ? 422 : 503;
    return new Response(null, { status, headers });
  }
}
