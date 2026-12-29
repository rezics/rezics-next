import { statementEvidence, watchDestinations } from './watch-evidence';
import type { KernelClient } from '@rezics/client';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { originalLanguage } from '../../subject/language';
import { defaultReader, type Reader } from '../../subject/reader';
import { subjectHref } from '../../subject/subject-href';
import { statementDocument } from '../pages/documents';
import { pageContext } from '../pages/page-model';
import { isRecord, pageText, spoilerLevel } from '../pages/shared';
import { loadSubjectPage, PageReadError } from '../pages/subject-page-load';
import { subjectBody } from '../pages/subject-read';
import { readClassificationSource } from '../pages/subject-classification-window';
import { valueRequest, type ValueRequest } from './value-address';
import { selectedStatement, valueFailure, type ValuePage, type ValueRead } from './value-explanation';

/** A Realm selects its own current page. The address can reject a different selection but cannot grant one. */
export async function readRealmValue(
  client: KernelClient,
  input: ValueRequest,
  authorization: string | undefined,
  preferences: Promise<Reader>,
  signal: AbortSignal,
): Promise<ValueRead> {
  try {
    const { id, context, realm, locale, property, expectedReader } = valueRequest(input);
    if (!realm || !context || expectedReader === undefined || !!expectedReader !== !!authorization)
      return { kind: 'invalid' };
    const loaded = await loadSubjectPage(client, id, undefined, locale, {
      realm,
      authorization,
      signal,
      includeTermsAuthority: false,
    });
    if (loaded.kind === 'missing') return { kind: 'missing' };
    if (loaded.kind !== 'page') return { kind: 'unavailable' };
    const source = loaded.page;
    if (
      source.subject !== id ||
      source.requestedRealm !== realm ||
      source.context?.id !== context ||
      source.context.population.kind !== 'realm' ||
      source.context.population.id !== realm
    )
      return { kind: 'unavailable' };
    const read = subjectBody(source);
    if (!read) {
      const planned = planReads(platformRegistry, source.document as CompositionDocument, pageContext(source));
      const slot = Object.entries(planned.reads).find(([, item]) => item.kind === 'subject' && item.id === id);
      return valueFailure(slot ? (source.reads[slot[0]]?.status ?? 503) : 503);
    }
    const { subject, documents } = read;
    if (subject.id !== id || subject.context !== context) return { kind: 'unavailable' };
    const title = pageText(subject.labels, locale, originalLanguage(subject));
    const page: ValuePage = {
      id,
      context,
      realm,
      realmTitle: source.context.population.title,
      title,
      href: subjectHref({ id, label: title.text }, locale).href,
      typeLabel: pageText(undefined, locale),
      propertyLabel: pageText(undefined, locale),
      labels: {},
      related: {},
    };
    const later = input.relationCursor
      ? await readClassificationSource(client, input, authorization ? { authorization } : {}, signal)
      : undefined;
    if (input.relationCursor && !later) return { kind: 'unavailable' };
    const selected = later?.selected ?? selectedStatement(subject, input);
    const related = later ? { ...read.related, ...later.related } : read.related;
    const reader = await preferences.catch(() => defaultReader);
    signal.throwIfAborted();
    if (!selected || spoilerLevel(selected) > reader.spoilerLevel) {
      page.absence = selected ? 'withheld' : (subject.resolution[property] ?? 'not-selected');
      return { kind: 'ready', page };
    }

    // Return one selected assertion. No other statement, source record, candidate, history or write advice.
    page.statement = statementEvidence(selected, watchDestinations(subject.statements['rezics:watchUrl']));
    const catalogue = source.catalogue;
    const definitions =
      catalogue?.state === 'released' && catalogue.type === subject.type && catalogue.digest === selected.rezics.release
        ? catalogue.definitions
        : undefined;
    page.typeLabel = pageText(definitions?.types[subject.type]?.labels, locale);
    for (const part of [selected, ...selected.qualifiers, ...selected.references.flatMap((ref) => ref.parts)]) {
      const key = part.property.id;
      const label = pageText(related[key]?.labels ?? definitions?.properties[key]?.labels, locale);
      if (part === selected) page.propertyLabel = label;
      else page.labels[key] = label;
      if (part.property.data_type !== 'wikibase-item' || part.value.type !== 'value') continue;
      const target = part.value.content;
      if (typeof target === 'string' && Object.hasOwn(related, target) && related[target])
        page.related[target] = { labels: related[target].labels };
    }
    if (isRecord(documents) && statementDocument(id, selected, documents))
      page.documents = { [selected.id]: documents[selected.id] };
    return { kind: 'ready', page };
  } catch (error) {
    return error instanceof PageReadError ? valueFailure(error.status) : { kind: 'unavailable' };
  }
}
