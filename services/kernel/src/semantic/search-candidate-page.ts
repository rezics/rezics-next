import { isDeepStrictEqual } from 'node:util';
import type { Release } from '@rezics/definitions';
import { relationFacetProperty, type FilterRelease } from '@rezics/filter';
import type { Pool, PoolClient } from 'pg';
import type { Static } from 'typebox';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { DEFAULT_REQUEST_DEADLINE_MS } from '../command/command.ts';
import { REVIEW_DISCOVERY_PROGRESS, type ReviewDiscoveryProgress } from '../content/review-discovery-events.ts';
import { taggedDataBytes } from '../database/statement-bytes.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { readUnaffectingProjectionSuffixes, type Envelope, type ProjectionSuffix } from '../events/log.ts';
import { readPartitions } from '../partition/partition.ts';
import type { Access, AccessClient, Actor } from '../request/access.ts';
import { deadlineFor } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { holdsCurrentStatements, type CurrentRelationRelease } from '../search/current-filter-plan.ts';
import type {
  CollectionCandidatePage,
  CollectionCandidateProjection,
  BookCandidateContentClosing,
  BookSourcePositions,
  IndexedSubject,
  ReleaseActivation,
  RetainedBookKeywordPage,
  SubjectSnapshot,
  SubjectSource,
} from '../search/index.ts';
import {
  BookAnchorSelectionPending,
  titleCardFields,
  COLLECTION_CANDIDATE_BATCH,
  SUBJECT_CANDIDATE_BATCH,
} from '../search/subject-candidates.ts';
import {
  CANONICAL_GENERATION_COMMITTED,
  CANONICAL_GENERATION_CONTINUATION,
  CANONICAL_GENERATION_DELIVERED,
} from './canonical-generation-events.ts';
import {
  LINKS_CHANGED,
  SUBJECT_PAGE_DEPENDENCIES_CHANGED,
  SUBJECT_PAGE_WORK_COMMITTED,
  type SEMANTIC_EVENTS,
} from './events.ts';
import {
  activeRelease,
  orderedStatementDigests,
  ownsActiveRelationReleaseObserver,
  readBaseReleases,
  readRelease,
  verifiedBaseRelease,
} from './definition-release-read.ts';
import {
  completedLocatorSources,
  SEMANTIC_LOCATOR_ADVANCED,
  SEMANTIC_LOCATOR_SCHEDULED,
} from './erasure-locator-receipt.ts';
import { fencedIds, withoutFencedEntries, type CandidateSource } from './fences.ts';
import { currentReadSnapshot, withReadStatement, withReadTransaction } from './read.ts';
import type { PublicFilterBookKeyword } from './public-filter-source-contract.ts';
import {
  ownsNativeBookKeywordReader,
  readRelationHeadersOnSnapshot,
  readTitleCardStream,
  type RelationHeaderRows,
  relationSource,
  type CollectionCandidateCharge,
} from './search-relations.ts';
import { indexedStatement, selectedRank } from './scope-leaf-selection.ts';
import { currentTerms, searchVisibility } from './search-source-terms.ts';
import { statementAgentIds, withoutErasedStatementAgents } from './search-statement-attribution.ts';
import anchors from './search-candidate-anchors.sql';
import stableBookAnchors from './search-book-stable-anchors.sql';
import oneHeader from './search-candidate-one-header.sql';
import candidateContent from './search-candidate-content.sql';
import terms from './search-candidate-terms.sql';
import statements from './search-candidate-statements.sql';

const textProperties = ['schema:name', 'schema:alternateName', 'schema:inLanguage'];
const bookFilterProperties = [...textProperties, 'schema:wordCount'];
const bookCharacterProperties = [...textProperties, 'rezics:characterCount'];
const termLimit = 257;
const statementLimit = 65;

type CandidateHeader = {
  route: number;
  id: string;
  type: string;
  visibility: string | null;
  redirect: string | null;
  securityRevision: string;
};
type BookIdentityHeader = CandidateHeader & {
  currentRelease: string | null;
  current_revision: number | null;
  selection_ready: boolean;
  allowed: boolean;
  sourcePosition: string;
  epoch: number;
};
type CandidateSnapshot = SubjectSnapshot & { bookUnchangedSince?: bigint; bookLocatorScheduledSince?: bigint };
type BookBirth = { id: string; route: number; home: number; epoch: number; position: string };
// An added work kind must be reviewed for effects on the Book predicate and anchors.
const bookPageProgress = new Set(['bootstrap', 'subject', 'fanout', 'dependency', 'owner', 'delivery']);

function unrelatedBookBirth(
  { partition, epoch, position, events }: Envelope,
  protectedIds: ReadonlySet<string>,
): BookBirth | undefined {
  const [created, ...effects] = events;
  if (created?.type !== 'com.rezics.subject.created.v1' || !created.subject) return;
  const id = created.subject;
  const route = routeOf(id);
  if (
    route === null ||
    partitionOf(route) !== partition ||
    protectedIds.has(id) ||
    (created.data as { id: string }).id !== id
  )
    return;

  const keywordTargets = new Set<string>();
  for (const event of effects) {
    if (event.subject !== id) return;
    if (event.type === LINKS_CHANGED) {
      const { subject, revision, security_revision, changes } = event.data as Static<
        (typeof SEMANTIC_EVENTS)[typeof LINKS_CHANGED]
      >;
      if (subject !== id || revision !== 1 || security_revision !== 0) return;
      for (const change of changes) {
        const { property, present, target, statement } = change;
        if (
          property !== 'schema:keywords' ||
          !present ||
          !target ||
          protectedIds.has(target) ||
          change.context_id !== undefined ||
          change.suppressed ||
          change.project_outbound !== true ||
          change.relation !== true
        )
          return;
        keywordTargets.add(JSON.stringify([statement, target]));
      }
    } else if (event.type === SUBJECT_PAGE_DEPENDENCIES_CHANGED) {
      const { deltas } = event.data as Static<(typeof SEMANTIC_EVENTS)[typeof SUBJECT_PAGE_DEPENDENCIES_CHANGED]>;
      if (
        deltas.some(
          ({ subject, present, component, owner }) =>
            subject.id !== id ||
            subject.route !== route ||
            !present ||
            component.kind !== 'relation' ||
            owner.kind !== 'subject' ||
            owner.route !== routeOf(owner.key) ||
            !keywordTargets.has(JSON.stringify([component.key, owner.key])),
        )
      )
        return;
    } else return;
  }
  return { id, route, home: partition, epoch, position: position.toString() };
}

async function bookAnchorSuffix(
  client: AccessClient,
  advances: readonly ProjectionSuffix[],
  ids: readonly string[],
  bookHeaders: boolean,
): Promise<boolean | 'scheduled'> {
  const protectedIds = new Set(ids);
  const openings = new Map(advances.map(({ partition, after }) => [partition, after]));
  const births: BookBirth[] = [];
  const scheduledLocators = new Set<string>();
  let onlySchedules = true;
  const completedLocators = new Map<string, { home: number; epoch: number; source_position: string }>();
  const complete = await readUnaffectingProjectionSuffixes(client, advances, (envelopes) =>
    envelopes.every((envelope) => {
      const { partition, epoch, events } = envelope;
      const [event] = events;
      if (event?.type !== SEMANTIC_LOCATOR_SCHEDULED) onlySchedules = false;
      if (bookHeaders && events.length === 1 && event?.type === REVIEW_DISCOVERY_PROGRESS) {
        // Content commits review changes separately from the progress of its work cursor.
        const { route, id, version } = event.data as ReviewDiscoveryProgress;
        return route === partition * 16 && id === event.subject && BigInt(version) <= 9223372036854775807n;
      }
      if (events.length === 1 && event && event.subject === undefined) {
        if (bookHeaders && event.type === SUBJECT_PAGE_WORK_COMMITTED) {
          // Page publication maintains its own checkpoints, presentation and
          // reverse edges. Subject edits emit their own events. Its canonical
          // generation and any locator delivery retain independent checks.
          const notice = event.data as Static<(typeof SEMANTIC_EVENTS)[typeof SUBJECT_PAGE_WORK_COMMITTED]>;
          return (
            Object.keys(notice).length === 2 && notice.partition === partition && bookPageProgress.has(notice.kind)
          );
        }
        if (event.type === CANONICAL_GENERATION_CONTINUATION)
          return (event.data as { after: number }).after === partition;
        if (event.type === CANONICAL_GENERATION_COMMITTED)
          return (event.data as { partition: number }).partition === partition;
        if (bookHeaders && event.type === CANONICAL_GENERATION_DELIVERED) {
          const delivery = event.data as { partition: number; generation: string };
          return (
            delivery.partition === partition &&
            /^[1-9][0-9]{0,18}$/.test(delivery.generation) &&
            BigInt(delivery.generation) <= 9223372036854775807n
          );
        }
        if (bookHeaders && (event.type === SEMANTIC_LOCATOR_SCHEDULED || event.type === SEMANTIC_LOCATOR_ADVANCED)) {
          const { position } = event.data as { position: string };
          if (!/^\d{1,19}$/.test(position)) return false;
          const source = BigInt(position);
          const canonical = source.toString();
          if (source <= 0n || source > openings.get(partition)!) return false;
          if (position !== canonical && position !== canonical.padStart(19, '0')) return false;
          // Each home is visited in event order. A schedule needs a later terminal
          // event for the same original source in this complete suffix.
          const key = `${partition}:${epoch}:${canonical}`;
          if (event.type === SEMANTIC_LOCATOR_SCHEDULED) {
            if (completedLocators.has(key)) return false;
            scheduledLocators.add(key);
          } else {
            scheduledLocators.delete(key);
            completedLocators.set(key, { home: partition, epoch, source_position: canonical });
          }
          return true;
        }
      }
      // These events can populate the result set. This proof only covers the
      // existing candidate anchors. Native rank and Source FINAL still close the page.
      const birth = bookHeaders ? unrelatedBookBirth(envelope, protectedIds) : undefined;
      if (!birth) return false;
      births.push(birth);
      return true;
    }),
  );
  if (!complete) return false;
  // A schedule can justify a fresh predicate read, never a terminal receipt.
  if (scheduledLocators.size) return onlySchedules ? 'scheduled' : false;
  if (completedLocators.size) {
    // A completed locator cursor observes an earlier command. Its receipt must
    // belong to the original source in this home and epoch.
    const { rows } = await client.query<{ proved: boolean }>({
      name: 'semantic_search_book_anchor_locators_v1',
      text: `SELECT NOT EXISTS (
        SELECT 1 FROM jsonb_to_recordset($1::jsonb) AS wanted(home integer, epoch integer, source_position bigint)
        WHERE NOT EXISTS (
          SELECT 1 FROM (${completedLocatorSources}) delivery
          WHERE (delivery.partition_no,delivery.epoch,delivery.source_position)=
            (wanted.home,wanted.epoch,wanted.source_position)
        )
      ) AS proved`,
      values: [JSON.stringify([...completedLocators.values()])],
    });
    if (!rows[0]?.proved) return false;
  }
  if (!births.length) return true;
  // Bind the envelope to the original authored creation. Imported Subjects
  // can share the same creation event but do not initialize authored grants.
  const verified = await client.query<{ id: string }>({
    name: 'semantic_search_book_anchor_births_v1',
    text: `SELECT s.subject_id::text AS id
      FROM jsonb_to_recordset($1::jsonb) AS wanted(route integer, id uuid, home integer, epoch integer, position bigint)
      JOIN semantic.subject s ON (s.route,s.subject_id)=(wanted.route,wanted.id)
      JOIN semantic.revision r ON (r.route,r.subject_id,r.revision)=(s.route,s.subject_id,1)
      JOIN editorial.write_basis b ON (b.partition_no,b.transaction_id)=(wanted.home,r.recorded_transaction_id)
      JOIN access.resource_initialization a ON (a.route,a.resource_id)=(s.route,s.subject_id)
      WHERE s.type='schema:Book' AND (wanted.route >> 4)=wanted.home
        AND r.kind='create' AND r.recorded_transaction_id=s.recorded_transaction_id
        AND b.epoch=wanted.epoch AND b.position=wanted.position AND b.principal_kind='account'
        AND a.resource_type='semantic.subject' AND a.creator_id=b.actor_account_id`,
    values: [JSON.stringify(births)],
  });
  return verified.rows.length === births.length;
}

const bookTermReleases = new WeakMap<
  ReadonlyMap<number, SubjectSnapshot>,
  {
    pool: Pool;
    deadline: number;
    release: CurrentRelationRelease;
    content: BookTermContentClose;
    membership?: { access: Access; allowed: ReadonlySet<string> };
    keyword?: {
      value: string;
      routeKey: Uint8Array;
      byId: ReadonlyMap<string, RetainedBookKeywordPage['matches'][number]>;
      page: RetainedBookKeywordPage;
    };
  }
>();

/** Admit only provisional presentation. The page must independently close live membership and Access. */
export function openingBookTermMembership(
  terms: ReadonlyMap<number, SubjectSnapshot>,
  { pool, deadline, access, actor }: { pool: Pool; deadline: number; access: Access; actor: Actor },
  originals: readonly string[],
): boolean {
  const native = bookTermReleases.get(terms);
  const membership = native?.membership;
  return (
    native?.pool === pool &&
    native.deadline === deadline &&
    membership?.access === access &&
    actor.kind === 'anonymous' &&
    originals.length > 0 &&
    originals.every((id) => membership.allowed.has(id))
  );
}

type BookTermContentClose = Readonly<{
  /** Recheck the complete original content on the supplied closing snapshot. */
  onSnapshot(client: AccessClient, activation?: ReleaseActivation): Promise<boolean>;
  closingPacket?(): Readonly<{
    content: BookCandidateContentClosing;
    onSnapshot(client: AccessClient, activation?: ReleaseActivation): Promise<boolean>;
  }>;
  now(): Promise<boolean>;
}>;

/** The opening Definitions head and its content check belong to the same candidate snapshot. */
export function openingBookTermObservation(
  terms: ReadonlyMap<number, SubjectSnapshot>,
  observe: () => Promise<CurrentRelationRelease | null>,
  deadline: number,
): Readonly<{ release: CurrentRelationRelease; content: BookTermContentClose }> | undefined {
  const native = bookTermReleases.get(terms);
  if (native?.deadline === deadline && ownsActiveRelationReleaseObserver(native.pool, observe, deadline))
    return { release: native.release, content: native.content };
}

export function openingBookTermKeywordPage(
  terms: ReadonlyMap<number, SubjectSnapshot>,
  observe: () => Promise<CurrentRelationRelease | null>,
  reader: NonNullable<SubjectSource['prepareBookKeywords']>,
  ids: readonly string[],
  values: readonly string[],
  deadline: number,
): RetainedBookKeywordPage | undefined {
  const native = bookTermReleases.get(terms);
  const keyword = native?.keyword;
  if (
    !native ||
    !keyword ||
    native.deadline !== deadline ||
    !ownsActiveRelationReleaseObserver(native.pool, observe, deadline) ||
    !ownsNativeBookKeywordReader(native.pool, keyword.routeKey, reader) ||
    values.length !== 1 ||
    values[0] !== keyword.value ||
    ids.length !== keyword.byId.size ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !keyword.byId.has(id))
  )
    return;
  return { ...keyword.page, matches: ids.map((id) => keyword.byId.get(id)!) };
}

function candidateSubject(row: CandidateHeader): IndexedSubject {
  return {
    id: row.id,
    type: row.type,
    visibility: searchVisibility(row),
    redirect: row.redirect,
    securityRevision: Number(row.securityRevision),
    labels: [],
    aliases: [],
    descriptions: [],
    statements: [],
  };
}

// At most 32 + 5N useful rows per stream plus one sentinel per key.
const collectionStreamLimit = (count: number) => 1 + Math.floor(32 / count) + 5;

async function readCandidateContent(
  client: AccessClient,
  headers: readonly Pick<CandidateHeader, 'route' | 'id'>[],
  subjects: ReadonlyMap<string, IndexedSubject>,
  properties: readonly string[],
  routeKey: Uint8Array | undefined,
  {
    one,
    active,
    retainBookFingerprint,
    collection,
    orderedProperties,
    card,
  }: {
    card?: Awaited<ReturnType<typeof candidateContent.run>>;
    orderedProperties?: ReadonlySet<string>;
    collection?: CollectionCandidateCharge;
    one?: { route: number; id: string } | undefined;
    active?: { digest: string; release: Release } | undefined;
    retainBookFingerprint?: (fingerprint: string) => void;
  } = {},
): Promise<boolean> {
  const keys = { routes: headers.map(({ route }) => route), subject_ids: headers.map(({ id }) => id) };
  // Keep the remaining room for routed headers, scores and live witnesses.
  const limit = collection ? collectionStreamLimit(headers.length) : Infinity;
  const maxTerms = Math.min(termLimit, limit);
  const maxStatements = Math.min(statementLimit, limit);
  const withProvenance = routeKey !== undefined && (!!collection || headers.length * (statementLimit - 1) <= 256);
  const packet =
    card ??
    (one || collection || properties === bookFilterProperties || properties === bookCharacterProperties
      ? await nativeSourceQuery(
          client,
          candidateContent,
          {
            ...keys,
            term_limit: maxTerms,
            properties: [...properties],
            property_limit: maxStatements,
            with_provenance: withProvenance,
            book_fingerprint: withProvenance && retainBookFingerprint !== undefined,
            card_headers: null,
          },
          { name: 'semantic_search_candidate_content_v1' },
        )
      : undefined);
  if (collection && !card && packet && !collection(packet.length, packet)) return false;
  const termRows = packet
    ? packet.flatMap(({ stream, subject_id: id, kind, language, operation, body }) => {
        if (stream !== 0) return [];
        if (kind === null || operation === null) throw new Error('Incomplete Subject candidate term');
        return [{ id, kind, language, operation, body }];
      })
    : await nativeSourceQuery(client, terms, { ...keys, term_limit: termLimit });
  const facts = Map.groupBy(termRows, (row) => row.id);
  if ([...facts.values()].some((rows) => rows.length >= maxTerms)) return false;
  for (const [id, rows] of facts) {
    const subject = id === null ? undefined : subjects.get(id);
    if (!subject) throw new Error('Unexpected Subject candidate terms');
    Object.assign(subject, currentTerms(rows));
  }

  const selected = (
    packet
      ? packet.filter(({ stream }) => stream === 1)
      : await nativeSourceQuery(client, statements, {
          ...keys,
          properties: [...properties],
          property_limit: statementLimit,
        })
  ).map((row) => {
    const { route, subject_id, slot_id, candidate_id, property, ordinal, release, candidate_count } = row;
    if (
      route === null ||
      subject_id === null ||
      slot_id === null ||
      candidate_id === null ||
      property === null ||
      ordinal === null ||
      release === null ||
      candidate_count === null
    )
      throw new Error('Incomplete Subject candidate statement');
    return { ...row, route, subject_id, slot_id, candidate_id, property, ordinal, release, candidate_count };
  });
  if (selected.some((row) => Number(row.candidate_count) >= maxStatements)) return false;
  if (card) {
    // Full Source preserves ordinal then slot within one descriptive property.
    // Never break a remaining tie by choosing a different original language or date.
    const seen = new Set<string>();
    for (const row of selected) {
      const key = JSON.stringify([row.subject_id, row.property, row.ordinal, row.slot_id]);
      if (row.release !== active?.digest || seen.has(key)) return false;
      seen.add(key);
    }
  }
  if (
    collection &&
    selected.some(
      (row) =>
        routeOf(row.subject_id) !== row.route || !subjects.has(row.subject_id) || !properties.includes(row.property),
    )
  )
    throw new Error('Unexpected Collection statement');
  const visible: typeof selected = [];
  for (let offset = 0; offset < selected.length; offset += 256) {
    const batch = selected.slice(offset, offset + 256);
    if (!routeKey) visible.push(...batch);
    else if (packet && withProvenance) {
      const key = (row: (typeof batch)[number]) => row.subject_id + '/' + row.candidate_id;
      const gone = await fencedIds(
        client,
        routeKey,
        batch.map((entry) => {
          if (!('candidate_source' in entry)) throw new Error('Incomplete Subject candidate provenance');
          return { id: key(entry), source: entry.candidate_source as CandidateSource | null };
        }),
        collection ? 'in-fence-read' : false,
      );
      visible.push(...batch.filter((entry) => !gone.has(key(entry))));
    } else visible.push(...(await withoutFencedEntries(client, routeKey, batch)));
  }
  // The active pointer already proves this immutable base on the same snapshot.
  const digests = [...new Set(visible.map(({ release }) => release))].filter((digest) => digest !== active?.digest);
  const releases = await readBaseReleases(client, digests, !!collection, collection ? 1 : undefined);
  if (collection && digests.some((digest) => !releases.get(digest))) return false;
  if (active) releases.set(active.digest, active.release);
  const required = orderedStatementDigests(visible, orderedProperties);
  for (const digest of digests)
    if (!releases.has(digest))
      releases.set(digest, await readRelease(client, digest, required?.has(digest) ? { composed: 'global' } : {}));
  const normalized = visible.flatMap((row) => {
    const release = releases.get(row.release);
    if (!release) throw new Error(`Statement definition release ${row.release} is missing`);
    const rank = selectedRank(row.rank) ?? selectedRank((row.body as { rank?: unknown } | null)?.rank);
    const statement = rank && indexedStatement({ ...row, rank }, release);
    return statement ? [{ row, release, statement }] : [];
  });
  if (collection && new Set(normalized.flatMap(statementAgentIds)).size > SUBJECT_CANDIDATE_BATCH) return false;
  for (const { row, statement } of await withoutErasedStatementAgents(client, normalized))
    subjects.get(row.subject_id)!.statements.push(statement);
  const fingerprint = packet?.[0]?.book_fingerprint;
  // This witness carries the entire native term and selection packet. For
  // foreign provenance, historic meanings, or agent disclosures the raw
  // selection alone cannot reprove the presented values.
  if (
    fingerprint &&
    selected.every(
      (row) => row.release === active?.digest && 'candidate_source' in row && row.candidate_source === null,
    ) &&
    normalized.every((entry) => statementAgentIds(entry).length === 0)
  )
    retainBookFingerprint?.(fingerprint);
  return true;
}

/** Read the first Book predicate on the already admitted identity and Access snapshot. */
export async function readBookFilterTermsOnIdentitySnapshot(
  client: PoolClient,
  headers: readonly BookIdentityHeader[],
  cut: { meaning: string; active: { digest: string; head: number } | null },
  routeKey: Uint8Array,
  owner: { pool: Pool; deadline: number; access?: Access; keyword?: PublicFilterBookKeyword },
): Promise<ReadonlyMap<number, SubjectSnapshot> | null> {
  const active = cut.active;
  if (active?.digest !== cut.meaning) return null;
  // The identity query observed this pointer on this exact client snapshot.
  const definitions =
    verifiedBaseRelease(active.digest) ?? (await readRelease(client, active.digest, { composed: false }));
  if (!definitions) throw new Error('Active definition release is missing');
  if (
    !relationFacetProperty(definitions, 'schema:keywords') ||
    bookFilterProperties.some((property) => relationFacetProperty(definitions, property))
  )
    return null;
  const subjects = new Map<string, IndexedSubject>();
  const snapshots = new Map<number, SubjectSnapshot>();
  const observedOwners = new Map<number, { writeState: 'active'; movedTo: null; epoch: number; position: bigint }>();
  for (const row of headers) {
    const partition = partitionOf(row.route);
    const position = BigInt(row.sourcePosition);
    const prior = snapshots.get(partition);
    if (prior && (prior.position !== position || prior.epoch !== row.epoch)) return null;
    // Only active homes are admitted by the identity-point read on this client.
    // The partition constraint excludes a move target on an active home.
    if (!prior) observedOwners.set(partition, { writeState: 'active', movedTo: null, epoch: row.epoch, position });
    const snapshot = prior ?? { partition, position, epoch: row.epoch, subjects: [] };
    const subject = candidateSubject(row);
    snapshot.subjects.push(subject);
    snapshots.set(partition, snapshot);
    subjects.set(subject.id, subject);
  }
  const release = { ...active, release: definitions };
  let fingerprint: string | undefined;
  if (
    !(await readCandidateContent(client, headers, subjects, bookFilterProperties, routeKey, {
      active: release,
      ...(owner.keyword && { retainBookFingerprint: (value: string) => (fingerprint = value) }),
    }))
  )
    return null;
  const requestedKeyword = owner.keyword;
  let keyword;
  if (requestedKeyword && routeOf(requestedKeyword.value) !== null) {
    const { value, wordCount } = requestedKeyword;
    const clause = { facet: 'statement', property: 'schema:wordCount', range: wordCount } as const;
    const eligible = headers.filter(
      (row) =>
        row.allowed &&
        row.visibility === 'visible' &&
        holdsCurrentStatements(subjects.get(row.id)!.statements, clause) !== false,
    );
    const page = await relationSource(owner.pool, routeKey).prepareBookKeywordOnIdentitySnapshot(
      client,
      // Retain exactly the header shape used by the ordinary reader's closing comparison.
      eligible.map(
        ({
          route,
          id,
          type,
          visibility,
          currentRelease,
          redirect,
          securityRevision,
          current_revision,
          selection_ready,
        }) => ({
          route,
          id,
          type,
          visibility,
          currentRelease,
          redirect,
          securityRevision,
          current_revision,
          selection_ready,
        }),
      ),
      value,
      release,
      owner.deadline,
      observedOwners,
    );
    if (page)
      keyword = { value, routeKey, byId: new Map(eligible.map(({ id }, index) => [id, page.matches[index]!])), page };
  }
  const openedHeaders = headers.map((header) => ({ ...header }));
  const initialContent = structuredClone(retainedBookContent(subjects));
  const verifyContent = async (closing: AccessClient, activation?: ReleaseActivation, confirmed?: AccessClient) => {
    const pointer = activation ?? (await activeRelease(closing));
    if (pointer?.digest !== release.digest || pointer.head !== release.head) return false;
    if (closing === confirmed) return true;
    const current = new Map(openedHeaders.map((row) => [row.id, candidateSubject(row)]));
    return (
      (await readCandidateContent(closing, openedHeaders, current, bookFilterProperties, routeKey, {
        active: release,
      })) && isDeepStrictEqual(initialContent, retainedBookContent(current))
    );
  };
  // The opening Definitions head belongs to this exact native candidate packet.
  bookTermReleases.set(snapshots, {
    pool: owner.pool,
    deadline: owner.deadline,
    ...(owner.access && {
      membership: {
        access: owner.access,
        allowed: new Set(
          openedHeaders
            .filter(
              ({ allowed, visibility, redirect, type }) =>
                allowed && visibility === 'visible' && redirect === null && type === 'schema:Book',
            )
            .map(({ id }) => id),
        ),
      },
    }),
    ...(keyword && { keyword }),
    content: {
      onSnapshot: (closing, activation) => verifyContent(closing, activation),
      ...(fingerprint && {
        closingPacket() {
          let confirmed: AccessClient | undefined;
          const content: BookCandidateContentClosing = {
            routes: openedHeaders.map(({ route }) => route),
            originals: openedHeaders.map(({ id }) => id),
            termLimit,
            properties: bookFilterProperties,
            propertyLimit: statementLimit,
            confirm(closing, current) {
              if (current === fingerprint) confirmed = closing;
            },
          };
          return { content, onSnapshot: (closing, activation) => verifyContent(closing, activation, confirmed) };
        },
      }),
      now: () => withReadTransaction(owner.pool, verifyContent, owner.deadline),
    },
    release: Object.freeze({
      digest: release.digest,
      head: release.head,
      release: release.release as FilterRelease,
      definitions: release.release,
    }),
  });
  return snapshots;
}

function retainedBookContent(subjects: ReadonlyMap<string, IndexedSubject>) {
  return [...subjects.values()].map(({ id, labels, aliases, descriptions, statements }) => ({
    id,
    labels,
    aliases,
    descriptions,
    statements,
  }));
}

function collectionCharge(count: number): CollectionCandidateCharge {
  // SQL envelopes can each contain many native values. Charge the expanded projections
  // once across all homes and both phases, in addition to the enclosing query meter.
  let remainingRows = 64 + 16 * count;
  let remainingBytes = 4 * 1024 * 1024;
  return (rows, payload) => {
    remainingRows -= rows;
    remainingBytes -= taggedDataBytes(payload);
    return remainingRows >= 0 && remainingBytes >= 0;
  };
}

async function collectionHeaders(
  client: PoolClient,
  keys: readonly { route: number; id: string }[],
  charge: CollectionCandidateCharge,
  book: boolean,
  card?: { activation: ReleaseActivation; rows: RelationHeaderRows },
) {
  const homes = [...new Set(keys.map(({ route }) => partitionOf(route)))];
  const rows = card?.rows ?? (await readRelationHeadersOnSnapshot(client, keys, homes, 'source'));
  if (!rows || rows.owners.length !== homes.length || rows.subjects.length !== keys.length) return null;
  if (!card && !charge(rows.owners.length + rows.subjects.length, rows)) return null;
  const owners = new Map(rows.owners.map((row) => [row.partitionNo, { ...row, position: BigInt(row.position) }]));
  const headers = new Map(rows.subjects.map((row) => [row.id, row]));
  const snapshots = new Map<number, SubjectSnapshot>();
  const subjects = new Map<string, IndexedSubject>();
  const revisions = new Map<string, number>();
  for (const { id, route } of keys) {
    const partition = partitionOf(route);
    const owner = owners.get(partition);
    if (!owner || owner.writeState !== 'active' || owner.movedTo !== null) return null;
    const row = headers.get(id);
    if (
      !row ||
      row.route !== route ||
      !row.selection_ready ||
      row.current_revision === null ||
      row.visibility !== 'visible' ||
      row.redirect !== null ||
      (book && row.type !== 'schema:Book') ||
      (card && row.currentRelease !== null && row.currentRelease !== card.activation.digest)
    )
      return null;
    const snapshot: SubjectSnapshot = snapshots.get(partition) ?? {
      partition,
      epoch: owner.epoch,
      position: owner.position,
      subjects: [],
    };
    const subject = candidateSubject(row);
    snapshot.subjects.push(subject);
    snapshots.set(partition, snapshot);
    subjects.set(id, subject);
    revisions.set(id, row.current_revision);
  }
  return { headers, owners, snapshots, subjects, revisions };
}

export function searchCandidatePage(
  pool: Pool,
  routeKey: Uint8Array | undefined,
  resume: (deadline: number, key: { route: number; id: string }) => Promise<void>,
) {
  async function read(
    input: readonly string[],
    properties: readonly string[] | undefined,
    deadline = deadlineFor(DEFAULT_REQUEST_DEADLINE_MS),
    bookPositions?: BookSourcePositions,
    closeClient?: AccessClient,
    subjectType: 'schema:Book' | 'bf:Instance' = 'schema:Book',
    orderedProperties?: ReadonlySet<string>,
  ) {
    if (input.length > SUBJECT_CANDIDATE_BATCH) throw new RangeError('Subject candidate batch exceeds 256 keys');
    const ids = [...new Set(input)];
    const routes = ids.map((id) => {
      const route = routeOf(id);
      if (route === null) throw new TypeError('Subject candidate must have a routed ID');
      return route;
    });
    const homes = [...new Set(routes.map(partitionOf))];
    if (!ids.length) return new Map<number, CandidateSnapshot>();
    const inherited = closeClient !== undefined || currentReadSnapshot(pool) !== undefined;
    if ((closeClient || !inherited) && !properties && bookPositions) {
      const expected = routes.map((route) => bookPositions.get(partitionOf(route)));
      if (expected.every((cut) => cut !== undefined)) {
        // The home, selector, redirect and public revision come from one statement.
        // An incomplete cut still needs the original suffix and repair path.
        const stable = (client: AccessClient) =>
          nativeSourceQuery(
            client,
            stableBookAnchors,
            {
              routes,
              subject_ids: ids,
              epochs: expected.map(({ epoch }) => epoch),
              positions: expected.map(({ position }) => position.toString()),
              subject_type: subjectType,
            },
            closeClient ? { name: 'semantic_search_book_final_anchors_v2' } : undefined,
          );
        const rows = closeClient ? await stable(closeClient) : await withReadStatement(pool, stable, deadline);
        if (rows.length === ids.length) {
          const snapshots = new Map<number, CandidateSnapshot>();
          for (const row of rows) {
            const snapshot = snapshots.get(row.home) ?? {
              partition: row.home,
              position: BigInt(row.position),
              epoch: row.epoch,
              subjects: [],
            };
            snapshot.subjects.push(candidateSubject(row));
            snapshots.set(row.home, snapshot);
          }
          return snapshots;
        }
      }
    }
    const readSnapshot = async (client: AccessClient) => {
      // Keep all window statements on exact key seeks, including a narrow but
      // very dense home. An inherited snapshot keeps the owner's planner settings.
      if (!inherited) await client.query('SET LOCAL enable_seqscan = off');
      const one =
        properties === textProperties && ids.length === 1
          ? { route: routes[0]!, id: ids[0]!, home: homes[0]! }
          : undefined;
      const header = one ? await nativeSourceQuery(client, oneHeader, one) : undefined;
      if (one && !header) throw new CommandUnavailableError('fenced', one.home);
      const partitions =
        header && one
          ? new Map([[one.home, header]])
          : new Map((await readPartitions(client, homes)).map((row) => [row.partitionNo, row]));
      const advances: ProjectionSuffix[] = [];
      const snapshots = new Map<number, CandidateSnapshot>(
        homes.map((partition) => {
          const row = partitions.get(partition);
          if (!row || row.position === null) throw new CommandUnavailableError('fenced', partition);
          if (row.writeState === 'moved') throw new CommandUnavailableError('moved', partition, row.movedTo);
          const position = BigInt(row.position);
          const snapshot: CandidateSnapshot = { partition, position, subjects: [] };
          const before = bookPositions?.get(partition);
          if ((before || properties === bookFilterProperties) && 'epoch' in row) {
            snapshot.epoch = row.epoch;
            if (before && row.writeState === 'active' && row.epoch === before.epoch && position > before.position)
              advances.push({ partition, epoch: row.epoch, after: before.position, through: position });
          }
          return [partition, snapshot];
        }),
      );
      const headers = header
        ? [header].flatMap((row) => {
            if (row.id === null) return [];
            const { route, id, type, visibility, securityRevision } = row;
            if (route === null || type === null || visibility === null || securityRevision === null)
              throw new Error('Incomplete Subject candidate header');
            return [{ route, id, type, visibility, securityRevision, redirect: row.redirect, ready: row.ready }];
          })
        : await nativeSourceQuery(client, anchors, { routes, subject_ids: ids });
      const pending = headers.find((row) => !row.ready);
      if (pending) return { pending } as const;

      const subjects = new Map<string, IndexedSubject>();
      for (const row of headers) {
        const subject = candidateSubject(row);
        snapshots.get(partitionOf(row.route))!.subjects.push(subject);
        subjects.set(subject.id, subject);
      }
      if (!properties || !headers.length) {
        // Standalone cursor and generation receipts can leave the Book
        // anchors current. Changes to a protected Subject still retire them.
        if (advances.length) {
          const suffix = await bookAnchorSuffix(
            client,
            advances,
            ids,
            headers.length === ids.length && headers.every(({ type }) => type === 'schema:Book'),
          );
          for (const { partition, after } of advances) {
            if (suffix === true) snapshots.get(partition)!.bookUnchangedSince = after;
            if (suffix === 'scheduled') snapshots.get(partition)!.bookLocatorScheduledSince = after;
          }
        }
        return { snapshots } as const;
      }

      // Relational names require the complete relation reader and its fences.
      const runtime = routeKey && (await activeRelease(client));
      if (properties === bookCharacterProperties && !runtime) return null;
      if (runtime && properties.some((property) => relationFacetProperty(runtime.release, property))) return null;
      if (
        properties === bookFilterProperties &&
        (!runtime || !relationFacetProperty(runtime.release, 'schema:keywords'))
      )
        return null;
      if (
        !(await readCandidateContent(client, headers, subjects, properties, routeKey, {
          one,
          active: runtime ?? undefined,
          ...(orderedProperties && { orderedProperties }),
        }))
      )
        return null;
      return { snapshots } as const;
    };
    const result = closeClient
      ? await readSnapshot(closeClient)
      : await withReadTransaction(pool, readSnapshot, deadline);
    if (result?.pending) {
      const pending = result.pending;
      const unavailable = new CommandUnavailableError('contention', partitionOf(pending.route));
      if (closeClient)
        throw new BookAnchorSelectionPending(async () => {
          await resume(deadline, pending);
          throw unavailable;
        });
      if (!inherited) await resume(deadline, pending);
      throw unavailable;
    }
    return result?.snapshots ?? null;
  }

  function anchorsOnly(result: ReadonlyMap<number, CandidateSnapshot>) {
    return new Map(
      [...result].map(([partition, { position, epoch, bookUnchangedSince, bookLocatorScheduledSince, subjects }]) => [
        partition,
        {
          partition,
          position,
          ...(epoch === undefined ? {} : { epoch }),
          ...(bookUnchangedSince === undefined ? {} : { bookUnchangedSince }),
          ...(bookLocatorScheduledSince === undefined ? {} : { bookLocatorScheduledSince }),
          subjects: subjects.map(({ id, type, visibility, redirect, securityRevision }) => ({
            id,
            type,
            visibility,
            redirect,
            securityRevision,
          })),
        },
      ]),
    );
  }
  /** All terminals and rating observations share the exact same owner snapshot. */
  async function readCollectionCandidates(
    input: readonly string[],
    { activation, properties, keyword, global }: CollectionCandidateProjection,
    deadline: number,
    observe?: (client: PoolClient) => Promise<readonly unknown[]>,
  ): Promise<CollectionCandidatePage | null> {
    if (!routeKey || (global && !observe) || (keyword !== undefined && routeOf(keyword) === null)) return null;
    const ids = [...input];
    if (!ids.length || ids.length > COLLECTION_CANDIDATE_BATCH || new Set(ids).size !== ids.length)
      throw new RangeError('Invalid Collection candidate batch');
    const keys = ids.map((id) => {
      const route = routeOf(id);
      if (route === null) throw new TypeError('Invalid Collection terminal');
      return { route, id };
    });
    const fields = [...new Set([...textProperties, ...properties])];
    const charge = collectionCharge(ids.length);
    return withReadTransaction(
      pool,
      async (client) => {
        const active = await activeRelease(client);
        if (!active || active.digest !== activation.digest || active.head !== activation.head)
          throw new CommandUnavailableError('contention', 0);
        if (fields.some((field) => relationFacetProperty(active.release, field))) return null;
        const records = await collectionHeaders(client, keys, charge, keyword !== undefined);
        if (!records) return null;
        const { headers, owners, snapshots, subjects, revisions } = records;
        if (keyword !== undefined)
          for (const subject of subjects.values()) subject.relationFacetOverflow = ['schema:keywords'];
        if (!(await readCandidateContent(client, keys, subjects, fields, routeKey, { active, collection: charge })))
          return null;
        const witness =
          keyword !== undefined
            ? await relationSource(pool, routeKey).prepareCollectionKeyword(
                client,
                ids.map((id) => headers.get(id)!),
                keyword,
                active,
                deadline,
                owners,
                charge,
              )
            : undefined;
        if (keyword !== undefined && !witness) return null;
        if (global) {
          const figures = await observe!(client);
          if (!charge(figures.length, figures)) return null;
        }
        return {
          coverage: {
            activation: { digest: active.digest, head: active.head },
            properties: fields,
            global,
            ...(keyword !== undefined && { keyword }),
          },
          snapshots,
          revisions,
          ...(witness && { keyword: witness }),
        };
      },
      deadline,
    );
  }

  /** A title card has two populations. Every eligible dependency, including qualifier
   * items and values beyond the display cap, must be direct and current on this same cut. */
  const readTitleCards: NonNullable<SubjectSource['readTitleCards']> = async (
    ids,
    { activation, properties },
    deadline,
  ) => {
    if (
      !routeKey ||
      currentReadSnapshot(pool) ||
      !ids.length ||
      ids.length > COLLECTION_CANDIDATE_BATCH ||
      new Set(ids).size !== ids.length
    )
      return null;
    const charge = collectionCharge(ids.length);
    // Reserve both release observations, including a missing pointer or a failed opening.
    if (!charge(2, activation)) return null;
    const page = await withReadTransaction(
      pool,
      async (client) => {
        // An immutable body only plans the fields. Its exact pointer still gates
        // all holder work on this snapshot. A cold release uses the ordinary reader.
        const warm = verifiedBaseRelease(activation.digest);
        const active = warm ? { ...activation, release: warm } : await activeRelease(client);
        if (!active || active.digest !== activation.digest || active.head !== activation.head)
          throw new CommandUnavailableError('contention', 0);
        const { release } = active;
        const requested = titleCardFields(release, properties);
        if (!requested || textProperties.some((field) => relationFacetProperty(release, field))) return null;
        const fields = [...textProperties, ...requested.dates];

        const readRecords = async (values: readonly string[], book: boolean) => {
          const keys = [];
          for (const id of values) {
            const route = routeOf(id);
            if (route === null) return null;
            keys.push({ id, route });
          }
          const selected = book ? fields : textProperties;
          const stream = await readTitleCardStream(
            client,
            keys,
            selected,
            collectionStreamLimit(keys.length),
            activation,
            !book ? 'targets' : warm ? 'warm' : 'cold',
            charge,
          );
          if (stream === false) throw new CommandUnavailableError('contention', 0);
          if (!stream) return null;
          const records = await collectionHeaders(client, keys, charge, book, { activation, rows: stream.records });
          if (!records) return null;
          const complete = await readCandidateContent(client, keys, records.subjects, selected, routeKey, {
            active,
            collection: charge,
            card: stream.packet,
          });
          return complete ? records : null;
        };

        const holders = await readRecords(ids, true);
        if (!holders) return null;
        const relations = await relationSource(pool, routeKey).readTitleRelations(
          client,
          holders.headers,
          [...requested.items],
          active,
          charge,
        );
        if (!relations || relations.targets.length > COLLECTION_CANDIDATE_BATCH) return null;
        const targets = relations.targets.length
          ? await readRecords(relations.targets, false)
          : { snapshots: new Map<number, SubjectSnapshot>(), revisions: new Map<string, number>() };
        if (!targets) return null;
        for (const { subject, statement } of relations.statements)
          holders.subjects.get(subject)!.statements.push(statement);
        return {
          coverage: { activation: { digest: active.digest, head: active.head }, properties: [...properties] },
          holders: { snapshots: holders.snapshots, revisions: holders.revisions },
          targets: { snapshots: targets.snapshots, revisions: targets.revisions },
          selection: relations.selection,
        };
      },
      deadline,
    );
    if (page) {
      const current = await activeRelease(pool, undefined, deadline);
      if (current?.digest !== activation.digest || current.head !== activation.head)
        throw new CommandUnavailableError('contention', 0);
    }
    return page;
  };

  const readAnchors: NonNullable<SubjectSource['readAnchors']> = async (ids, deadline, bookPositions) =>
    anchorsOnly((await read(ids, undefined, deadline, bookPositions))!);
  const readBookAnchorsOnSnapshot: NonNullable<SubjectSource['readBookAnchorsOnSnapshot']> = async (
    client,
    ids,
    deadline,
    bookPositions,
    subjectType,
  ) => anchorsOnly((await read(ids, undefined, deadline, bookPositions, client, subjectType))!);
  const readCandidateTerms = (ids: readonly string[], deadline?: number, orderedProperties?: ReadonlySet<string>) =>
    read(ids, textProperties, deadline, undefined, undefined, undefined, orderedProperties);
  const readBookFilterCandidates: NonNullable<SubjectSource['readBookFilterCandidates']> = (ids, deadline) =>
    read(ids, bookFilterProperties, deadline);
  return {
    readAnchors,
    readBookAnchorsOnSnapshot,
    readCandidateTerms,
    readBookFilterCandidates,
    readBookCharacterCandidates: (ids: readonly string[], deadline: number) =>
      read(ids, bookCharacterProperties, deadline),
    readCollectionCandidates,
    readTitleCards,
  };
}
