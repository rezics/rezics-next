import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { isLocale } from '../../../paraglide/runtime.js';
import { pageText } from '../../pages/shared';
import { subjectCatalogueTagDefinitions } from '../../pages/subject-catalogue-metadata';
import { loadSubjectPage } from '../../pages/subject-page-load';
import { subjectBody } from '../../pages/subject-read';
import { candidateContext } from '../candidate-context';
import { encodedBytes } from '../release-fidelity/encoding';
import { comparisonRecord, subjectId, type ComparisonAddress, type Pair } from './model';

function comparisonAddress(input: ComparisonAddress): ComparisonAddress {
  const uuid = (value: unknown) => typeof value === 'string' && subjectId.test(value);
  if (
    !input ||
    !uuid(input.id) ||
    !uuid(input.other) ||
    input.id === input.other ||
    !uuid(input.context) ||
    !isLocale(input.locale) ||
    (input.reader !== null && !uuid(input.reader)) ||
    (input.realm === undefined
      ? input.context !== candidateContext || input.reader !== null
      : !uuid(input.realm) || input.context === candidateContext)
  )
    throw new Error('Invalid Subject comparison');
  const { id, other, locale, context, realm, reader } = input;
  return { id, other, locale, context, realm, reader };
}

/** Same admission as the overview. A failed, redirected or differently scoped side retires the whole pair. */
export const loadComparison = createServerFn({ method: 'POST', strict: false })
  .validator(comparisonAddress)
  .handler(async ({ data }): Promise<Pair | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { id, other, locale, context, realm, reader } = data;
    const signal = getRequest().signal;
    try {
      const { subjectKernelClient } = await import('../../pages/subject-queries');
      const { client, authorization } = await subjectKernelClient(locale, realm, reader, signal);
      const read = async (expected: string) => {
        const loaded = await loadSubjectPage(client, expected, undefined, locale, {
          authorization,
          realm,
          signal,
          includeTermsAuthority: false,
        });
        if (loaded.kind !== 'page') return;
        const { page } = loaded;
        const body = subjectBody(page);
        if (
          !body ||
          page.account ||
          body.account ||
          page.subject !== expected ||
          body.subject.id !== expected ||
          body.subject.context !== context ||
          (page.context && page.context.id !== context) ||
          (page.context?.population.kind === 'realm' ? page.context.population.id : undefined) !== realm
        )
          return;
        const release = subjectCatalogueTagDefinitions(body.subject, page.catalogue);
        const type = pageText(release?.types[body.subject.type]?.labels, locale);
        const record = comparisonRecord(body.subject, body.related, type, locale);
        if (record.facts.length > 512 || encodedBytes(record) > 512 * 1024) return;
        return record;
      };
      const [left, right] = await Promise.all([read(id), read(other)]);
      return left && right && !signal.aborted ? { left, right } : null;
    } catch {
      return null;
    }
  });
