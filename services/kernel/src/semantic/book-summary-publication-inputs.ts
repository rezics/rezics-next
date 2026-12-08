import {
  anonymousSubjectObservationSql,
  type AnonymousSubjectReadObservation,
} from '../access/anonymous-subject-read.ts';
import { preparedStatementClient } from '../database/native-source-query.ts';
import type { AccessClient } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { ContentCoverRef } from './contract/domain-ports.ts';
import type { BookListClosingInput, ListInputRow, ObservedBookListInput } from './list-input-page.ts';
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
  const basis = readPublicationBasis.sql
    .trim()
    .replace(/;$/, '')
    .replace(/\$1\b/g, () => partitions);
  const slots = readRepresentativeEditions.sql
    .trim()
    .replace(/;$/, '')
    .replace(/\$1\b/g, () => representatives);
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

const closingInputs = bookSummaryClosingInputsSql({
  partitions: '$1',
  routes: '$2::integer[]',
  ids: '$3::uuid[]',
  lookahead: '$4::uuid',
  representatives: '$5',
});

const closingInputsWithAccess = `WITH inputs AS MATERIALIZED (${closingInputs})
  SELECT inputs.*, ${anonymousSubjectObservationSql('$3::uuid[]::text[]', '$6')} AS "accessObservation"
  FROM inputs`;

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

export type BookSummaryListInput = Readonly<{
  input: BookListClosingInput;
  observe(observed: ObservedBookListInput): void;
}>;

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
  return async (client: AccessClient, databaseDeadline?: string, list?: BookSummaryListInput) => {
    const statement = {
      name: databaseDeadline
        ? 'semantic_book_summary_closing_with_access_v1'
        : 'semantic_book_summary_closing_inputs_v2',
      text: databaseDeadline ? closingInputsWithAccess : closingInputs,
      values: databaseDeadline ? [...values, databaseDeadline] : values,
    };
    const listQuery = databaseDeadline && list?.input(databaseDeadline);
    // Both readers retain their own Access evidence and admitted IDs on this snapshot.
    const query = listQuery
      ? {
          name: `book_summary_and_${listQuery.name}`,
          text: `WITH summary AS MATERIALIZED (${statement.text}),
            list_inputs AS MATERIALIZED (${listQuery.text.replace(
              /\$(\d+)/g,
              (_, index: string) => `$${statement.values.length + Number(index)}`,
            )})
          SELECT summary.*, (SELECT row_to_json(l) FROM list_inputs l) AS list_input FROM summary`,
          values: [...statement.values, ...listQuery.values],
        }
      : statement;
    const { rows } = await client.query<
      BookSummaryClosingRow & {
        accessObservation?: AnonymousSubjectReadObservation;
        list_input?: ListInputRow | null;
      }
    >(query);
    if (list && databaseDeadline && rows[0]?.list_input)
      list.observe({ input: list.input, client, deadline: databaseDeadline, row: rows[0].list_input });
    const row = bookSummaryClosingObservation(rows[0], distinct.length);
    return { row, ...(rows[0]?.accessObservation && { observation: rows[0].accessObservation }) };
  };
}
