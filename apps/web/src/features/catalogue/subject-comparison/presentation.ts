import { identityPeers } from '@rezics/ui/short-identifier';
import { m } from '../../../paraglide/messages.js';
import { subjectHref } from '../../../subject/subject-href';
import { valueExplanationHref } from '../value-explanation';
import type { ComparisonView } from './address';
import { compareRecords, type ComparisonRecord, type Fact, type Pair } from './model';

export function comparisonViews(locale: string) {
  const o = { locale: locale as never };
  return [
    { value: 'all' as const, label: m.subject_compare_all({}, o) },
    { value: 'shared' as const, label: m.subject_compare_shared({}, o) },
    { value: 'different' as const, label: m.subject_compare_different({}, o) },
    { value: 'single' as const, label: m.subject_compare_single({}, o) },
  ];
}

/** The table and plain text consume the same ordered, filtered rows and public labels. */
export function comparisonPresentation(
  pair: Pair,
  locale: string,
  view: ComparisonView,
  context: string,
  realm?: string,
) {
  const o = { locale: locale as never };
  const groups = compareRecords(pair);
  const views = comparisonViews(locale);
  const sections = views.flatMap(({ value, label }) =>
    value !== 'all' && (view === 'all' || view === value) && groups[value].length
      ? [{ name: value, heading: label, rows: groups[value] }]
      : [],
  );
  const title = (record: ComparisonRecord) => record.title.text || m.subject_value_unlabelled({}, o);
  const records = [pair.left, pair.right] as const;
  const identities = records.map((record) => ({ id: record.id, text: title(record) }));
  for (const { rows } of sections)
    for (const row of rows)
      for (const { value } of [...row.left, ...row.right])
        if (value.target) identities.push({ id: value.target, text: value.text });
  const peers = identityPeers(
    identities,
    (item) => item.id,
    (item) => [item.text],
  );

  // Process each potentially long heading once. The bounded slug is enough for every value address.
  const entries = records.map((record) => subjectHref({ id: record.id, label: title(record) }, locale));
  function explanation(record: ComparisonRecord, fact: Fact) {
    const address = {
      id: record.id,
      property: fact.property,
      statement: fact.statement,
      context,
      ...(realm && { realm }),
    };
    const entry = entries[record === pair.left ? 0 : 1]!;
    return { address, href: valueExplanationHref({ ...address, title: entry.params.slug }, locale) };
  }

  return {
    locale,
    context,
    realm,
    view,
    label: views.find((item) => item.value === view)!.label,
    empty: view === 'all' ? m.subject_compare_empty({}, o) : m.subject_compare_view_empty({}, o),
    sections,
    records,
    title,
    peers,
    entries,
    explanation,
  };
}
export type Presentation = ReturnType<typeof comparisonPresentation>;
export type Section = Presentation['sections'][number];

export function commonField(row: Section['rows'][number]) {
  const first = row.left[0] ?? row.right[0]!;
  return [...row.left, ...row.right].every(
    (fact) => fact.property === first.property && fact.label.text === first.label.text,
  )
    ? first.label
    : undefined;
}
