import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import { hostedId, type HostedRead } from './native-api';

const schema = v.strictObject({
  subjectId: hostedId,
  items: v.pipe(
    v.array(
      v.strictObject({
        catalogueId: hostedId,
        revisionId: hostedId,
        kind: v.literal('publication'),
        sourceRevisionId: v.nullable(hostedId),
        threadId: v.nullable(hostedId),
        title: v.optional(v.pipe(v.string(), v.maxLength(512))),
      }),
    ),
    v.maxLength(20),
  ),
  nextCursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
});
type SubjectResource = ReturnType<KernelClient['subjects']>;
export type HostedDiscoveryPage = NonNullable<Awaited<ReturnType<SubjectResource['hostedCatalogues']['get']>>['data']>;

// A single visible row on a sparse or later page is still a choice.
export function solePublication(page: HostedDiscoveryPage, cursor?: string) {
  const [book] = page.items;
  return !cursor && !page.nextCursor && page.items.length === 1 && book?.sourceRevisionId ? book : null;
}

/** One current, bounded discovery page. Sparse windows retain their native continuation. */
export async function readHostedDiscovery(
  client: KernelClient,
  authorization: string | null,
  subjectId: string,
  cursor: string | undefined,
  signal: AbortSignal,
): Promise<HostedRead<HostedDiscoveryPage>> {
  const result = await client.subjects({ id: subjectId }).hostedCatalogues.get({
    query: { includeTitle: '1', limit: '20', ...(cursor ? { cursor } : {}) },
    ...(authorization ? { headers: { authorization } } : {}),
    fetch: { signal, cache: 'no-store', redirect: 'manual' },
  });
  if (result.status === 401 || result.status === 403) return { state: 'denied' };
  if (result.status === 404) return { state: 'not-found' };
  if (result.status === 400 || result.status === 412) return { state: 'changed' };
  if (result.status !== 200 || result.error) return { state: 'unavailable' };
  const parsed = v.safeParse(schema, result.data);
  if (!parsed.success || parsed.output.subjectId !== subjectId) return { state: 'unavailable' };
  return {
    state: 'ready',
    value: {
      ...parsed.output,
      items: parsed.output.items.map(({ title, ...rest }) => (title === undefined ? rest : { ...rest, title })),
    },
  };
}
