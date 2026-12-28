import { env } from 'cloudflare:workers';
import {
  configuredHostedEpubOffer,
  hostedEpubHref,
  type HostedEpubBinding,
} from '../books/reader/epub-offer';
import { hostedEpubMediaType } from '../books/reader/epub-format';
import { admitsHostedEpubAcquisition } from '../books/reader/epub.server';
import { configuredKernelOrigin, kernelClient } from '../kernel/client';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { SessionEnv } from '../session/client';
import { prepareSession, viewerCredential } from '../session/request';
import { validatePublicOrigin } from '../shell/origin';
import { subjectHref } from '../subject/subject-href';
import { PERSONAL_SHELF_PAGE_LIMIT } from './shelf/entries-read';
import { libraryListQuery } from './read-query';
import { shelfCursor } from './shelf/shelf-params';

const mediaType = 'application/opds+json';
const editionType = 'bf:Instance';
const privateHeaders = {
  'cache-control': 'private, no-store',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex, nofollow',
};

function refused(status: 400 | 401 | 403 | 404 | 503): Response {
  return new Response(null, {
    status,
    headers: status === 401 ? { ...privateHeaders, 'www-authenticate': 'Bearer' } : privateHeaders,
  });
}

/** One native shelf window, with only its current, exact Edition summaries disclosed. */
export async function personalOpdsDirectory(request: Request): Promise<Response> {
  try {
    return await readWithin(
      async (signal) => {
        const bindings = env as Partial<SessionEnv> & HostedEpubBinding & { PUBLIC_ORIGIN?: string };
        const stale = await prepareSession(request, bindings);
        const authorization = viewerCredential(request);
        if (stale || !authorization) return refused(401);
        if (!configuredKernelOrigin()) return refused(503);

        const search = new URL(request.url).searchParams;
        const cursor = shelfCursor(search.get('cursor'));
        if (search.size > 1 || (search.size === 1 && !cursor)) return refused(400);

        const locale = getLocale();
        const origin = validatePublicOrigin(bindings.PUBLIC_ORIGIN, request.url);
        const client = kernelClient(locale);
        const readShelf = async () => {
          signal.throwIfAborted();
          const result = await client.libraryEntries.get({
            query: {
              ...libraryListQuery(cursor, PERSONAL_SHELF_PAGE_LIMIT),
              type: editionType,
              orderBy: 'lastActivity',
              direction: 'desc',
            },
            headers: { authorization },
            fetch: { signal, cache: 'no-store', redirect: 'manual' },
          });
          const { status } = result;
          if (status === 400 || status === 401 || status === 403 || status === 404) return refused(status);
          if (status !== 200 || result.error || !result.data) return refused(503);

          const { libraryEntries, next } = result.data;
          const nextCursor = next === null ? null : shelfCursor(next);
          if (libraryEntries.length > PERSONAL_SHELF_PAGE_LIMIT || nextCursor === undefined) return refused(503);
          const editions = libraryEntries.flatMap((entry) => {
            const subject = 'subject' in entry ? entry.subject : null;
            if (!subject || subject.id !== entry.subjectId || subject.type !== editionType) return [];
            const label = subject.label;
            const title = (typeof label === 'string' ? label : label?.value)?.trim();
            if (!title) return [];
            const { href } = subjectHref({ id: subject.id, label: title }, locale);
            const link = { rel: 'alternate', href: new URL(href, origin).href, title, type: 'text/html' };
            return [{ id: subject.id, title, link }];
          });
          return { editions, nextCursor };
        };
        let shelf = await readShelf();
        if (shelf instanceof Response) return shelf;
        const offer = configuredHostedEpubOffer(bindings);
        let admittedAcquisition = false;
        if (offer && shelf.editions.some(({ id }) => id === offer.editionSubjectId)) {
          admittedAcquisition = await admitsHostedEpubAcquisition(request, offer, locale, signal);
          // Close the private shelf read after Content performs its bounded export admission.
          shelf = await readShelf();
          if (shelf instanceof Response) return shelf;
        }

        const { editions, nextCursor } = shelf;
        const directoryUrl = (continuation?: string) => {
          const url = new URL(`/${locale}/library/opds`, origin);
          if (continuation) url.searchParams.set('cursor', continuation);
          return url.href;
        };
        const links = [{ rel: 'self', href: directoryUrl(cursor), type: mediaType }];
        if (nextCursor) links.push({ rel: 'next', href: directoryUrl(nextCursor), type: mediaType });

        const exactEdition = editions.find(({ id }) => id === offer?.editionSubjectId);
        const acquiredEdition = admittedAcquisition && offer && exactEdition ? { edition: exactEdition, offer } : undefined;
        const publication = acquiredEdition && {
          metadata: {
            '@type': 'http://schema.org/Book',
            identifier: `urn:uuid:${acquiredEdition.edition.id}`,
            title: acquiredEdition.edition.title,
            language: acquiredEdition.offer.language,
          },
          links: [
            acquiredEdition.edition.link,
            {
              rel: 'acquisition',
              href: new URL(hostedEpubHref(acquiredEdition.offer, locale), origin).href,
              type: hostedEpubMediaType,
            },
          ],
        };
        const navigation = editions.filter(({ id }) => id !== acquiredEdition?.edition.id).map(({ link }) => link);
        const heading = m.library_heading({}, { locale });
        if (!publication && navigation.length === 0) {
          navigation.push(
            nextCursor
              ? { rel: 'next', href: directoryUrl(nextCursor), title: m.library_next_page({}, { locale }), type: mediaType }
              : { rel: 'alternate', href: new URL(`/${locale}/library`, origin).href, title: heading, type: 'text/html' },
          );
        }
        const collection = publication
          ? navigation.length
            ? {
                groups: [
                  { metadata: { title: m.book_reader_epub_export({}, { locale }) }, publications: [publication] },
                  { metadata: { title: heading }, navigation },
                ],
              }
            : { publications: [publication] }
          : { navigation };
        signal.throwIfAborted();
        return Response.json(
          { metadata: { title: heading }, links, ...collection },
          { headers: { ...privateHeaders, 'content-type': mediaType, 'content-language': locale } },
        );
      },
      request.signal,
      10_000,
    );
  } catch {
    return refused(503);
  }
}
