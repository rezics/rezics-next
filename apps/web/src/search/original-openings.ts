import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { hostedId } from '../books/reader/native-api';
import { checkedPublicOpening, openingTitle } from '../books/reader/public-opening-value';
import { documentExcerpt } from '../features/pages/document-excerpt';
import { hasKernelOrigin, kernelClient } from '../kernel/client';

const cursor = v.pipe(v.string(), v.minLength(1), v.maxLength(4096));
const lookup = v.strictObject({ title: openingTitle, cursor: v.optional(cursor) });
const match = v.strictObject({ catalogueId: hostedId, revisionId: hostedId, title: openingTitle });
const page = v.strictObject({
  items: v.pipe(v.array(match), v.maxLength(4)),
  nextCursor: v.nullable(cursor),
});
export type OpeningMatches = v.InferOutput<typeof page>;
export type OpeningPreview = { text: string; complete: boolean; licence: string } | null;

function sameTitle(a: string, b: string) {
  return a.trim().normalize('NFC') === b.trim().normalize('NFC');
}

function anonymousRead() {
  setResponseHeader('cache-control', 'private, no-store');
  return { signal: getRequest().signal, cache: 'no-store', credentials: 'omit', redirect: 'manual' } as const;
}

/** Independent visitor read. Never forward criteria, credentials or the catalogue cursor. */
async function lookupPage({ title, cursor }: v.InferOutput<typeof lookup>, fetch: ReturnType<typeof anonymousRead>) {
  fetch.signal.throwIfAborted();
  const response = await kernelClient().hostedCatalogues.openings.get({
    query: { title, ...(cursor && { cursor }) },
    fetch,
  });
  fetch.signal.throwIfAborted();
  const parsed = v.safeParse(page, response.data);
  if (response.status !== 200 || response.error || !parsed.success) return null;
  const items = parsed.output.items;
  if (
    items.some(
      (item) => !sameTitle(item.title, title) || item.revisionId.slice(24, 28) !== item.catalogueId.slice(24, 28),
    ) ||
    new Set(items.map((item) => item.catalogueId)).size !== items.length ||
    parsed.output.nextCursor === cursor
  )
    return null;
  return parsed.output;
}

export const findOriginalOpenings = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(lookup, input))
  .handler(async ({ data }): Promise<OpeningMatches | null> => {
    const fetch = anonymousRead();
    return hasKernelOrigin() ? lookupPage(data, fetch) : null;
  });

/** Return only visible text from the selected public revision, without resolving media or linked identities. */
export const previewOriginalOpening = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(v.strictObject({ ...lookup.entries, item: match }), input))
  .handler(async ({ data }): Promise<OpeningPreview> => {
    const fetch = anonymousRead();
    const { catalogueId, revisionId, title } = data.item;
    if (!hasKernelOrigin() || !sameTitle(title, data.title) || revisionId.slice(24, 28) !== catalogueId.slice(24, 28))
      return null;
    const response = await kernelClient().hostedCatalogues({ id: catalogueId }).opening.get({ fetch });
    fetch.signal.throwIfAborted();
    if (response.status !== 200 || response.error) return null;
    const opening = await checkedPublicOpening(response.data, catalogueId);
    if (!opening || opening.revisionId !== revisionId || opening.title !== title || opening.subjectIds.length)
      return null;
    const excerpt = documentExcerpt(opening.body, 120, { plain: true });

    // The author can stop listing this exact revision while leaving its direct link public.
    const current = await lookupPage(data, fetch);
    if (
      !current?.items.some(
        (row) => row.catalogueId === catalogueId && row.revisionId === revisionId && row.title === title,
      )
    )
      return null;
    return { ...excerpt, licence: opening.licence };
  });
