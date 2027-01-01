import * as v from 'valibot';
import { parseRetryAfterDeadline } from '../kernel/retry-after';
import { problemCode } from '../kernel/problem-code';

const common = { scope: v.literal('same-home'), allRealms: v.literal('preparing') };
export const bookRealmHomeCursor = v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{1,4096}$/));
const item = v.strictObject({ realmId: v.pipe(v.string(), v.uuid()), title: v.nullable(v.string()) });
const responseSchema = v.variant('state', [
  v.strictObject({ ...common, state: v.literal('preparing') }),
  v.strictObject({
    ...common,
    state: v.literal('ready'),
    items: v.pipe(v.array(item), v.maxLength(20)),
    next: v.nullable(bookRealmHomeCursor),
  }),
]);
type BookRealmHome = v.InferOutput<typeof responseSchema>;

export type BookRealmHomeRead =
  | { kind: 'read'; reader: string; value: BookRealmHome; retryAt?: number }
  | { kind: 'denied' | 'unavailable' | 'stale' };

export async function readBookRealmHome(
  fetcher: typeof fetch,
  work: string,
  origin: string | undefined,
  authorization: string | undefined | null,
  reader: string | undefined | null,
  language: string | undefined,
  signal: AbortSignal,
  cursor?: string,
): Promise<BookRealmHomeRead> {
  if (!authorization || !reader) return { kind: 'denied' };
  if (!origin) return { kind: 'unavailable' };
  const headers = new Headers({ authorization, accept: 'application/json' });
  if (language) headers.set('accept-language', language);
  try {
    const url = new URL(`/v1/books/${encodeURIComponent(work)}/realmPlacements/sameHome`, origin);
    if (cursor !== undefined) url.searchParams.set('cursor', cursor);
    const response = await fetcher(url, {
      headers,
      redirect: 'manual',
      cache: 'no-store',
      signal,
    });
    if ([401, 403, 404].includes(response.status)) return { kind: 'denied' };
    if (cursor && (response.status === 400 || response.status === 409)) {
      const code = problemCode(await response.json());
      if (code === 'invalid_cursor' || code === 'stale_cursor') return { kind: 'stale' };
    }
    if (!response.ok) return { kind: 'unavailable' };
    const parsed = v.safeParse(responseSchema, await response.json());
    if (!parsed.success) return { kind: 'unavailable' };
    if (parsed.output.state === 'ready') {
      const ids = parsed.output.items.map(({ realmId }) => realmId.toLowerCase());
      if (new Set(ids).size !== ids.length || parsed.output.next === cursor) return { kind: 'unavailable' };
    }
    const retryAt =
      parsed.output.state === 'preparing'
        ? parseRetryAfterDeadline(response.headers.get('retry-after'), Date.now())
        : undefined;
    return { kind: 'read', reader, value: parsed.output, ...(retryAt === undefined ? {} : { retryAt }) };
  } catch {
    return { kind: 'unavailable' };
  }
}
