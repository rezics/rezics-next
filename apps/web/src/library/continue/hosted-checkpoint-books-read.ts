import type { KernelClient } from '@rezics/client';
import { publicRelatedWorkStatement } from '@rezics/composition';
import { editionProperty } from '../../features/catalogue/work-release-cards';
import type { Locale } from '../../paraglide/runtime.js';

export type RelatedBook = {
  kind: 'sequel' | 'series';
  id: string;
  label: string;
  language: string;
};

const series = 'wdt:P179';
const follows = 'wdt:P155';
const limit = 4;

/** One requested end, one work. A visible sequel need not be the next volume of a series. */
export async function readRelatedBooks(client: KernelClient, subjectId: string, language: Locale, signal: AbortSignal) {
  const fetch = { signal, cache: 'no-store', redirect: 'manual' } as const;
  const source = await client.subjects.previews.get({ query: { ids: subjectId }, fetch });
  const row = source.data?.previews[0];
  if (
    source.status !== 200 ||
    source.data?.previews.length !== 1 ||
    row?.original !== subjectId ||
    row.summary.id !== subjectId
  )
    return [];
  let work = subjectId;
  if (row.summary.type === 'bf:Instance') {
    // An unfiltered page with a lookahead keeps compilations and uncertain mappings out.
    const mapping = await client.subjects({ id: subjectId }).relations.get({
      query: { property: editionProperty, language, limit: 2 },
      fetch,
    });
    const page = mapping.data;
    const relation = page?.relations[0];
    if (
      mapping.status !== 200 ||
      !page?.freshness.caught_up ||
      page.next !== null ||
      (page.count && (!page.count.exact || page.count.value !== 1)) ||
      page.relations.length !== 1 ||
      !relation?.target ||
      relation.summary?.id !== relation.target ||
      relation.summary.type !== 'schema:Book' ||
      relation.statement.property.id !== editionProperty ||
      relation.statement.value.type !== 'value' ||
      relation.statement.value.content !== relation.target ||
      !publicRelatedWorkStatement(relation.statement)
    )
      return [];
    work = relation.target;
  } else if (row.summary.type !== 'schema:Book') return [];

  const subject = client.subjects({ id: work });
  const [memberships, sequels] = await Promise.all([
    subject.relations.get({ query: { property: series, language, limit }, fetch }),
    subject.links.get({ query: { property: follows, language, type: 'schema:Book', limit }, fetch }),
  ]);
  const choices = new Map<string, RelatedBook>();
  if (sequels.status === 200 && sequels.data?.freshness.caught_up && sequels.data.links.length <= limit) {
    for (const { subject: id, property, assertion, statement, summary } of sequels.data.links) {
      if (
        id === work ||
        property !== follows ||
        !assertion ||
        assertion.id !== statement ||
        assertion.property.id !== follows ||
        assertion.value.type !== 'value' ||
        assertion.value.content !== work ||
        !publicRelatedWorkStatement(assertion) ||
        summary?.id !== id ||
        summary.type !== 'schema:Book' ||
        !summary.label?.value.trim()
      )
        continue;
      choices.set(id, { kind: 'sequel', id, label: summary.label.value, language: summary.label.language });
    }
  }
  if (
    memberships.status === 200 &&
    memberships.data?.freshness.caught_up &&
    memberships.data.relations.length <= limit
  ) {
    for (const { target, summary, statement } of memberships.data.relations) {
      if (
        !target ||
        target === work ||
        summary?.id !== target ||
        summary.type !== 'schema:BookSeries' ||
        !summary.label?.value.trim() ||
        statement.property.id !== series ||
        statement.value.type !== 'value' ||
        statement.value.content !== target ||
        !publicRelatedWorkStatement(statement)
      )
        continue;
      choices.set(target, { kind: 'series', id: target, label: summary.label.value, language: summary.label.language });
    }
  }
  return [...choices.values()];
}
