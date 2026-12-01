import * as v from 'valibot';
import { readWithin } from '../../kernel/read-deadline';
import { parseSearch } from '../../router-search';
import { hostedBookHref, hostedBookVisitSchema } from './address';
import { hostedId, type HostedCatalogueApi, type HostedQuery } from './native-api';
import { createOfflineHostedBookSource, type OfflineHostedBookManifest } from './offline-source';

export const offlineBookOfferPath = '/api/book-offline-offer';

const offerSchema = v.strictObject({
  href: v.pipe(v.string(), v.minLength(1), v.maxLength(1024)),
  authorId: hostedId,
});
const offerConfigSchema = v.union([offerSchema, v.strictTuple([offerSchema, offerSchema])]);
type Offer = v.InferOutput<typeof offerSchema>;
export type NativeOfflineBookOfferConfig = Offer | readonly [Offer, Offer];

const headers = {
  'cache-control': 'private, no-store',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex',
};
const offerReadTimeout = 10_000;
type OfferReader = Pick<HostedCatalogueApi, 'body' | 'catalogue'>;
type OfferReaderFactory = (locale: OfflineHostedBookManifest['locale'], signal: AbortSignal) => OfferReader | undefined;

function exactOffer({ href, authorId }: Offer) {
  let parsedHref: URL;
  try {
    parsedHref = new URL(href, 'https://offer.invalid');
  } catch {
    return;
  }
  const [, locale, , catalogueId] = parsedHref.pathname.split('/');
  const address = v.safeParse(hostedBookVisitSchema, {
    catalogueId,
    locale,
    search: parseSearch(parsedHref.search),
  });
  if (!address.success) return;
  const { release, occurrence, bodyPost, bodyRevision, bodySha256, bodyLanguage } = address.output.search;
  if (!release || !occurrence || !bodyPost || !bodyRevision || !bodySha256) return;
  const canonical = hostedBookHref(address.output.catalogueId, address.output.locale, {
    view: 'chapter',
    release,
    occurrence,
    bodyPost,
    bodyRevision,
    bodySha256,
    ...(bodyLanguage ? { bodyLanguage } : {}),
  });
  if (href !== canonical) return;
  return {
    href,
    catalogueId: address.output.catalogueId,
    locale: address.output.locale,
    release,
    occurrence,
    bodyPost,
    bodyRevision,
    bodySha256,
    bodyLanguage,
    authorId,
  };
}

/** Each configured chapter must have its own exact canonical address and author opt-in. */
function configuredOffer(config: string | undefined, href: string) {
  if (!config || config.length > 4096 || href.length > 1024) return;
  let input: unknown;
  try {
    input = JSON.parse(config);
  } catch {
    return;
  }
  const parsed = v.safeParse(offerConfigSchema, input);
  if (!parsed.success) return;
  const offers = parsed.output;
  if (!Array.isArray(offers)) return offers.href === href ? exactOffer(offers) : undefined;

  const first = exactOffer(offers[0]);
  const second = exactOffer(offers[1]);
  if (!first || !second || first.href === second.href) return;
  return [first, second].find((offer) => offer.href === href);
}

export async function offlineBookOfferResponse(
  request: Request,
  config: string | undefined,
  reader: OfferReaderFactory,
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD')
    return new Response(null, { status: 405, headers: { ...headers, allow: 'GET, HEAD' } });
  const search = new URL(request.url).searchParams;
  const href = search.get('href');
  const offer = search.size === 1 && href ? configuredOffer(config, href) : undefined;
  if (!offer) return new Response(null, { status: 404, headers });
  if (request.method === 'HEAD') return new Response(null, { status: 204, headers });

  try {
    return await readWithin(
      async (signal) => {
        const api = reader(offer.locale, signal);
        if (!api?.body) return new Response(null, { status: 503, headers });
        const publication = { kind: 'publication', revisionId: offer.release } as const;
        const exactBody: HostedQuery = {
          ...publication,
          targetPostId: offer.bodyPost,
          targetRevisionId: offer.bodyRevision,
          targetSha256: offer.bodySha256,
          ...(offer.bodyLanguage ? { language: offer.bodyLanguage } : {}),
        };
        const [title, body] = await Promise.all([
          api.catalogue(offer.catalogueId, { ...publication, includeTitle: '1' }),
          api.body(offer.catalogueId, offer.occurrence, exactBody),
        ]);
        if (title.state === 'unavailable' || body.state === 'unavailable')
          return new Response(null, { status: 503, headers });
        if (title.state !== 'ready' || body.state !== 'ready') return new Response(null, { status: 404, headers });

        const { value } = body;
        const { document, occurrence } = value;
        const catalogue = title.value;
        if (
          catalogue.kind !== 'publication' ||
          catalogue.catalogueId !== offer.catalogueId ||
          catalogue.revisionId !== offer.release ||
          !catalogue.title?.trim() ||
          value.kind !== 'publication' ||
          value.catalogueId !== offer.catalogueId ||
          value.revisionId !== offer.release ||
          !value.sourceRevisionId ||
          catalogue.sourceRevisionId !== value.sourceRevisionId ||
          value.selectedLanguage !== (offer.bodyLanguage ?? null) ||
          occurrence.kind !== 'chapter' ||
          occurrence.availability !== 'available' ||
          occurrence.occurrenceId !== offer.occurrence ||
          occurrence.target.postId !== offer.bodyPost ||
          occurrence.target.revisionId !== offer.bodyRevision ||
          occurrence.target.sha256 !== offer.bodySha256 ||
          document?.authorId !== offer.authorId ||
          document.licence !== 'CC0-1.0' ||
          document.sha256 !== offer.bodySha256
        )
          return new Response(null, { status: 404, headers });

        const manifest: OfflineHostedBookManifest = {
          version: 1,
          permission: 'retain-offline',
          locale: offer.locale,
          publicationTitle: catalogue.title,
          resolution: {
            ...value,
            kind: value.kind,
            sourceRevisionId: value.sourceRevisionId,
            occurrence: { ...occurrence, kind: occurrence.kind, availability: occurrence.availability },
            document: { ...document, licence: document.licence },
          },
        };
        const download = await createOfflineHostedBookSource(manifest);
        if (!download) return new Response(null, { status: 404, headers });
        const languageMatches = (download.address.selection.bodyLanguage ?? null) === (offer.bodyLanguage ?? null);
        download.retire();
        return languageMatches ? Response.json(manifest, { headers }) : new Response(null, { status: 404, headers });
      },
      request.signal,
      offerReadTimeout,
    );
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
