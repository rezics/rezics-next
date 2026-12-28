import { memoizedValue } from '../memoized.ts';
import { createHash, randomUUID } from 'node:crypto';
import type { BookRankWindowCursor } from './discovery-service.ts';
import type { DiscoveryEngineHit } from './discovery.ts';
import { decode, encode, tree } from './public-filter-codec.ts';
import { BOOK_RANK_WINDOW_LIMIT, isBookHit, retainedBookCopies, retainedBookCopiesSql } from './book-rank-window.ts';
import type { BookKeywordPruning } from './book-keyword-pruning.ts';
import type { CustodyUse } from './public-filter-custody-contract.ts';
import type { AuthoritativeTime } from '../command/command.ts';
import type { AccessClient } from '../request/access.ts';

export type StockBookRankExpiry = Readonly<{
  registration: string;
  incarnation: string;
  execution: string;
  expiresAt: number;
}>;

export const STOCK_BOOK_RANK_GROUP_LIMIT = 8;

export type StockBookRankMember = Readonly<{ id: string; deadline: number }>;
export type StockBookPagePeer = Readonly<{
  member: StockBookRankMember;
  cursor?: string;
  check(client: AccessClient, time: AuthoritativeTime): Promise<boolean>;
}>;
export type StockBookPageCursors = Readonly<{ next: string | null; kindsNext: string | null }>;
export type StockBookPageShare = Readonly<{
  group: string;
  peers: readonly StockBookPagePeer[];
  confirm(authorized: ReadonlySet<string>): void;
  retainCursors(create: () => Promise<StockBookPageCursors>): void;
}>;
export type StockBookPageFinal = Readonly<{
  members: readonly StockBookRankMember[];
  check(client: AccessClient): Promise<void>;
}>;
export type StockBookRankLocator = Omit<BookRankWindowCursor, 'consumed'>;
export type StockBookRankBorrow = Readonly<{
  rank: StockBookRankLocator;
  member: StockBookRankMember;
  group: readonly StockBookRankMember[];
}>;

export type StockBookRankOpening =
  | Readonly<{
      kind: 'continue';
      seal(): Promise<readonly StockBookRankMember[]>;
      share?: StockBookPageShare | undefined;
    }>
  | Readonly<{
      kind: 'open';
      members: readonly StockBookRankMember[];
      seal?: () => Promise<readonly StockBookRankMember[]>;
      share?: StockBookPageShare | undefined;
      retained(rank: StockBookRankLocator): void;
    }>
  | (Readonly<{ kind: 'borrow' }> & StockBookRankBorrow);

const observationHash = (encoded: string) => createHash('sha256').update(encoded).digest('hex');

// The finished first-page child already contains the original ranked response.
// Retain a locator for that child, with its original observation as the expiry owner.
function firstStockRank() {
  return memoizedValue(
    firstStockRank,
    () => `FROM search.public_filter_observation o
  JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
  JOIN search.public_filter_execution e ON (e.partition_no,e.observation,e.id)=(o.partition_no,o.observation,$3::text)
  JOIN search.public_filter_coverage_page p ON (p.partition_no,p.id)=(e.partition_no,e.page_id)
  JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(o.partition_no,substring(o.observation from 3)::uuid)
  JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target)
  WHERE (o.partition_no,o.observation,o.queried)=(0,$1,$2)
    AND (r.physical_target,t.incarnation,r.consumer)=($4,$5,$6) AND r.state='active'
    AND o.state='open' AND o.expires_at>$7 AND o.prepared_build IS NULL AND o.book_rank_copy_cut IS NOT NULL
    AND o.consumer_bootstrap=o.observation AND o.consumer_work IS NOT NULL
    AND b.state='adopted' AND b.snapshot_kind='pit' AND b.queried=o.observation
    AND b.coverage_publication IS NOT NULL AND b.publication_job IS NULL
    AND b.book_request_capture=$8 AND b.read_definition::text=$9
    AND (p.observation,p.registration,p.tail)=(o.observation,o.registration,e.id)
    AND p.state IN ('sealed','finished') AND p.boundary IS NULL AND p.rounds=1 AND p.pending IS NULL
    AND e.page_ordinal=1 AND e.page_parent IS NULL AND e.page_consumed=0
    AND e.page_status='complete' AND e.page_engine_started AND e.page_raw BETWEEN 2 AND ${BOOK_RANK_WINDOW_LIMIT}
    AND p.tail_consumed BETWEEN 1 AND e.page_raw-1 AND e.consumer_window IS NOT NULL`,
  );
}

function coordinates(cursor: StockBookRankLocator, capture: string, deadline: number) {
  const { queried, execution } = cursor;
  const { consumer, snapshot } = queried;
  return [
    snapshot.observation,
    encode(queried),
    execution,
    consumer.physicalTarget,
    consumer.incarnation,
    encode(consumer),
    Math.ceil(deadline),
    capture,
    consumer.readDefinition,
  ] as const;
}

export type StockBookRankRetention = Readonly<{
  prefix: string;
  cursor: BookRankWindowCursor;
  capture: string;
  members?: readonly StockBookRankMember[];
}>;

/** Native Source already resolved the exact owner rows and marked the page finished.
 * Keep the stock-specific eligibility and custody checks on those same rows. */
export function stockBookRankFinalRetention(stock: StockBookRankRetention, use: CustodyUse) {
  const { cursor, prefix, capture, members } = stock;
  const queried = encode(cursor.queried);
  let retained = false;
  return {
    get retained() {
      return retained;
    },
    confirm() {
      retained = true;
    },
    statement(final: string, sourceValues: readonly unknown[]) {
      const values: unknown[] = [...sourceValues];
      const parameter = (value: unknown) => `$${values.push(value)}`;
      const reference = parameter(use.token);
      const observation = parameter(use.observation);
      const execution = parameter(cursor.execution);
      const requestCapture = parameter(capture);
      const definition = parameter(cursor.queried.consumer.readDefinition);
      const roster = parameter(members === undefined ? null : JSON.stringify(tree(members, 'value')));
      const closePrefix = parameter(`close:${prefix}`);
      const closeId = parameter(randomUUID());
      const closeKey = parameter(observationHash(queried));
      const expires = parameter(Number.MAX_SAFE_INTEGER);
      const projection = '    pg.charged AS page_charged';
      const result = '\nSELECT b.*,EXISTS(SELECT 1 FROM pending)';
      if (final.split(projection).length !== 2 || final.split(result).length !== 2)
        throw new TypeError('Named Source FINAL has no stock retention boundary');
      const text = final
        .replace(
          projection,
          `    o.expires_at AS stock_expires_at,
    (o.observation=${observation}::text AND i.execution_id=${execution}::text
     AND o.expires_at>i.deadline AND o.prepared_build IS NULL
     AND o.book_rank_copy_cut IS NOT NULL AND o.consumer_bootstrap=o.observation AND o.consumer_work IS NOT NULL
     AND b.snapshot_kind='pit' AND b.coverage_publication IS NOT NULL AND b.publication_job IS NULL
     AND b.book_request_capture=${requestCapture}::text AND b.read_definition::text=${definition}::text
     AND f.token=${reference}::uuid AND pg.boundary IS NULL AND pg.rounds=1 AND pg.pending IS NULL
     AND e.page_ordinal=1 AND e.page_parent IS NULL AND e.page_consumed=0
     AND e.page_status='complete' AND e.page_engine_started AND e.consumer_window IS NOT NULL
     AND e.page_raw BETWEEN 2 AND ${BOOK_RANK_WINDOW_LIMIT} AND pg.tail_consumed BETWEEN 1 AND e.page_raw-1
     AND (${roster}::jsonb IS NULL OR EXISTS (
       SELECT FROM jsonb_array_elements(o.consumer_work::jsonb->1) AS fields(field)
       WHERE field->>0='stockRankMembers' AND field->1=${roster}::jsonb))) IS TRUE AS stock_ready,
${projection}`,
        )
        .replace(
          result,
          `, stock_released AS (
      DELETE FROM search.public_filter_reference ref USING finished_page f,checked b
      WHERE b.page_id=f.id AND b.stock_ready
        AND (ref.partition_no,ref.observation,ref.token)=(b.partition_no,b.observation,${reference}::uuid)
      RETURNING ref.partition_no,ref.observation
    ), stock_marked AS (
      UPDATE search.public_filter_observation o SET stock_rank_execution=b.execution_id::uuid
      FROM checked b JOIN stock_released r USING (partition_no,observation)
      WHERE (o.partition_no,o.observation)=(b.partition_no,b.observation) AND o.state='open' AND o.queried=b.queried
        AND (o.stock_rank_execution IS NULL OR o.stock_rank_execution=b.execution_id::uuid)
      RETURNING o.partition_no,o.observation,o.registration,b.stock_expires_at,b.incarnation,b.execution_id
    ), stock_retained AS (
      INSERT INTO search.public_preparation AS stored
        (partition_no,prefix,id,kind,locator,due_at,expires_at)
      SELECT o.partition_no,${closePrefix}::text,${closeId}::uuid,'close',jsonb_build_object('kind','close','key',${closeKey}::text,
        'observation',o.observation,'stockWindow',jsonb_build_object('registration',o.registration,
        'incarnation',o.incarnation,'execution',o.execution_id,'expiresAt',o.stock_expires_at)),
        floor(extract(epoch FROM clock_timestamp())*1000)::bigint,${expires}::bigint
      FROM stock_marked o
      ON CONFLICT (partition_no,prefix,kind,(locator ->> 'key')) DO UPDATE SET id=stored.id
        WHERE stored.locator=EXCLUDED.locator RETURNING id
    )
SELECT b.*,(SELECT count(*) FROM stock_retained)=1 AS stock_retained,EXISTS(SELECT 1 FROM pending)`,
        );
      return { text, values };
    },
  };
}

export function stockBookRankReferenceClose(
  { prefix, cursor, capture, members }: StockBookRankRetention,
  use: CustodyUse,
  deadline: number,
) {
  const values = coordinates(cursor, capture, deadline);
  return {
    name: 'stock_book_rank_retain_and_release_v2',
    text: `WITH admitted AS MATERIALIZED (
       SELECT o.partition_no,o.observation,t.incarnation,e.id::uuid AS execution
       ${firstStockRank()}
       AND o.observation=$14 AND ($16::jsonb IS NULL OR EXISTS (
         SELECT FROM jsonb_array_elements(o.consumer_work::jsonb->1) AS fields(field)
         WHERE field->>0='stockRankMembers' AND field->1=$16::jsonb))
     ), released AS (
       DELETE FROM search.public_filter_reference ref USING admitted a
       WHERE (ref.partition_no,ref.observation,ref.token)=(a.partition_no,a.observation,$15)
       RETURNING ref.partition_no,ref.observation
     ), marked AS (
       UPDATE search.public_filter_observation target SET stock_rank_execution=a.execution
       FROM admitted a JOIN released r USING (partition_no,observation)
       WHERE (target.partition_no,target.observation)=(a.partition_no,a.observation)
         AND target.state='open' AND target.queried=$2
         AND (target.stock_rank_execution IS NULL OR target.stock_rank_execution=a.execution)
       RETURNING target.partition_no,target.observation,target.registration,target.expires_at,a.incarnation,a.execution
     ) INSERT INTO search.public_preparation AS stored
       (partition_no,prefix,id,kind,locator,due_at,expires_at)
     SELECT o.partition_no,$10,$11,'close',jsonb_build_object('kind','close','key',$12::text,'observation',o.observation,
       'stockWindow',jsonb_build_object('registration',o.registration,'incarnation',o.incarnation,
         'execution',o.execution,'expiresAt',o.expires_at)),floor(extract(epoch FROM clock_timestamp())*1000)::bigint,$13
     FROM marked o
     ON CONFLICT (partition_no,prefix,kind,(locator ->> 'key')) DO UPDATE SET id=stored.id
       WHERE stored.locator=EXCLUDED.locator RETURNING id`,
    values: [
      ...values,
      `close:${prefix}`,
      randomUUID(),
      observationHash(values[1]),
      Number.MAX_SAFE_INTEGER,
      use.observation,
      use.token,
      members === undefined ? null : JSON.stringify(tree(members, 'value')),
    ],
  };
}

type StockRankRow = {
  payload: string;
  count: number;
  registration: string;
  expiresAt: string;
  erasureRevision: string;
  writerRevision: string;
  originalCut: Readonly<Record<string, unknown>>;
  currentCut: Readonly<Record<string, unknown>> | null;
};

function rankSelection(publicSession = false) {
  const membership = publicSession
    ? '$13::jsonb IS NULL'
    : `($13::jsonb IS NULL OR EXISTS (
      SELECT FROM jsonb_array_elements(o.consumer_work::jsonb->1) AS fields(field)
      CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN field->>0='stockRankMembers'
        THEN field->1->1 ELSE '[]'::jsonb END) AS members(member)
      WHERE member=$13::jsonb))`;
  const registered = `search.discovery_book_rank_registered_cut($4,$5,$6,$8,retained.original->'demand',retained.bootstrap)`;
  const cut = publicSession
    ? `retained.fresh_opening, CASE WHEN retained.fresh_opening THEN ${registered} END`
    : `CASE WHEN $13::jsonb IS NULL THEN NULL
      WHEN $12::boolean OR retained.original @> '{"scope":true}'::jsonb THEN ${registered}
      ELSE search.discovery_book_rank_copy_cut($4,$5) END`;
  // Only an authenticated continuation can supply the public rank. Bind
  // the role to its single retained row before evaluating the opening cut.
  return `WITH retained AS ${publicSession ? 'MATERIALIZED ' : ''}(
  SELECT ${publicSession ? '$12::boolean AS fresh_opening,' : ''} e.consumer_window AS payload,e.page_raw AS count,o.registration,
    o.book_rank_copy_cut AS original,b.bootstrap,o.expires_at ${firstStockRank()} AND o.stock_rank_execution::text=e.id
    AND ${membership}
)
  SELECT retained.payload,retained.count,retained.registration,retained.expires_at::text AS "expiresAt",
    retained.original AS "originalCut",retained.bootstrap AS request_bootstrap,
    a.erasure_revision::text AS "erasureRevision",coalesce(w.revision::text,'0') AS "writerRevision",
    ${cut} AS "currentCut"
  FROM retained JOIN search.book_rank_admission a ON a.singleton
  LEFT JOIN search.generation_publication_lock w ON w.physical_target=$4
  WHERE EXISTS (SELECT FROM search.public_preparation c
    WHERE (c.partition_no,c.prefix,c.kind,c.locator->>'key')=(0,$10,'close',$11)
      AND c.locator->'stockWindow'=jsonb_build_object('registration',retained.registration,
        'incarnation',$5::text,'execution',$3::text,'expiresAt',retained.expires_at))`;
}

function readRank() {
  return memoizedValue(readRank, rankSelection);
}

// One continuous lane segment since a known cut. Each cell is the last
// possible supplier of at least its indicated number of required terms.
// Never apply this proof to a changed allocation or to an intervening gap.
/** All parameters are developer-owned SQL expressions. */
export function bookRankTermRunSql(target: string, capture: string, original: string, current: string) {
  return `EXISTS (
  SELECT FROM (SELECT ${original} AS opening,${current} AS closing) cuts
  WHERE opening->'demand'=closing->'demand'
    AND search.book_rank_term_demand_valid(opening->'demand',${capture})
    AND opening->>'allocation'=closing->>'allocation' AND opening->>'lineage'=closing->>'lineage'
    AND jsonb_array_length(opening->'lanes')=4 AND jsonb_array_length(closing->'lanes')=4
    AND NOT EXISTS (
      SELECT FROM generate_series(0,3) AS l(n)
      LEFT JOIN search.public_filter_repair_authority a ON (a.physical_target,a.lane)=(${target},l.n)
      CROSS JOIN LATERAL (SELECT (opening->'lanes'->>l.n)::bigint AS since,
                                 (closing->'lanes'->>l.n)::bigint AS through) range
      WHERE (since=through OR (
        since<through AND since>=a.book_rank_floor AND a.book_rank_tip=through
        AND search.book_rank_term_run_excludes(a.book_rank_term_frontier,since,through,opening->'demand')
      )) IS NOT TRUE
    )
)`;
}
const continuousExclusion = bookRankTermRunSql('$4', '$8', 'stock."originalCut"', 'stock."currentCut"');

export function prepareStockBookRankWindow(
  prefix: string,
  read: BookRankWindowCursor | StockBookRankBorrow,
  capture: string,
  deadline: number,
) {
  const cursor = 'member' in read ? read.rank : read;
  const member = 'member' in read ? read.member : undefined;
  if (cursor.queried.snapshot.kind !== 'pit') return;
  if ('member' in read ? member?.deadline !== deadline : !Number.isInteger(read.consumed) || read.consumed < 1) return;
  const values = coordinates(cursor, capture, deadline);
  return {
    text: readRank(),
    values: [
      ...values,
      `close:${prefix}`,
      observationHash(values[1]),
      false,
      member ? JSON.stringify(tree(member, 'value')) : null,
    ],
    decode(row: StockRankRow | undefined) {
      if (!row || ('consumed' in read && read.consumed >= row.count)) return;
      const window = decode<{
        parent: string | null;
        before: unknown;
        consumed: number;
        raw: unknown[];
        exhausted: boolean;
        keywordPruning?: BookKeywordPruning;
      }>(row.payload);
      if (
        window.parent !== null ||
        window.before !== undefined ||
        window.consumed !== 0 ||
        window.exhausted !== true ||
        !Array.isArray(window.raw) ||
        window.raw.length !== row.count
      )
        return;
      const hits = window.raw.filter((value): value is DiscoveryEngineHit =>
        isBookHit(value, cursor.queried.consumer.physicalTarget),
      );
      if (hits.length !== window.raw.length || new Set(hits.map(({ key }) => key.id)).size !== hits.length) return;
      return { row, hits, copies: retainedBookCopies(hits), keywordPruning: window.keywordPruning };
    },
  };
}

export function stockBookRankWindowProof(
  prefix: string,
  read: BookRankWindowCursor | StockBookRankBorrow,
  capture: string,
  stock: Readonly<{ row: StockRankRow; copies: string }>,
  cut: Readonly<Record<string, unknown>> | undefined,
  deadline: number,
) {
  const cursor = 'member' in read ? read.rank : read;
  const member = 'member' in read ? read.member : undefined;
  if ('member' in read && (member?.deadline !== deadline || !cut)) return;
  const previous = stock.row;
  const values = coordinates(cursor, capture, deadline);
  // A roster member is still opening page one. Only an authenticated cursor
  // can rely on the original rank without re-proving current membership.
  return {
    text: `SELECT 1 FROM (${readRank()}) stock
       WHERE stock.payload=$14 AND stock."erasureRevision"=$15 AND stock."writerRevision"=$16
         AND stock."originalCut"=$17::jsonb
         AND CASE WHEN $13::jsonb IS NULL THEN
             ${retainedBookCopiesSql('stock')}
           WHEN stock."currentCut" IS NULL THEN false
           WHEN stock."currentCut"=$18::jsonb THEN true
           ELSE search.discovery_book_pit_open_excludes($4,$6,$18::jsonb,stock."currentCut",$8,stock.request_bootstrap)
         END`,
    values: [
      ...values,
      `close:${prefix}`,
      observationHash(values[1]),
      cut?.scope === true,
      member ? JSON.stringify(tree(member, 'value')) : null,
      previous.payload,
      previous.erasureRevision,
      previous.writerRevision,
      JSON.stringify(previous.originalCut),
      cut ? JSON.stringify(cut) : null,
      stock.copies,
    ],
  };
}

// Retained custody and fresh membership are distinct claims on one cut.
// Only the server requests the current interval. A continuation must have
// authenticated the original order before joining this observation.
function publicStock() {
  return memoizedValue(
    publicStock,
    () => `WITH stock AS MATERIALIZED (${rankSelection(true)})
  SELECT CASE WHEN stock.fresh_opening THEN stock."currentCut" IS NOT NULL AND (
    stock."originalCut"=stock."currentCut"
    OR ${continuousExclusion}
    OR search.discovery_book_pit_open_excludes($4,$6,stock."originalCut",stock."currentCut",$8,stock.request_bootstrap)
  ) ELSE false END AS fresh
  FROM stock
  WHERE encode(sha256(convert_to(stock.payload,'UTF8')),'hex')=$14 AND stock."erasureRevision"=$15
    AND stock."writerRevision"=$16 AND stock."originalCut"=$17::jsonb AND $18::jsonb IS NULL
    AND stock.fresh_opening IS NOT NULL
    AND ${retainedBookCopiesSql('stock')}`,
  );
}

/** Same stock custody as an original continuation. Retain the hash of the
 * immutable payload, never the whole possibly private raw Search response.
 * An independent arrival must also re-establish the complete rank interval. */
export function publicStockRankProof(
  proof: NonNullable<ReturnType<typeof publicStockRankInputs>>,
  first: boolean,
  deadline: number,
) {
  const values = [...proof.values];
  values[6] = Math.ceil(deadline);
  if (values[12] !== null) throw new TypeError('Public sessions require a signed continuation');
  values[11] = first;
  return {
    text: publicStock(),
    values,
  };
}

export function publicStockRankInputs(proof: NonNullable<ReturnType<typeof stockBookRankWindowProof>>) {
  const values = [...proof.values];
  if (values[12] !== null || typeof values[13] !== 'string' || values[17] !== null) return;
  values[13] = observationHash(values[13]);
  return { values };
}
