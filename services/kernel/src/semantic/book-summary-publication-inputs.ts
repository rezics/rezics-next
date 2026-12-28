import { memoizedValue } from '../memoized.ts';
import { bindSqlOperands, correlateSql } from '../database/pg-parameters.ts';
import {
  anonymousSubjectObservationSql,
  type AnonymousSubjectReadObservation,
} from '../access/anonymous-subject-read.ts';
import { preparedStatementClient } from '../database/native-source-query.ts';
import type { AccessClient } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { ContentCoverRef } from './contract/domain-ports.ts';
import readPublicationBasis from './book-summary-publication-basis.sql';
import readRepresentativeEditions from './summaries-representative-editions.sql';

type SummaryHome = { partition: number; epoch: number; revision: string | null };
export type BookSummaryPublicationBasis = {
  lineage: string;
  release: { digest: string; head: number };
  homes: SummaryHome[];
};

type RepresentativeSlot = { slot_id: string; ordinal: number };
type RepresentativeRow = RepresentativeSlot & { id: string | null };
type SummaryKey = { route: number; partition_no: number; id: string };

export function summaryKeys(ids: readonly string[]): SummaryKey[] {
  return [...new Set(ids)].flatMap((id) => {
    const route = routeOf(id);
    return route === null ? [] : [{ route, partition_no: partitionOf(route), id }];
  });
}

function representativeSlots(rows: readonly RepresentativeRow[]) {
  const slots = new Map<string, RepresentativeSlot[]>();
  for (const { id, slot_id, ordinal } of rows) {
    if (id === null) continue;
    const selected = slots.get(id) ?? [];
    selected.push({ slot_id, ordinal: Number(ordinal) });
    slots.set(id, selected);
  }
  for (const selected of slots.values()) selected.sort((left, right) => left.ordinal - right.ordinal);
  return slots;
}

export async function readSummaryRepresentativeSlots(client: AccessClient, subjects: SummaryKey[]) {
  if (!subjects.length) return new Map<string, RepresentativeSlot[]>();
  const transport =
    subjects.length === 1
      ? preparedStatementClient(
          client,
          readRepresentativeEditions['~standard'].query.text,
          'semantic_single_editions_v1',
        )
      : client;
  return representativeSlots(await readRepresentativeEditions.run(transport, { subjects }));
}

export type BookSummaryPublicationInputs = {
  basis: BookSummaryPublicationBasis;
  edition: string | null;
  /** A direct image takes precedence. Null means representative slots cannot affect its selection. */
  representatives: RepresentativeSlot[] | null;
  media: string | null;
  reference: ContentCoverRef | null;
  sourceAllowed: boolean;
  /** All imported translations can affect the selected Summary after a takedown or restoration. */
  descriptionSources?: { sources: Record<string, ContentCoverRef['source']>; withheld: string[] };
};

type BasisRow = {
  lineage: string | null;
  release: BookSummaryPublicationBasis['release'] | null;
  homes: SummaryHome[];
};

function currentBasis(row: BasisRow | undefined, homes: number) {
  return row?.lineage && row.release && row.homes.length === homes
    ? { lineage: row.lineage, release: row.release, homes: row.homes }
    : undefined;
}

export async function readBookSummaryPublicationBasis(client: AccessClient, partitions: readonly number[]) {
  const distinct = [...new Set([0, ...partitions])];
  const { rows } = await client.query<BasisRow>({
    name: 'semantic_book_summary_publication_basis_v1',
    text: readPublicationBasis.sql,
    values: [distinct],
  });
  return currentBasis(rows[0], distinct.length);
}

export function bookSummaryClosingInputsSql({
  partitions,
  routes,
  ids,
  lookahead,
  representatives,
}: Record<'partitions' | 'routes' | 'ids' | 'lookahead' | 'representatives', string>) {
  const basis = bindSqlOperands(readPublicationBasis.sql.trim().replace(/;$/, ''), [partitions]);
  const slots = correlateSql(readRepresentativeEditions, { subjects: representatives });
  return `WITH basis AS (${basis}),
  visible AS MATERIALIZED (
    SELECT subject.route,subject.subject_id,subject.type
    FROM unnest(${routes}, ${ids}) requested(route,id)
    JOIN LATERAL (SELECT route,subject_id,type FROM semantic.subject
      WHERE (route,subject_id)=(requested.route,requested.id) AND visibility='visible' LIMIT 1) subject ON true
  )
  SELECT basis.*,
    ARRAY(SELECT subject_id::text FROM visible) AS visible,
    (SELECT coalesce(jsonb_agg(slot), '[]'::jsonb) FROM (${slots}) slot) AS representatives,
    EXISTS (SELECT FROM visible v
      JOIN core.partition p ON p.partition_no=v.route/16 AND p.write_state='active'
      WHERE v.subject_id=${lookahead} AND v.type='schema:Book') AS lookahead_ready
  FROM basis`;
}

function closingInputsSql() {
  return memoizedValue(closingInputsSql, () =>
    bookSummaryClosingInputsSql({
      partitions: '$1',
      routes: '$2::integer[]',
      ids: '$3::uuid[]',
      lookahead: '$4::uuid',
      representatives: '$5',
    }),
  );
}

function closingInputsWithAccessSql() {
  return memoizedValue(
    closingInputsWithAccessSql,
    () => `WITH inputs AS MATERIALIZED (${closingInputsSql()})
  SELECT inputs.*, ${anonymousSubjectObservationSql('$3::uuid[]::text[]', '$6')} AS "accessObservation"
  FROM inputs`,
  );
}

export type BookSummaryClosingRow = BasisRow & {
  visible: string[];
  lookahead_ready: boolean;
  representatives: RepresentativeRow[];
};

export function bookSummaryClosingObservation(row: BookSummaryClosingRow | undefined, homeCount: number) {
  return {
    basis: currentBasis(row, homeCount),
    visible: new Set(row?.visible),
    lookaheadReady: row?.lookahead_ready === true,
    selected: representativeSlots(row?.representatives ?? []),
  };
}

export type BookSummaryClosingObservation = ReturnType<typeof bookSummaryClosingObservation>;

/** Read live Summary visibility, lookahead and representative inputs on one closing snapshot. */
export function prepareBookSummaryClosingInputs(
  partitions: readonly number[],
  subjects: readonly SummaryKey[],
  representatives: readonly SummaryKey[],
  lookahead?: string,
) {
  const distinct = [...new Set([0, ...partitions])];
  const values = [
    distinct,
    subjects.map(({ route }) => route),
    subjects.map(({ id }) => id),
    lookahead ?? null,
    JSON.stringify(representatives),
  ];
  return async (client: AccessClient, databaseDeadline?: string) => {
    const { rows } = await client.query<
      BookSummaryClosingRow & { accessObservation?: AnonymousSubjectReadObservation }
    >({
      name: databaseDeadline
        ? 'semantic_book_summary_closing_with_access_v1'
        : 'semantic_book_summary_closing_inputs_v2',
      text: databaseDeadline ? closingInputsWithAccessSql() : closingInputsSql(),
      values: databaseDeadline ? [...values, databaseDeadline] : values,
    });
    const row = bookSummaryClosingObservation(rows[0], distinct.length);
    return { row, ...(rows[0]?.accessObservation && { observation: rows[0].accessObservation }) };
  };
}
