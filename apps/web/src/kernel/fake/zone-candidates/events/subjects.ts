import type { SubjectRead } from '@rezics/client';
import { catalogueExamples, catalogueSubjectRead, catalogueSummary } from '../../catalogue-showcase';
import { type Entry, type Example, labels, type Term } from './catalogue';
import { eventIdentity } from './identity';
import { season, novels } from './index-series';

/** Mirror the real Subject routes and evidence instead of terminating a visit at a card. */
export function exampleSubjects(examples: Example[]) {
  const rows = new Map(
    examples.flatMap((example) =>
      example.timelines.flatMap((timeline) => timeline.entries.map((row) => [row.id, row] as const)),
    ),
  );
  const items = new Map<string, SubjectRead['subject']>();
  const catalogue = catalogueExamples('0193c011', 'Timeline', '');
  function add(term: Term, type: string) {
    if (items.has(term.id)) return;
    const item = catalogue.item(0, type, term.labels[0]);
    items.set(term.id, { ...item, id: term.id, labels: labels(term.labels) });
  }
  add(season, 'schema:TVSeason');
  for (const row of rows.values()) {
    const { facts, typeId, label, description } = eventIdentity(row, 'en');
    const assertions = facts.map(({ propertyId, value, sourceUrl, qualifiers }) => {
      const assertion = catalogue.fact(
        propertyId,
        value,
        qualifiers?.map(({ propertyId, value }) => catalogue.snak(propertyId, value)),
      );
      assertion.references = [{ hash: assertion.id, parts: [catalogue.snak('schema:url', sourceUrl)] }];
      return assertion;
    });
    const subject = catalogue.item(0, typeId, label, assertions, description);
    items.set(row.id, {
      ...subject,
      id: row.id,
      labels: labels(row.labels),
      descriptions: labels(row.description),
      sourceRecords: [{ name: row.source.label, url: row.source.url! }],
    });
    for (const { property, target, role } of row.facts) {
      if (rows.has(target.id)) continue;
      const type =
        property === 'wdt:P710'
          ? row.date?.axis === 'story'
            ? 'wd:Q95074'
            : 'schema:Person'
          : property === 'schema:location'
            ? 'schema:Place'
            : property === 'rezics:eventWork'
              ? target.id === novels.id
                ? 'schema:BookSeries'
                : 'schema:Book'
              : 'skos:Concept';
      add(target, type);
      if (role) add(role, 'skos:Concept');
    }
  }
  function read(row: Entry) {
    return catalogueSubjectRead(items.get(row.id)!, items, (item) => catalogueSummary(item, null));
  }
  const candidates = [...items.values()].map(({ id, type, labels }) => ({ id, type, labels, summary: null }));
  return { read, candidates, routes: catalogue.routes({ items: [...items.values()], cover: () => null }) };
}
