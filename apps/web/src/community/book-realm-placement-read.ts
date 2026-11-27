import * as v from 'valibot';

const common = { scope: v.literal('same-home'), allRealms: v.literal('preparing') };
const item = v.strictObject({ realmId: v.pipe(v.string(), v.uuid()), title: v.nullable(v.string()) });
const responseSchema = v.variant('state', [
  v.strictObject({ ...common, state: v.literal('preparing') }),
  v.strictObject({ ...common, state: v.literal('ready'), items: v.pipe(v.array(item), v.maxLength(20)) }),
]);
type BookRealmHome = v.InferOutput<typeof responseSchema>;

export type BookRealmHomeRead =
  | { kind: 'read'; reader: string; value: BookRealmHome }
  | { kind: 'denied' | 'unavailable' };

export async function readBookRealmHome(
  fetcher: typeof fetch,
  work: string,
  origin: string | undefined,
  authorization: string | undefined | null,
  reader: string | undefined | null,
  language: string | undefined,
  signal: AbortSignal,
): Promise<BookRealmHomeRead> {
  if (!authorization || !reader) return { kind: 'denied' };
  if (!origin) return { kind: 'unavailable' };
  const headers = new Headers({ authorization, accept: 'application/json' });
  if (language) headers.set('accept-language', language);
  try {
    const response = await fetcher(new URL(`/v1/books/${encodeURIComponent(work)}/realmPlacements/sameHome`, origin), {
      headers,
      redirect: 'manual',
      cache: 'no-store',
      signal,
    });
    if ([401, 403, 404].includes(response.status)) return { kind: 'denied' };
    if (!response.ok) return { kind: 'unavailable' };
    const parsed = v.safeParse(responseSchema, await response.json());
    if (!parsed.success) return { kind: 'unavailable' };
    if (parsed.output.state === 'ready') {
      const ids = parsed.output.items.map(({ realmId }) => realmId.toLowerCase());
      if (new Set(ids).size !== ids.length) return { kind: 'unavailable' };
    }
    return { kind: 'read', reader, value: parsed.output };
  } catch {
    return { kind: 'unavailable' };
  }
}
