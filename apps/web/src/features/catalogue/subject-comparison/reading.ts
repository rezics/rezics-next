import { alignByKey } from '@rezics/composition/analysis';
import { identityPeers } from '@rezics/ui/identifier-text';
import { overviewHref } from '../../../subject/overview-href';
import { valueLink } from '../value-link';
import { requirementChoices, type ComparisonRow } from './requirements';
import type { ComparisonView } from './address';
import type { ComparisonRecord, Fact, Pair } from './projection';

export type ComparisonWords = {
  all: string;
  shared: string;
  different: string;
  single: string;
  needs: string;
  gone: string;
  needMethod: string;
  method: string;
  summary: (shown: number, total: number) => string;
  unnamed: string;
  software: string;
  unknown: string;
  missing: string;
  matched: string;
  empty: string;
  viewEmpty: string;
  title: string;
  prepared: (time: string) => string;
  scope: string;
  exportScope: string;
  link: string;
  why: string;
};

export function viewChoices(words: Pick<ComparisonWords, ComparisonView>) {
  return (['all', 'shared', 'different', 'single'] as const).map((value) => ({ value, label: words[value] }));
}

/** Compare values first. Only the remainder can count as different or displayed on just one side. */
function compareRecords({ left, right }: Pair) {
  const values = alignByKey(left.facts, right.facts, (fact) => fact.value.key);
  const shared = values.filter((row) => row.left.length && row.right.length);
  const matched = new Set(shared.map((row) => row.key));
  const unmatched = (fact: Fact) => !matched.has(fact.value.key);
  const fields = alignByKey(left.facts.filter(unmatched), right.facts.filter(unmatched), (fact) => fact.property);
  return {
    shared,
    different: fields.filter((row) => row.left.length && row.right.length),
    single: fields.filter((row) => !row.left.length || !row.right.length),
  };
}

/** The table and plain text consume the same ordered, filtered rows and public labels. */
export function comparisonReading(
  words: ComparisonWords,
  pair: Pair,
  locale: string,
  view: ComparisonView,
  context: string,
  realm?: string,
  needs?: string,
) {
  const groups = needs ? undefined : compareRecords(pair);
  const views = viewChoices(words);
  const label = needs ? words.needs : views.find((item) => item.value === view)!.label;
  const software = pair.left.software || pair.right.software;

  const sections: { name: string; heading: string; rows: ComparisonRow[] }[] = !groups
    ? [
        {
          name: 'needs',
          heading: label,
          rows: requirementChoices(pair, words.gone, needs, true).map((choice) => choice.row),
        },
      ]
    : views.flatMap(({ value, label }) =>
        value !== 'all' && (view === 'all' || view === value) && groups[value].length
          ? [{ name: value, heading: label, rows: groups[value] }]
          : [],
      );
  const wanted = sections.flatMap((section) => section.rows.filter((row) => row.requirement?.wanted));
  const method = needs ? (wanted.length ? words.needMethod : undefined) : words.method;
  const summary =
    wanted.length < 2
      ? []
      : (['left', 'right'] as const).map((side) => {
          const shown = wanted.filter((row) =>
            row[side].some((fact) => fact.value.key === row.requirement?.key),
          ).length;
          return words.summary(shown, wanted.length);
        });
  const title = (record: ComparisonRecord) => record.title.text || words.unnamed;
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
  const entries = records.map((record) => overviewHref({ id: record.id, label: title(record) }, locale));
  function explanation(record: ComparisonRecord, fact: Fact) {
    const address = {
      id: record.id,
      property: fact.property,
      statement: fact.statement,
      context,
      ...(realm && { realm }),
    };
    const entry = entries[record === pair.left ? 0 : 1]!;
    return { address, href: valueLink(entry.href, address, realm) };
  }

  return {
    words,
    locale,
    context,
    realm,
    view,
    label,
    summary,
    needs,
    method,
    softwareHint: software ? words.software : undefined,
    missing: needs ? words.unknown : words.missing,
    matched: words.matched,
    empty: view === 'all' ? words.empty : words.viewEmpty,
    sections,
    records,
    title,
    peers,
    entries,
    explanation,
  };
}
export type Presentation = ReturnType<typeof comparisonReading>;
export type Section = Presentation['sections'][number];

export function commonField(row: Section['rows'][number]) {
  if (row.requirement) return row.requirement.label;
  const first = row.left[0] ?? row.right[0]!;
  return [...row.left, ...row.right].every(
    (fact) => fact.property === first.property && fact.label.text === first.label.text,
  )
    ? first.label
    : undefined;
}
