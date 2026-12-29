import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { readDirectoryFrame } from '../../features/catalogue/type-frame';
import { kernelClient } from '../../kernel/client';
import { getLocale, locales } from '../../paraglide/runtime.js';
import { normalizeBookIsbn, type ReadBookIsbn } from './isbn-intake';
import { readBookCatalogue } from './model';

async function readBooksHost() {
  setResponseHeader('cache-control', 'private, no-store');
  const locale = getLocale();
  const { signal } = getRequest();
  const { resolveSiteZone } = await import('../../zones/directory/read.server');
  signal.throwIfAborted();
  const host = await resolveSiteZone('books', locale, signal);
  signal.throwIfAborted();
  return { host, locale, signal };
}

/** Resolve the host and its permitted destinations in one request. Only the built-in Zone uses global frames. */
export const loadBookCatalogue = createServerFn({ method: 'GET' }).handler(async () => {
  const { host, locale, signal } = await readBooksHost();
  if (host.kind !== 'builtin') return { host, catalogue: null };
  const client = kernelClient(locale);
  const catalogue = await readBookCatalogue(locale, (type) => readDirectoryFrame(client, type, locale, signal));
  signal.throwIfAborted();
  return { host, catalogue };
});

const readIsbnWithLocale = createServerFn({ method: 'GET' })
  .validator((input: { isbn: string; locale: string }) => {
    const { isbn, locale } = input ?? {};
    if (
      typeof isbn !== 'string' ||
      isbn.length !== 13 ||
      normalizeBookIsbn(isbn) !== isbn ||
      !locales.some((candidate) => candidate === locale)
    )
      return null;
    return { isbn, locale };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'no-store');
    if (!data) return { state: 'unavailable' as const };
    const result = await kernelClient(data.locale).subjects.isbn.get({
      query: { isbn: data.isbn },
      fetch: { signal: getRequest().signal, credentials: 'omit', cache: 'no-store', redirect: 'manual' },
    });
    if (result.status !== 200 || result.error || !result.data) return { state: 'unavailable' as const };
    return { state: 'ready' as const, complete: result.data.complete, editions: result.data.editions };
  });

export const readBookIsbn: ReadBookIsbn = (isbn, locale, signal) =>
  readIsbnWithLocale({ data: { isbn, locale }, signal });

/** A Library reader may ask for Books from an empty shelf. No other type is needed on that path. */
export const loadShelfBookDestination = createServerFn({ method: 'GET' }).handler(async () => {
  const { host, locale, signal } = await readBooksHost();
  if (host.kind !== 'builtin') return host;
  const book = await readDirectoryFrame(kernelClient(locale), 'schema:Book', locale, signal);
  return book.ok ? host : { kind: 'unavailable' as const };
});
