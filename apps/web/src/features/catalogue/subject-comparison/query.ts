import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { isLocale } from '../../../paraglide/runtime.js';
import { loadSubjectPage } from '../../pages/subject-page-load';
import { candidateContext } from '../candidate-context';
import { publicCitationReading } from '../cite/source';
import { requirementFields } from './address';
import { comparisonOverview } from './projection';
import { comparisonLabels, subjectId, type ComparisonAddress, type ComparisonRecord, type Pair } from './model';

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

async function overviewReader(
  { locale, realm, reader, context }: Omit<ComparisonAddress, 'id' | 'other'>,
  signal: AbortSignal,
  withPins = false,
) {
  const { subjectKernelClient } = await import('../../pages/subject-queries');
  const { client, authorization } = await subjectKernelClient(locale, realm, reader, signal);
  return async (expected: string) => {
    const loaded = await loadSubjectPage(client, expected, undefined, locale, {
      authorization,
      realm,
      signal,
      includeTermsAuthority: false,
    });
    if (loaded.kind !== 'page') return;
    return comparisonOverview(
      loaded.page,
      expected,
      { locale, context, realm },
      comparisonLabels,
      withPins ? publicCitationReading : undefined,
    )?.record;
  };
}

/** A partial comparison, exact lookup or expanded search match gets one anonymous Global reading. */
export const loadComparisonEntry = createServerFn({ method: 'POST', strict: false })
  .validator((input: { id: string; locale: string }) => {
    if (typeof input?.id !== 'string' || !subjectId.test(input.id) || !isLocale(input.locale))
      throw new Error('Invalid comparison entry');
    return { id: input.id, locale: input.locale };
  })
  .handler(async ({ data }): Promise<ComparisonRecord | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    const signal = getRequest().signal;
    try {
      const read = await overviewReader({ locale: data.locale, context: candidateContext, reader: null }, signal);
      const entry = await read(data.id);
      if (!entry || signal.aborted) return null;
      // Two releases can have the same title. Prefer the identifying fields before other credits.
      const first = new Map<string, ComparisonRecord['facts'][number]>();
      for (const fact of entry.facts) if (!first.has(fact.property)) first.set(fact.property, fact);
      const { version, application, current, license, distribution, format, language, publisher, date } =
        requirementFields;
      const priority = entry.software
        ? [version, application, current, license, distribution]
        : entry.fields
          ? [format, language, publisher, date]
          : [];
      const facts = [];
      for (const property of new Set([...priority, ...first.keys()])) {
        const fact = first.get(property);
        if (fact) facts.push(fact);
        if (facts.length === 4) break;
      }
      return {
        id: entry.id,
        title: entry.title,
        type: entry.type,
        ...(entry.typeId && { typeId: entry.typeId }),
        facts,
      };
    } catch {
      return null;
    }
  });

/** Same admission as the overview. A failed, redirected or differently scoped side retires the whole pair. */
export const loadComparison = createServerFn({ method: 'POST', strict: false })
  .validator(comparisonAddress)
  .handler(async ({ data }): Promise<Pair | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { id, other } = data;
    const signal = getRequest().signal;
    try {
      const read = await overviewReader(data, signal, true);
      const [left, right] = await Promise.all([read(id), read(other)]);
      return left && right && !signal.aborted ? { left, right } : null;
    } catch {
      return null;
    }
  });
