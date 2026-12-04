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
type SummaryKey = { route: number; partition_no: number; id: string };

export function summaryKeys(ids: readonly string[]): SummaryKey[] {
  return [...new Set(ids)].flatMap((id) => {
    const route = routeOf(id);
    return route === null ? [] : [{ route, partition_no: partitionOf(route), id }];
  });
}

export async function readSummaryRepresentativeSlots(client: AccessClient, subjects: SummaryKey[]) {
  const slots = new Map<string, RepresentativeSlot[]>();
  if (!subjects.length) return slots;
  const transport =
    subjects.length === 1
      ? preparedStatementClient(
          client,
          readRepresentativeEditions['~standard'].query.text,
          'semantic_single_editions_v1',
        )
      : client;
  for (const { id, slot_id, ordinal } of await readRepresentativeEditions.run(transport, { subjects })) {
    if (id === null) continue;
    const selected = slots.get(id) ?? [];
    selected.push({ slot_id, ordinal: Number(ordinal) });
    slots.set(id, selected);
  }
  for (const selected of slots.values()) selected.sort((left, right) => left.ordinal - right.ordinal);
  return slots;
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

const closingInputs = `WITH basis AS (${readPublicationBasis.sql.trim().replace(/;$/, '')}),
  visible AS MATERIALIZED (
    SELECT subject.route,subject.subject_id,subject.type
    FROM unnest($2::integer[], $3::uuid[]) requested(route,id)
    JOIN LATERAL (SELECT route,subject_id,type FROM semantic.subject
      WHERE (route,subject_id)=(requested.route,requested.id) AND visibility='visible' LIMIT 1) subject ON true
  )
  SELECT basis.*,
    ARRAY(SELECT subject_id::text FROM visible) AS visible,
    EXISTS (SELECT FROM visible v
      JOIN core.partition p ON p.partition_no=v.route/16 AND p.write_state='active'
      WHERE v.subject_id=$4::uuid AND v.type='schema:Book') AS lookahead_ready
  FROM basis`;

/** Read the live Summary visibility floor and lookahead membership with the existing publication basis. */
export async function readBookSummaryClosingInputs(
  client: AccessClient,
  partitions: readonly number[],
  subjects: readonly SummaryKey[],
  lookahead?: string,
) {
  const distinct = [...new Set([0, ...partitions])];
  const { rows } = await client.query<BasisRow & { visible: string[]; lookahead_ready: boolean }>({
    name: 'semantic_book_summary_closing_inputs_v1',
    text: closingInputs,
    values: [distinct, subjects.map(({ route }) => route), subjects.map(({ id }) => id), lookahead ?? null],
  });
  const row = rows[0];
  return {
    basis: currentBasis(row, distinct.length),
    visible: new Set(row?.visible),
    lookaheadReady: row?.lookahead_ready === true,
  };
}
