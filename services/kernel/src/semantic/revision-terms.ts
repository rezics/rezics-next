import type { Source } from '@rezics/definitions/bulk';
import type { PoolClient } from 'pg';
import { fencedIds } from './fences.ts';
import type { TermChange } from './terms.ts';
import readTermSupport from './revision-detail-term-support.sql';

type TermRevision = {
  revision: number;
  kind: string;
  term_changes: unknown;
  term_support: readonly (number | null)[] | null;
};

/** Resolve original term support once per authorized page, in its Subject snapshot.
 * A missing or withdrawn dependency withholds that entire revision's field/language pairs.
 */
export async function revisionTerms(
  client: PoolClient,
  subject: { route: number; subject_id: string },
  routeKey: Uint8Array,
  revisions: readonly TermRevision[],
  supportLimit = Infinity,
) {
  const terms = new Map<number, TermChange[]>();
  const required = new Map<number, number[]>();
  const dependencies = new Set<number>();
  for (const row of revisions) {
    if (row.kind !== 'terms' || !row.term_support || !Array.isArray(row.term_changes)) continue;
    const support = row.term_support.filter((id): id is number => id !== null);
    if (new Set(support).size !== row.term_support.length) continue;
    const additional = support.filter((id) => !dependencies.has(id));
    if (dependencies.size + additional.length > supportLimit) continue;
    for (const id of additional) dependencies.add(id);
    required.set(row.revision, support);
    terms.set(
      row.revision,
      (row.term_changes as TermChange[]).map(({ field, languages }) => ({ field, languages })),
    );
  }
  if (dependencies.size) {
    const support = await readTermSupport.run(client, { ...subject, revisions: [...dependencies] });
    const blocked = await fencedIds(
      client,
      routeKey,
      support.map((row) => ({ id: String(row.revision), source: row.source as Source | null })),
    );
    const available = new Set(support.filter((row) => !blocked.has(String(row.revision))).map((row) => row.revision));
    for (const [revision, ids] of required) if (!ids.every((id) => available.has(id))) terms.delete(revision);
  }
  return terms;
}
