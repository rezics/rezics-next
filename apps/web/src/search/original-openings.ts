import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { hostedId } from '../books/reader/native-api';
import { hasKernelOrigin, kernelClient } from '../kernel/client';

const title = v.pipe(
  v.string(),
  v.maxLength(512),
  v.check((s) => !!s.trim() && !s.includes('\0') && s.isWellFormed() && [...s].length <= 256),
);
const cursor = v.pipe(v.string(), v.minLength(1), v.maxLength(4096));
const page = v.strictObject({
  items: v.pipe(v.array(v.strictObject({ catalogueId: hostedId, revisionId: hostedId, title })), v.maxLength(4)),
  nextCursor: v.nullable(cursor),
});
export type OpeningMatches = v.InferOutput<typeof page>;

/** Independent visitor read. Never forward criteria, credentials or the catalogue cursor. */
export const findOriginalOpenings = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(v.strictObject({ title, cursor: v.optional(cursor) }), input))
  .handler(async ({ data }): Promise<OpeningMatches | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    if (!hasKernelOrigin()) return null;
    const response = await kernelClient().hostedCatalogues.openings.get({
      query: { title: data.title, ...(data.cursor && { cursor: data.cursor }) },
      fetch: { signal: getRequest().signal, cache: 'no-store', credentials: 'omit', redirect: 'manual' },
    });
    const parsed = v.safeParse(page, response.data);
    if (response.status !== 200 || response.error || !parsed.success) return null;
    const expected = data.title.trim().normalize('NFC');
    const items = parsed.output.items;
    if (
      items.some(
        (item) =>
          item.title.trim().normalize('NFC') !== expected ||
          item.revisionId.slice(24, 28) !== item.catalogueId.slice(24, 28),
      ) ||
      new Set(items.map((item) => item.catalogueId)).size !== items.length ||
      parsed.output.nextCursor === data.cursor
    )
      return null;
    return parsed.output;
  });
