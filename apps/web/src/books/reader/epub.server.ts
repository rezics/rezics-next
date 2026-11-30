import { createTextEpub, UnsupportedEpubContent, type EpubEntry } from '@rezics/document/epub-publication';
import { configuredKernelOrigin, kernelClient } from '../../kernel/client';
import { readWithin } from '../../kernel/read-deadline';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { readHostedDiscovery } from './discovery';
import {
  hostedEpubMediaType,
  hostedEpubOffer,
  hostedEpubSelection,
  type HostedEpubBinding,
  type HostedEpubOffer,
} from './epub-offer';
import { createHostedCatalogueApi, type HostedPage, type HostedRead } from './native-api';
import { bookSelectionFromNative, decodeHostedBookDocument } from './native-mapper';

const maxChapters = 8;
const maxChapterBase64Length = Math.ceil((256 * 1024) / 3) * 4;
const licence = 'CC0-1.0';
const headers = {
  'cache-control': 'private, no-store',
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

async function readExport(
  offer: HostedEpubOffer,
  locale: string,
  authorization: string,
  signal: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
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
    if (
      result.data.viewer.accountId !== authorId ||
      result.data.item.catalogueId !== catalogueId ||
      result.data.item.publicationId !== release ||
      result.data.item.postVisibility !== 'published' ||
      result.data.item.title?.trim() !== offer.title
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

  const contents: EpubEntry[] = [];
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

    const selection = bookSelectionFromNative(row);
    if (!selection) throw new ExportRefused(404);
    const exact = available(
      await body(catalogueId, row.occurrenceId, {
        ...query,
        targetPostId: row.target.postId,
        targetRevisionId: row.target.revisionId,
        targetSha256: row.target.sha256,
        ...(selection.bodyLanguage ? { language: selection.bodyLanguage } : {}),
      }),
    );
    const { document, occurrence } = exact;
    if (
      !exactPublication(exact, offer, sourceRevisionId) ||
      occurrence.availability !== 'available' ||
      occurrence.kind !== 'chapter' ||
      occurrence.parentId !== row.parentId ||
      occurrence.position !== row.position ||
      occurrence.target.threadId !== row.target.threadId ||
      occurrence.title !== row.title ||
      exact.selectedLanguage !== (selection.bodyLanguage ?? null) ||
      document?.authorId !== authorId ||
      document.licence !== licence
    )
      throw new ExportRefused(404);
    if (document.canonicalBytes.length > maxChapterBase64Length)
      throw new UnsupportedEpubContent('Chapter exceeds the EPUB size limit');
    const snapshot = await decodeHostedBookDocument(exact, selection);
    if (!snapshot) throw new ExportRefused(404);
    parent.push({
      kind: 'chapter',
      title: row.title,
      language: selection.bodyLanguage ?? offer.language,
      document: snapshot,
    });
  }

  const epub = createTextEpub({
    identifier: `urn:uuid:${release}`,
    title: offer.title,
    language: offer.language,
    rights: licence,
    contents,
  });
  // Recheck the exact publication, Edition association and author before releasing the archive.
  const final = available(await outline(catalogueId, { ...query, limit: '20' }));
  if (JSON.stringify(final) !== JSON.stringify(page)) throw new ExportRefused(404);
  await requireCurrentEdition(sourceRevisionId);
  await requireCurrentOwner();
  signal.throwIfAborted();
  return epub;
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
    await readExport(offer, locale, exportAuthorization(request, offer.authorId), signal);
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
        const archive = await readExport(offer, selection.locale, authorization, signal);
        return new Response(archive, {
          headers: {
            ...headers,
            'content-type': hostedEpubMediaType,
            'content-disposition': `attachment; filename="${offer.release}.epub"`,
            'content-length': String(archive.byteLength),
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
