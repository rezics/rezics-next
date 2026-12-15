import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import { routeOf } from '../route/route.ts';
import { assertCompleteSearch } from './complete-search.ts';
import { isAdmittedSearchPrefix, searchConsumerName } from './consumer-name.ts';
import type { IndexAction } from './document.ts';
import type { DiscoveryIndexAction } from './discovery.ts';
import type { OpenSearch } from './opensearch.ts';
import { encode, treeByteLength } from './public-filter-codec.ts';
import type { PublicFilterQueriedObservation } from './public-filter-consumer-contract.ts';
import type { RetainedRepairPage } from './public-filter-custody-contract.ts';

type Native = Pick<Pool, 'query'>;
type Physical = Readonly<{ incarnation: string; writeAlias: string; allocation?: string }>;
type Source = RetainedRepairPage['repairs'][number]['source'];
type Action = IndexAction | DiscoveryIndexAction;
type Copy = Readonly<{
  position: string;
  attempt: string;
  writer:
    | { kind: 'positioned'; transaction: string; position: string }
    | {
        kind: 'reservation';
        transaction: string;
        through: string;
        origin: string;
        originPosition: string;
        revision: string;
        reservedAt: string;
        observedVisibility: boolean;
      }
    | null;
  completed: string | null;
}>;

const hash = (value: unknown) => createHash('sha256').update(encode(value)).digest('hex');

/** A comparison, never evidence of a new dispatch. The separate intent
 * commits to these coordinates and to every original in the Source page. */
export type ComparedBook = Readonly<{
  kind: 'compared-book';
  physical: Physical;
  version: bigint;
  key: string;
  body: string;
  bytes: number;
  custody: string;
}>;

export function originalBookTarget(q: PublicFilterQueriedObservation) {
  const target = q.consumer.physicalTarget;
  return q.snapshot.kind === 'prepared' ? target.endsWith('subjects-g1') : target.endsWith('discovery-g1');
}

/** One original only. No combining partial projections, duplicate owners,
 * incomplete statements or frontiers from different Source steps. */
export function originalBookPage(page: RetainedRepairPage, q: PublicFilterQueriedObservation): Source | undefined {
  const { repairs } = page;
  const first = repairs[0];
  if (!first || page.complete || page.subject || page.account || repairs.length > 4) return;
  if (!originalBookTarget(q)) return;
  const { source, projection } = first;
  if (
    source.terminal !== source.subject ||
    source.revision !== 1 ||
    source.securityRevision !== '0' ||
    source.currentRelease !== q.consumer.meaningDigest ||
    projection.status !== 'complete' ||
    !isDeepStrictEqual(projection.source, source) ||
    projection.records.length !== repairs.length ||
    projection.records.some(
      (record, i) =>
        record.indexed === null ||
        record.subject !== source.subject ||
        record.terminal !== source.subject ||
        record.slot !== repairs[i]!.locator.slot ||
        record.candidate !== repairs[i]!.locator.candidate ||
        !isDeepStrictEqual(record.dependencies, repairs[i]!.locator.dependencies),
    ) ||
    projection.repairLocators.length !== repairs.length ||
    !repairs.every(
      (item, i) =>
        item.receipt.step === page.sourceStep &&
        item.locator.subject === source.subject &&
        isDeepStrictEqual(item.locator, projection.repairLocators[i]) &&
        isDeepStrictEqual(item.source, source) &&
        isDeepStrictEqual(item.projection, projection),
    )
  )
    return;
  return source;
}

export function bookComparisonDigest(
  q: PublicFilterQueriedObservation,
  execution: string,
  ordinal: number,
  intent: RetainedRepairPage,
  comparison: ComparedBook,
) {
  return hash([
    q.consumer,
    q.snapshot.observation,
    execution,
    ordinal,
    intent.sourceStep,
    intent.repairs[0]?.source,
    intent.repairs.map(({ receipt }) => receipt),
    comparison,
  ]);
}

// These are native owner reads, not a new receiver. A later installation,
// a different lineage or anything other than the exact live original declines.
const original = `WITH original AS MATERIALIZED (
  SELECT p.partition_no,p.position,s.route,s.subject_id
  FROM core.partition p JOIN semantic.subject s ON s.route=k.route AND s.subject_id=k.subject
  JOIN dbos.workflow_writer_fence_domain f ON f.singleton
  WHERE p.partition_no=k.route/16 AND p.write_state='active' AND p.epoch=k.epoch AND p.position>=k.position
    AND s.type='schema:Book' AND s.visibility='visible' AND s.security_revision=0
    AND s.current_release=k.release AND NOT s.projection_pending
    AND s.book_birth_lineage=core.subject_retention_store_v1()||'/'||f.restore_generation::text
    AND (SELECT revision FROM semantic.revision WHERE route=k.route AND subject_id=k.subject ORDER BY revision DESC LIMIT 1)=1
    AND NOT EXISTS (SELECT FROM semantic.redirect WHERE route=k.route AND subject_id=k.subject)
    AND NOT EXISTS (SELECT FROM search.identity_receiving_native_pending WHERE physical_target=$2)
)`;

// A reservation names an observed home cut, never a positioned command.
// Keep the original envelope, checkpoint reset and exact timestamp in the
// digest even after the positive settled receipt has cleared the token.
const subjectCopy = `${original}
SELECT w.source_position::text AS position,w.settled_transaction_id::text AS attempt,
       CASE WHEN w.reservation_origin IS NULL THEN
         jsonb_build_object('kind','positioned','transaction',w.writer_transaction_id,'position',w.writer_position::text)
       ELSE jsonb_build_object('kind','reservation','transaction',w.writer_transaction_id,'through',w.writer_position::text,
         'origin',w.reservation_origin,'originPosition',w.reservation_position::text,'revision',w.reservation_revision::text,
         'reservedAt',encode(timestamptz_send(w.reserved_at),'hex'),
         'observedVisibility',w.visible_as_observation) END AS writer,
       w.settled_position::text AS completed
FROM original o JOIN search.identity_writer_gate g ON (g.partition_no,g.physical_target)=(o.partition_no,$2)
JOIN search.identity_writer w ON (w.partition_no,w.physical_target,w.original_id)=(o.partition_no,$2,o.subject_id)
WHERE (g.owner_epoch,g.incarnation,g.consumer,g.write_alias)=(k.epoch,$3,$4,$5) AND g.closed_token IS NULL
  AND (w.owner_epoch,w.incarnation)=(k.epoch,$3)
  AND w.writer_token IS NULL AND w.closed_job IS NULL AND w.dispatch_state='settled'
  AND w.writer_transaction_id IS NOT NULL AND w.writer_position<=w.source_position
  AND w.visible_transaction_id=w.settled_transaction_id AND w.visible_position=w.settled_position
  AND w.source_position>0 AND w.settled_position<=o.position
  AND ((NOT w.visible_as_observation AND w.source_position<w.settled_position) OR
       (w.visible_as_observation AND w.reservation_origin IS NOT NULL AND w.source_position<=w.settled_position))
  AND w.repair_locator IS NULL AND w.repair_action IS NULL AND w.repair_receipt IS NULL AND w.repair_account IS NULL
  AND w.catalogue_delete_token IS NULL
FOR SHARE OF g,w`;

const discoveryCopy = `${original}
SELECT c.position::text,c.book_write_attempt::text AS attempt,
       NULL::jsonb AS writer,NULL::text AS completed
FROM original o JOIN search.discovery_copy c ON
  (c.route,c.source_id,c.prefix,c.generation,c.kind)=(o.route,o.subject_id,$6,1,'schema:Book')
JOIN search.discovery_generation d ON (d.partition_no,d.prefix,d.generation)=(0,c.prefix,c.generation)
WHERE d.index_uuid=$3 AND d.incarnation=$7::uuid AND d.state IN ('populating','replaying','reconciling','ready','active')
  AND c.settled AND NOT c.deleted AND c.position>0 AND c.position<=o.position AND c.revision=0
  AND c.book_write_attempt IS NOT NULL AND c.book_withdrawal_position IS NULL
  AND (c.book_write_index_uuid IS NULL OR
       (c.book_write_index_uuid,c.book_write_allocation)=(d.index_uuid,d.incarnation))
  AND NOT EXISTS (SELECT FROM search.discovery_copy another WHERE
    (another.route,another.source_id,another.prefix,another.generation)=(c.route,c.source_id,c.prefix,c.generation)
    AND another.kind<>'schema:Book')
  AND NOT EXISTS (SELECT FROM search.identity_writer w WHERE
    (w.partition_no,w.physical_target,w.original_id)=(o.partition_no,$2,o.subject_id))
  AND NOT EXISTS (SELECT FROM search.identity_writer_gate g WHERE
    (g.partition_no,g.physical_target)=(o.partition_no,$2) AND
    (g.closed_token IS NOT NULL OR (g.owner_epoch,g.incarnation,g.consumer,g.write_alias) IS DISTINCT FROM (k.epoch,$3,$4,$5)))
FOR SHARE OF c`;

export const BOOK_COMPARISON_LIMIT = 8;
export const BOOK_COMPARISON_BYTES = 64 * 1024;

export type BookReopen = Readonly<{
  source: Source;
  proof: ComparedBook;
  superseded?: () => never;
}>;

// One ordered point probe per original. The same SQL and row locks apply
// when publication compares a singleton and settlement reopens a group.
async function readCopies(
  db: Native,
  q: PublicFilterQueriedObservation,
  sources: readonly Source[],
  physical: Physical,
) {
  const index = q.consumer.physicalTarget;
  const target = /^(.+)(subjects|discovery)-g1$/.exec(index);
  if (!target || !isAdmittedSearchPrefix(target[1]!) || physical.incarnation !== q.consumer.incarnation) return;
  const mixed = target[2] === 'discovery';
  // The Subject allocation has a per-generation random writer alias. Its
  // exact value comes from the owner reader and must match the open gate.
  if (mixed !== !!physical.allocation || (mixed && physical.writeAlias !== `${index}-write`)) return;
  const keys = [];
  for (const source of sources) {
    const route = routeOf(source.subject);
    if (route === null || route >> 4 !== source.partition) return;
    keys.push({
      ordinal: keys.length,
      route,
      subject: source.subject,
      epoch: source.epoch,
      position: String(source.position),
      release: source.currentRelease,
    });
  }
  const consumer = searchConsumerName(target[1]!, 1, mixed ? 'discovery' : 'subjects');
  const parameters = [JSON.stringify(keys), index, physical.incarnation, consumer, physical.writeAlias];
  const { rows } = await db.query<Copy & { ordinal: number }>(
    `SELECT k.ordinal,copy.* FROM jsonb_to_recordset($1::jsonb)
       AS k(ordinal integer,route integer,subject uuid,epoch integer,position bigint,release text)
     CROSS JOIN LATERAL (${mixed ? discoveryCopy : subjectCopy}) copy ORDER BY k.ordinal`,
    mixed ? [...parameters, target[1], physical.allocation] : parameters,
  );
  if (
    rows.length !== keys.length ||
    rows.some(
      (row, i) =>
        row.ordinal !== i || !row.attempt || !row.position || BigInt(row.position) > BigInt(Number.MAX_SAFE_INTEGER),
    )
  )
    return;
  return rows.map(({ ordinal: _ordinal, ...copy }) => copy);
}

async function readCopy(db: Native, q: PublicFilterQueriedObservation, source: Source, physical: Physical) {
  const copy = (await readCopies(db, q, [source], physical))?.[0];
  return copy && BigInt(copy.completed ?? copy.position) <= source.position ? copy : undefined;
}

async function matchesWinners(search: OpenSearch, index: string, books: readonly BookReopen[]) {
  const expected = new Map<string, ComparedBook>();
  for (const { source, proof } of books) {
    const key = proof.physical.allocation
      ? `discovery-v1:${encodeURIComponent('schema:Book')}:${source.subject}`
      : source.subject;
    if (proof.key !== key || expected.has(key)) return false;
    expected.set(key, proof);
  }
  const response = await search.request<{
    hits?: { hits?: { _id: string; _index: string; _source: unknown; _version: number }[] };
  }>(
    'POST',
    `/${index}/_search`,
    {
      size: books.length,
      version: true,
      track_total_hits: false,
      query: { ids: { values: [...expected.keys()] } },
    },
    {
      query: { allow_partial_search_results: false },
      ...(books.length > 1 && { maxResponseBytes: (books.length + 1) * BOOK_COMPARISON_BYTES }),
    },
  );
  assertCompleteSearch(response.body);
  const hits = response.body.hits?.hits;
  if (response.status !== 200 || !Array.isArray(hits) || hits.length !== expected.size) return false;
  for (const hit of hits) {
    const proof = expected.get(hit?._id);
    if (
      !proof ||
      hit._index !== index ||
      !Number.isSafeInteger(hit._version) ||
      BigInt(hit._version) !== proof.version ||
      treeByteLength(hit._source) !== proof.bytes ||
      hash(hit._source) !== proof.body
    )
      return false;
    expected.delete(hit._id);
  }
  return !expected.size;
}

export async function compareOriginalBook(
  db: Native,
  search: OpenSearch,
  q: PublicFilterQueriedObservation,
  source: Source,
  physical: Physical,
  prepare: () => Promise<readonly Action[] | null>,
): Promise<ComparedBook | undefined> {
  const copy = await readCopy(db, q, source, physical);
  if (!copy) return;
  const actions = await prepare();
  const action = actions?.[0];
  if (actions?.length !== 1 || action?.op !== 'index') return;
  const version = BigInt(copy.position);
  const document = action.document;
  if (document.id !== source.subject || document.partition !== source.partition) return;
  let observed: unknown;
  if ('owner' in document) {
    if (
      !physical.allocation ||
      document.owner !== 'semantic' ||
      document.kind !== 'schema:Book' ||
      action.version < source.position ||
      document.source_position !== String(action.version)
    )
      return;
    // The only change to a Discovery document between identical native
    // projections at two source cuts is the recorded external position.
    observed = { ...document, source_position: copy.position };
  } else {
    if (
      physical.allocation ||
      action.version !== version ||
      action.id !== source.subject ||
      document.type !== 'schema:Book'
    )
      return;
    observed = document;
  }
  const proof: ComparedBook = {
    kind: 'compared-book',
    physical,
    version,
    key: action.id,
    body: hash(observed),
    bytes: treeByteLength(observed),
    custody: hash(copy),
  };
  if (!(await matchesWinners(search, q.consumer.physicalTarget, [{ source, proof }]))) return;
  return isDeepStrictEqual(copy, await readCopy(db, q, source, physical)) ? proof : undefined;
}

export async function reopenOriginalBooks(
  db: Native,
  search: OpenSearch,
  q: PublicFilterQueriedObservation,
  physical: Physical,
  books: readonly BookReopen[],
) {
  if (
    !books.length ||
    books.length > BOOK_COMPARISON_LIMIT ||
    books.some(
      ({ proof }) =>
        proof.kind !== 'compared-book' ||
        !isDeepStrictEqual(physical, proof.physical) ||
        (books.length > 1 &&
          (!Number.isSafeInteger(proof.bytes) || proof.bytes < 1 || proof.bytes > BOOK_COMPARISON_BYTES)),
    )
  )
    return false;
  const copies = await readCopies(
    db,
    q,
    books.map(({ source }) => source),
    physical,
  );
  if (!copies) return false;
  for (const [i, { source, proof, superseded }] of books.entries()) {
    const copy = copies[i]!;
    // A Discovery comparison can cover a copy older than its Source page.
    // Replaying the same Book up to that cut already replaces the winner.
    const version = BigInt(copy.position);
    if (proof.version > 0n && proof.version <= source.position && version > proof.version) superseded?.();
    if (hash(copy) !== proof.custody || version !== proof.version) return false;
  }
  return matchesWinners(search, q.consumer.physicalTarget, books);
}

export function reopenOriginalBook(
  db: Native,
  search: OpenSearch,
  q: PublicFilterQueriedObservation,
  source: Source,
  physical: Physical,
  proof: ComparedBook,
  superseded?: () => never,
) {
  return reopenOriginalBooks(db, search, q, physical, [{ source, proof, ...(superseded && { superseded }) }]);
}
