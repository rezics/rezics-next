import type { Release } from '@rezics/definitions';
import type { Subject } from '../../../subject/read-contract';
import type { Reader } from '../../../subject/reader-settings';
import { bestRank, spoilerLevel, type Stmt } from '../../pages/reading-values';

export type LiteraryDefinitions = Pick<Release, 'types' | 'properties'>;
export type LiteraryGrain = 'work' | 'series' | 'edition';

/** Traverse only the delivered released hierarchy. An unknown Type never gains a literary identity. */
export function literaryGrain(type: string, definitions?: LiteraryDefinitions): LiteraryGrain | undefined {
  if (!definitions?.types[type]) return;
  const seen = new Set<string>();
  const pending = [type];
  while (pending.length) {
    const current = pending.pop()!;
    if (seen.has(current)) continue;
    seen.add(current);
    if (current === 'bf:Instance') return 'edition';
    if (current === 'schema:BookSeries') return 'series';
    if (current === 'schema:Book') return 'work';
    pending.push(...(definitions.types[current]?.bases ?? []));
  }
  return;
}

export function literarySelected(subject: Subject, property: string, reader: Reader): Stmt[] {
  const statements = (subject.statements[property] ?? []) as Stmt[];
  return (subject.relationCounts ? statements : bestRank(statements)).filter(
    (statement) => statement.rank !== 'deprecated' && spoilerLevel(statement) <= reader.spoilerLevel,
  );
}
