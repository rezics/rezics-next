import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import canonicalize from 'canonicalize';
import {
  facetProperties,
  relationFacetProperty,
  walkFilter,
  type FilterDocument,
  type SpoilerThreshold,
} from '@rezics/filter';
import { ProblemError } from '../http/problem-error.ts';
import { ORDINARY_COLLECTION_PAGE_LIMIT } from '../library/contract/collection-page-limits.ts';
import type { PublicFigureView } from '../rating/index.ts';
import type { RealmRankFigureProof } from '../rating/realm-rank.ts';
import { routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { decodeSearchCursor, encodeSearchCursor, type SearchCursorBinding } from './cursor.ts';
import { collectionOpening } from './collection-candidates.ts';
import { openTitleCards } from './collection-title-cards.ts';
import type { TitleLocator } from './collection-title-window.ts';
import type { CurrentRelationRelease } from './current-filter-plan.ts';
import { checkHits, type Hit } from './disclosure/check.ts';
import { compileFilter } from './filter.ts';
import { normalizePublicRatingFigure, type PublicRatingEpoch } from './rating-source.ts';
import { validateRequestSourceSnapshot } from './request-source-snapshot.ts';
import { compareScopeOrderedTuple } from './scope-ordered.ts';
import { discoveryCandidateScanBound } from './service-request.ts';
import { subjectPartition, type IndexedSubject, type SubjectSource } from './source.ts';
import type { SearchHit } from './query.ts';

function unready(): never {
  throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
}

function changed(): never {
  throw new ProblemError('search_restart_required');
}

type Figure = Readonly<{ figure: PublicFigureView; revision: string }>;
type RealmFigure = RealmRankFigureProof & Readonly<{ name: string | null; securityRevision: number }>;
type Point = {
  subject: IndexedSubject;
  figure: PublicFigureView;
  name: string | null;
  score: number | null;
  cardTargets?: ReadonlyMap<string, IndexedSubject>;
};
type Key = (string | number | null)[];
export type CollectionSelection = Readonly<{ point: Point; key: Key }>;
type Order =
  | { kind: 'name' }
  | { kind: 'relevance'; retained?: boolean; read(ids: readonly string[]): Promise<readonly SearchHit[]> }
  | { kind: 'sealed-relevance'; scores: ReadonlyMap<string, number> }
  | { kind: 'global'; read(): Promise<PublicRatingEpoch> }
  | { kind: 'realm'; read(ids: readonly string[]): Promise<{ basis: string; figures: readonly RealmFigure[] }> };

/** One exhausted source seek per pass, including rejected and repeated originals.
 * With relevance both full keyed responses must fit too, at most B - 1 hits each. */
export function collectionWindow(slots: number, relevance: boolean) {
  const candidates = discoveryCandidateScanBound(slots);
  const bound = Math.min(
    ORDINARY_COLLECTION_PAGE_LIMIT,
    2 * slots + 1,
    relevance ? Math.floor((candidates + 2) / 4) : candidates,
  );
  // Each native visitor pass pays for every placement and every disclosed or rejected pair.
  // The seek releases its unused EOF slot before the first pair dispatch. Even the final
  // seek can reserve n+1 with 2n remaining. Relevance additionally pays both score vectors.
  const visitorLimit = Math.min(2 * slots + 1, Math.floor(candidates / (relevance ? 6 : 4)) + 1);
  return { candidates, bound, visitorLimit };
}

export type CollectionOrderInput = {
  source: SubjectSource;
  termsDeadline?: number;
  displayProperties?: readonly string[];
  titleCards?: Awaited<ReturnType<typeof openTitleCards>>;
  requirePacket?: boolean;
  prepared?: ReturnType<typeof orderedSelectionInputs>;
  filter?: FilterDocument;
  spoilerThreshold?: SpoilerThreshold;
  release: CurrentRelationRelease;
  observeRelease(): Promise<CurrentRelationRelease | null>;
  currentText?: (subjects: readonly IndexedSubject[]) => Promise<readonly (boolean | 'not_proven')[]>;
  normalizeNames(names: readonly (string | null)[]): Promise<readonly (string | null)[]>;
  views(ids: readonly string[]): Promise<ReadonlyMap<string, Figure> | null>;
  order: Order;
};

export function collectionPredicate(filter: FilterDocument | undefined, release: CurrentRelationRelease) {
  const compiled = filter && compileFilter(filter, { prefix: 'f', relationOverflow: true });
  const relations = new Set<string>();
  for (const leaf of compiled?.leaves ?? []) {
    if (leaf.facet !== 'statement') continue;
    // Descendant closure needs its own retained membership cut.
    if ('concept' in leaf && leaf.concept)
      throw new ProblemError('unsupported_query', { errors: [{ pointer: '/filter', code: 'unsupported' }] });
    if (relationFacetProperty(release.release, leaf.property)) relations.add(leaf.property);
  }
  const termsOnly = !compiled || compiled.leaves.every((leaf) => leaf.facet === 'type');
  return {
    filter,
    clauses: new Map(compiled?.leaves.map((leaf) => [leaf.name, leaf])),
    relationProperties: [...relations],
    useTerms: (globalRating: boolean) => termsOnly && !globalRating,
  };
}

// A required Book type must survive the Boolean expression. The full relation
// reader also checks stored qualifiers, even if the query specified none.
function bookKeywordOnly(filter: FilterDocument | undefined, { release }: CurrentRelationRelease) {
  const definition = release.properties['schema:keywords'];
  if (
    !filter ||
    definition?.datatype !== 'wikibase-item' ||
    definition.relation?.group !== 'classification' ||
    !facetProperties(release, ['schema:Book']).includes('schema:keywords') ||
    definition.qualifiers?.some((id) => {
      const datatype = release.properties[id]?.datatype;
      return datatype !== 'string' && datatype !== 'quantity';
    })
  )
    return false;
  let book = false;
  for (const node of walkFilter(filter)) {
    if ('or' in node || ('not' in node && !('statement' in node.not))) return false;
    if ('type' in node && node.type.in.length === 1 && node.type.in[0] === 'schema:Book') book = true;
  }
  return book;
}

/**
 * Both polarities of every admitted leaf contribute to the same prepared cut.
 * Text also consumes statement names. Plain label ordering and presentation
 * need no historical authority. Live relation probes prove their own roots.
 */
export function orderedSelectionInputs(
  predicate: ReturnType<typeof collectionPredicate>,
  release: CurrentRelationRelease,
  text: boolean,
  spoilerThreshold?: SpoilerThreshold,
) {
  const properties = new Set<string>(text ? ['schema:name', 'schema:alternateName'] : []);
  let foreign = false;
  let keyword: string | undefined;
  for (const leaf of predicate.clauses.values()) {
    if (leaf.facet === 'type') continue;
    if (!predicate.relationProperties.includes(leaf.property)) properties.add(leaf.property);
    if ('values' in leaf) {
      const definition = release.release.properties[leaf.property];
      // Only bare literal codes are independent of external aliases and targets.
      const bare = !leaf.inverse && !leaf.concept && !leaf.qualifiers?.length;
      if (bare && definition?.datatype === 'string' && !definition.relation) continue;
      if (
        bare &&
        leaf.property === 'schema:keywords' &&
        keyword === undefined &&
        leaf.values.length === 1 &&
        routeOf(leaf.values[0]!) !== null &&
        !leaf.qualifiers &&
        spoilerThreshold === undefined
      )
        keyword = leaf.values[0];
      else foreign = true;
    } else if (leaf.qualifiers?.some((qualifier) => 'in' in qualifier)) foreign = true;
  }
  return {
    properties,
    foreign: foreign || keyword !== undefined,
    statements: properties.size > 0 || predicate.relationProperties.length > 0,
    ...(!foreign && keyword && bookKeywordOnly(predicate.filter, release) && { keyword }),
  };
}

/** Only a title capture can supply this complete, authorized set. Reopen it on every phase. */
async function titleCardInput(
  input: CollectionOrderInput,
  predicate: ReturnType<typeof collectionPredicate>,
  ids: readonly string[],
): Promise<CollectionOrderInput> {
  if (
    input.order.kind !== 'name' ||
    !input.displayProperties?.length ||
    input.termsDeadline === undefined ||
    input.currentText ||
    input.prepared?.properties.size ||
    input.spoilerThreshold !== undefined ||
    !predicate.useTerms(false)
  )
    return input;
  const titleCards = await openTitleCards(
    input.source,
    ids,
    input.release,
    input.displayProperties,
    input.termsDeadline,
  );
  return { ...input, titleCards };
}

function firstLabel(subject: IndexedSubject) {
  return (
    subject.labels.reduce<(typeof subject.labels)[number] | undefined>(
      (first, label) => (!first || first.language > label.language ? label : first),
      undefined,
    )?.value ?? null
  );
}

/** Start from every authorized terminal, including manual-only members and current negatives.
 * The first disclosure read consumes that exact snapshot. Any closing read must be fresh. */
async function select(
  input: CollectionOrderInput,
  ids: readonly string[],
  predicate: ReturnType<typeof collectionPredicate>,
  originals?: Map<string, string | null>,
) {
  const { source, filter, currentText, spoilerThreshold } = input;
  const homes = Map.groupBy(ids, subjectPartition);
  const properties = input.prepared?.properties;
  const reader = properties?.size ? source.forOrderedSelection?.(properties) : source;
  const { titleCards } = input;
  const read = (partition: number, keys: readonly string[]) =>
    titleCards === null && source.readTitleSubjects
      ? source.readTitleSubjects(partition, keys)
      : (reader ?? unready()).read(partition, keys);
  // A terms snapshot covers labels, aliases, descriptions and language fallback across homes.
  // Keep display facts on the full reader when no projection deadline was supplied.
  const useTerms = !input.displayProperties?.length && predicate.useTerms(input.order.kind === 'global');
  const terms =
    ids.length && input.termsDeadline !== undefined && useTerms
      ? await reader?.readCandidateTerms?.(ids, input.termsDeadline)
      : undefined;
  const projection =
    titleCards || terms || (useTerms && input.requirePacket)
      ? undefined
      : await collectionOpening(
          source,
          ids,
          input.termsDeadline,
          input.release,
          predicate,
          input.order.kind === 'global',
          spoilerThreshold,
          input.displayProperties,
        );
  const snapshots = titleCards?.snapshots(homes) ?? terms ?? projection?.page.snapshots;
  const revisions = titleCards?.revisions ?? projection?.page.revisions;
  if (input.requirePacket && ids.length && !snapshots) unready();
  if (snapshots && snapshots.size !== homes.size) unready();
  const openings = new Map<number, Awaited<ReturnType<SubjectSource['read']>>>();
  const hits: Hit[] = [];
  const anchors: unknown[] = titleCards ? [titleCards.anchor] : [];
  for (const [partition, keys] of homes) {
    const snapshot = snapshots ? (snapshots.get(partition) ?? unready()) : await read(partition, keys);
    const subjects = validateRequestSourceSnapshot(snapshot, partition, keys);
    openings.set(partition, snapshot);
    for (const id of keys) {
      const subject = subjects.get(id);
      if (!subject || subject.visibility !== 'visible' || subject.redirect !== null) changed();
      // Keep the raw input even when this terminal will fail the predicate.
      originals?.set(id, firstLabel(subject));
      hits.push({ id, partition, securityRevision: subject.securityRevision, matched: [] });
      anchors.push([snapshot.epoch ?? null, subject, ...(revisions ? [revisions.get(id)!] : [])]);
    }
  }
  const observed: SubjectSource = {
    ...source,
    count: source.count.bind(source),
    ...(projection?.prepareRelationFacets && { prepareRelationFacets: projection.prepareRelationFacets }),
    async read(partition, keys) {
      const opening = openings.get(partition);
      if (!opening || !isDeepStrictEqual(keys, homes.get(partition))) {
        // An advanced anchor needs another complete cut. A full home read has
        // different coverage and cannot certify this projection on its own.
        if (titleCards || projection || input.requirePacket) unready();
        return read(partition, keys);
      }
      openings.delete(partition);
      return opening;
    },
  };
  const checked = await checkHits(observed, hits, predicate.clauses, {
    concurrency: 1,
    includeOutcomes: true,
    requireStablePage: true,
    allowDefiniteRelationNonmatches: true,
    requireLiveKeyword: true,
    ...(filter && {
      filter,
      relationProperties: predicate.relationProperties,
      ...(predicate.relationProperties.length > 0 && {
        openingRelationRelease: input.release,
        observeRelationRelease: input.observeRelease,
      }),
    }),
    ...(spoilerThreshold !== undefined && { spoilerThreshold }),
    ...(currentText && { currentTextBatch: currentText }),
  });
  if (
    openings.size ||
    !checked.outcomes ||
    checked.outcomes.length !== ids.length ||
    checked.outcomes.includes('not_proven')
  )
    unready();
  return { anchors, outcomes: checked.outcomes, selected: checked.passed.map(({ subject }) => subject) };
}

function byName(a: Point, b: Point) {
  return compareScopeOrderedTuple('name', [a.name, a.subject.id], [b.name, b.subject.id]);
}

function byRating(a: Point, b: Point) {
  if (a.score === b.score) return byName(a, b);
  if (a.score === null) return 1;
  if (b.score === null) return -1;
  return b.score - a.score;
}

async function present(input: CollectionOrderInput, subjects: readonly IndexedSubject[], published: boolean) {
  const ids = subjects.map(({ id }) => id);
  const { order } = input;
  const views = (await input.views(ids)) ?? unready();
  const global = order.kind === 'global' ? await order.read() : undefined;
  const realm = order.kind === 'realm' ? await order.read(ids) : undefined;
  if (realm && (!realm.basis || realm.figures.length !== ids.length)) unready();
  const labels = subjects.map(firstLabel);
  // Only live catalogue order and live text use the installed normalizer.
  // A shared order projects in locator order and verifies the key separately.
  const normalize = order.kind === 'global' || (order.kind === 'name' && (!published || !!input.currentText));
  const names = normalize ? await input.normalizeNames(labels) : labels;
  if (names.length !== ids.length) unready();
  const points = subjects.map((subject, i): Point => {
    const view = views.get(subject.id) ?? unready();
    const name = names[i];
    if (name === undefined) unready();
    let score: number | null = null;
    if (global) {
      // The installed rated Source reads each figure in its Subject's snapshot.
      const figure =
        subject.publicRating &&
        normalizePublicRatingFigure(subject.publicRating, {
          questionId: global.questionId,
          populationId: global.populationId,
          subjectId: subject.id,
        });
      if (
        view.figure.state === 'updating' ||
        view.figure.count !== (figure?.count ?? 0) ||
        view.figure.questionId !== global.questionId ||
        view.figure.populationId !== global.populationId ||
        (figure && view.revision !== figure.revision)
      )
        unready();
      if (figure && global.priorEpoch !== null && figure.priorEpoch === global.priorEpoch && figure.score !== null) {
        if (view.figure.state !== 'ready' || view.figure.score !== figure.score || view.figure.mean !== figure.mean)
          unready();
        score = figure.score;
      }
    }
    if (realm) {
      const proof = realm.figures[i] ?? unready();
      if (
        proof.subjectId !== subject.id ||
        proof.updating !== false ||
        proof.name !== name ||
        proof.securityRevision !== subject.securityRevision
      )
        unready();
      score = proof.figure?.score ?? null;
      if (
        proof.scored !== (score !== null) ||
        (proof.figure && proof.figure.subjectId !== subject.id) ||
        (score !== null && (!Number.isFinite(score) || score < 0 || score > 10))
      )
        unready();
    }
    return {
      subject,
      name,
      score,
      figure: view.figure,
      ...(input.titleCards && { cardTargets: input.titleCards.targets }),
    };
  });
  return { points, rating: realm?.basis ?? global ?? null };
}

async function orderPoints(order: Order, points: Point[]) {
  const rows: CollectionSelection[] = [];
  if (order.kind === 'sealed-relevance') {
    if (points.length !== order.scores.size) changed();
    for (const point of points) {
      const id = point.subject.id;
      rows.push({ point, key: [order.scores.get(id) ?? changed(), id] });
    }
    rows.sort(
      (a, b) =>
        (b.key[0] as number) - (a.key[0] as number) ||
        Buffer.compare(Buffer.from(a.point.subject.id), Buffer.from(b.point.subject.id)),
    );
  } else if (order.kind === 'relevance') {
    const ranked = await order.read(points.map(({ subject }) => subject.id));
    const pending = new Map(points.map((point) => [point.subject.id, point]));
    for (const hit of ranked) {
      const point = pending.get(hit.id) ?? unready();
      pending.delete(hit.id);
      // A retained physical reader cannot catch up to a newer security revision.
      if (order.retained && hit.securityRevision !== point.subject.securityRevision) changed();
      if (
        hit.partition !== subjectPartition(hit.id) ||
        hit.securityRevision !== point.subject.securityRevision ||
        hit.sort.length !== 2 ||
        typeof hit.sort[0] !== 'number' ||
        !Number.isFinite(hit.sort[0]) ||
        hit.sort[1] !== hit.id
      )
        unready();
      rows.push({ point, key: hit.sort });
    }
    if (pending.size) unready();
  } else {
    for (const point of points.sort(order.kind === 'name' ? byName : byRating)) {
      const name = [point.name, point.subject.id];
      rows.push({
        point,
        key:
          order.kind === 'name'
            ? name
            : point.score === null
              ? ['unscored', ...name]
              : ['scored', point.score, ...name],
      });
    }
  }
  return rows;
}

type Population = {
  digest: string;
  subjectIds: readonly string[];
  generation: number;
  indexUuid: string | null;
};

type TitlePopulation = Omit<Population, 'subjectIds'> & {
  batches: readonly (readonly TitleLocator[])[];
};

type TitleInput = { terminal: string; label: string | null; live?: string | null };

/** The private projection needs no sort key. Preserve exact locator order,
 * including each negative's original input, until disclosure proves both cuts. */
function titleRows(
  batch: readonly TitleLocator[],
  points: Point[],
  originals: Map<string, string | null>,
  text: boolean,
) {
  const selected = new Map(points.map((point) => [point.subject.id, point]));
  const rows: CollectionSelection[] = [];
  const inputs: TitleInput[] = [];
  for (const { terminal, keyDigest } of batch) {
    const label = originals.get(terminal);
    if (label === undefined) changed();
    const point = selected.get(terminal);
    inputs.push({ terminal, label, ...(text && point && { live: point.name }) });
    if (!point) continue;
    if ((text ? firstLabel(point.subject) : point.name) !== label) changed();
    rows.push({ point, key: [keyDigest, terminal] });
  }
  if (rows.length !== points.length) changed();
  return { rows, inputs };
}

/** A title lookahead keeps its own outcomes and order. Current cards may share
 * one complete cut. Ordinary Source limits still apply to each packet. */
export function captureTitlePackets(
  input: CollectionOrderInput,
  predicate: ReturnType<typeof collectionPredicate>,
  population: TitlePopulation,
) {
  const { batches } = population;
  if (
    input.order.kind !== 'name' ||
    !batches.length ||
    batches.length > 2 ||
    batches[0]!.length > ORDINARY_COLLECTION_PAGE_LIMIT ||
    (batches[1]?.length ?? 0) > 1
  )
    unready();
  return capturePackets(input, predicate, population);
}

export async function captureCollection(
  input: CollectionOrderInput,
  predicate: ReturnType<typeof collectionPredicate>,
  population: Population,
) {
  const { packets, finalize } = await capturePackets(input, predicate, population);
  const { rows, digest } = packets[0]!;
  return {
    rows,
    digest,
    async finalize() {
      await finalize();
    },
  };
}

/** Re-read every selected and excluded input after projection. Each digest
 * covers current negatives, so a changed exclusion cannot silently shift a page. */
async function capturePackets(
  originalInput: CollectionOrderInput,
  predicate: ReturnType<typeof collectionPredicate>,
  population: Population | TitlePopulation,
) {
  const batches = 'batches' in population ? population.batches : undefined;
  const ids =
    'batches' in population
      ? population.batches.map((batch) => batch.map(({ terminal }) => terminal).sort())
      : [[...population.subjectIds].sort()];
  const all = ids.flat();
  if (!population.digest || new Set(all).size !== all.length) unready();
  const opening: [string, number][][] = [];
  async function capture() {
    const input = batches ? await titleCardInput(originalInput, predicate, all) : originalInput;
    const originals = batches && new Map<string, string | null>();
    const selections = [];
    for (const [i, batch] of ids.entries()) {
      // A rejection in the displayed packet can promote the next match. Always retain its full selection.
      const selection = await select(input, batch, predicate, originals);
      const keys = selection.selected.map(({ id, securityRevision }): [string, number] => [id, securityRevision]);
      if (opening[i] && !isDeepStrictEqual(opening[i], keys)) changed();
      opening[i] = keys;
      selections.push(selection);
    }
    const { points, rating } = await present(
      input,
      selections.flatMap(({ selected }) => selected),
      !!batches,
    );
    const packets = [];
    let start = 0;
    for (const [i, { anchors, outcomes, selected }] of selections.entries()) {
      const end = start + selected.length;
      const packet = points.slice(start, end);
      const { rows, inputs } =
        batches && originals
          ? titleRows(batches[i]!, packet, originals, !!input.currentText)
          : { rows: await orderPoints(input.order, packet), inputs: [] };
      start = end;
      const state = canonicalize([
        population.digest,
        input.release.digest,
        input.release.head,
        population.generation,
        population.indexUuid,
        ...(batches ? [batches[i], inputs] : []),
        anchors,
        outcomes,
        rating,
        rows.map(({ key, point }) => [key, point.figure]),
      ]);
      if (!state) unready();
      packets.push({ rows, inputs, digest: createHash('sha256').update(state).digest('hex') });
    }
    return packets;
  }
  const packets = await capture();
  return {
    packets,
    async finalize() {
      const current = await capture();
      if (packets.some((packet, i) => current[i]!.digest !== packet.digest)) changed();
      return current.map(({ inputs }) => inputs);
    },
  };
}

type PageOptions = {
  cursors: KeyRing;
  binding: SearchCursorBinding;
  now: number;
  cursor?: string;
  limit: number;
};

/** Authenticate static operands before resolving native sources. A changed source is a restart. */
export async function openCollectionPage(options: PageOptions) {
  const { cursors, binding, now } = options;
  const cursor =
    options.cursor === undefined ? undefined : await decodeSearchCursor(cursors, binding, options.cursor, now);
  if (cursor && !cursor.ok) {
    if (cursor.reason === 'expired') changed();
    throw new ProblemError('invalid_request', { errors: [{ pointer: '/cursor', code: 'invalid_format' }] });
  }
  const direct = async (
    input: CollectionOrderInput,
    predicate: ReturnType<typeof collectionPredicate>,
    population: Population,
  ) => {
    if (cursor?.after[0] === 'ordered') changed();
    const { rows, digest, finalize } = await captureCollection(input, predicate, population);
    let start = 0;
    if (cursor) {
      const [previous, ...key] = cursor.after;
      if (cursor.generation !== population.generation || previous !== digest) changed();
      const position = rows.findIndex((row) => isDeepStrictEqual(row.key, key));
      if (position < 0) changed();
      start = position + 1;
    }
    const page = rows.slice(start, start + options.limit);
    const next =
      start + page.length === rows.length
        ? null
        : await encodeSearchCursor(
            cursors,
            binding,
            { generation: population.generation, after: [digest, ...page.at(-1)!.key] },
            now,
          );
    return {
      page: page.map(({ point }) => point),
      next,
      finalize,
    };
  };
  return Object.assign(direct, { cursor, options });
}
