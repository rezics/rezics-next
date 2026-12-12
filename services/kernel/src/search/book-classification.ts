import { MAX_BOOK_FILTERS } from '@rezics/composition';
import { facetProperties, readNativeSpoilerLevel } from '@rezics/filter';
import type { Pool } from 'pg';
import { jsonParameter } from '../database/json.ts';
import type { WorkDimensions } from '../library/contract/work-dimensions.ts';
import type { Actor, Access } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { currentRelationFacts, currentRelationKey } from '../semantic/current-relations.ts';
import { activeRelease, readRelease } from '../semantic/definitions.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { readSearchCanonicalGeneration } from '../semantic/search-source.ts';
import { withPublicStatementReader } from '../semantic/statement-disclosure.ts';
import { readSubjectSummaryObservation } from '../semantic/summaries.ts';
import { SEARCH_GLOBAL_CONTEXT } from './global-context.ts';
import { SearchOperationError } from './operation-outcomes.ts';
import readWindow from './book-classification-window.sql';
import readPairs from './book-classification-pairs.sql';

const properties = ['schema:keywords', 'schema:genre'] as const;
const schemeProperty = 'skos:inScheme';
const zero = '00000000-0000-0000-0000-000000000000';
const windowSize = 4;
const pairLimit = 32;
const pairLookahead = pairLimit + 1;
export type BookClassificationSelection = {
  property: (typeof properties)[number];
  scheme: string;
  concept: string;
};
type Key = { subject: string; property: string; slot: string; candidate: string };
type Link = Key & { target: string };
export type BookClassificationCursor = { work?: Key; scheme?: Key };
export type BookClassificationSupport = BookClassificationSelection & {
  work: string;
  slot: string;
  candidate: string;
  schemeSlot: string;
  membership: string;
};

type Reader = {
  pool: Pool;
  actor: Actor;
  deadline: number;
  access: Access;
  routeKey: Uint8Array;
  languages?: readonly string[] | undefined;
  releaseDigest: string;
  work: { bounded<T>(cost: Partial<WorkDimensions>, operation: () => Promise<T>): Promise<T> };
};
type Raw = {
  ready: boolean;
  subject: string;
  property: string;
  slot: string | null;
  candidate: string | null;
  target: string | null;
};
const unavailable = (): never => {
  throw new SearchOperationError('semantic_not_ready');
};

function validLink(row: Raw): row is Raw & Link {
  return row.slot !== null && row.candidate !== null && row.target !== null && routeOf(row.target) !== null;
}

function range(subject: string, property: string, after?: Key) {
  const pair = [subject, property].join('/');
  const prior = after && [after.subject, after.property].join('/');
  if (prior && pair < prior) return [];
  const same = after !== undefined && pair === prior;
  return [
    {
      route: routeOf(subject),
      subject_id: subject,
      property,
      after_slot: same ? after.slot : zero,
      after_candidate: same ? after.candidate : zero,
    },
  ];
}

function key(row: Raw): Key {
  if (!row.slot || !row.candidate) return unavailable();
  return { subject: row.subject, property: row.property, slot: row.slot, candidate: row.candidate };
}

/** Advance by raw slot and statement, including rejected values. Empty ranges have a readiness row. */
async function seek(reader: Reader, ids: string[], names: readonly string[], after?: Key) {
  const requests = ids.flatMap((id) => names.flatMap((property) => range(id, property, after)));
  if (!requests.length) return { rows: [], next: undefined };
  const count = requests.length * (windowSize + 1);
  const rows = await reader.work.bounded(
    {
      candidateKeys: count,
      nativePoints: 2 * requests.length,
      nativeRows: count + requests.length,
      emptySeeks: requests.length,
      statements: 8,
      bytes: count * 512 + 4096,
    },
    () =>
      withReadTransaction(
        reader.pool,
        (client) =>
          readWindow.run(client, { requests: jsonParameter(requests), window_size: windowSize + 1 }) as Promise<Raw[]>,
        reader.deadline,
      ),
  );
  if (rows.some((row) => !row.ready)) return unavailable();
  const raw = rows.filter((row) => row.candidate !== null);
  const page = raw.slice(0, windowSize);
  return { rows: page.filter(validLink), next: raw.length > windowSize ? key(page.at(-1)!) : undefined };
}

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** The native body stores bare property IDs. Only the statement that supplies the target can authorize it. */
export function disclosedBookLink(body: unknown, target: string): boolean {
  if (
    !object(body) ||
    !object(body.value) ||
    body.value.type !== 'value' ||
    body.value.content !== target ||
    !Array.isArray(body.qualifiers)
  )
    return false;
  return body.qualifiers.every((qualifier) => {
    if (!object(qualifier) || !object(qualifier.value) || qualifier.value.type !== 'value') return false;
    if (qualifier.property === 'rezics:spoilerLevel') return readNativeSpoilerLevel(qualifier.value.content) === '0';
    return qualifier.property === 'rezics:sourceTagWeight' || qualifier.property === 'rezics:sourceTagWeightMetric';
  });
}

function links(support: BookClassificationSupport): [Link, Link] {
  return [
    {
      subject: support.work,
      property: support.property,
      target: support.concept,
      slot: support.slot,
      candidate: support.candidate,
    },
    {
      subject: support.concept,
      property: schemeProperty,
      target: support.scheme,
      slot: support.schemeSlot,
      candidate: support.membership,
    },
  ];
}

/** One batch over exact native witnesses. The selected index supplies locators only. Both original
 * targets must still disclose the required type, and labels come from the reader's current language chain.
 */
async function resolve(reader: Reader, input: readonly Link[]) {
  const selected = new Map(input.map((row) => [currentRelationKey(row), row]));
  const rows = [...selected.values()];
  const ids = [
    ...new Set(rows.flatMap((row) => (row.property === schemeProperty ? [row.subject, row.target] : [row.target]))),
  ];
  if (rows.length > 32 || ids.length > 32) return unavailable();
  const summaries = await readSubjectSummaryObservation(
    {
      pool: reader.pool,
      actor: reader.actor,
      deadline: reader.deadline,
      access: reader.access,
      routeKey: reader.routeKey,
    },
    ids,
    { languages: reader.languages ?? [], displayFallback: true, exactSubjectCurrentness: true },
  );
  // Per supplied key the native owner limits compact history to 33 rows and expanded selection to 32 candidates.
  // Budget both disclosure passes independently, including provenance and foreign source fences.
  const facts = await reader.work.bounded(
    {
      witnessKeys: rows.length,
      nativePoints: 64 * rows.length,
      nativeRows: 256 * rows.length,
      statements: 16 + 48 * rows.length,
      bytes: 8192 + 32768 * rows.length,
    },
    () =>
      withPublicStatementReader(() =>
        withReadTransaction(
          reader.pool,
          (client) =>
            currentRelationFacts(
              client,
              reader.routeKey,
              rows.map((row) => ({
                ...row,
                context: SEARCH_GLOBAL_CONTEXT.id,
                requireRelation: row.property !== schemeProperty,
              })),
            ),
          reader.deadline,
        ),
      ),
  );
  const live = (row: Link) => {
    const fact = facts.get(currentRelationKey(row));
    return fact !== undefined && disclosedBookLink(fact.body, row.target);
  };
  const label = (concept: string, scheme: string) => {
    const term = summaries.summaries.get(concept);
    const group = summaries.summaries.get(scheme);
    if (
      term?.id !== concept ||
      term.type !== 'skos:Concept' ||
      group?.id !== scheme ||
      group.type !== 'skos:ConceptScheme'
    )
      return undefined;
    return term.label?.value;
  };
  if (!(await summaries.current())) return unavailable();
  return { live, label };
}

async function disclose(reader: Reader, supports: readonly BookClassificationSupport[]) {
  if (!supports.length) return [];
  const { live, label } = await resolve(reader, supports.flatMap(links));
  return supports.flatMap((support) => {
    const name = label(support.concept, support.scheme);
    return name && links(support).every(live) ? [{ support, label: name }] : [];
  });
}

/** Read only admitted canonical Works. A dense scheme prefix resumes inside the same bounded
 * association window. Neither raw page's lookahead advances the corresponding frontier.
 */
async function page(reader: Reader, works: readonly string[], after: BookClassificationCursor) {
  if (works.length > windowSize) throw new RangeError('Book classification work window');
  const associations = await seek(reader, [...new Set(works)], properties, after.work);
  const concepts = [...new Set(associations.rows.map((row) => row.target))];
  const memberships = await seek(reader, concepts, [schemeProperty], after.scheme);
  const supports: BookClassificationSupport[] = [];
  for (const row of associations.rows) {
    if (row.property !== 'schema:keywords' && row.property !== 'schema:genre') return unavailable();
    for (const member of memberships.rows)
      if (member.subject === row.target)
        supports.push({
          property: row.property,
          work: row.subject,
          concept: row.target,
          scheme: member.target,
          slot: row.slot,
          candidate: row.candidate,
          schemeSlot: member.slot,
          membership: member.candidate,
        });
  }
  const next = memberships.next
    ? { ...(after.work ? { work: after.work } : {}), scheme: memberships.next }
    : associations.next
      ? { work: associations.next }
      : undefined;
  return { supports: (await disclose(reader, supports)).map(({ support }) => support), next };
}

async function validate(reader: Reader, selections: readonly BookClassificationSelection[]) {
  if (!selections.length) return true;
  if (
    selections.length > MAX_BOOK_FILTERS ||
    selections.some(
      ({ property, concept, scheme }) =>
        !properties.includes(property) || routeOf(concept) === null || routeOf(scheme) === null,
    )
  )
    return false;
  const distinct = new Map(selections.map((selection) => [selection.concept + '/' + selection.scheme, selection]));
  const requests = [...distinct.values()].map(({ concept, scheme }) => ({
    route: routeOf(concept),
    subject_id: concept,
    property: schemeProperty,
    target: scheme,
  }));
  const rows = await reader.work.bounded(
    {
      candidateKeys: pairLookahead,
      nativePoints: 2 * requests.length,
      nativeRows: pairLookahead + requests.length,
      statements: 8,
      emptySeeks: requests.length,
      bytes: 24576,
    },
    () =>
      withReadTransaction(
        reader.pool,
        (client) =>
          readPairs.run(client, {
            requests: jsonParameter(requests),
            per_request_limit: pairLookahead,
            total_limit: pairLookahead,
          }) as Promise<Raw[]>,
        reader.deadline,
      ),
  );
  if (rows.some((row) => !row.ready)) return unavailable();
  if (rows.length > pairLimit) return unavailable();
  const matches = rows.filter(validLink);
  if (!matches.length) return false;
  const { live, label } = await resolve(reader, matches);
  return selections.every(
    ({ concept, scheme }) =>
      label(concept, scheme) && matches.some((row) => row.subject === concept && row.target === scheme && live(row)),
  );
}

export function bookClassificationSource(reader: Reader) {
  return {
    windowSize,
    async generation() {
      return reader.work.bounded({ nativePoints: 4, nativeRows: 4, statements: 12, bytes: 16384 }, async () => {
        const pinned = await withReadTransaction(
          reader.pool,
          (client) => readRelease(client, reader.releaseDigest),
          reader.deadline,
        );
        const active = await activeRelease(reader.pool, undefined, reader.deadline);
        if (!pinned || !active) return unavailable();
        for (const release of [pinned, active.release]) {
          const facets = facetProperties(release, ['schema:Book']);
          if (
            !properties.every(
              (property) =>
                facets.includes(property) && release.properties[property]?.targets?.includes('skos:Concept'),
            ) ||
            !release.properties[schemeProperty]?.targets?.includes('skos:ConceptScheme')
          )
            return unavailable();
        }
        const generation = await withReadTransaction(reader.pool, readSearchCanonicalGeneration, reader.deadline);
        return [active.head, active.digest, generation].join('/');
      });
    },
    page: (works: readonly string[], after: BookClassificationCursor) => page(reader, works, after),
    disclose: (supports: readonly BookClassificationSupport[]) => disclose(reader, supports),
    validate: (selections: readonly BookClassificationSelection[]) => validate(reader, selections),
  };
}
