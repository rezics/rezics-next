import { isDeepStrictEqual } from 'node:util';
import type pg from 'pg';
import { assertCompleteSearch } from '../../../src/search/complete-search.ts';
import type { OpenSearch } from '../../../src/search/opensearch.ts';

type Book = { id: string; home: number; epoch: number };
type Scope = {
  runId: string;
  workload: string;
  release: string;
  consumer: string;
  incarnation: string;
  index: string;
};
type NativeBook = {
  id: string;
  home: number;
  epoch: number | null;
  active: boolean;
  reset_revision: string;
  birth_epoch: number | null;
  birth_position: string | null;
  checkpoint_epoch: number | null;
  checkpoint_position: string | null;
  writer_incarnation: string | null;
  writer_epoch: number | null;
  source_position: string | null;
  visible_transaction: string | null;
  settled_transaction: string | null;
};
type CohortMember = Book & {
  birth: { epoch: number; position: string } | null;
  checkpoint: { consumer: string; home: number; epoch: number; position: string } | null;
  settlement:
    | (Book & {
        incarnation: string;
        sourcePosition: string;
        physicalVersion: string;
        visibleTransactionId: string;
        settledTransactionId: string;
      })
    | null;
};

/** Capture a fixed roster between native snapshots that agree across the complete physical read. */
export async function captureSubjectCohortCut(
  pool: pg.Pool,
  search: OpenSearch,
  { index, ...scope }: Scope,
  books: readonly Book[],
) {
  const startedAtMs = performance.now();
  const ids = books.map(({ id }) => id);
  const roster = new Set(ids);
  if (!ids.length || roster.size !== ids.length) return;
  const readNative = async () =>
    (
      await pool.query<NativeBook>(
        `SELECT wanted.id,wanted.home,p.epoch,COALESCE(p.write_state='active',false) AS active,
                r.revision::text AS reset_revision,b.epoch AS birth_epoch,b.position::text AS birth_position,
                c.epoch AS checkpoint_epoch,c.position::text AS checkpoint_position,
                w.incarnation AS writer_incarnation,w.owner_epoch AS writer_epoch,w.source_position::text,
                w.visible_transaction_id::text AS visible_transaction,w.settled_transaction_id::text AS settled_transaction
         FROM unnest($1::text[],$2::integer[]) WITH ORDINALITY AS wanted(id,home,ordinal)
         CROSS JOIN core.relay_checkpoint_reset AS r
         LEFT JOIN core.partition AS p ON p.partition_no=wanted.home
         LEFT JOIN core.outbox AS b ON (b.partition_no,b.subject)=(wanted.home,wanted.id)
              AND b.type='com.rezics.subject.created.v1'
         LEFT JOIN core.consumer_checkpoint AS c ON (c.partition_no,c.consumer)=(wanted.home,$3)
         LEFT JOIN search.identity_writer AS w ON (w.partition_no,w.physical_target,w.original_id)=(wanted.home,$4,wanted.id::uuid)
         WHERE r.singleton ORDER BY wanted.ordinal`,
        [ids, books.map(({ home }) => home), scope.consumer, index],
      )
    ).rows;
  const before = await readNative();
  if (before.length !== books.length) return;
  const { body } = await search.request<{ hits: { hits: { _id: string; _index: string; _version: number }[] } }>(
    'POST',
    `/${index}/_search`,
    { size: ids.length, version: true, track_total_hits: false, _source: false, query: { ids: { values: ids } } },
    { query: { allow_partial_search_results: false } },
  );
  assertCompleteSearch(body);
  if (!Array.isArray(body.hits?.hits) || body.hits.hits.length > ids.length) return;
  const hits = new Map<string, number>();
  for (const hit of body.hits.hits) {
    if (
      hit?._index !== index ||
      !roster.has(hit._id) ||
      hits.has(hit._id) ||
      !Number.isSafeInteger(hit._version) ||
      hit._version < 1
    )
      return;
    hits.set(hit._id, hit._version);
  }
  if (!isDeepStrictEqual(before, await readNative())) return;

  const members: CohortMember[] = [];
  for (const [offset, row] of before.entries()) {
    const { id, home, epoch } = books[offset]!;
    if (
      row.id !== id ||
      row.home !== home ||
      row.epoch !== epoch ||
      !row.active ||
      (row.checkpoint_epoch !== null && row.checkpoint_epoch !== epoch) ||
      (row.writer_incarnation !== null && (row.writer_incarnation !== scope.incarnation || row.writer_epoch !== epoch))
    )
      return;
    if (row.birth_position === null) {
      if (row.writer_incarnation !== null || hits.has(id)) return;
      members.push({ id, home, epoch, birth: null, settlement: null, checkpoint: null });
      continue;
    }
    if (row.birth_epoch !== epoch) return;
    const birth = { epoch, position: row.birth_position };
    const checkpoint =
      row.checkpoint_epoch === epoch &&
      row.checkpoint_position !== null &&
      BigInt(row.checkpoint_position) >= BigInt(birth.position)
        ? { consumer: scope.consumer, home, epoch, position: row.checkpoint_position }
        : null;
    let settlement: CohortMember['settlement'] = null;
    if (row.source_position !== null) {
      const physicalVersion = hits.get(id);
      if (
        physicalVersion === undefined ||
        String(physicalVersion) !== row.source_position ||
        BigInt(row.source_position) < BigInt(birth.position) ||
        row.visible_transaction === null ||
        row.visible_transaction !== row.settled_transaction
      )
        return;
      settlement = {
        id,
        home,
        incarnation: scope.incarnation,
        epoch,
        sourcePosition: row.source_position,
        physicalVersion: String(physicalVersion),
        visibleTransactionId: row.visible_transaction,
        settledTransactionId: row.settled_transaction,
      };
    } else if (row.visible_transaction !== null) return;
    members.push({ id, home, epoch, birth, settlement, checkpoint });
  }
  return {
    ...scope,
    clock: 'fixture-monotonic' as const,
    resetRevision: before[0]!.reset_revision,
    readBracketMs: [startedAtMs, performance.now()] as const,
    complete: true as const,
    books: members,
  };
}
