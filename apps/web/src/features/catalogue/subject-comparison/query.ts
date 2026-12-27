import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { isLocale } from '../../../paraglide/runtime.js';
import { fieldLabel, pageText } from '../../pages/shared';
import { subjectCatalogueTagDefinitions } from '../../pages/subject-catalogue-metadata';
import { loadSubjectPage } from '../../pages/subject-page-load';
import { subjectBody } from '../../pages/subject-read';
import { candidateContext } from '../candidate-context';
import { encodedBytes } from '../release-fidelity/encoding';
import { softwareReadingKind } from '../software-releases/model';
import { requirementFields } from './address';
import { comparisonRecord, subjectId, type ComparisonAddress, type ComparisonRecord, type Pair } from './model';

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
    const kind = body.subject.type;
    const software = release && softwareReadingKind(release, kind);
    const eligible = !realm && !!release && (!!software || kind === 'bf:Instance');
    const record = comparisonRecord(
      body.subject,
      body.related,
      type,
      locale,
      eligible ? release.properties : undefined,
    );
    // Field names come from the pinned schema even when neither reading discloses a value.
    if (eligible) {
      if (kind === 'bf:Instance') {
        record.edition = {
          release: body.subject.release,
          chapters: !!page.catalogue?.directions?.some(
            (direction) =>
              direction.property === 'rezics:chapter' &&
              direction.direction === 'forward' &&
              direction.state === 'admitted' &&
              direction.release === body.subject.release,
          ),
        };
      }
      if (software) record.software = true;
      const fields: NonNullable<ComparisonRecord['fields']> = {};
      const properties = new Set(release.types[kind]?.properties);
      for (const [code, property] of Object.entries(requirementFields)) {
        if (!properties.has(property)) continue;
        const label = fieldLabel(pageText(release.properties[property]?.labels, locale), locale);
        if (label.text) fields[code] = label;
      }
      if (Object.keys(fields).length) record.fields = fields;
    }
    if (record.facts.length > 512 || encodedBytes(record) > 512 * 1024) return;
    return record;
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
      return { id: entry.id, title: entry.title, type: entry.type, facts };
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
      const read = await overviewReader(data, signal);
      const [left, right] = await Promise.all([read(id), read(other)]);
      return left && right && !signal.aborted ? { left, right } : null;
    } catch {
      return null;
    }
  });
