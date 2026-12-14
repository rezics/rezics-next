import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import { routeOf } from '../route/route.ts';
import { assertCompleteSearch } from './complete-search.ts';
import { isAdmittedSearchPrefix, searchConsumerName } from './consumer-name.ts';
import type { IndexAction } from './document.ts';
import type { DiscoveryIndexAction } from './discovery.ts';
import type { OpenSearch } from './opensearch.ts';
import { encode } from './public-filter-codec.ts';
import type { PublicFilterQueriedObservation } from './public-filter-consumer-contract.ts';
import type { RetainedRepairPage } from './public-filter-custody-contract.ts';

type Native = Pick<Pool, 'query'>;
type Physical = Readonly<{ incarnation: string; writeAlias: string; allocation?: string }>;
type Source = RetainedRepairPage['repairs'][number]['source'];
type Action = IndexAction | DiscoveryIndexAction;
type Copy = Readonly<{
  position: string;
  attempt: string;
  enrollment: string | null;
  enrolled: string | null;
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
  custody: string;
}>;

/** One original only. No combining partial projections, duplicate owners,
 * incomplete statements or frontiers from different Source steps. */
export function originalBookPage(page: RetainedRepairPage, q: PublicFilterQueriedObservation): Source | undefined {
  const { repairs } = page;
  const first = repairs[0];
  if (!first || page.complete || page.subject || page.account || repairs.length > 4) return;
  const target = q.consumer.physicalTarget;
  if (!(q.snapshot.kind === 'prepared' ? target.endsWith('subjects-g1') : target.endsWith('discovery-g1'))) return;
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
  FROM core.partition p JOIN semantic.subject s ON s.route=$1 AND s.subject_id=$2
  JOIN dbos.workflow_writer_fence_domain f ON f.singleton
  WHERE p.partition_no=$1/16 AND p.write_state='active' AND p.epoch=$3 AND p.position>=$4
    AND s.type='schema:Book' AND s.visibility='visible' AND s.security_revision=0
    AND s.current_release=$5 AND NOT s.projection_pending
    AND s.book_birth_lineage=core.subject_retention_store_v1()||'/'||f.restore_generation::text
    AND (SELECT revision FROM semantic.revision WHERE route=$1 AND subject_id=$2 ORDER BY revision DESC LIMIT 1)=1
    AND NOT EXISTS (SELECT FROM semantic.redirect WHERE route=$1 AND subject_id=$2)
    AND NOT EXISTS (SELECT FROM search.identity_receiving_native_pending WHERE physical_target=$6)
)`;

const subjectCopy = `${original}
SELECT w.source_position::text AS position,w.settled_transaction_id::text AS attempt,
       w.writer_transaction_id::text AS enrollment,w.writer_position::text AS enrolled,w.settled_position::text AS completed
FROM original o JOIN search.identity_writer_gate g ON (g.partition_no,g.physical_target)=(o.partition_no,$6)
JOIN search.identity_writer w ON (w.partition_no,w.physical_target,w.original_id)=(o.partition_no,$6,o.subject_id)
WHERE (g.owner_epoch,g.incarnation,g.consumer,g.write_alias)=($3,$7,$8,$9) AND g.closed_token IS NULL
  AND (w.owner_epoch,w.incarnation)=($3,$7)
  AND w.writer_token IS NULL AND w.closed_job IS NULL AND w.dispatch_state='settled'
  AND w.writer_transaction_id IS NOT NULL AND w.writer_position<w.settled_position
  AND w.visible_transaction_id=w.settled_transaction_id AND w.visible_position=w.settled_position
  AND w.source_position>0 AND w.source_position<w.settled_position AND w.settled_position<=o.position
  AND w.repair_locator IS NULL AND w.repair_action IS NULL AND w.repair_receipt IS NULL AND w.repair_account IS NULL
  AND w.catalogue_delete_token IS NULL
FOR SHARE OF g,w`;

const discoveryCopy = `${original}
SELECT c.position::text,c.book_write_attempt::text AS attempt,
       NULL::text AS enrollment,NULL::text AS enrolled,NULL::text AS completed
FROM original o JOIN search.discovery_copy c ON
  (c.route,c.source_id,c.prefix,c.generation,c.kind)=(o.route,o.subject_id,$10,1,'schema:Book')
JOIN search.discovery_generation d ON (d.partition_no,d.prefix,d.generation)=(0,c.prefix,c.generation)
WHERE d.index_uuid=$7 AND d.incarnation=$11::uuid AND d.state IN ('populating','replaying','reconciling','ready','active')
  AND c.settled AND NOT c.deleted AND c.position>0 AND c.position<=o.position AND c.revision=0
  AND c.book_write_attempt IS NOT NULL AND c.book_withdrawal_position IS NULL
  AND (c.book_write_index_uuid IS NULL OR
       (c.book_write_index_uuid,c.book_write_allocation)=(d.index_uuid,d.incarnation))
  AND NOT EXISTS (SELECT FROM search.discovery_copy another WHERE
    (another.route,another.source_id,another.prefix,another.generation)=(c.route,c.source_id,c.prefix,c.generation)
    AND another.kind<>'schema:Book')
  AND NOT EXISTS (SELECT FROM search.identity_writer w WHERE
    (w.partition_no,w.physical_target,w.original_id)=(o.partition_no,$6,o.subject_id))
  AND NOT EXISTS (SELECT FROM search.identity_writer_gate g WHERE
    (g.partition_no,g.physical_target)=(o.partition_no,$6) AND
    (g.closed_token IS NOT NULL OR (g.owner_epoch,g.incarnation,g.consumer,g.write_alias) IS DISTINCT FROM ($3,$7,$8,$9)))
FOR SHARE OF c`;

async function readCopy(
  db: Native,
  q: PublicFilterQueriedObservation,
  source: Source,
  physical: Physical,
  inspectLater = false,
) {
  const index = q.consumer.physicalTarget;
  const target = /^(.+)(subjects|discovery)-g1$/.exec(index);
  const route = routeOf(source.subject);
  if (
    !target ||
    !isAdmittedSearchPrefix(target[1]!) ||
    route === null ||
    route >> 4 !== source.partition ||
    physical.incarnation !== q.consumer.incarnation
  )
    return;
  const mixed = target[2] === 'discovery';
  // The Subject allocation has a per-generation random writer alias. Its
  // exact value comes from the owner reader and must match the open gate.
  if (mixed !== !!physical.allocation || (mixed && physical.writeAlias !== `${index}-write`)) return;
  const consumer = searchConsumerName(target[1]!, 1, mixed ? 'discovery' : 'subjects');
  const parameters = [
    route,
    source.subject,
    source.epoch,
    String(source.position),
    source.currentRelease,
    index,
    physical.incarnation,
    consumer,
    physical.writeAlias,
  ];
  const result = await db.query<Copy>(
    mixed ? discoveryCopy : subjectCopy,
    mixed ? [...parameters, target[1], physical.allocation] : parameters,
  );
  const copy = result.rows[0];
  if (!copy?.attempt || !copy.position || BigInt(copy.position) > BigInt(Number.MAX_SAFE_INTEGER)) return;
  if (!inspectLater && BigInt(copy.completed ?? copy.position) > source.position) return;
  return copy;
}

async function matchesWinner(search: OpenSearch, index: string, source: Source, evidence: ComparedBook) {
  const key = evidence.physical.allocation
    ? `discovery-v1:${encodeURIComponent('schema:Book')}:${source.subject}`
    : source.subject;
  if (evidence.key !== key) return false;
  const response = await search.request<{
    hits?: { hits?: { _id: string; _index: string; _source: unknown; _version: number }[] };
  }>(
    'POST',
    `/${index}/_search`,
    {
      size: 1,
      version: true,
      track_total_hits: false,
      query: { ids: { values: [key] } },
    },
    { query: { allow_partial_search_results: false } },
  );
  assertCompleteSearch(response.body);
  const hits = response.body.hits?.hits;
  const hit = hits?.[0];
  return (
    response.status === 200 &&
    Array.isArray(hits) &&
    hits.length === 1 &&
    hit &&
    hit._id === evidence.key &&
    hit._index === index &&
    Number.isSafeInteger(hit._version) &&
    BigInt(hit._version) === evidence.version &&
    hash(hit._source) === evidence.body
  );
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
  let body: string;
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
    body = hash({ ...document, source_position: copy.position });
  } else {
    if (
      physical.allocation ||
      action.version !== version ||
      action.id !== source.subject ||
      document.type !== 'schema:Book'
    )
      return;
    body = hash(document);
  }
  const proof: ComparedBook = {
    kind: 'compared-book',
    physical,
    version,
    key: action.id,
    body,
    custody: hash(copy),
  };
  if (!(await matchesWinner(search, q.consumer.physicalTarget, source, proof))) return;
  return isDeepStrictEqual(copy, await readCopy(db, q, source, physical)) ? proof : undefined;
}

export async function reopenOriginalBook(
  db: Native,
  search: OpenSearch,
  q: PublicFilterQueriedObservation,
  source: Source,
  physical: Physical,
  proof: ComparedBook,
  superseded?: () => never,
) {
  if (proof.kind !== 'compared-book' || !isDeepStrictEqual(physical, proof.physical)) return false;
  const copy = await readCopy(db, q, source, physical, true);
  // Only a positively newer settled copy from this same owner can demand a
  // replacement. Loss, unknown transport and equal-version mismatches cannot.
  if (copy && BigInt(copy.position) > source.position && source.position >= proof.version) superseded?.();
  return (
    !!copy &&
    hash(copy) === proof.custody &&
    BigInt(copy.position) === proof.version &&
    !!(await matchesWinner(search, q.consumer.physicalTarget, source, proof))
  );
}
