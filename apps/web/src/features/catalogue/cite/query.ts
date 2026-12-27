import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { readBookIsbn } from '../../../books/catalogue/server';
import { searchSubjectChoices } from '../../../subject/choice-search';
import { citationFinder } from './find';
import type { ReadSource } from './project';
import { isLocale, type Locale } from '../../../paraglide/runtime.js';
import { referenceId } from '../../../subject/pasted-reference';
import type { Source } from './source';

/** Resolve exactly one anonymous overview, never a personal suggestion, scoped fallback or merge substitute. */
export const readCitation = createServerFn({ method: 'GET', strict: false })
  .validator((input: { id: string; locale: string }) => {
    if (!input || typeof input.id !== 'string' || !referenceId.test(input.id) || !isLocale(input.locale))
      throw new TypeError('Invalid citation');
    return { id: input.id.toLowerCase(), locale: input.locale };
  })
  .handler(async ({ data }): Promise<Source | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { id, locale } = data;
    const signal = getRequest().signal;
    const { kernelClient } = await import('../../../kernel/client');
    const { loadSubjectPage } = await import('../../pages/subject-page-load');
    const { includeReleasedWorkCatalogue } = await import('../../pages/subject-page-composition');
    const { subjectBody } = await import('../../pages/subject-read');
    const { publicSource } = await import('./source');
    const client = kernelClient(locale);
    const loaded = await loadSubjectPage(client, id, undefined, locale, { signal, includeTermsAuthority: false });
    if (loaded.kind !== 'page' || loaded.page.subject !== id) return null;
    const page = await includeReleasedWorkCatalogue(
      client,
      loaded.page,
      subjectBody(loaded.page)?.subject,
      undefined,
      signal,
    );
    signal.throwIfAborted();
    return publicSource(page, id, locale) ?? null;
  });

export function citationTools(locale: Locale) {
  const read: ReadSource = (id, signal) => readCitation({ data: { id, locale }, signal });
  return { read, find: citationFinder(locale, read, searchSubjectChoices, readBookIsbn) };
}
