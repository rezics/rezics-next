import { createHash } from 'node:crypto';
import type { Release } from '@rezics/definitions';
import { facetProperties, relationFacetProperty } from '@rezics/filter';
import type { Pool, QueryResult } from 'pg';
import type { CommandTransaction } from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { routeOf } from '../route/route.ts';
import type { IndexedStatement } from '../search/index.ts';
import { readRelease } from './definition-release-read.ts';
import { withoutErasedStatementAgents } from './search-statement-attribution.ts';
import { withoutFencedEntries } from './fences.ts';
import { indexedStatement } from './scope-leaf-selection.ts';
import { relationSource } from './search-relations.ts';
import type { WorkHeader } from './credit-search-cut.ts';
import { projectSelectedCreditsInSnapshot } from './credit-search.ts';
import { creditSearchProperties, type SelectedCredit } from './credit-search-selection.ts';
import type { CanonicalStatementInput } from './contract/identity-epoch-ports.ts';
import {
  SEARCH_INDEX_PROVENANCE_BYTES,
  SEARCH_INDEX_SMALL_WINDOW,
  SEARCH_INDEX_STATEMENT_BYTES,
  SEARCH_INDEX_STATEMENT_KEYS,
} from './contract/identity-values.ts';
import {
  readCanonicalStatementCountSql,
  readCanonicalStatementPresenceSql,
  readCanonicalStatementsSql,
  readWideCanonicalStatementCountSql,
} from './identity-search-index-statements.ts';
import readSubjects from './search-source-subjects.sql';

export { creditSearchProperties };

export async function readCanonicalIndexSubject(tx: CommandTransaction, partition: number, id: string) {
  const [header] = (await nativeSourceQuery(tx, readSubjects, {
    partition_no: partition,
    routes: [routeOf(id)!],
    subject_ids: [id],
  })) as WorkHeader[];
  return header?.visibility === 'visible' &&
    !header.redirect &&
    header.currentRelease &&
    header.current_revision &&
    header.selection_ready
    ? header
    : null;
}

export function readCanonicalStatementPresence(
  tx: CommandTransaction,
  id: string,
): Promise<Pick<QueryResult, 'rowCount'>> {
  return tx.query(readCanonicalStatementPresenceSql, [routeOf(id), id]);
}

// Wider selections share one body allowance. Keep the full per-statement bound for the original small window.
function canonicalStatementBodyBytes(keys: number) {
  return keys <= SEARCH_INDEX_SMALL_WINDOW
    ? SEARCH_INDEX_STATEMENT_BYTES
    : Math.floor(SEARCH_INDEX_STATEMENT_BYTES / keys);
}

type Selected = SelectedCredit & {
  concealed: boolean;
  oversized_source: boolean;
};

export async function readCanonicalStatementCount(tx: CommandTransaction, subject: string) {
  const key = [routeOf(subject), subject];
  const [prefix] = (await tx.query<{ count: number }>(readCanonicalStatementCountSql, key)).rows;
  if (!prefix || !Number.isInteger(prefix.count) || prefix.count < 0) return null;
  if (prefix.count <= SEARCH_INDEX_SMALL_WINDOW) return prefix.count;
  if (prefix.count !== SEARCH_INDEX_SMALL_WINDOW + 1) return null;
  const [wide] = (await tx.query<{ count: number }>(readWideCanonicalStatementCountSql, key)).rows;
  return wide && Number.isInteger(wide.count) && wide.count >= prefix.count && wide.count <= SEARCH_INDEX_STATEMENT_KEYS
    ? wide.count
    : null;
}

/** Complete admitted descriptive values and ordinary relation samples. Native releases, visibility, provenance and fences
 * all come from the same released physical-Pool snapshot as the root Subject. */
export async function readCanonicalIndexStatements(
  tx: CommandTransaction,
  pool: Pool,
  subject: WorkHeader,
  routeKey: Uint8Array,
  keys: number,
  release: Release,
  runtime: { digest: string; head: number; release: Release },
) {
  if (!Number.isInteger(keys) || keys < 1 || keys > SEARCH_INDEX_STATEMENT_KEYS) return null;
  const relationProperties = facetProperties(runtime.release, [subject.type]).filter((property) =>
    relationFacetProperty(runtime.release, property),
  );
  const creditProperties = new Set(creditSearchProperties(release, subject.type, subject.currentRelease));
  const relationOrCreditProperties = [...new Set([...relationProperties, ...creditProperties])];
  const { rows } = await tx.query<Selected>(readCanonicalStatementsSql, [
    subject.route,
    subject.id,
    keys,
    relationOrCreditProperties,
    canonicalStatementBodyBytes(keys),
  ]);
  const relationRows = rows.filter((row) => row.eligible === true);
  const descriptiveRows = rows.filter((row) => !row.relation && !row.concealed);
  if (
    !subject.currentRelease ||
    rows.length !== keys ||
    relationRows.some((row) => row.oversized_source || row.body === null) ||
    descriptiveRows.some((row) => row.body === null)
  )
    return null;
  const creditRows = rows.filter((row) => row.eligible === true && creditProperties.has(row.property));
  const visible = await withoutFencedEntries(
    tx,
    routeKey,
    rows.filter((row) => descriptiveRows.includes(row) || creditRows.includes(row)),
    SEARCH_INDEX_PROVENANCE_BYTES,
  );
  const releases = new Map<string, Release>([[subject.currentRelease, release]]);
  for (const digest of new Set([...visible, ...relationRows].map((row) => row.release))) {
    if (releases.has(digest)) continue;
    const rowRelease = await readRelease(tx, digest);
    if (!rowRelease) return null;
    releases.set(digest, rowRelease);
  }
  const properties = new Map<string, { ordinal: number; statement: IndexedStatement }[]>();
  const descriptive = visible
    .filter((row) => !row.relation && !row.concealed)
    .flatMap((row) => {
      const release = releases.get(row.release)!;
      const statement = indexedStatement(row, release);
      return statement ? [{ row, release, statement }] : [];
    });
  for (const { row, statement } of await withoutErasedStatementAgents(tx, descriptive)) {
    const values = properties.get(row.property) ?? [];
    values.push({ ordinal: row.ordinal, statement });
    properties.set(row.property, values);
  }
  const order = release.types[subject.type]?.properties ?? [];
  const extra = [...properties.keys()].filter((property) => !order.includes(property)).sort();
  const statements = [...order, ...extra].flatMap((property) =>
    (properties.get(property) ?? [])
      .sort((left, right) => left.ordinal - right.ordinal)
      .map(({ statement }) => statement),
  );
  const relations = relationRows.length
    ? await relationSource(pool, routeKey).projectSelectedRelationsInSnapshot(
        tx,
        subject,
        relationRows,
        releases,
        runtime,
      )
    : null;
  if (relations) statements.push(...relations.statements);
  const credit = rows.some((row) => creditProperties.has(row.property))
    ? await projectSelectedCreditsInSnapshot(
        pool,
        { tx, ...(relations && { subjects: relations.subjects, owners: relations.owners }) },
        subject,
        visible.filter((row) => creditRows.includes(row)),
        releases,
      )
    : undefined;
  if (credit && credit.state !== 'complete') return null;
  return {
    statements,
    credit,
    proof: {
      keys,
      digest: createHash('sha256')
        .update(
          JSON.stringify([
            rows.map(({ slot_id, candidate_id, property }) => [slot_id, candidate_id, property]),
            statements,
            ...(credit ? [credit.names] : []),
          ]),
        )
        .digest('hex'),
      release: subject.currentRelease,
    } satisfies CanonicalStatementInput,
  };
}
