import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import { hostedBookHref } from '../books/reader/address';
import { hostedId } from '../books/reader/native-api';
import { readWithin } from '../kernel/read-deadline';
import type { Locale } from '../paraglide/runtime.js';
import { validatePublicOrigin } from '../shell/origin';
import { escapeXml, xmlDeclaration } from '../sitemap/xml';

const EMPTY_UPDATED = '1970-01-01T00:00:00Z';
const RELEASE_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
const authorReleaseAtomRoute = /^\/feeds\/authors\/([^/]+)\/releases\.atom$/;
const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const concealed = (status: number) => status === 404 || status === 403;

type AuthorClient = Pick<KernelClient, 'accounts' | 'hostedCatalogues'>;
type ReadOptions = Readonly<{ cache: 'no-store'; credentials: 'omit'; redirect: 'manual'; signal: AbortSignal }>;
type Release = Readonly<{ catalogueId: string; revisionId: string; title: string; updated: string }>;

export function authorReleaseAtomId(pathname: string): string | undefined {
  return authorReleaseAtomRoute.exec(pathname)?.[1];
}

function atomText(text: string): string {
  return escapeXml(text.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, ''));
}

async function readAuthorWindow(client: AuthorClient, accountId: string, fetch: ReadOptions, limit: number) {
  // The anonymous author window owns profile visibility and candidate admission.
  const page = await client
    .accounts({ accountId })
    .threads.get({ query: { kind: 'discussion', limit: String(limit) }, fetch });
  if (concealed(page.status)) return null;
  if (page.status !== 200 || !page.data) throw new Error('Author release source is unavailable');
  const catalogues = new Set<string>();
  for (const { authorId, kind, visibility, availability, firstPost } of page.data.threads.slice(0, limit)) {
    if (
      authorId === accountId &&
      kind === 'discussion' &&
      visibility === 'published' &&
      availability === 'available' &&
      firstPost.availability === 'available' &&
      'authorId' in firstPost &&
      firstPost.authorId === accountId &&
      firstPost.visibility === 'published' &&
      v.safeParse(hostedId, firstPost.id).success
    )
      catalogues.add(firstPost.id);
  }
  return catalogues;
}

/** Both the public Atom route and Feeds must supply an anonymous client. */
export async function readAuthorReleases(
  client: AuthorClient,
  accountId: string,
  signal: AbortSignal,
  limit: 2 | 5 = 5,
): Promise<Release[] | null> {
  const fetch = { cache: 'no-store', credentials: 'omit', redirect: 'manual', signal } as const;
  const catalogues = await readAuthorWindow(client, accountId, fetch, limit);
  if (!catalogues) return null;
  const releases = await Promise.all(
    [...catalogues].map(async (id): Promise<Release | null> => {
      const result = await client.hostedCatalogues({ id }).get({
        query: { kind: 'publication', includeTitle: '1' },
        headers: { 'rezics-release-author': accountId },
        fetch,
      });
      if (concealed(result.status)) return null;
      if (result.status !== 200 || !result.data) throw new Error('Hosted release source is unavailable');
      const updated = new Headers(result.headers).get('rezics-release-published-at');
      if (!updated) return null;
      const { catalogueId, revisionId, kind, title } = result.data;
      if (
        catalogueId !== id ||
        kind !== 'publication' ||
        !v.safeParse(hostedId, revisionId).success ||
        !RELEASE_DATE.test(updated)
      )
        throw new Error('Invalid current Hosted release');
      return title?.trim() ? { catalogueId, revisionId, title, updated } : null;
    }),
  );
  const admitted = releases.filter((release) => release !== null);
  if (!admitted.length) return [];
  // Recheck the same anonymous author window after Hosted reads. A changed audience
  // or opening may withhold a candidate, and this pass supplies no replacement rows.
  const current = await readAuthorWindow(client, accountId, fetch, limit);
  if (!current) return null;
  return admitted
    .filter(({ catalogueId }) => current.has(catalogueId))
    .sort(
      (left, right) => right.updated.localeCompare(left.updated) || left.revisionId.localeCompare(right.revisionId),
    );
}

function authorReleasesXml(origin: string, locale: Locale, accountId: string, releases: readonly Release[]): string {
  const self = `${origin}/feeds/authors/${accountId}/releases.atom`;
  const entries = releases
    .map(({ catalogueId, revisionId, title, updated }) => {
      const href = new URL(hostedBookHref(catalogueId, locale, { release: revisionId, view: 'contents' }), origin).href;
      return `<entry><id>urn:uuid:${revisionId}</id><title>${atomText(title)}</title><updated>${updated}</updated><link rel="alternate" href="${escapeXml(href)}"/></entry>`;
    })
    .join('\n');
  return `${xmlDeclaration}<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${locale}">
<id>urn:rezics:author-releases:${accountId}</id>
<title>REZICS author releases</title>
<updated>${releases[0]?.updated ?? EMPTY_UPDATED}</updated>
<author><name>REZICS</name></author>
<link rel="self" href="${escapeXml(self)}"/>
${entries}
</feed>`;
}

export async function authorReleaseFeedResponse(
  request: Request,
  accountId: string,
  publicOrigin: string | undefined,
  locale: Locale,
  createAnonymousClient: () => AuthorClient | undefined,
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD')
    return new Response(null, { status: 405, headers: { ...headers, allow: 'GET, HEAD' } });
  if (!v.safeParse(hostedId, accountId).success) return new Response(null, { status: 404, headers });
  try {
    const origin = validatePublicOrigin(publicOrigin);
    return await readWithin(
      async (signal) => {
        const client = createAnonymousClient();
        if (!client) return new Response(null, { status: 503, headers });
        const releases = await readAuthorReleases(client, accountId, signal);
        if (releases === null) return new Response(null, { status: 404, headers });
        return new Response(request.method === 'HEAD' ? null : authorReleasesXml(origin, locale, accountId, releases), {
          headers: { ...headers, 'content-type': 'application/atom+xml; charset=utf-8' },
        });
      },
      request.signal,
      10_000,
    );
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
