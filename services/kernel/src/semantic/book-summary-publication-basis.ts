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
export type RepresentativeRow = RepresentativeSlot & { id: string | null };
export type SummaryKey = { route: number; partition_no: number; id: string };

export function summaryKeys(ids: readonly string[]): SummaryKey[] {
  return [...new Set(ids)].flatMap((id) => {
    const route = routeOf(id);
    return route === null ? [] : [{ route, partition_no: partitionOf(route), id }];
  });
}

export function representativeSlots(rows: readonly RepresentativeRow[]) {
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

export type BasisRow = {
  lineage: string | null;
  release: BookSummaryPublicationBasis['release'] | null;
  homes: SummaryHome[];
};

export function currentBasis(row: BasisRow | undefined, homes: number) {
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
