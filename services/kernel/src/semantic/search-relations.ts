import { appendSql, correlateSql, sqlParameter } from '../database/pg-parameters.ts';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import {
  nativeConceptStatementCoverage,
  conceptStatementRequest,
  conceptStatementQualifiers,
  type ConceptStatementReader,
  type ConceptStatementRead,
} from '../search/concept-browse-statements.ts';
import readConcepts from './search-source-concepts.sql';
import readConceptObservation from './search-source-concept-observation.sql';
import readConceptChildren from './search-source-concept-children.sql';
import type {
  ConceptBrowseBinding,
  ConceptBrowseSource,
  ConceptDescendantSelection,
} from '../search/concept-browse.ts';
import type { Release } from '@rezics/definitions';
import type { Source } from '@rezics/definitions/bulk';
import {
  createFilterConstruction,
  facetProperties,
  FilterError,
  parseFilter,
  readNativeSpoilerLevel,
  relationFacetProperty,
} from '@rezics/filter';
import type { Pool, PoolClient } from 'pg';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { DEFAULT_REQUEST_DEADLINE_MS, type CommandTransaction } from '../command/command.ts';
import { readPartition, readPartitions, type Partition } from '../partition/partition.ts';
import { deadlineFor, withRequestDeadline } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readFences } from '../content/source-fences.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { currentReadSnapshot, withReadTransaction, withSingleStatementObservation } from './read.ts';
import { nativeSourceQuery, preparedStatementClient } from '../database/native-source-query.ts';
import {
  BOOK_INDEX_COHORT_WIDTH,
  BOOK_KEYWORD_PREFIX_LIMIT,
  MAX_RELATION_FACET_PROBES,
  MAX_RELATION_FACET_VALUES,
  COLLECTION_CANDIDATE_BATCH,
  SUBJECT_CANDIDATE_BATCH,
  type BookKeywordAnchorClose,
  type BookCandidateContentClosing,
  type BookKeywordIdentityClose,
  type BookKeywordReleaseCheck,
  type CompleteWorkLinkReservation,
  type NativeWorkLinkEvidence,
  type NativeWorkLinkValue,
  type IndexedStatement,
  type ReleaseActivation,
  type RelationFacetMatch,
  type RelationFacetProbe,
  type RetainedBookKeywordPage,
  type RetainedRelationFacetPage,
  type SubjectAnchor,
  type SubjectAnchorSnapshot,
} from '../search/source.ts';
import {
  activeRelease,
  ownsActiveRelationReleaseObserver,
  routeZeroReleasePointer,
  readBaseReleases,
  readRelease,
} from './definition-release-read.ts';
import { sourceTuple } from './fences.ts';
import { prepareDirectIdentitySubjectScope, readIdentitySubjectScope } from './identity-subject-scope.ts';
import { prepareCharacterPersonPage } from '../search/character-person-voice.ts';
import { anyCurrentMatch } from '../search/current-filter-plan.ts';
import { indexedStatement } from './scope-leaf-selection.ts';
import { inSearchSnapshot, readSearchCanonicalGeneration, type SubjectRow } from './search-snapshot.ts';
import { searchVisibility } from './search-source-terms.ts';
import readSubjects from './search-source-subjects.sql';
import readCandidateContent from './search-candidate-content.sql';
import readBookKeywordPrefix from './search-book-keyword-prefix.sql';
import readBatch from './search-selected-batch.sql';
import readProbeBatch from './search-selected-probe-batch.sql';
import readCursors from './search-selected-cursors.sql';
import writeCursor from './search-selected-progress.sql';
import rebuild from './search-selected-rebuild.sql';

const ZERO = '00000000-0000-0000-0000-000000000000';
const WORK_LINK_PROPERTY = 'schema:exampleOfWork';
const MAX_COMPLETE_WORK_LINK_ROWS = 256;
const MAX_COMPLETE_WORK_LINK_RELEASES = 20;
const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export type SelectedStatement = {
  route: number;
  subject_id: string;
  slot_id: string;
  candidate_id: string;
  property: string;
  rank: 'normal' | 'preferred';
  ordinal: number;
  revision: number;
  body: unknown;
  release: string;
  source: unknown;
  relation: boolean;
  eligible: boolean | null;
};

/** Conservative native allowance reserved before each hierarchy observation or seek. */
export type ConceptBrowseNativeReservation = Readonly<{
  keys: number;
  rows: number;
  points: number;
  statements: number;
  bytes: number;
  emptySeeks: number;
}>;
export type ConceptBrowseNativeReserve = (reservation: ConceptBrowseNativeReservation) => void;
type SourceSubject = {
  id: string;
  route: number;
  type: string;
  visibility: string | null;
  redirect: string | null;
  currentRelease: string | null;
  securityRevision: string;
  current_revision: number | null;
  selection_ready: boolean;
};
type RelationObservations = Map<string, SourceSubject | string | null>;
const bookTopicProperties = ['schema:keywords', 'schema:genre'] as const;
type BookTopicSamples = Partial<Record<(typeof bookTopicProperties)[number], number>>;
type Prepared = {
  complete: boolean;
  deadline: number;
  runtime: Awaited<ReturnType<typeof activeRelease>>;
  rows: SelectedStatement[];
  releases: Map<string, Release | null>;
  subjects: { subject: SourceSubject; properties: string[] }[];
  bookSamples: ReadonlyMap<string, BookTopicSamples>;
  saturated?: true;
};
export type SearchSourceRelations = {
  statements: IndexedStatement[];
  overflow: string[];
  completeBookKeywords?: true;
  completeBookGenres?: true;
};
type NativeRelationSnapshot = {
  tx: CommandTransaction;
  subjects: Map<string, SourceSubject | null>;
  owners: Map<number, RelationOwner>;
  bookKeywords?: true;
};
type RelationOwner = Pick<Partition, 'writeState' | 'movedTo' | 'epoch' | 'position'>;
type RelationRequest = {
  route: number;
  subject_id: string;
  property: string;
  value: string;
  revision: number;
  prove_absence?: true;
};
type RelationCursor = Omit<RelationRequest, 'prove_absence'> & {
  after_slot: string;
  after_candidate: string;
  previous_slot: string;
  previous_candidate: string;
};
type RelationCursorRow = Awaited<ReturnType<typeof readCursors.run>>[number];
type RoutedRequests = { partition: number; requests: RelationRequest[] };
type RoutedSelections = { partition: number; cursors: RelationCursor[] };
type RoutedOpening = { requests: RelationRequest[]; cursorRows: RelationCursorRow[]; selections?: SelectedStatement[] };
/** Shared with the scalar and rating projections, including the fresh keyword close. */
export type CollectionCandidateCharge = (rows: number, payload: unknown) => boolean;
type BookKeywordSnapshot = NativeRelationSnapshot & {
  // Every home checks its own selection. The requested tag identity is shared within this snapshot.
  keywordBases: Map<string, string | null>;
  collection?: CollectionCandidateCharge;
  openingRows?: Map<number, RoutedOpening>;
  closingRows?: {
    cursors: Map<RelationRequest[], RelationCursorRow[]>;
    selections: Map<RelationCursor[], SelectedStatement[]>;
  };
};
type BookKeywordOpening = {
  phase: BookKeywordSnapshot;
  runtime: Prepared['runtime'];
  needsRepair: boolean;
};
const bookKeywordHeaderPrefetch = () => 2 * MAX_RELATION_FACET_PROBES;

function bookKeywordPhase(tx: CommandTransaction): BookKeywordSnapshot {
  return { tx, owners: new Map(), subjects: new Map(), bookKeywords: true, keywordBases: new Map() };
}

const BOOK_KEYWORD_PACKET_LIMIT = 4096;
const selectionLimit = (count: number) => Math.min(MAX_RELATION_FACET_VALUES, Math.max(1, Math.floor(1000 / count)));

function rowsByHome<T extends { route: number | null }>(rows: T[]) {
  const homes = new Map<number, T[]>();
  for (const row of rows) {
    if (row.route === null) continue;
    const partition = partitionOf(row.route);
    const page = homes.get(partition) ?? [];
    page.push(row);
    homes.set(partition, page);
  }
  return homes;
}

function relationCursor(row: RelationCursorRow): RelationCursor | undefined {
  const { route, subject_id, property, value, revision, book_topic_at_end, after_slot, after_candidate } = row;
  if (route === null || subject_id === null || property === null || value === null || revision === null) return;
  return {
    route,
    subject_id,
    property,
    value,
    revision,
    // Restored evidence can lie behind the retained cursor at the end of an exact Book topic range.
    after_slot: book_topic_at_end ? ZERO : after_slot,
    after_candidate: book_topic_at_end ? ZERO : after_candidate,
    previous_slot: after_slot,
    previous_candidate: after_candidate,
  };
}

async function readRoutedRelationCursors(tx: CommandTransaction, pages: readonly RoutedRequests[]) {
  return rowsByHome(
    await readCursors.run(tx, {
      partition_no: null,
      requests: pages.flatMap(({ requests }) => requests),
    }),
  );
}

async function readRoutedRelationSelections(tx: CommandTransaction, cuts: readonly RoutedSelections[]) {
  const selected = new Map<number, SelectedStatement[]>();
  // Keep the existing per-probe limit. Only homes with the same limit can share a statement.
  const byLimit = Map.groupBy(
    cuts.filter(({ cursors }) => cursors.length),
    ({ cursors }) => selectionLimit(cursors.length),
  );
  for (const [propertyLimit, pages] of byLimit) {
    const inputLimit = pages.reduce((count, cut) => count + cut.cursors.length * propertyLimit, 0);
    if (pages.length < 2 || inputLimit > 4096) continue;
    const rows = rowsByHome(
      (await readProbeBatch.run(tx, {
        partition_no: null,
        requests: pages.flatMap(({ cursors }) => cursors),
        property_limit: propertyLimit,
        input_limit: inputLimit,
      })) as SelectedStatement[],
    );
    for (const { partition } of pages) selected.set(partition, rows.get(partition) ?? []);
  }
  return selected;
}

async function readRelationOwner(client: CommandTransaction, partition: number, snapshot?: NativeRelationSnapshot) {
  const owner = snapshot?.owners.get(partition) ?? (await readPartition(client, partition));
  if (owner && owner.writeState !== 'moved') snapshot?.owners.set(partition, owner);
  return owner;
}

// A projected card must not bypass a full reader's current-selection overflow.
// Admit only small scalar prefixes, including properties outside the requested display.
const smallScalarPrefix = `AND NOT EXISTS (
    SELECT 1 FROM semantic.search_selected s
    WHERE s.route=h.route AND s.subject_id=h.id::uuid AND s.active AND s.relation IS FALSE
    ORDER BY s.property COLLATE "C", s.slot_id, s.candidate_id OFFSET 5 LIMIT 1
  )`;
function relationHeadersOnSnapshot(partitionParameter: number, card?: { book: boolean; digest: string }) {
  const eligible = card
    ? `
         AND o."writeState"='active' AND o."movedTo" IS NULL
         AND h.selection_ready AND h.current_revision IS NOT NULL
         AND h.visibility='visible' AND h.redirect IS NULL
         AND (h."currentRelease" IS NULL OR h."currentRelease"=${card.digest})
         ${card.book ? "AND h.type='schema:Book'" : ''}
         ${smallScalarPrefix}`
    : '';
  return `WITH owners AS MATERIALIZED (
  SELECT partition_no AS "partitionNo",node,write_state AS "writeState",moved_to AS "movedTo",epoch,
         position::text AS position
  FROM core.partition WHERE partition_no=ANY($${partitionParameter}::integer[])
), headers AS (
  ${readSubjects.sql.trim().replace(/;$/, '')}
)
SELECT coalesce((SELECT jsonb_agg(to_jsonb(o)) FROM owners o),'[]'::jsonb) AS owners,
       coalesce((SELECT jsonb_agg(to_jsonb(h)) FROM headers h JOIN owners o
         ON o."partitionNo"=(h.route >> 4) AND o."writeState"<>'moved'${eligible}),'[]'::jsonb) AS subjects`;
}

export type RelationHeaderRows = {
  owners: (Omit<Partition, 'position'> & { position: string })[];
  subjects: SourceSubject[];
};

function relationHeaderOperands(subjects: readonly { id: string; route: number }[]) {
  return readSubjects['~standard'].query.encode({
    partition_no: null,
    routes: subjects.map(({ route }) => route),
    subject_ids: subjects.map(({ id }) => id),
  });
}

/** Use the original ordered stream and its native codec. A stale warm pointer emits
 * only a refusal. The target read uses the pointer already proved in this transaction. */
export async function readTitleCardStream(
  client: PoolClient,
  keys: readonly { id: string; route: number }[],
  properties: readonly string[],
  limit: number,
  activation: ReleaseActivation,
  phase: 'warm' | 'cold' | 'targets',
  charge: CollectionCandidateCharge,
) {
  const homes = [...new Set(keys.map(({ route }) => partitionOf(route)))];
  // Reserve each owner, header, scalar-prefix check, term stream and property probe,
  // including misses. The first returned row of each content stream is prepaid.
  if (!charge(homes.length + keys.length * (3 + properties.length), [keys, homes, properties])) return null;
  const operands = relationHeaderOperands(keys);
  const values: unknown[] = [...operands, homes];
  const digest = appendSql(values, '$1::text', [activation.digest]);
  const headers = relationHeadersOnSnapshot(operands.length + 1, { book: phase !== 'targets', digest });
  const current =
    phase === 'warm'
      ? `EXISTS (SELECT 1 FROM (${routeZeroReleasePointer().trim().replace(/;$/, '')}) pointer
        WHERE pointer.digest=${digest} AND pointer.head=${appendSql(values, '$1::integer', [activation.head])})`
      : 'true';
  const bound = appendSql(values, '$1', [limit]);
  const text = correlateSql(readCandidateContent, {
    card_headers: `(CASE WHEN ${current} THEN (SELECT to_jsonb(h) FROM (${headers}) h) ELSE 'false'::jsonb END)`,
    routes: sqlParameter(readSubjects, 'routes'),
    subject_ids: sqlParameter(readSubjects, 'subject_ids'),
    properties: appendSql(values, '$1', [properties]),
    term_limit: bound,
    property_limit: bound,
    with_provenance: 'true',
    book_fingerprint: 'false',
  });
  const { rows } = await client.query<(string | null)[]>({
    name: 'semantic_title_card_' + phase + '_v1',
    text,
    values,
    rowMode: 'array',
    types: { getTypeParser: () => (value: string) => value },
  });
  const [opening, ...packet] = readCandidateContent['~standard'].query.decode(rows);
  if (opening?.stream !== -1 || packet.some(({ stream }) => stream !== 0 && stream !== 1))
    throw new Error('Missing or invalid title card opening');
  const records = opening.body as RelationHeaderRows | false;
  if (records === false || records.owners.length !== homes.length || records.subjects.length !== keys.length) {
    if (packet.length) throw new Error('Title content without complete headers');
    if (records === false) return false;
    charge(0, records);
    return null;
  }
  if (!charge(0, records)) return null;
  const touched = new Set(packet.map((row) => row.subject_id + '/' + (row.property ?? '')));
  if (!charge(packet.length - touched.size, packet)) return null;
  return { records, packet };
}

export async function readRelationHeadersOnSnapshot(
  tx: CommandTransaction,
  subjects: readonly { id: string; route: number }[],
  homes: readonly number[],
  purpose: 'book-keyword' | 'source' | 'book-opening',
) {
  const operands = relationHeaderOperands(subjects);
  const {
    rows: [observed],
  } = await tx.query<RelationHeaderRows>({
    name:
      purpose === 'book-keyword'
        ? 'semantic_search_book_keyword_closing_headers_v1'
        : purpose === 'book-opening'
          ? 'semantic_search_book_opening_headers_v1'
          : 'semantic_search_source_relation_headers_v1',
    text: `/* semantic:${purpose}:${purpose === 'book-opening' ? 'headers' : 'closing-headers'} */\n${relationHeadersOnSnapshot(operands.length + 1)}`,
    values: [...operands, homes],
  });
  return observed;
}

export async function readBookIndexCohortHeaders(client: PoolClient, ids: readonly string[]) {
  if (!ids.length || ids.length > BOOK_INDEX_COHORT_WIDTH) return;
  const keys = ids.map((id) => {
    const route = routeOf(id);
    if (route === null) throw new TypeError('An index cohort requires a routed Book id');
    return { id, route, home: partitionOf(route) };
  });
  if (new Set(keys.map(({ home }) => home)).size !== keys.length)
    throw new TypeError('An index cohort requires distinct homes');
  // The ordinary relation reader already observes the exact routed headers
  // and owner epochs together. Index admission additionally requires active homes.
  const observed = await readRelationHeadersOnSnapshot(
    client,
    keys,
    keys.map(({ home }) => home),
    'book-opening',
  );
  if (!observed) throw new Error('Missing Book index home observation');
  const homes = new Map(
    observed.owners
      .filter(({ writeState }) => writeState === 'active')
      .map((home) => [home.partitionNo, { ...home, position: BigInt(home.position) }]),
  );
  const admitted = keys.filter(({ home }) => homes.has(home));
  if (admitted.length === 0) return;
  const cuts = (observed.subjects as SubjectRow[])
    .filter(
      (row) =>
        homes.has(partitionOf(row.route)) &&
        row.type === 'schema:Book' &&
        row.visibility === 'visible' &&
        !row.redirect &&
        row.selection_ready &&
        row.current_revision !== null,
    )
    .map((work) => ({ work, epoch: homes.get(partitionOf(work.route))!.epoch, ready: true }));
  return { keys: admitted, homes, cuts };
}

function cacheRelationHeaders(
  phase: BookKeywordSnapshot,
  requested: readonly { id: string; route: number }[],
  observed: RelationHeaderRows,
) {
  for (const owner of observed.owners)
    phase.owners.set(owner.partitionNo, { ...owner, position: BigInt(owner.position) });
  for (const { id, route } of requested) {
    const owner = phase.owners.get(partitionOf(route));
    if (owner && owner.writeState !== 'moved' && !phase.subjects.has(id)) phase.subjects.set(id, null);
  }
  for (const header of observed.subjects) phase.subjects.set(header.id, header);
}

async function readBookKeywordHeaders(phase: BookKeywordSnapshot, ids: readonly string[], closing = false) {
  // Keep every cached row tied to the current transaction. Foreign identities
  // that were encountered during the opening can join the same bounded read.
  const subjects = [...new Set(ids)].flatMap((id) => {
    const route = routeOf(id);
    return route === null ? [] : [{ id, route }];
  });
  if (subjects.length > bookKeywordHeaderPrefetch()) return;
  const homes = new Set(subjects.map(({ route }) => partitionOf(route)));
  if (homes.size < 2) return;
  if (closing && phase.subjects.size === 0) {
    // This phase owns the caller's closing snapshot. Read the native headers
    // and their home gates together while retaining exact missing identities.
    const observed = await readRelationHeadersOnSnapshot(phase.tx, subjects, [...homes], 'book-keyword');
    if (!observed) return;
    cacheRelationHeaders(phase, subjects, observed);
    return;
  }
  const owners = await readPartitions(
    phase.tx,
    [...homes].filter((home) => !phase.owners.has(home)),
  );
  for (const owner of owners) phase.owners.set(owner.partitionNo, owner);
  const admitted = subjects.filter(({ id, route }) => {
    const owner = phase.owners.get(partitionOf(route));
    return owner && owner.writeState !== 'moved' && !phase.subjects.has(id);
  });
  if (!admitted.length) return;
  for (const { id } of admitted) phase.subjects.set(id, null);
  const rows = await readSubjects.run(phase.tx, {
    partition_no: null,
    routes: admitted.map(({ route }) => route),
    subject_ids: admitted.map(({ id }) => id),
  });
  for (const row of rows) phase.subjects.set(row.id, row);
}

const probeRowsForHome = () =>
  correlateSql(readProbeBatch, {
    partition_no: 'prefetch.partition_no',
    requests: 'prefetch.requests',
    property_limit: 'prefetch.property_limit',
    input_limit: '1000',
  });

function bookKeywordParameters(requests: RelationRequest[]) {
  const values: unknown[] = [...readCursors['~standard'].query.encode({ partition_no: null, requests })];
  return {
    values,
    append(statement: string, parameters: readonly unknown[]) {
      return appendSql(values, statement, parameters);
    },
  };
}

async function readBookKeywordOpeningPacket(
  phase: BookKeywordSnapshot,
  pages: readonly RoutedRequests[],
  keyword: string,
) {
  const requests = pages.flatMap((page) => page.requests);
  const route = routeOf(keyword);
  if (
    route === null ||
    pages.reduce((sum, { requests }) => sum + requests.length * selectionLimit(requests.length), 0) >
      BOOK_KEYWORD_PACKET_LIMIT
  )
    return;
  const tag = [{ id: keyword, route }];
  const { values, append } = bookKeywordParameters(requests);
  const tagOperands = relationHeaderOperands(tag);
  const tagHeaders = append(relationHeadersOnSnapshot(tagOperands.length + 1), [...tagOperands, [partitionOf(route)]]);
  const identity = prepareDirectIdentitySubjectScope(keyword);
  const tagIdentity = append(identity.text, identity.values);
  const selectionBound = phase.collection ? append('LIMIT $1::integer', [requests.length + 1]) : '';
  const {
    rows: [packet],
  } = await phase.tx.query<{
    cursors: RelationCursorRow[];
    selections: SelectedStatement[];
    tag: RelationHeaderRows;
    identity: Parameters<typeof identity.decode>[0] | null;
  }>({
    name: phase.collection
      ? 'semantic_search_collection_keyword_opening_v1'
      : 'semantic_search_book_keyword_opening_packet_v1',
    text: `/* semantic:book-keyword:opening-packet */
      WITH cursors AS MATERIALIZED (${readCursors.sql.trim().replace(/;$/, '')}), homes AS MATERIALIZED (
        SELECT route / 16 AS partition_no,
          least(${MAX_RELATION_FACET_VALUES}, greatest(1, 1000 / count(*)::integer)) AS property_limit,
          jsonb_agg(jsonb_build_object('route',route,'subject_id',subject_id,'property',property,'value',value,
            'after_slot',CASE WHEN book_topic_at_end THEN '${ZERO}' ELSE after_slot END,
            'after_candidate',CASE WHEN book_topic_at_end THEN '${ZERO}' ELSE after_candidate END)) AS requests
        FROM cursors GROUP BY route / 16 HAVING NOT bool_and(book_topic_absent)
      ), selected AS (
        SELECT witness.* FROM homes prefetch CROSS JOIN LATERAL (${probeRowsForHome()}) witness ${selectionBound}
      )
      SELECT (SELECT jsonb_agg(to_jsonb(c)) FROM cursors c) AS cursors,
        coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.property,s.slot_id,s.candidate_id) FROM selected s),'[]'::jsonb) AS selections,
        (SELECT to_jsonb(tag) FROM (${tagHeaders}) tag) AS tag,
        -- Preserve the identity scope field order used by its opening and closing fingerprints.
        CASE WHEN EXISTS (SELECT 1 FROM cursors WHERE book_topic_absent)
          THEN (SELECT row_to_json(scope) FROM (${tagIdentity}) scope) END AS identity`,
    values,
  });
  if (!packet || packet.cursors?.length !== requests.length || !packet.tag)
    throw new Error('Incomplete native Book keyword opening packet');
  if (phase.collection && !phase.collection(packet.cursors.length + packet.selections.length + 3, packet)) return;
  if (!phase.subjects.has(keyword)) cacheRelationHeaders(phase, tag, packet.tag);
  if (packet.identity) {
    const scope = identity.decode(packet.identity);
    if (scope.state === 'ready' && scope.terminal === keyword && scope.count === 1)
      phase.keywordBases.set(keyword, scope.basis);
  }
  return { cursors: rowsByHome(packet.cursors), selections: rowsByHome(packet.selections) };
}

/** Reuse only the exact stable cut. Moved, advanced or unready homes need the Source fallback. */
function stableBookKeywordAnchors(phase: BookKeywordSnapshot, anchors: BookKeywordAnchorClose) {
  const current = new Map<number, SubjectAnchorSnapshot & { subjects: SubjectAnchor[] }>();
  for (const id of anchors.originals) {
    const row = phase.subjects.get(id);
    const route = routeOf(id);
    if (!row || route === null || row.route !== route || row.type !== 'schema:Book' || !row.selection_ready) return;
    const partition = partitionOf(route);
    const home = phase.owners.get(partition);
    const expected = anchors.positions.get(partition);
    if (
      !expected ||
      home?.writeState !== 'active' ||
      home.epoch !== expected.epoch ||
      home.position !== expected.position
    )
      return;
    const snapshot = current.get(partition) ?? { partition, position: home.position, epoch: home.epoch, subjects: [] };
    snapshot.subjects.push({
      id,
      type: row.type,
      visibility: searchVisibility(row),
      redirect: row.redirect,
      securityRevision: Number(row.securityRevision),
    });
    current.set(partition, snapshot);
  }
  return current;
}

async function readBookKeywordOpeningRows(
  phase: BookKeywordSnapshot,
  headers: readonly SourceSubject[],
  property: string,
  value: string,
) {
  const requestsByHome = new Map<number, RelationRequest[]>();
  for (const { id, route, type, visibility, redirect, current_revision: revision, selection_ready } of headers) {
    const partition = partitionOf(route);
    const home = phase.owners.get(partition);
    if (
      home?.writeState !== 'active' ||
      home.movedTo !== null ||
      type !== 'schema:Book' ||
      visibility !== 'visible' ||
      redirect !== null ||
      revision === null ||
      !selection_ready
    )
      return;
    const requests = requestsByHome.get(partition) ?? [];
    requests.push({ route, subject_id: id, property, value, revision, prove_absence: true });
    requestsByHome.set(partition, requests);
  }
  const pages = [...requestsByHome].map(([partition, requests]) => ({ partition, requests }));
  const packet = await readBookKeywordOpeningPacket(phase, pages, value);
  if (packet) {
    phase.openingRows = new Map(
      pages.map(({ partition, requests }) => [
        partition,
        {
          requests,
          cursorRows: packet.cursors.get(partition) ?? [],
          selections: packet.selections.get(partition) ?? [],
        },
      ]),
    );
    return;
  }
  if (phase.collection) return;
  const cursorRowsByHome = await readRoutedRelationCursors(phase.tx, pages);
  const selectionPages: RoutedSelections[] = [];
  const opening = new Map<number, RoutedOpening>();
  for (const { partition, requests } of pages) {
    const cursorRows = cursorRowsByHome.get(partition);
    if (!cursorRows || cursorRows.length !== requests.length) continue;
    const cursors = cursorRows.flatMap((row) => relationCursor(row) ?? []);
    if (cursors.length !== requests.length) continue;
    // The cursor query already sought the exact active value. A home with only
    // absence rows cannot contribute to the selected seek on this snapshot.
    const absent = cursorRows.every((row) => row.book_topic_absent);
    opening.set(partition, { requests, cursorRows, ...(absent && { selections: [] }) });
    if (!absent) selectionPages.push({ partition, cursors });
  }
  for (const [partition, selections] of await readRoutedRelationSelections(phase.tx, selectionPages))
    opening.get(partition)!.selections = selections;
  phase.openingRows = opening;
}

const nativeBookKeywordReaders = new WeakMap<object, { pool: Pool; routeKey: Uint8Array }>();

export function ownsNativeBookKeywordReader(pool: Pool, routeKey: Uint8Array, reader: object): boolean {
  const owner = nativeBookKeywordReaders.get(reader);
  return (
    owner?.pool === pool &&
    owner.routeKey.length === routeKey.length &&
    routeKey.every((byte, index) => byte === owner.routeKey[index])
  );
}

const bookKeywordProbe = (subject: string, value: string): RelationFacetProbe => ({
  subject,
  property: 'schema:keywords',
  value,
  proveAbsence: true,
});

/** A raw key budget bounds rejects as well as published rows. No permission survives a call. */
export function relationSource(pool: Pool, routeKey?: Uint8Array) {
  const BOOK_KEYWORD_HEADER_PREFETCH = bookKeywordHeaderPrefetch();
  /** Independently anchored original and terminal public identities, bounded redirect traversal. */
  async function canonicalPublicSubjects(
    ids: readonly string[],
    expected: ReadonlyMap<string, SourceSubject>,
    observations?: RelationObservations,
    reserveNative?: (operations: number, keys: number) => void,
    snapshot?: NativeRelationSnapshot,
  ): Promise<Map<string, { id: string; type: string }>> {
    const roots = [...new Set(ids)];
    const states = new Map<string, { visible: boolean; redirect: string | null; type: string }>();
    if (snapshot && !snapshot.bookKeywords) {
      for (const [id, subject] of expected)
        states.set(id, { visible: subject.visibility === 'visible', redirect: subject.redirect, type: subject.type });
    }
    let pending = roots;
    for (let depth = 0; pending.length && depth < 8; depth++) {
      const groups = new Map<number, { route: number; id: string }[]>();
      for (const id of pending) {
        if (states.has(id)) continue;
        const route = routeOf(id);
        if (route === null) {
          states.set(id, { visible: false, redirect: null, type: '' });
          continue;
        }
        const home = partitionOf(route);
        const group = groups.get(home) ?? [];
        group.push({ route, id });
        groups.set(home, group);
      }
      pending = [];
      // Ordinary Source disclosure reanchors the original and its relation targets
      // after any source tuple reads. Read the bounded homes on one fresh snapshot.
      const batched =
        !snapshot && !observations && !reserveNative && groups.size > 1 && groups.size <= MAX_RELATION_FACET_PROBES
          ? [...groups.values()].flat()
          : undefined;
      const headers =
        batched && batched.length <= MAX_RELATION_FACET_PROBES
          ? await withSingleStatementObservation(pool, async (client) => {
              const observed = await readRelationHeadersOnSnapshot(client, batched, [...groups.keys()], 'source');
              return new Map(observed?.subjects.map((subject) => [subject.id, subject]));
            })
          : undefined;
      for (const [partition, group] of groups) {
        const unread = snapshot ? group.filter(({ id }) => !snapshot.subjects.has(id)) : group;
        let values: SourceSubject[] = [];
        if (!headers && unread.length) {
          reserveNative?.(4, unread.length);
          const parameters = {
            partition_no: partition,
            routes: unread.map(({ route }) => route),
            subject_ids: unread.map(({ id }) => id),
          };
          const readSubjectsAt = async (client: CommandTransaction): Promise<SourceSubject[]> => {
            const home = await readRelationOwner(client, partition, snapshot);
            if (snapshot && !snapshot.bookKeywords && home?.writeState !== 'active')
              throw new AccessUnavailableError('contention');
            if (!home || home.writeState === 'moved') return [];
            return snapshot && !snapshot.bookKeywords
              ? await nativeSourceQuery(client, readSubjects, parameters)
              : readSubjects.run(client, parameters);
          };
          values = snapshot ? await readSubjectsAt(snapshot.tx) : await inSearchSnapshot(pool, readSubjectsAt);
        }
        const found = headers ?? new Map(values.map((row) => [row.id, row]));
        for (const { id } of group) {
          const value = snapshot?.subjects.has(id) ? snapshot.subjects.get(id) : found.get(id);
          snapshot?.subjects.set(id, value ?? null);
          observations?.set(`identity:${id}`, value ?? null);
          const before = expected.get(id);
          const stable =
            !before ||
            (value?.current_revision === before.current_revision &&
              value?.securityRevision === before.securityRevision &&
              value?.currentRelease === before.currentRelease &&
              value?.type === before.type &&
              value?.selection_ready === before.selection_ready);
          states.set(id, {
            visible: value?.visibility === 'visible' && stable,
            redirect: value?.redirect ?? null,
            type: value?.type ?? '',
          });
          if (value?.visibility === 'visible' && value.redirect) pending.push(value.redirect);
        }
      }
      pending = [...new Set(pending)];
    }
    if (snapshot && !snapshot.bookKeywords && pending.some((id) => !states.has(id)))
      throw new AccessUnavailableError('contention');
    const allowed = new Map<string, { id: string; type: string }>();
    for (const root of roots) {
      const seen = new Set<string>();
      let id: string | null = root;
      let valid = true;
      let terminal: { id: string; type: string } | undefined;
      while (id) {
        const state = states.get(id);
        if (seen.has(id) || !state?.visible) {
          valid = false;
          break;
        }
        seen.add(id);
        if (state.redirect) id = state.redirect;
        else {
          terminal = { id, type: state.type };
          id = null;
        }
      }
      if (valid && terminal) allowed.set(root, terminal);
    }
    return allowed;
  }

  async function publicSubjects(
    ids: readonly string[],
    expected: ReadonlyMap<string, SourceSubject>,
    observations?: RelationObservations,
    reserveNative?: (operations: number, keys: number) => void,
    snapshot?: NativeRelationSnapshot,
  ): Promise<Set<string>> {
    return new Set((await canonicalPublicSubjects(ids, expected, observations, reserveNative, snapshot)).keys());
  }

  function prepareDisclosure(
    rows: readonly SelectedStatement[],
    releases: ReadonlyMap<string, Release | null>,
    expected: ReadonlyMap<string, SourceSubject>,
    runtime: Prepared['runtime'],
  ) {
    if (!routeKey || !runtime) return [];
    const facets = new Map<string, Set<string>>();
    const prepared: {
      row: SelectedStatement;
      statement: IndexedStatement;
      dependencies: string[];
      tuple: ReturnType<typeof sourceTuple> | null;
    }[] = [];
    for (const row of rows) {
      const release = releases.get(row.release);
      const subject = expected.get(row.subject_id);
      const current = runtime.release.properties[row.property];
      if (!subject) continue;
      let admitted = facets.get(subject.type);
      if (!admitted) {
        admitted = new Set(facetProperties(runtime.release, [subject.type]));
        facets.set(subject.type, admitted);
      }
      // The selected row's release explains its stored shape. It cannot grant
      // today's capability after a facet, property or qualifier is retired.
      if (
        !release ||
        !current ||
        row.eligible !== true ||
        !object(row.body) ||
        !admitted.has(row.property) ||
        !relationFacetProperty(runtime.release, row.property) ||
        !relationFacetProperty(release, row.property) ||
        release.properties[row.property]?.datatype !== current.datatype
      )
        continue;
      const statement = indexedStatement(row, release);
      if (!statement) continue;
      const dependencies: string[] = [row.subject_id];
      if (release.properties[row.property]?.datatype === 'wikibase-item') dependencies.push(statement.value);
      let complete = true;
      let spoilerLevel: string | undefined;
      if (Array.isArray(row.body.qualifiers)) {
        for (const qualifier of row.body.qualifiers) {
          // Unknown or withheld qualifiers cannot become an apparently unqualified statement.
          if (
            !object(qualifier) ||
            typeof qualifier.property !== 'string' ||
            !object(qualifier.value) ||
            qualifier.value.type !== 'value'
          ) {
            complete = false;
            break;
          }
          const datatype = release.properties[qualifier.property]?.datatype;
          if (
            !release.properties[row.property]?.qualifiers?.includes(qualifier.property) ||
            !current.qualifiers?.includes(qualifier.property) ||
            runtime.release.properties[qualifier.property]?.datatype !== datatype
          ) {
            complete = false;
            break;
          }
          if (datatype === 'quantity' && qualifier.property === 'rezics:spoilerLevel') {
            // Scalar spoiler evidence has no foreign identity, but must be declared
            // on this exact relation and preserve an exact dimensionless quantity.
            if (
              !release.properties[qualifier.property]?.units?.includes('1') ||
              !runtime.release.properties[qualifier.property]?.units?.includes('1')
            ) {
              complete = false;
              break;
            }
            const level = readNativeSpoilerLevel(qualifier.value.content);
            if (level === null || (spoilerLevel !== undefined && spoilerLevel !== level)) {
              complete = false;
              break;
            }
            spoilerLevel = level;
            continue;
          }
          if (datatype === 'quantity') {
            const content = qualifier.value.content;
            if (
              !object(content) ||
              typeof content.amount !== 'string' ||
              !Number.isFinite(Number(content.amount)) ||
              typeof content.unit !== 'string' ||
              !release.properties[qualifier.property]?.units?.includes(content.unit) ||
              !runtime.release.properties[qualifier.property]?.units?.includes(content.unit)
            ) {
              complete = false;
              break;
            }
            continue;
          }
          if (datatype !== 'wikibase-item' && datatype !== 'string') {
            // IndexedStatement cannot represent this qualifier. Omitting it would turn
            // an incomplete association into apparently complete negative evidence.
            complete = false;
            break;
          }
          if (typeof qualifier.value.content !== 'string') {
            complete = false;
            break;
          }
          if (datatype === 'wikibase-item') {
            dependencies.push(qualifier.value.content);
          }
        }
      }
      if (!complete) continue;
      let tuple: ReturnType<typeof sourceTuple> | null = null;
      if (row.source !== null) {
        // Editorial provenance is not an imported tuple. Malformed imported metadata fails closed.
        if (!object(row.source)) continue;
        if (Object.hasOwn(row.source, 'source')) {
          try {
            tuple = sourceTuple(routeKey, row.source as Source);
          } catch {
            continue;
          }
        }
      }
      prepared.push({ row, statement, dependencies, tuple });
    }
    return prepared;
  }

  async function disclosed(
    rows: readonly SelectedStatement[],
    releases: ReadonlyMap<string, Release | null>,
    expected: ReadonlyMap<string, SourceSubject>,
    runtime: Prepared['runtime'],
    observations?: RelationObservations,
    reserveNative?: (operations: number, keys: number) => void,
    snapshot?: NativeRelationSnapshot,
  ): Promise<{ subject: string; statement: IndexedStatement }[]> {
    const prepared = prepareDisclosure(rows, releases, expected, runtime);
    const tuples = new Map<number, ReturnType<typeof sourceTuple>[]>();
    for (const { tuple } of prepared)
      if (tuple) {
        const partition = partitionOf(tuple.route);
        const group = tuples.get(partition) ?? [];
        group.push(tuple);
        tuples.set(partition, group);
      }
    const unfenced = new Set<ReturnType<typeof sourceTuple>>();
    for (const [partition, group] of tuples) {
      for (let offset = 0; offset < group.length; offset += 100) {
        const page = group.slice(offset, offset + 100);
        reserveNative?.(4, page.length);
        const readFencesAt = async (client: CommandTransaction) => {
          const home = await readRelationOwner(client, partition, snapshot?.bookKeywords ? snapshot : undefined);
          if (snapshot && !snapshot.bookKeywords && home?.writeState !== 'active')
            throw new AccessUnavailableError('contention');
          return !home || home.writeState === 'moved' ? [] : readFences(client, page);
        };
        const fences = snapshot ? await readFencesAt(snapshot.tx) : await inSearchSnapshot(pool, readFencesAt);
        for (const [index, tuple] of page.entries()) {
          const fence = fences[index];
          observations?.set(`tuple:${JSON.stringify(tuple)}`, JSON.stringify(fence ?? null));
          if (fence?.takenDown === false) unfenced.add(tuple);
        }
      }
    }
    // Source revision/security is reanchored after tuple-owner I/O, together with
    // original and terminal target identities. A changed source stays unknown.
    const visible = await publicSubjects(
      prepared.flatMap((item) => item.dependencies),
      expected,
      observations,
      reserveNative,
      snapshot,
    );
    return prepared
      .filter((item) => item.dependencies.every((id) => visible.has(id)) && (!item.tuple || unfenced.has(item.tuple)))
      .map((item) => ({ subject: item.row.subject_id, statement: item.statement }));
  }

  async function runtimeIsCurrent(runtime: Prepared['runtime'], deadline?: number): Promise<boolean> {
    if (!runtime) return false;
    const current = await activeRelease(pool, undefined, deadline);
    return current?.digest === runtime.digest && current.head === runtime.head;
  }

  /** Full selected-statement prefix, not the value sample used by the indexing path. The
   * returned evidence is private to one attempt and always needs a final native re-read.
   */
  const readConceptStatements: ConceptStatementReader = async (partition, input, after, limit) => {
    const request = conceptStatementRequest(partition, input, after, limit);
    const cursor = after === null ? null : { ...after };
    if (!routeKey) return { status: 'unavailable' };
    const route = routeOf(request.subject)!;
    async function snapshot() {
      return inSearchSnapshot(pool, async (client) => {
        const home = await readPartition(client, partition);
        if (!home || home.writeState === 'moved') return null;
        const runtime = await activeRelease(client);
        if (!runtime) return null;
        const subjects = await readSubjects.run(client, {
          partition_no: partition,
          routes: [route],
          subject_ids: [request.subject],
        });
        const subject = subjects[0];
        if (
          !subject ||
          subject.visibility !== 'visible' ||
          subject.redirect ||
          !subject.selection_ready ||
          subject.current_revision === null
        )
          return null;
        try {
          const qualifiers = conceptStatementQualifiers(request);
          createFilterConstruction(runtime.release).admitFilter({
            and: [
              { type: { in: [subject.type] } },
              {
                statement: {
                  property: request.selection.property,
                  in: [request.selection.concept],
                  concept: {
                    scheme: request.selection.scheme,
                    ...(request.selection.includeChildren === undefined
                      ? {}
                      : { includeChildren: request.selection.includeChildren }),
                  },
                  ...(qualifiers.length ? { qualifiers } : {}),
                },
              },
            ],
          });
        } catch (error) {
          if (error instanceof FilterError) return null;
          throw error;
        }
        if (!relationFacetProperty(runtime.release, request.selection.property)) return null;
        // The observation binds resumption to the original native subject and release, not to
        // the page size or the returned rows. It supplies no absence or disclosure certificate.
        const observation = createHash('sha256')
          .update(JSON.stringify([runtime.digest, runtime.head, subject, await readSearchCanonicalGeneration(client)]))
          .digest('hex');
        if (cursor && cursor.observation !== observation) return { changed: true } as const;
        const rows = (await readConcepts.run(client, {
          partition_no: partition,
          requests: [
            {
              route,
              subject_id: request.subject,
              property: request.selection.property,
              after_slot: cursor?.slot ?? ZERO,
              after_candidate: cursor?.candidate ?? ZERO,
            },
          ],
          property_limit: limit,
          input_limit: limit,
        })) as SelectedStatement[];
        const releases = new Map<string, Release | null>();
        for (const digest of new Set(rows.map((row) => row.release)))
          releases.set(digest, await readRelease(client, digest));
        return { changed: false, runtime, subject, rows, releases, observation } as const;
      });
    }
    const first = await snapshot();
    if (!first) return { status: 'unavailable' };
    if (first.changed) return { status: 'changed' };
    const identities = new Map<string, string>();
    const expected = new Map([[request.subject, first.subject]]);
    const statements = await disclosed(first.rows, first.releases, expected, first.runtime, identities);
    if (!(await runtimeIsCurrent(first.runtime))) return { status: 'changed' };
    const last = first.rows.at(-1);
    const result: ConceptStatementRead = {
      status: 'current',
      page: {
        statements: statements.map((row) => row.statement),
        examined: first.rows.length,
        after: last ? { slot: last.slot_id, candidate: last.candidate_id, observation: first.observation } : cursor,
        terminal: first.rows.length < limit,
        ...nativeConceptStatementCoverage(
          first.subject.selection_ready,
          cursor,
          first.rows.length,
          limit,
          statements.length,
          first.observation,
        ),
      },
      async revalidate() {
        const final = await snapshot();
        if (!final) return 'changed';
        if (final.changed || final.observation !== first.observation || !isDeepStrictEqual(first.rows, final.rows))
          return 'changed';
        const currentIdentities = new Map<string, string>();
        const current = await disclosed(
          final.rows,
          final.releases,
          new Map([[request.subject, final.subject]]),
          final.runtime,
          currentIdentities,
        );
        if (
          !isDeepStrictEqual(identities, currentIdentities) ||
          !isDeepStrictEqual(statements, current) ||
          !(await runtimeIsCurrent(final.runtime))
        )
          return 'changed';
        return 'current';
      },
    };
    return result;
  };

  async function prepareMatch(
    partition: number,
    probes: readonly RelationFacetProbe[],
    deadline: number,
    bookKeywords = false,
    opening?: BookKeywordOpening,
  ) {
    if (!Number.isInteger(partition) || partition < 0 || partition >= 4096 || !Array.isArray(probes))
      throw new TypeError('Invalid relation probe page');
    for (const probe of probes) {
      const route = routeOf(probe?.subject);
      if (
        !probe ||
        Object.keys(probe).some(
          (key) => !['subject', 'property', 'value', 'qualifiers', 'spoilerThreshold', 'proveAbsence'].includes(key),
        ) ||
        (probe.spoilerThreshold !== undefined && ![0, 1, 2].includes(probe.spoilerThreshold)) ||
        (probe.proveAbsence !== undefined && probe.proveAbsence !== true) ||
        route === null ||
        partitionOf(route) !== partition ||
        typeof probe.property !== 'string' ||
        typeof probe.value !== 'string'
      )
        throw new TypeError('Invalid relation probe');
      if (probe.qualifiers !== undefined) {
        // Parse only the extension: historical unqualified source callers retain their grammar.
        try {
          parseFilter({ statement: { property: probe.property, in: [probe.value], qualifiers: probe.qualifiers } });
        } catch (error) {
          if (error instanceof FilterError) throw new TypeError('Invalid relation probe');
          throw error;
        }
      }
    }
    if (!probes.length) return null;
    const nativeKey = (p: RelationFacetProbe) => JSON.stringify([p.subject, p.property, p.value]);
    const keyOf = (p: RelationFacetProbe) =>
      JSON.stringify([nativeKey(p), p.qualifiers ?? [], p.spoilerThreshold, p.proveAbsence]);
    const wantsAbsence = (p: RelationFacetProbe) =>
      p.proveAbsence === true &&
      (p.property === 'schema:keywords' || p.property === 'schema:genre') &&
      p.qualifiers === undefined &&
      routeOf(p.value) !== null;
    async function selectedRows(client: CommandTransaction, cursors: RelationCursor[]): Promise<SelectedStatement[]> {
      if (!cursors.length) return [];
      return readProbeBatch.run(client, {
        partition_no: partition,
        requests: cursors,
        property_limit: selectionLimit(cursors.length),
        input_limit: 1000,
      }) as Promise<SelectedStatement[]>;
    }
    const unique = [...new Map(probes.map((p) => [keyOf(p), p])).values()];
    const subjectIds = unique.map(({ subject }) => subject);
    async function probeSubjects(client: CommandTransaction, phase?: BookKeywordSnapshot): Promise<SourceSubject[]> {
      if (phase && subjectIds.every((id) => phase.subjects.has(id)))
        return subjectIds.flatMap((id) => {
          const row = phase.subjects.get(id);
          return row ? [row] : [];
        });
      return readSubjects.run(client, {
        partition_no: partition,
        routes: subjectIds.map((id) => routeOf(id)!),
        subject_ids: subjectIds,
      });
    }
    const admitted = new Map<string, { probes: RelationFacetProbe[]; request: RelationRequest }>();
    const constructions = new Map<Release, ReturnType<typeof createFilterConstruction>>();
    const results = new Map<string, RelationFacetMatch>();
    async function singletonKeywordBasis(
      client: CommandTransaction,
      value: string,
      phase?: BookKeywordSnapshot,
    ): Promise<string | null> {
      const cached = phase?.keywordBases.get(value);
      if (cached !== undefined) return cached;
      const scope = await readIdentitySubjectScope(
        client,
        value,
        phase?.tx === client ? { coLocatedHomes: true } : undefined,
      );
      const basis = scope.state === 'ready' && scope.terminal === value && scope.count === 1 ? scope.basis : null;
      phase?.keywordBases.set(value, basis);
      return basis;
    }
    const readCut = async (client: CommandTransaction) => {
      const home = await readRelationOwner(client, partition, opening?.phase);
      if (!home || home.writeState === 'moved') return null;
      const runtime = opening ? opening.runtime : await activeRelease(client);
      if (!runtime) return null;
      const local = await probeSubjects(client, opening?.phase);
      const pending = local.find((subject) => !subject.selection_ready);
      if (pending && opening) {
        opening.needsRepair = true;
        return null;
      }
      const subjects = new Map(local.map((row) => [row.id, row]));
      for (const probe of unique) {
        const subject = subjects.get(probe.subject);
        if (!subject || subject.visibility !== 'visible' || subject.redirect) {
          results.set(keyOf(probe), false);
          continue;
        }
        const release = runtime.release;
        if (
          !subject ||
          !routeKey ||
          !subject.selection_ready ||
          !release ||
          subject.current_revision === null ||
          !facetProperties(release, [subject.type]).includes(probe.property) ||
          !relationFacetProperty(release, probe.property)
        ) {
          results.set(keyOf(probe), 'not_proven');
          continue;
        }
        if (probe.qualifiers !== undefined) {
          try {
            let construction = constructions.get(release);
            if (!construction) {
              construction = createFilterConstruction(release);
              constructions.set(release, construction);
            }
            construction.admitFilter({
              and: [
                { type: { in: [subject.type] } },
                { statement: { property: probe.property, in: [probe.value], qualifiers: probe.qualifiers } },
              ],
            });
          } catch (error) {
            if (!(error instanceof FilterError)) throw error;
            results.set(keyOf(probe), 'not_proven');
            continue;
          }
        }
        const key = nativeKey(probe);
        let candidate = admitted.get(key);
        if (!candidate) {
          candidate = {
            probes: [],
            request: {
              route: subject.route,
              subject_id: subject.id,
              property: probe.property,
              value: probe.value,
              revision: subject.current_revision,
            },
          };
          admitted.set(key, candidate);
        }
        candidate.probes.push(probe);
        if (
          home.writeState === 'active' &&
          home.movedTo === null &&
          subject.type === 'schema:Book' &&
          release.properties[probe.property]?.datatype === 'wikibase-item' &&
          wantsAbsence(probe)
        )
          candidate.request.prove_absence = true;
      }
      const requests = [...admitted.values()].map(({ request }) => request);
      const absences: RelationRequest[] = [];
      const keywordBases = new Map<string, string | null>();
      const prefetched = opening?.phase.openingRows?.get(partition);
      const openRows = prefetched && isDeepStrictEqual(prefetched.requests, requests) ? prefetched : undefined;
      const cursors = requests.length
        ? (openRows?.cursorRows ?? (await readCursors.run(client, { partition_no: partition, requests }))).flatMap(
            (row) => {
              const cursor = relationCursor(row);
              if (!cursor) return [];
              if (row.book_topic_absent) {
                const candidate = admitted.get(
                  nativeKey({ subject: cursor.subject_id, property: cursor.property, value: cursor.value }),
                );
                if (candidate?.request.prove_absence) absences.push(candidate.request);
              }
              return [cursor];
            },
          )
        : [];
      // The public facet value is a terminal ID. Another stored ID could still resolve to it.
      for (const request of absences) {
        if (!keywordBases.has(request.value))
          keywordBases.set(request.value, await singletonKeywordBasis(client, request.value, opening?.phase));
        if (!keywordBases.get(request.value)) continue;
        const candidate = admitted.get(
          nativeKey({ subject: request.subject_id, property: request.property, value: request.value }),
        )!;
        for (const probe of candidate.probes) if (wantsAbsence(probe)) results.set(keyOf(probe), false);
      }
      const rows = openRows?.selections ?? (await selectedRows(client, cursors));
      // The active pointer already proves the immutable base in this snapshot.
      const stored = rows.map(({ release }) => release).filter((digest) => digest !== runtime.digest);
      const releases = await readBaseReleases(client, stored);
      releases.set(runtime.digest, runtime.release);
      return {
        runtime,
        subjects,
        releases,
        cursors,
        rows,
        absences: absences.filter(({ value }) => keywordBases.get(value)),
        keywordBases,
        ownerEpoch: home.epoch,
        activeOwner: home.writeState === 'active' && home.movedTo === null,
        pending,
      };
    };
    const snapshot = opening ? await readCut(opening.phase.tx) : await inSearchSnapshot(pool, readCut);
    if (!snapshot) return null;
    const { runtime, subjects, releases, cursors, rows, absences, keywordBases, ownerEpoch, activeOwner, pending } =
      snapshot;
    if (pending)
      await withBoundedReadConnection(
        pool,
        deadline,
        (client) => rebuild.run(client, { route: pending.route, subject_id: pending.id }),
        {
          deadlineError: () => new AccessUnavailableError('deadline'),
          isUncertainSettledQueryError: () => true,
        },
      );
    const observations: RelationObservations = new Map();
    if (opening) for (const [id, subject] of subjects) opening.phase.subjects.set(id, subject);
    const statements = await disclosed(rows, releases, subjects, runtime, observations, undefined, opening?.phase);
    const admittedProbes = [...admitted.values()].flatMap(({ probes }) => probes);
    let bookKeywordMatches: boolean[] | undefined;
    if (
      bookKeywords &&
      activeOwner &&
      !pending &&
      admittedProbes.length === unique.length &&
      unique.every((probe) => wantsAbsence(probe) && subjects.get(probe.subject)?.type === 'schema:Book')
    ) {
      const witnesses = new Set(
        statements.map(({ subject, statement: { property, value } }) => nativeKey({ subject, property, value })),
      );
      // A certified absence still needs the ordinary path if it must reset
      // retained probe progress. The shared opening keeps all other absences
      // on the same snapshot as the positive witnesses.
      const absent = new Set(
        opening
          ? absences.map(({ subject_id: subject, property, value }) => nativeKey({ subject, property, value }))
          : [],
      );
      for (const { subject_id: subject, property, value, previous_slot, previous_candidate } of cursors)
        if (previous_slot !== ZERO || previous_candidate !== ZERO)
          absent.delete(nativeKey({ subject, property, value }));
      const matches = probes.map((probe) => {
        const key = nativeKey(probe);
        if (witnesses.has(key)) return true;
        if (absent.has(key)) return false;
      });
      if (matches.every((match) => match !== undefined)) bookKeywordMatches = matches;
    }
    async function revalidateEvidence(phase?: BookKeywordSnapshot): Promise<boolean> {
      const readCurrent = async (client: CommandTransaction) => {
        const home = await readRelationOwner(client, partition, phase);
        if (!home || home.writeState === 'moved') return null;
        if (
          (bookKeywordMatches || absences.length) &&
          (home.writeState !== 'active' || home.movedTo !== null || home.epoch !== ownerEpoch)
        )
          return null;
        if (absences.length) {
          const current =
            phase?.closingRows?.cursors.get(absences) ??
            (await readCursors.run(client, { partition_no: partition, requests: absences }));
          if (current.length !== absences.length || current.some(({ book_topic_absent }) => !book_topic_absent))
            return null;
          for (const [value, basis] of keywordBases)
            if (basis !== null && (await singletonKeywordBasis(client, value, phase)) !== basis) return null;
        }
        // Account erasure and retention can change row disclosure independently of the Subject header.
        if (
          bookKeywords &&
          statements.length &&
          !isDeepStrictEqual(rows, phase?.closingRows?.selections.get(cursors) ?? (await selectedRows(client, cursors)))
        )
          return null;
        return probeSubjects(client, phase);
      };
      const current = phase ? await readCurrent(phase.tx) : await inSearchSnapshot(pool, readCurrent);
      if (!current || !isDeepStrictEqual(subjects, new Map(current.map((row) => [row.id, row])))) return false;
      if (phase) for (const row of current) phase.subjects.set(row.id, row);
      const finalObservations: RelationObservations = new Map();
      const finalStatements = await disclosed(rows, releases, subjects, runtime, finalObservations, undefined, phase);
      return isDeepStrictEqual(observations, finalObservations) && isDeepStrictEqual(statements, finalStatements);
    }
    return {
      partition,
      input: probes,
      probes: admittedProbes,
      statements,
      ...(bookKeywordMatches && {
        bookKeywordMatches,
        bookKeywordCut: {
          partition,
          runtime,
          collection: opening?.phase.collection,
          identities: [...observations.keys()].flatMap((key) =>
            key.startsWith('identity:') ? [key.slice('identity:'.length)] : [],
          ),
          revalidateEvidence,
          ownerEpoch,
          absences,
          cursors: statements.length ? cursors : [],
        },
      }),
      async revalidate() {
        return (await revalidateEvidence()) && (await runtimeIsCurrent(runtime));
      },
      async finish(witnesses: readonly RelationFacetMatch[]): Promise<RelationFacetMatch[]> {
        for (const [index, probe] of admittedProbes.entries())
          if (witnesses[index] === true) results.set(keyOf(probe), true);
        const progress: {
          route: number;
          subject_id: string;
          property: string;
          value: string;
          revision: number;
          after_slot: string;
          after_candidate: string;
          previous_slot: string;
          previous_candidate: string;
        }[] = [];
        for (const cursor of cursors) {
          const probe = { subject: cursor.subject_id, property: cursor.property, value: cursor.value };
          if (admitted.get(nativeKey(probe))?.probes.every((entry) => results.get(keyOf(entry)) === true)) continue;
          const consumed = rows.filter(
            (row) =>
              row.subject_id === cursor.subject_id &&
              row.property === cursor.property &&
              object(row.body) &&
              object(row.body.value) &&
              row.body.value.content === cursor.value,
          );
          const last = consumed.at(-1);
          const afterSlot = last?.slot_id ?? ZERO;
          const afterCandidate = last?.candidate_id ?? ZERO;
          // Retain the original cursor for CAS when this read restarted at zero.
          if (afterSlot !== cursor.previous_slot || afterCandidate !== cursor.previous_candidate)
            progress.push({
              route: cursor.route,
              subject_id: cursor.subject_id,
              property: cursor.property,
              value: cursor.value,
              revision: cursor.revision,
              after_slot: afterSlot,
              after_candidate: afterCandidate,
              previous_slot: cursor.previous_slot,
              previous_candidate: cursor.previous_candidate,
            });
        }
        if (progress.length)
          await withBoundedReadConnection(pool, deadline, (client) => writeCursor.run(client, { progress }), {
            deadlineError: () => new AccessUnavailableError('deadline'),
            isUncertainSettledQueryError: () => true,
          });
        if (!(await runtimeIsCurrent(runtime))) return probes.map(() => 'not_proven');
        return probes.map((p) => results.get(keyOf(p)) ?? 'not_proven');
      },
    };
  }

  type RelationCut = NonNullable<Awaited<ReturnType<typeof prepareMatch>>>;
  type BookKeywordCut = NonNullable<RelationCut['bookKeywordCut']>;

  async function readBookKeywordClosingRows(phase: BookKeywordSnapshot, cuts: readonly BookKeywordCut[]) {
    const closingRows: NonNullable<BookKeywordSnapshot['closingRows']> = { cursors: new Map(), selections: new Map() };
    const absencePages = cuts.filter(({ absences }) => absences.length);
    if (absencePages.length > 1) {
      const rows = await readRoutedRelationCursors(
        phase.tx,
        absencePages.map(({ partition, absences }) => ({ partition, requests: absences })),
      );
      for (const { partition, absences } of absencePages) closingRows.cursors.set(absences, rows.get(partition) ?? []);
    }
    const selections = await readRoutedRelationSelections(phase.tx, cuts);
    for (const { partition, cursors } of cuts) {
      const selected = selections.get(partition);
      if (selected) closingRows.selections.set(cursors, selected);
    }
    phase.closingRows = closingRows;
  }

  async function readBookKeywordClosingPacket(
    phase: BookKeywordSnapshot,
    ids: ReadonlySet<string>,
    group: readonly BookKeywordCut[],
    keyword: string,
    identityClose?: BookKeywordIdentityClose,
    content?: BookCandidateContentClosing,
  ): Promise<{ currentOwners: boolean } | undefined> {
    const subjects = [...ids].flatMap((id) => {
      const route = routeOf(id);
      return route === null ? [] : [{ id, route }];
    });
    const homes = [...new Set(subjects.map(({ route }) => partitionOf(route)))];
    const requests = group.flatMap(({ absences }) => absences);
    const selections = group.flatMap(({ partition, cursors }) =>
      cursors.length
        ? [
            {
              partition_no: partition,
              requests: cursors,
              property_limit: selectionLimit(cursors.length),
            },
          ]
        : [],
    );
    if (
      subjects.length > BOOK_KEYWORD_HEADER_PREFETCH ||
      new Set(group.map(({ partition }) => partition)).size !== group.length ||
      requests.some(({ value }) => value !== keyword) ||
      selections.reduce((sum, { requests, property_limit }) => sum + requests.length * property_limit, 0) >
        BOOK_KEYWORD_PACKET_LIMIT
    )
      return;
    const { values, append } = bookKeywordParameters(requests);
    const headerOperands = relationHeaderOperands(subjects);
    const headers = append(relationHeadersOnSnapshot(headerOperands.length + 1), [...headerOperands, homes]);
    const expected = append('$1::jsonb', [
      JSON.stringify(group.map(({ partition, ownerEpoch }) => ({ partition_no: partition, epoch: ownerEpoch }))),
    ]);
    const selectionInputs = append('$1::jsonb', [JSON.stringify(selections)]);
    const candidateContent =
      content &&
      append(
        readCandidateContent.sql.trim().replace(/;$/, ''),
        readCandidateContent['~standard'].query.encode({
          routes: [...content.routes],
          subject_ids: [...content.originals],
          term_limit: content.termLimit,
          properties: [...content.properties],
          property_limit: content.propertyLimit,
          with_provenance: true,
          book_fingerprint: true,
          card_headers: null,
        }),
      );
    const collection = group[0]?.collection;
    const selectionBound = collection ? append('LIMIT $1::integer', [subjects.length + 1]) : '';
    const identity = prepareDirectIdentitySubjectScope(keyword);
    const tagIdentity = append(identity.text, identity.values);
    const confirmIdentity =
      identityClose?.keyword === keyword && 'reserve' in identityClose && identityClose.reserve()
        ? identityClose
        : undefined;
    // A verified singleton in this FINAL snapshot also covers negative keyword witnesses.
    const readIdentity = append('$1::boolean', [
      phase.keywordBases.has(keyword) ? null : confirmIdentity !== undefined,
    ]);
    const cursors = correlateSql(readCursors, {
      partition_no: '$1',
      requests: "CASE WHEN (SELECT current FROM gate) THEN $2::jsonb ELSE '[]'::jsonb END",
    });
    const {
      rows: [packet],
    } = await phase.tx.query<{
      headers: RelationHeaderRows;
      current_owners: boolean;
      cursors: RelationCursorRow[];
      selections: SelectedStatement[];
      identity: Parameters<typeof identity.decode>[0] | null;
      content_fingerprint: string | null;
    }>({
      name: collection
        ? 'semantic_search_collection_keyword_closing_v1'
        : candidateContent
          ? 'semantic_search_book_keyword_closing_packet_with_content_v1'
          : 'semantic_search_book_keyword_closing_packet_v3',
      text: `/* semantic:book-keyword:closing-packet */
        WITH headers AS MATERIALIZED (${headers}), owners AS MATERIALIZED (
          SELECT owner.* FROM headers CROSS JOIN LATERAL jsonb_to_recordset(headers.owners)
            AS owner("partitionNo" integer,"writeState" text,"movedTo" text,epoch integer)
        ), gate AS MATERIALIZED (
          SELECT NOT EXISTS (
            SELECT FROM jsonb_to_recordset(${expected}) AS expected(partition_no integer,epoch integer)
            WHERE NOT EXISTS (
              SELECT FROM owners WHERE owners."partitionNo"=expected.partition_no
                AND owners."writeState"='active' AND owners."movedTo" IS NULL AND owners.epoch=expected.epoch
            )
          ) AS current
        ), cursors AS MATERIALIZED (
          ${cursors}
        ), selected AS (
          SELECT witness.* FROM jsonb_to_recordset(
            CASE WHEN (SELECT current FROM gate) THEN ${selectionInputs} ELSE '[]'::jsonb END
          )
            AS prefetch(partition_no integer,requests jsonb,property_limit integer)
          CROSS JOIN LATERAL (${probeRowsForHome()}) witness ${selectionBound}
        )
        SELECT (SELECT to_jsonb(h) FROM headers h) AS headers,
          (SELECT current FROM gate) AS current_owners,
          coalesce((SELECT jsonb_agg(to_jsonb(c)) FROM cursors c),'[]'::jsonb) AS cursors,
          coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.property,s.slot_id,s.candidate_id) FROM selected s),'[]'::jsonb) AS selections,
          ${
            candidateContent
              ? `CASE WHEN (SELECT current FROM gate) THEN (SELECT book_fingerprint FROM (${candidateContent}) content LIMIT 1) END`
              : 'NULL::text'
          } AS content_fingerprint,
          CASE WHEN (SELECT current FROM gate) AND ${readIdentity} IS NOT NULL AND
              (${readIdentity} OR EXISTS (SELECT 1 FROM cursors WHERE book_topic_absent))
            THEN (SELECT row_to_json(scope) FROM (${tagIdentity}) scope) END AS identity`,
      values,
    });
    if (!packet?.headers || packet.cursors.length !== (packet.current_owners ? requests.length : 0))
      throw new Error('Incomplete native Book keyword closing packet');
    if (
      collection &&
      !collection(
        packet.cursors.length +
          packet.selections.length +
          packet.headers.owners.length +
          packet.headers.subjects.length +
          1,
        packet,
      )
    )
      return { currentOwners: false };
    cacheRelationHeaders(phase, subjects, packet.headers);
    if (!packet.current_owners) return { currentOwners: false };
    content?.confirm(phase.tx, packet.content_fingerprint);
    const selectedByHome = rowsByHome(packet.selections);
    const absencesByHome = rowsByHome(packet.cursors);
    phase.closingRows = {
      cursors: new Map(group.map(({ partition, absences }) => [absences, absencesByHome.get(partition) ?? []])),
      selections: new Map(group.map(({ partition, cursors }) => [cursors, selectedByHome.get(partition) ?? []])),
    };
    const scope = packet.identity ? identity.decode(packet.identity) : undefined;
    const basis = scope?.state === 'ready' && scope.terminal === keyword && scope.count === 1 ? scope.basis : undefined;
    if (basis !== undefined) phase.keywordBases.set(keyword, basis);
    confirmIdentity?.confirm(basis, packet.identity);
    return { currentOwners: true };
  }

  async function revalidateBookKeywordCuts(
    cuts: readonly RelationCut[],
    deadline: number,
    sharedOpening: boolean,
    closingRelease?: BookKeywordReleaseCheck,
    finalClient?: CommandTransaction,
    anchors?: BookKeywordAnchorClose,
    activation?: ReleaseActivation,
    identityClose?: BookKeywordIdentityClose,
  ) {
    // A composed caller with its own snapshot keeps the normal nested read contract.
    if (!finalClient && currentReadSnapshot(pool)) {
      for (const cut of cuts) if (!(await cut.revalidate())) return false;
      return true;
    }
    const group = cuts.flatMap((cut) => (cut.bookKeywordCut ? [cut.bookKeywordCut] : []));
    const runtime = group[0]?.runtime;
    if (
      !runtime ||
      group.length !== cuts.length ||
      group.some((cut) => cut.runtime.digest !== runtime.digest || cut.runtime.head !== runtime.head)
    ) {
      await anchors?.verify();
      return false;
    }
    const verify = async (tx: CommandTransaction) => {
      const phase = bookKeywordPhase(tx);
      if (identityClose && 'current' in identityClose) {
        const basis = identityClose.current(tx);
        if (basis !== undefined) phase.keywordBases.set(identityClose.keyword, basis);
      }
      if (sharedOpening) {
        const subjects = new Set(cuts.flatMap(({ input }) => input.map(({ subject }) => subject)));
        if (finalClient)
          for (const { identities } of group) {
            for (const id of identities) {
              if (subjects.size >= BOOK_KEYWORD_HEADER_PREFETCH) break;
              subjects.add(id);
            }
            if (subjects.size >= BOOK_KEYWORD_HEADER_PREFETCH) break;
          }
        const combined = anchors && new Set([...subjects, ...anchors.originals]);
        const share = combined && combined.size <= BOOK_KEYWORD_HEADER_PREFETCH;
        const requested = share ? combined : subjects;
        const keyword = cuts[0]?.input[0]?.value;
        const packet =
          finalClient !== undefined &&
          keyword !== undefined &&
          cuts.every(({ input }) => input.every(({ value }) => value === keyword)) &&
          (await readBookKeywordClosingPacket(
            phase,
            requested,
            group,
            keyword,
            identityClose,
            share ? anchors?.content : undefined,
          ));
        if (!packet) await readBookKeywordHeaders(phase, [...requested], finalClient !== undefined);
        if (anchors) await anchors.verify(share ? stableBookKeywordAnchors(phase, anchors) : undefined);
        if (packet && !packet.currentOwners) return false;
        if (
          !packet &&
          group.length > 1 &&
          new Set(group.map(({ partition }) => partition)).size === group.length &&
          group.every(({ partition, ownerEpoch }) => {
            const home = phase.owners.get(partition);
            return home?.writeState === 'active' && home.movedTo === null && home.epoch === ownerEpoch;
          })
        )
          await readBookKeywordClosingRows(phase, group);
      }
      for (const cut of group) if (!(await cut.revalidateEvidence(phase))) return false;
      return true;
    };
    if (finalClient) {
      if (!(await verify(finalClient))) return false;
      const active = activation ?? (await activeRelease(finalClient));
      return active?.digest === runtime.digest && active.head === runtime.head;
    }
    const current = await withReadTransaction(pool, verify, deadline);
    if (!current) return false;
    // Search will close both opening pins with a live read after all evidence groups have settled.
    if (
      closingRelease &&
      closingRelease.opening.digest === runtime.digest &&
      closingRelease.opening.head === runtime.head &&
      ownsActiveRelationReleaseObserver(pool, closingRelease.observe, deadline)
    )
      return true;
    return runtimeIsCurrent(runtime, deadline);
  }

  async function prepareBookKeywordOnIdentitySnapshot(
    client: PoolClient,
    headers: readonly SourceSubject[],
    value: string,
    runtime: NonNullable<Prepared['runtime']>,
    deadline: number,
    observedOwners: ReadonlyMap<number, RelationOwner>,
    collection?: CollectionCandidateCharge,
  ): Promise<RetainedBookKeywordPage | undefined> {
    if (!headers.length || headers.length > MAX_RELATION_FACET_PROBES) return;
    const partitions = new Map<number, RelationFacetProbe[]>();
    const opening = { phase: bookKeywordPhase(client), runtime, needsRepair: false };
    if (collection) opening.phase.collection = collection;
    for (const [partition, owner] of observedOwners) opening.phase.owners.set(partition, owner);
    for (const header of headers) {
      opening.phase.subjects.set(header.id, header);
      const partition = partitionOf(header.route);
      const probes = partitions.get(partition) ?? [];
      probes.push(bookKeywordProbe(header.id, value));
      partitions.set(partition, probes);
    }
    await readBookKeywordHeaders(
      opening.phase,
      headers.map(({ id }) => id),
    );
    const property = 'schema:keywords';
    if (
      routeKey &&
      routeOf(value) !== null &&
      runtime.release?.properties[property]?.datatype === 'wikibase-item' &&
      facetProperties(runtime.release, ['schema:Book']).includes(property) &&
      relationFacetProperty(runtime.release, property)
    )
      await readBookKeywordOpeningRows(opening.phase, headers, property, value);
    if (collection) {
      // Keep non-local provenance, foreign qualifiers and historical meanings on the full
      // reader. They can require additional independent disclosure beyond this window.
      const rows = opening.phase.openingRows;
      if (!rows || rows.size !== partitions.size) return;
      const selected = [...rows.values()].flatMap((page) => page.selections ?? []);
      if (
        selected.length > headers.length ||
        selected.some(
          (row) =>
            row.release !== runtime.digest ||
            (object(row.source) && Object.hasOwn(row.source, 'source')) ||
            (object(row.body) && Array.isArray(row.body.qualifiers) && row.body.qualifiers.length > 0),
        )
      )
        return;
    }
    const cuts: RelationCut[] = [];
    const matches = new Map<string, boolean>();
    for (const [partition, probes] of partitions) {
      const cut = await prepareMatch(partition, probes, deadline, true, opening);
      // Repair, progress writes, and incomplete witnesses use the usual reader
      // after the identity transaction has returned.
      if (!cut?.bookKeywordMatches || !cut.bookKeywordCut) return;
      cuts.push(cut);
      for (const [index, probe] of probes.entries()) matches.set(probe.subject, cut.bookKeywordMatches[index]!);
    }
    delete opening.phase.openingRows;
    const revalidate = (check?: BookKeywordReleaseCheck) =>
      withRequestDeadline(deadline, () => revalidateBookKeywordCuts(cuts, deadline, true, check));
    return {
      matches: headers.map(({ id }) => matches.get(id)!),
      revalidate: () => revalidate(),
      revalidateBeforeReleaseCheck: revalidate,
      revalidateOnSnapshot: (client, anchors, activation, identityClose) =>
        withRequestDeadline(deadline, () =>
          revalidateBookKeywordCuts(cuts, deadline, true, undefined, client, anchors, activation, identityClose),
        ),
    };
  }

  /** A home owns its probe allowance. Cut the routed request between homes only,
   * retaining every group until a single fresh closing transaction has verified them all. */
  async function prepareCollectionKeyword(
    client: PoolClient,
    headers: readonly SourceSubject[],
    value: string,
    runtime: NonNullable<Prepared['runtime']>,
    deadline: number,
    owners: ReadonlyMap<number, RelationOwner>,
    charge: CollectionCandidateCharge,
  ): Promise<RetainedBookKeywordPage | undefined> {
    if (!headers.length || headers.length > COLLECTION_CANDIDATE_BATCH) return;
    const groups: SourceSubject[][] = [];
    let reserved = 0;
    for (const home of Map.groupBy(headers, ({ route }) => partitionOf(route)).values()) {
      const cost = home.length * selectionLimit(home.length);
      if (!groups.length || reserved + cost > BOOK_KEYWORD_PACKET_LIMIT) {
        groups.push([]);
        reserved = 0;
      }
      groups.at(-1)!.push(...home);
      reserved += cost;
    }
    const matches = new Map<string, RelationFacetMatch>();
    const closes: NonNullable<RetainedBookKeywordPage['revalidateOnSnapshot']>[] = [];
    for (const group of groups) {
      const page = await prepareBookKeywordOnIdentitySnapshot(client, group, value, runtime, deadline, owners, charge);
      if (!page?.revalidateOnSnapshot) return;
      for (const [index, row] of group.entries()) matches.set(row.id, page.matches[index]!);
      closes.push(page.revalidateOnSnapshot);
    }
    return {
      matches: headers.map(({ id }) => matches.get(id)!),
      revalidate: () =>
        withReadTransaction(
          pool,
          async (tx) => {
            const active = await activeRelease(tx);
            if (!active || active.digest !== runtime.digest || active.head !== runtime.head) return false;
            for (const close of closes) if (!(await close(tx, undefined, active))) return false;
            return true;
          },
          deadline,
        ),
    };
  }

  async function prepareBookKeywords(
    subjects: readonly string[],
    requested: readonly string[],
    deadline: number,
    provisional: boolean,
  ) {
    const ids = [...subjects];
    const keywords = [...requested];
    if (
      ids.length > SUBJECT_CANDIDATE_BATCH ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => routeOf(id) === null) ||
      keywords.length < 1 ||
      keywords.length > 64 ||
      new Set(keywords).size !== keywords.length ||
      keywords.some((keyword) => routeOf(keyword) === null)
    )
      throw new TypeError('Invalid Book keyword page');
    const values = new Set(keywords);
    // A prefix is a shortlist only. Exact native relation disclosure still
    // authorizes each witness. Unresolved Books use the complete old probe set.
    const prefix =
      ids.length && keywords.length > BOOK_KEYWORD_PREFIX_LIMIT
        ? await withBoundedReadConnection(
            pool,
            deadline,
            (client) =>
              readBookKeywordPrefix.run(client, {
                books: ids.map((subject_id) => ({ route: routeOf(subject_id)!, subject_id })),
                prefix_limit: BOOK_KEYWORD_PREFIX_LIMIT,
              }),
            {
              deadlineError: () => new AccessUnavailableError('deadline'),
              isUncertainSettledQueryError: () => true,
            },
          )
        : [];
    const bookIds = new Set(ids);
    const shortlisted = new Map<string, Set<string>>();
    for (const { subject, value } of prefix) {
      if (!subject || !bookIds.has(subject) || value === null || !values.has(value)) continue;
      const group = shortlisted.get(subject) ?? new Set<string>();
      group.add(value);
      shortlisted.set(subject, group);
    }
    const primary = [...shortlisted].flatMap(([subject, group]) =>
      [...group].map((value) => bookKeywordProbe(subject, value)),
    );
    const openPage = (probes: RelationFacetProbe[], opening?: BookKeywordOpening) =>
      prepareCharacterPersonPage(
        probes,
        (partition, input) => prepareMatch(partition, input, deadline, true, opening),
        (cuts, closingRelease) => revalidateBookKeywordCuts(cuts, deadline, opening !== undefined, closingRelease),
        provisional && opening !== undefined,
      );
    async function prepare(probes: RelationFacetProbe[]) {
      // Keep one shared opening within the existing native probe width, including on the wide complement path.
      if (probes.length > MAX_RELATION_FACET_PROBES || currentReadSnapshot(pool)) return openPage(probes);
      const { page, needsRepair } = await withReadTransaction(
        pool,
        async (tx) => {
          const opening = { phase: bookKeywordPhase(tx), runtime: await activeRelease(tx), needsRepair: false };
          if (opening.runtime)
            await readBookKeywordHeaders(
              opening.phase,
              probes.map(({ subject }) => subject),
            );
          const page = await openPage(probes, opening);
          return { page, needsRepair: opening.needsRepair };
        },
        deadline,
      );
      // An unreadied selector needs the ordinary command path after this lease has returned.
      return needsRepair ? openPage(probes) : page;
    }
    const selected = primary.length ? await prepare(primary) : undefined;
    const results = new Map(ids.map((id) => [id, [] as RelationFacetMatch[]]));
    const selectedMatches = selected ? await selected.match() : [];
    for (const [index, { subject }] of primary.entries()) results.get(subject)!.push(selectedMatches[index]!);
    const secondary = ids.flatMap((id) =>
      results.get(id)!.includes(true)
        ? []
        : keywords.filter((value) => !shortlisted.get(id)?.has(value)).map((value) => bookKeywordProbe(id, value)),
    );
    const fallback = secondary.length ? await prepare(secondary) : undefined;
    const fallbackMatches = fallback ? await fallback.match() : [];
    for (const [index, { subject }] of secondary.entries()) results.get(subject)!.push(fallbackMatches[index]!);
    const revalidate = async (closingRelease?: BookKeywordReleaseCheck) =>
      (!selected || (await selected.revalidate(closingRelease))) &&
      (!fallback || (await fallback.revalidate(closingRelease)));
    return {
      matches: ids.map((id) => anyCurrentMatch(results.get(id)!)),
      revalidate: () => revalidate(),
      revalidateBeforeReleaseCheck: (check: BookKeywordReleaseCheck) => revalidate(check),
    };
  }

  const source = {
    prepareBookKeywords(
      ids: readonly string[],
      keywords: readonly string[],
      deadline: number,
      options?: Readonly<{ provisional: true }>,
    ): Promise<RetainedBookKeywordPage> {
      const provisional = options?.provisional === true;
      return withRequestDeadline(deadline, async () => {
        const page = await prepareBookKeywords(ids, keywords, deadline, provisional);
        return {
          matches: page.matches,
          revalidate: () => withRequestDeadline(deadline, () => page.revalidate()),
          revalidateBeforeReleaseCheck: (check: BookKeywordReleaseCheck) =>
            withRequestDeadline(deadline, () => page.revalidateBeforeReleaseCheck(check)),
        };
      });
    },
    readConceptStatements,
    /** Complete active prefixes, including rejects. The caller must prove every dependency
     * a current visible original in this transaction before using any prepared statement. */
    async readTitleRelations(
      tx: PoolClient,
      headers: ReadonlyMap<string, SourceSubject>,
      properties: readonly string[],
      active: NonNullable<Prepared['runtime']>,
      charge: CollectionCandidateCharge,
    ) {
      const requests = [...headers.values()].map(({ id, route }) => ({
        route,
        subject_id: id,
        properties: [...properties],
      }));
      if (requests.length * properties.length > 1000 || !charge(requests.length * properties.length, requests))
        return null;
      const limit = Math.min(1000, 32 + 5 * requests.length);
      const rows = (await readBatch.run(tx, {
        partition_no: null,
        requests,
        property_limit: MAX_RELATION_FACET_VALUES,
        input_limit: limit,
      })) as SelectedStatement[];
      if (!charge(rows.length, rows) || rows.length >= limit) return null;
      const counts = new Map<string, number>();
      for (const row of rows) {
        const key = row.subject_id + '/' + row.property;
        const count = (counts.get(key) ?? 0) + 1;
        // Admission precedes eligibility. A full raw prefix cannot prove the next visible value.
        if (
          count >= MAX_RELATION_FACET_VALUES ||
          headers.get(row.subject_id)?.route !== row.route ||
          !properties.includes(row.property) ||
          row.release !== active.digest ||
          !object(row.body) ||
          (row.body.qualifiers !== undefined && !Array.isArray(row.body.qualifiers)) ||
          !row.relation
        )
          return null;
        counts.set(key, count);
      }
      const ready = prepareDisclosure(rows, new Map([[active.digest, active.release]]), headers, active);
      if (ready.length !== rows.filter((row) => row.eligible === true).length || ready.some(({ tuple }) => tuple))
        return null;
      const targets = new Set(ready.flatMap(({ dependencies }) => dependencies.slice(1)));
      const selection = createHash('sha256');
      // Different Books can reuse the same slot and candidate IDs. Break cross-holder ties
      // without disturbing the selected order within each Book.
      for (const row of rows.sort((a, b) => (a.subject_id < b.subject_id ? -1 : a.subject_id > b.subject_id ? 1 : 0))) {
        selection.update(
          JSON.stringify([row.subject_id, row.property, row.slot_id, row.candidate_id, row.revision, row.eligible]),
        );
      }
      return {
        targets: [...targets],
        selection: selection.digest('hex'),
        statements: ready.map(({ row, statement }) => ({ subject: row.subject_id, statement })),
      };
    },
    async projectSelectedRelationsInSnapshot(
      tx: CommandTransaction,
      subject: SourceSubject,
      rows: readonly SelectedStatement[],
      releases: ReadonlyMap<string, Release>,
      runtime: NonNullable<Prepared['runtime']>,
    ) {
      const expected = new Map([[subject.id, subject]]);
      const subjects = new Map<string, SourceSubject | null>();
      const owners = new Map<number, Partition>();
      const statements = await disclosed(rows, releases, expected, runtime, undefined, undefined, {
        tx,
        subjects,
        owners,
      });
      return { statements: statements.map(({ statement }) => statement), subjects, owners };
    },
    async prepare(
      client: PoolClient,
      subjects: readonly SourceSubject[],
      releases: ReadonlyMap<string, Release>,
      partition: number | null,
      noActiveStatements: boolean,
      original?: { runtime: NonNullable<Prepared['runtime']>; selected: SelectedStatement[] },
      indexing = false,
    ): Promise<Prepared> {
      const deadline = deadlineFor(DEFAULT_REQUEST_DEADLINE_MS);
      const runtime = original?.runtime ?? (await activeRelease(client));
      const bookSamples = new Map<string, BookTopicSamples>();
      const prepared: Prepared = {
        complete: true,
        deadline,
        runtime,
        rows: [],
        releases: new Map(releases),
        subjects: [],
        bookSamples,
      };
      const requests: { route: number; subject_id: string; properties: string[] }[] = [];
      let remaining = 1000;
      for (const subject of subjects) {
        const release = runtime?.release;
        const properties = release
          ? facetProperties(release, [subject.type]).filter((p) => relationFacetProperty(release, p))
          : [];
        prepared.subjects.push({ subject, properties });
        if (!routeKey || !subject.selection_ready || subject.visibility !== 'visible' || subject.redirect) continue;
        // A cohort has one original per home. Only admitted properties can
        // witness completeness. A proved empty active set covers every facet.
        const admitted = noActiveStatements ? properties : properties.slice(0, partition === null ? 1000 : remaining);
        if (subject.type === 'schema:Book' && subject.current_revision !== null) {
          const sample: BookTopicSamples = {};
          for (const property of bookTopicProperties)
            if (admitted.includes(property) && release?.properties[property]?.datatype === 'wikibase-item')
              sample[property] = 0;
          if (Object.keys(sample).length) bookSamples.set(subject.id, sample);
        }
        if (noActiveStatements) continue;
        if (indexing && subjects.length > 1 && admitted.length < properties.length)
          return { ...prepared, saturated: true };
        if (!admitted.length) continue;
        if (partition !== null) remaining -= admitted.length;
        requests.push({ route: subject.route, subject_id: subject.id, properties: admitted });
      }
      if (requests.length) {
        const inputLimit = partition === null ? subjects.length * 1000 : 1000;
        // The compact original contains the entire active selection in
        // native property/slot/candidate order, below every facet limit.
        prepared.rows = original
          ? original.selected.filter((row) =>
              requests.some((key) => key.subject_id === row.subject_id && key.properties.includes(row.property)),
            )
          : ((await readBatch.run(
              partition === null
                ? preparedStatementClient(
                    client,
                    readBatch['~standard'].query.text,
                    'semantic_book_cohort_relations_v1',
                  )
                : subjects.length === 1
                  ? preparedStatementClient(
                      client,
                      readBatch['~standard'].query.text,
                      'semantic_search_one_relations_v2',
                    )
                  : client,
              {
                partition_no: partition,
                requests,
                property_limit: MAX_RELATION_FACET_VALUES,
                input_limit: inputLimit,
              },
            )) as SelectedStatement[]);
        // Limits apply to raw active keys before eligibility and disclosure. A full
        // window could have omitted rows from this property or another request.
        if (partition === null) {
          const counts = new Map<string, number>();
          for (const row of prepared.rows) {
            const count = (counts.get(row.subject_id) ?? 0) + 1;
            counts.set(row.subject_id, count);
            if (count >= 1000) bookSamples.delete(row.subject_id);
          }
        } else if (prepared.rows.length >= inputLimit) {
          if (indexing && subjects.length > 1) return { ...prepared, saturated: true };
          bookSamples.clear();
        }
        for (const row of prepared.rows) {
          if (!prepared.releases.has(row.release))
            prepared.releases.set(row.release, await readRelease(client, row.release));
          if (row.property !== 'schema:keywords' && row.property !== 'schema:genre') continue;
          const sample = bookSamples.get(row.subject_id);
          const count = sample?.[row.property];
          if (!sample || count === undefined) continue;
          if (count + 1 < MAX_RELATION_FACET_VALUES) sample[row.property] = count + 1;
          else delete sample[row.property];
        }
      }
      return prepared;
    },

    async finish(prepared: Prepared): Promise<Map<string, SearchSourceRelations>> {
      const results = new Map<string, SearchSourceRelations>(
        prepared.subjects.map(({ subject, properties }) => [
          subject.id,
          { statements: [] as IndexedStatement[], overflow: properties },
        ]),
      );
      const pending = prepared.subjects.find(({ subject }) => !subject.selection_ready);
      if (pending)
        await withBoundedReadConnection(
          pool,
          prepared.deadline,
          (client) => rebuild.run(client, { route: pending.subject.route, subject_id: pending.subject.id }),
          {
            deadlineError: () => new AccessUnavailableError('deadline'),
            isUncertainSettledQueryError: () => true,
          },
        );
      if (!prepared.complete || (!prepared.rows.length && !prepared.bookSamples.size)) return results;
      const expected = new Map(prepared.subjects.map(({ subject }) => [subject.id, subject]));
      const disclosedStatements = prepared.rows.length
        ? await disclosed(prepared.rows, prepared.releases, expected, prepared.runtime)
        : [];
      if (!(await runtimeIsCurrent(prepared.runtime))) return results;
      for (const { subject, statement } of disclosedStatements) results.get(subject)!.statements.push(statement);
      for (const [subject, sample] of prepared.bookSamples) {
        const result = results.get(subject);
        if (!result) continue;
        // A hidden, omitted or malformed target withholds only its own marker.
        for (const property of bookTopicProperties) {
          const rawCount = sample[property];
          if (rawCount === undefined) continue;
          const values = result.statements.filter((row) => row.property === property && routeOf(row.value) !== null);
          if (values.length !== rawCount) continue;
          if (property === 'schema:keywords') result.completeBookKeywords = true;
          else result.completeBookGenres = true;
        }
      }
      return results;
    },

    async readCompleteWorkLinks(
      partition: number,
      submittedIds: readonly string[],
      options?: Readonly<{ reserve?: (reservation: CompleteWorkLinkReservation) => void }>,
    ) {
      if (
        !Number.isInteger(partition) ||
        partition < 0 ||
        partition >= 4096 ||
        !Array.isArray(submittedIds) ||
        submittedIds.length > MAX_COMPLETE_WORK_LINK_RELEASES
      )
        throw new TypeError('Invalid complete work-link request');
      const ids = [...submittedIds];
      if (
        new Set(ids).size !== ids.length ||
        ids.some((id) => {
          const route = routeOf(id);
          return route === null || partitionOf(route) !== partition;
        })
      )
        throw new TypeError('Invalid complete work-link keys');
      const unavailable = () =>
        new Map(ids.map((id) => [id, { complete: false, values: [] as NativeWorkLinkValue[] }]));
      if (!ids.length || !routeKey) return unavailable();
      const reserve = (operations: number, keys: number) => {
        if (options?.reserve) options.reserve({ operations, keys });
      };

      const snapshot = async () => {
        // Reserve the transaction, partition authority, active release, subjects and transaction close.
        reserve(8, ids.length);
        return inSearchSnapshot(pool, async (client) => {
          const home = await readPartition(client, partition);
          const runtime = await activeRelease(client);
          if (!home || home.writeState === 'moved' || !runtime) return null;
          const subjects = await readSubjects.run(client, {
            partition_no: partition,
            routes: ids.map((id) => routeOf(id)!),
            subject_ids: ids,
          });
          const byId = new Map(subjects.map((subject) => [subject.id, subject]));
          const eligible = ids.filter((id) => {
            const subject = byId.get(id);
            return (
              subject?.visibility === 'visible' &&
              !subject.redirect &&
              subject.selection_ready &&
              subject.current_revision !== null &&
              facetProperties(runtime.release, [subject.type]).includes(WORK_LINK_PROPERTY) &&
              relationFacetProperty(runtime.release, WORK_LINK_PROPERTY) &&
              runtime.release.properties[WORK_LINK_PROPERTY]?.datatype === 'wikibase-item'
            );
          });
          if (eligible.length) reserve(1, MAX_COMPLETE_WORK_LINK_ROWS + 1);
          const selected = eligible.length
            ? ((await readConcepts.run(client, {
                partition_no: partition,
                requests: eligible.map((id) => ({
                  route: routeOf(id)!,
                  subject_id: id,
                  property: WORK_LINK_PROPERTY,
                  after_slot: ZERO,
                  after_candidate: ZERO,
                })),
                property_limit: MAX_COMPLETE_WORK_LINK_ROWS + 1,
                input_limit: MAX_COMPLETE_WORK_LINK_ROWS + 1,
              })) as SelectedStatement[])
            : [];
          const digests = [...new Set(selected.map((row) => row.release))];
          if (digests.length) reserve(1, digests.length);
          const releases = await readBaseReleases(client, digests);
          for (const digest of digests)
            if (!releases.has(digest)) {
              reserve(3, 1);
              releases.set(digest, await readRelease(client, digest));
            }
          return { runtime, subjects: byId, eligible: new Set(eligible), selected, releases };
        });
      };

      const first = await snapshot();
      if (!first || first.selected.length > MAX_COMPLETE_WORK_LINK_ROWS) return unavailable();
      const firstIdentities = new Map<string, string>();
      const expected = new Map([...first.subjects].filter(([id]) => first.eligible.has(id)));
      const firstDisclosed = await disclosed(
        first.selected,
        first.releases,
        expected,
        first.runtime,
        firstIdentities,
        reserve,
      );
      const firstTargets = [...new Set(firstDisclosed.map(({ statement }) => statement.value))];
      const firstCanonical = await canonicalPublicSubjects(firstTargets, expected, firstIdentities, reserve);
      const project = (
        current: NonNullable<typeof first>,
        statements: readonly { subject: string; statement: IndexedStatement }[],
        canonical: ReadonlyMap<string, { id: string; type: string }>,
      ): Map<string, NativeWorkLinkEvidence> => {
        const result = unavailable();
        for (const id of current.eligible) {
          const raw = current.selected.filter((row) => row.subject_id === id);
          const visible = statements.filter((row) => row.subject === id);
          const values: NativeWorkLinkValue[] = [];
          if (raw.length !== visible.length) values.push({ kind: 'unknown' });
          for (const { statement } of visible) {
            const target = canonical.get(statement.value);
            const targetType = target && current.runtime.release.types[target.type];
            if (
              !target ||
              (target.type !== 'schema:CreativeWork' && !targetType?.bases?.includes('schema:CreativeWork'))
            ) {
              values.push({ kind: 'unknown' });
              continue;
            }
            values.push({ kind: 'work', id: target.id });
          }
          result.set(id, { complete: true, values });
        }
        return result;
      };
      const projected = project(first, firstDisclosed, firstCanonical);
      const second = await snapshot();
      if (
        !second ||
        second.runtime.digest !== first.runtime.digest ||
        second.runtime.head !== first.runtime.head ||
        !isDeepStrictEqual(second.subjects, first.subjects) ||
        !isDeepStrictEqual(second.selected, first.selected) ||
        second.selected.length > MAX_COMPLETE_WORK_LINK_ROWS
      )
        return unavailable();
      const secondIdentities = new Map<string, string>();
      const secondExpected = new Map([...second.subjects].filter(([id]) => second.eligible.has(id)));
      const secondDisclosed = await disclosed(
        second.selected,
        second.releases,
        secondExpected,
        second.runtime,
        secondIdentities,
        reserve,
      );
      const secondTargets = [...new Set(secondDisclosed.map(({ statement }) => statement.value))];
      const secondCanonical = await canonicalPublicSubjects(secondTargets, secondExpected, secondIdentities, reserve);
      const reprojected = project(second, secondDisclosed, secondCanonical);
      reserve(4, 0);
      if (
        !isDeepStrictEqual(firstIdentities, secondIdentities) ||
        !isDeepStrictEqual(firstCanonical, secondCanonical) ||
        !isDeepStrictEqual(projected, reprojected) ||
        !(await runtimeIsCurrent(second.runtime))
      )
        return unavailable();
      return projected;
    },

    async match(partition: number, probes: readonly RelationFacetProbe[]): Promise<RelationFacetMatch[]> {
      if (
        !Number.isInteger(partition) ||
        partition < 0 ||
        partition >= 4096 ||
        !Array.isArray(probes) ||
        probes.length > MAX_RELATION_FACET_PROBES ||
        probes.some((probe) => partitionOf(routeOf(probe.subject) ?? -1) !== partition)
      )
        throw new TypeError('Invalid relation probe page');
      return (await source.preparePage(probes)).match();
    },
    async preparePage(input: readonly RelationFacetProbe[]): Promise<RetainedRelationFacetPage> {
      const deadline = deadlineFor(DEFAULT_REQUEST_DEADLINE_MS);
      const page = await withRequestDeadline(deadline, () =>
        prepareCharacterPersonPage(input, (partition, probes) => prepareMatch(partition, probes, deadline)),
      );
      // Preparation settles before witness dispatch; every retained call still spends its original budget.
      return {
        bounds: page.bounds,
        match: () => withRequestDeadline(deadline, () => page.match()),
        revalidate: () => withRequestDeadline(deadline, () => page.revalidate()),
      };
    },
  };
  function conceptBrowse(
    selection: ConceptDescendantSelection,
    identity: Pick<ConceptBrowseBinding, 'principal' | 'request'>,
    reserve?: ConceptBrowseNativeReserve,
  ): ConceptBrowseSource {
    const route = routeOf(selection.concept);
    const schemeRoute = routeOf(selection.scheme);
    if (
      route === null ||
      schemeRoute === null ||
      selection.includeChildren !== true ||
      typeof selection.property !== 'string' ||
      !selection.property ||
      typeof identity.principal !== 'string' ||
      !identity.principal ||
      typeof identity.request !== 'string' ||
      !identity.request
    )
      throw new TypeError('Invalid concept browse definition');
    const conceptRoute: number = route;
    const conceptSchemeRoute = schemeRoute;

    const allowance = (cost: ConceptBrowseNativeReservation) => reserve?.(cost);
    async function snapshot() {
      return inSearchSnapshot(pool, async (client) => {
        const home = await readPartition(client, partitionOf(conceptRoute));
        const schemeHome =
          partitionOf(conceptRoute) === partitionOf(conceptSchemeRoute)
            ? home
            : await readPartition(client, partitionOf(conceptSchemeRoute));
        if (!home || !schemeHome || home.writeState === 'moved' || schemeHome.writeState === 'moved') return null;
        const runtime = await activeRelease(client);
        if (!runtime) return null;
        const row = await readConceptObservation.run(client, {
          concept: selection.concept,
          scheme: selection.scheme,
          route: conceptRoute,
        });
        if (!row) return null;
        const graph = await client.query<{ last_value: string; is_called: boolean }>(
          `SELECT last_value::text,is_called FROM semantic.search_canonical_generation`,
        );
        const generation = graph.rows[0];
        if (!generation || !/^[0-9]+$/.test(generation.last_value)) return null;
        return {
          runtime,
          graph: `${generation.last_value}:${generation.is_called ? 1 : 0}`,
          conceptType: row.concept_type,
          conceptVisibility: row.concept_visibility,
          conceptSecurityRevision: row.concept_security_revision,
          conceptRelease: row.concept_release,
          conceptReady: row.concept_ready,
          schemeType: row.scheme_type,
          schemeVisibility: row.scheme_visibility,
          schemeReady: row.scheme_ready,
          member: row.member,
        };
      });
    }
    const bind = (value: NonNullable<Awaited<ReturnType<typeof snapshot>>>): ConceptBrowseBinding => ({
      release: `${value.runtime.digest}:${value.runtime.head ?? 0}`,
      graph: value.graph,
      scheme: selection.scheme,
      membership: createHash('sha256')
        .update(
          JSON.stringify([
            selection.concept,
            selection.scheme,
            value.conceptSecurityRevision,
            value.conceptRelease,
            value.graph,
            value.member,
          ]),
        )
        .digest('hex'),
      principal: identity.principal,
      request: identity.request,
    });
    const same = (left: ConceptBrowseBinding, right: ConceptBrowseBinding) =>
      left.release === right.release &&
      left.graph === right.graph &&
      left.scheme === right.scheme &&
      left.membership === right.membership &&
      left.principal === right.principal &&
      left.request === right.request;
    const expected = (value: NonNullable<Awaited<ReturnType<typeof snapshot>>>) =>
      value.conceptType === 'skos:Concept' &&
      value.conceptVisibility === 'visible' &&
      value.schemeType === 'skos:ConceptScheme' &&
      value.schemeVisibility === 'visible';

    return {
      async observe() {
        allowance({ keys: 1, rows: 12, points: 8, statements: 12, bytes: 96_000, emptySeeks: 1 });
        const first = await snapshot();
        if (!first) return { status: 'unavailable' as const };
        if (!first.conceptReady || !first.schemeReady) return { status: 'preparing' as const };
        if (!expected(first) || !first.member) return { status: 'rejected' as const };
        const rootMember = await source.match(partitionOf(conceptRoute), [
          { subject: selection.concept, property: 'skos:inScheme', value: selection.scheme },
        ]);
        if (rootMember[0] !== true)
          return { status: rootMember[0] === false ? ('rejected' as const) : ('unavailable' as const) };
        const final = await snapshot();
        if (!final) return { status: 'unavailable' as const };
        if (!final.conceptReady || !final.schemeReady) return { status: 'preparing' as const };
        if (!expected(final) || !final.member) return { status: 'rejected' as const };
        const binding = bind(final);
        return same(bind(first), binding) ? { status: 'current' as const, binding } : { status: 'preparing' as const };
      },
      async children(input) {
        const { parent, after, binding, limit } = input;
        const cursor = after === null ? null : /^(\d{5}):([0-9a-f-]{36}):([0-9a-f-]{36}):([0-9a-f-]{36})$/.exec(after);
        const cursorRoute = cursor ? Number(cursor[1]) : null;
        if (
          routeOf(parent) === null ||
          !Number.isSafeInteger(limit) ||
          limit < 1 ||
          limit > 64 ||
          (after !== null &&
            (!cursor ||
              !Number.isSafeInteger(cursorRoute) ||
              cursorRoute! > 65535 ||
              routeOf(cursor[2]!) !== cursorRoute ||
              !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(cursor[3]!) ||
              !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(cursor[4]!)))
        )
          return { status: 'rejected' as const };
        allowance({
          keys: limit,
          rows: limit * 4,
          points: limit * 2 + 2,
          statements: 8 + limit * 4,
          bytes: 16_384 + limit * 4_096,
          emptySeeks: 1,
        });
        const page = await inSearchSnapshot(pool, async (client) => {
          const current = await activeRelease(client);
          if (!current) return null;
          const graph = await client.query<{ last_value: string; is_called: boolean }>(
            `SELECT last_value::text,is_called FROM semantic.search_canonical_generation`,
          );
          const generation = graph.rows[0];
          if (!generation || !/^[0-9]+$/.test(generation.last_value)) return null;
          const root = await readConceptObservation.run(client, {
            concept: selection.concept,
            scheme: selection.scheme,
            route: conceptRoute,
          });
          if (!root) return null;
          const currentBinding = bind({
            runtime: current,
            graph: `${generation.last_value}:${generation.is_called ? 1 : 0}`,
            conceptType: root.concept_type,
            conceptVisibility: root.concept_visibility,
            conceptSecurityRevision: root.concept_security_revision,
            conceptRelease: root.concept_release,
            conceptReady: root.concept_ready,
            schemeType: root.scheme_type,
            schemeVisibility: root.scheme_visibility,
            schemeReady: root.scheme_ready,
            member: root.member,
          });
          const values = cursor
            ? {
                after_route: Number(cursor[1]),
                after_subject: cursor[2]!,
                after_slot: cursor[3]!,
                after_candidate: cursor[4]!,
              }
            : {
                after_route: -1,
                after_subject: '00000000-0000-0000-0000-000000000000',
                after_slot: '00000000-0000-0000-0000-000000000000',
                after_candidate: '00000000-0000-0000-0000-000000000000',
              };
          const rows = await readConceptChildren.run(client, {
            parent,
            scheme: selection.scheme,
            ...values,
            limit,
          });
          return { binding: currentBinding, rows };
        });
        if (!page) return { status: 'unavailable' as const };
        if (!same(page.binding, binding))
          return {
            status: 'current' as const,
            page: { binding: page.binding, children: [], examined: 0, after, hasMore: false },
          };
        const byPartition = new Map<number, typeof page.rows>();
        for (const row of page.rows) {
          if (row.eligibility === 'irrelevant') continue;
          if (row.eligibility === 'preparing') return { status: 'preparing' as const };
          if (row.eligibility !== 'candidate') return { status: 'unavailable' as const };
          const childRoute = routeOf(row.child);
          if (childRoute === null) return { status: 'rejected' as const };
          const partition = partitionOf(childRoute);
          const group = byPartition.get(partition) ?? [];
          group.push(row);
          byPartition.set(partition, group);
        }
        const children: string[] = [];
        for (const [partition, rows] of byPartition) {
          const results = await source.match(
            partition,
            rows.flatMap((row) => [
              { subject: row.child, property: 'skos:broader', value: parent },
              { subject: row.child, property: 'skos:inScheme', value: selection.scheme },
            ]),
          );
          if (results.length !== rows.length * 2 || results.includes('not_proven'))
            return { status: 'unavailable' as const };
          for (const [index, row] of rows.entries())
            if (results[index * 2] === true && results[index * 2 + 1] === true) children.push(row.child);
        }
        const last = page.rows.at(-1);
        const next = last
          ? `${String(last.route).padStart(5, '0')}:${last.child}:${last.slot}:${last.candidate}`
          : after;
        return {
          status: 'current' as const,
          page: {
            binding: page.binding,
            children,
            examined: page.rows.length,
            after: next,
            // A full bounded page continues; the next seek, including an empty terminal seek,
            // proves whether another edge exists.
            hasMore: page.rows.length === limit,
          },
        };
      },
    };
  }

  if (routeKey) nativeBookKeywordReaders.set(source.prepareBookKeywords, { pool, routeKey });
  return { ...source, conceptBrowse, prepareBookKeywordOnIdentitySnapshot, prepareCollectionKeyword };
}
