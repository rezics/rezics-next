import { renderToStaticMarkup } from 'react-dom/server';
import { configuredKernelOrigin, kernelClient } from '../../kernel/client';
import { readWithin } from '../../kernel/read-deadline';
import { createNonce } from '../../security/nonce';
import type { SessionEnv } from '../../session/client';
import { carriesSession } from '../../session/csrf';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { ChapterPrint } from './chapter-print';
import { chapterPrintOffer, type ChapterPrintBinding } from './chapter-print-offer';
import { createHostedCatalogueApi, type HostedRead, type HostedRevision } from './native-api';
import { bookSelectionFromNative, decodeHostedBookDocument } from './native-mapper';
import { sameSelection } from './source';

const headers = {
  'cache-control': 'private, no-store',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex',
};
const licence = 'CC0-1.0';

class PrintRefused extends Error {
  constructor(readonly status: 404 | 503) {
    super('Chapter print source could not be admitted');
  }
}

function available<T>(result: HostedRead<T>): T {
  if (result.state === 'ready') return result.value;
  throw new PrintRefused(result.state === 'unavailable' ? 503 : 404);
}

export async function chapterPrintResponse(
  request: Request,
  env: Partial<SessionEnv> & ChapterPrintBinding,
): Promise<Response> {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { ...headers, allow: 'GET' } });
  const requestUrl = new URL(request.url);
  const search = requestUrl.searchParams;
  const offer = chapterPrintOffer(env.HOSTED_BOOK_PRINT_OFFER);
  if (!offer || search.size !== 1 || search.get('href') !== offer.href)
    return new Response(null, { status: 404, headers });

  try {
    return await readWithin(
      async (signal) => {
        if (await prepareSession(request, env)) throw new PrintRefused(404);
        const authorization = viewerCredential(request);
        const subject = sessionSubject(request);
        if (authorization ? !subject : carriesSession(request)) throw new PrintRefused(404);
        signal.throwIfAborted();
        if (!configuredKernelOrigin()) throw new PrintRefused(503);

        const { catalogueId, release, locale, selection } = offer;
        const reader = createHostedCatalogueApi(kernelClient(locale), authorization, signal);
        if (!reader.body) throw new PrintRefused(503);
        const current = { kind: 'publication' } as const;
        const isCataloguePublication = (revision: HostedRevision) =>
          revision.kind === 'publication' && revision.catalogueId === catalogueId && revision.sourceRevisionId !== null;
        const head = available(await reader.catalogue(catalogueId, current));
        if (!isCataloguePublication(head)) throw new PrintRefused(404);
        const catalogue =
          head.revisionId === release
            ? head
            : available(await reader.catalogue(catalogueId, { ...current, revisionId: release }));
        const matchesRelease = (revision: HostedRevision) =>
          isCataloguePublication(revision) &&
          revision.revisionId === release &&
          revision.sourceRevisionId === catalogue.sourceRevisionId;
        if (!matchesRelease(catalogue)) throw new PrintRefused(404);
        const pinned = {
          kind: 'publication',
          revisionId: release,
          targetPostId: selection.body.postId,
          targetRevisionId: selection.body.revisionId,
          targetSha256: selection.body.sha256,
          ...(selection.bodyLanguage ? { language: selection.bodyLanguage } : {}),
        } as const;

        const exact = available(await reader.body(catalogueId, selection.occurrenceId, pinned));
        const { occurrence, document } = exact;
        if (
          !matchesRelease(exact) ||
          occurrence.kind !== 'chapter' ||
          occurrence.availability !== 'available' ||
          !occurrence.title.trim() ||
          exact.selectedLanguage !== (selection.bodyLanguage ?? null) ||
          document?.authorId !== offer.authorId ||
          document.licence !== licence
        )
          throw new PrintRefused(404);
        const snapshot = await decodeHostedBookDocument(exact, selection);
        if (!snapshot) throw new PrintRefused(404);
        const nonce = createNonce(request);
        const markup = renderToStaticMarkup(
          <ChapterPrint
            title={occurrence.title}
            publicationTitle={offer.publicationTitle}
            byline={offer.byline}
            licence={licence}
            chapterHref={new URL(offer.href, requestUrl).href}
            locale={locale}
            language={exact.selectedLanguage}
            document={snapshot}
            nonce={nonce}
          />,
        );

        // Close the one pinned body and current publication again before delivering any markup.
        const [closingCatalogueRead, closingBodyRead] = await Promise.all([
          reader.catalogue(catalogueId, current),
          reader.metadata(catalogueId, selection.occurrenceId, pinned),
        ]);
        const closing = available(closingCatalogueRead);
        const closingBody = available(closingBodyRead);
        const row = closingBody.occurrence;
        if (
          !isCataloguePublication(closing) ||
          !matchesRelease(closingBody) ||
          row.availability !== 'available' ||
          row.kind !== 'chapter' ||
          row.title !== occurrence.title ||
          row.target.threadId !== occurrence.target.threadId ||
          !sameSelection(bookSelectionFromNative(row), selection)
        )
          throw new PrintRefused(404);
        signal.throwIfAborted();
        return new Response(`<!doctype html>${markup}`, {
          headers: {
            ...headers,
            'content-type': 'text/html; charset=utf-8',
            'content-language': locale,
            'content-security-policy': `default-src 'none'; style-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
          },
        });
      },
      request.signal,
      10_000,
    );
  } catch (error) {
    return new Response(null, { status: error instanceof PrintRefused ? error.status : 503, headers });
  }
}
