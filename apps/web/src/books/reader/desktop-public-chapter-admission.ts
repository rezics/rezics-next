import * as v from 'valibot';
import { readWithin } from '../../kernel/read-deadline';
import type { Locale } from '../../paraglide/runtime.js';
import { parseSearch } from '../../router-search';
import { hostedBookHref, hostedBookVisitSchema } from './address';
import type { HostedCatalogueApi } from './native-api';
import { observeHostedBookVisit } from './visit';

export const desktopPublicChapterAdmissionPath = '/_desktop/public-book-chapter';

type AnonymousReader = (locale: Locale, signal: AbortSignal) => HostedCatalogueApi | undefined;

function exactChapterAddress(href: string) {
  if (href.length > 1024 || !href.startsWith('/')) return;
  let address: URL;
  try {
    address = new URL(href, 'https://desktop.invalid');
  } catch {
    return;
  }
  const [, locale, , catalogueId] = address.pathname.split('/');
  const parsed = v.safeParse(hostedBookVisitSchema, { catalogueId, locale, search: parseSearch(address.search) });
  if (!parsed.success) return;
  const { view, release, occurrence, bodyPost, bodyRevision, bodySha256, bodyLanguage } = parsed.output.search;
  if (view !== 'chapter' || !release || !occurrence || !bodyPost || !bodyRevision || !bodySha256) return;
  const canonical = hostedBookHref(parsed.output.catalogueId, parsed.output.locale, {
    view,
    release,
    occurrence,
    bodyPost,
    bodyRevision,
    bodySha256,
    ...(bodyLanguage ? { bodyLanguage } : {}),
  });
  if (href === canonical) return parsed.output;
}

/** Check the shared reader's exact publication admission without fetching a chapter body. */
export async function desktopPublicChapterAdmission(request: Request, anonymousReader: AnonymousReader) {
  const headers = new Headers({ 'cache-control': 'private, no-store' });
  if (request.method !== 'HEAD') {
    headers.set('allow', 'HEAD');
    return new Response(null, { status: 405, headers });
  }
  const url = new URL(request.url);
  const href = url.searchParams.get('href');
  if (url.pathname !== desktopPublicChapterAdmissionPath || url.searchParams.size !== 1 || !href)
    return new Response(null, { status: 404, headers });
  const address = exactChapterAddress(href);
  if (!address) return new Response(null, { status: 404, headers });

  const classified = (status: 204 | 404) => {
    headers.set('x-rezics-public-book-chapter', href);
    return new Response(null, { status, headers });
  };
  try {
    const visit = await readWithin(
      async (signal) => {
        const reader = anonymousReader(address.locale, signal);
        // The route observer matches the full target and supplied language. Omission selects the canonical default.
        return reader && observeHostedBookVisit(reader, address, { kind: 'anonymous' }, '');
      },
      request.signal,
      4_000,
    );
    if (visit?.state === 'ready' && visit.address.kind === 'chapter') return classified(204);
    if (visit?.state === 'denied' || visit?.state === 'not-found') return classified(404);
  } catch {
    // An interrupted observation cannot prove the chapter is public or concealed.
  }
  return new Response(null, { status: 503, headers });
}
