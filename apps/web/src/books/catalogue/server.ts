import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { readTypeDescriptor } from '../../features/catalogue/type-directory';
import { kernelClient } from '../../kernel/client';
import { getLocale, locales } from '../../paraglide/runtime.js';
import { normalizeBookIsbn, type ReadBookIsbn } from './isbn-intake';
import { readBookCatalogue } from './model';

/** Three finite metadata reads; no Subject, Search or private Library reads on this entry. */
export const loadBookCatalogue = createServerFn({ method: 'GET' }).handler(() =>
  readBookCatalogue(getLocale(), readTypeDescriptor),
);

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
