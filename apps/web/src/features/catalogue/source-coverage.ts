import type { SourceFact, SourceField, SourcePart } from './source-fields';

export type CoveredValue = {
  field: SourceField;
  fieldIndex: number;
  fact: SourceFact;
  factIndex: number;
  references: number[];
};

type Entry = { number: number; values: CoveredValue[]; only: number };

/** Work on whole displayed values. A cut through one value could invent sole support. */
export function citationCoverage(fields: SourceField[], numbers: ReadonlyMap<SourcePart[], number>) {
  const entries = new Map<number, Entry>();
  const uncited: CoveredValue[] = [];
  let total = 0;
  let remainingParts = 200;
  const result = (limited: boolean) => ({
    entries: [...entries.values()].sort((a, b) => a.number - b.number),
    uncited,
    total,
    limited,
  });
  for (const [fieldIndex, field] of fields.entries()) {
    for (const [factIndex, fact] of field.facts.entries()) {
      if (total >= 100 || fact.citations.length > remainingParts) return result(true);
      // Only attached evidence counts. A work the Subject cites can have its own bibliography row.
      const seen = new Set<number>();
      for (const citation of fact.citations) {
        remainingParts -= citation.length;
        if (remainingParts < 0) return result(true);
        const number = numbers.get(citation);
        if (number === undefined) return result(true);
        seen.add(number);
      }
      const value = { field, fieldIndex, fact, factIndex, references: [...seen] };
      total++;
      if (!seen.size) uncited.push(value);
      for (const number of seen) {
        let entry = entries.get(number);
        if (!entry) {
          entry = { number, values: [], only: 0 };
          entries.set(number, entry);
        }
        entry.values.push(value);
        if (seen.size === 1) entry.only++;
      }
    }
  }
  return result(false);
}
