import { createKernelClient } from '@rezics/client';
import { createBoundedPublicSubjectGet } from '../api/import-fetch.ts';
import { isSubjectId, OnDemandInputError } from './input.ts';

export type IsbnLookupOptions = { apiOrigin: string; fetch?: typeof fetch; signal?: AbortSignal };
export type IsbnLookupResult =
  | { kind: 'editions'; complete: boolean; editions: { id: string; label: string }[] }
  | { kind: 'invalid-request' | 'unavailable'; status?: number };

/** Return exact native Edition choices for an ISBN-13 without selecting a Subject on the caller's behalf. */
export async function lookupEditionsByIsbn(isbn: string, options: IsbnLookupOptions): Promise<IsbnLookupResult> {
  if (!/^97[89][0-9]{10}$/u.test(isbn)) throw new OnDemandInputError('Expected a normalized ISBN-13.');
  let get: ReturnType<typeof createBoundedPublicSubjectGet>;
  try {
    get = createBoundedPublicSubjectGet({
      origin: options.apiOrigin,
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
  } catch {
    throw new OnDemandInputError('Expected a REZICS API origin.');
  }
  const client = createKernelClient(options.apiOrigin, {
    fetch: ((input, init) =>
      get(input instanceof Request ? input.url : String(input), init?.signal ?? options.signal)) as typeof fetch,
  });
  try {
    const result = await client.subjects.isbn.get({ query: { isbn } });
    if (result.status === 400) return { kind: 'invalid-request', status: result.status };
    if (result.status !== 200) return { kind: 'unavailable', status: result.status };
    const data = result.data;
    if (
      !data ||
      typeof data.complete !== 'boolean' ||
      !Array.isArray(data.editions) ||
      !data.editions.every((edition) => edition && isSubjectId(edition.id) && typeof edition.label === 'string')
    )
      return { kind: 'unavailable', status: result.status };
    return {
      kind: 'editions',
      complete: data.complete,
      editions: data.editions.map(({ id, label }) => ({ id, label })),
    };
  } catch {
    return { kind: 'unavailable' };
  }
}
