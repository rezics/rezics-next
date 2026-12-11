import { parseFilter, type FilterDocument } from '@rezics/filter';
import { Type } from 'typebox';
import { Value } from 'typebox/value';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { ProblemError } from '../http/problem.ts';
import {
  bookClassificationSource,
  SearchOperationError,
  type BookClassificationCursor,
  type BookClassificationSelection,
  type BookClassificationSupport,
} from '../search/index.ts';
import {
  createZoneMembership,
  zoneDigest,
  zoneUnavailable,
  type ZoneMembership,
  type ZoneSourceDependencies,
} from './membership.ts';
import type { ZonePagePosition } from './page-work.ts';
import { advanceZoneUnion, initialUnionPosition, type ZoneUnionPosition } from './union.ts';

const perProperty = 8;
type Base = Pick<Parameters<typeof createZoneMembership>[1], 'actor' | 'at' | 'deadline' | 'sources' | 'work'>;
type Input = Base & {
  node: string;
  filter: FilterDocument;
  position: ZonePagePosition;
  languages?: readonly string[] | undefined;
};

export type BookClassificationEntry = BookClassificationSelection & { node: string; label: string };
type Result = { status: 202 } | { status: 200; entries: BookClassificationEntry[] };
type Support = BookClassificationSupport & { source: number };
type Source = ReturnType<typeof bookClassificationSource>;
type Preparation = { basis: string; supports: Support[]; after?: BookClassificationCursor };

// This is private Zone page work. Persist locators only, never a label, fact body or access decision.
const id = Type.String({ minLength: 36, maxLength: 36 });
const property = Type.Union([Type.Literal('schema:keywords'), Type.Literal('schema:genre')]);
const key = Type.Object({
  subject: id,
  property: Type.Union([property, Type.Literal('skos:inScheme')]),
  slot: id,
  candidate: id,
});
const prepared = Type.Object({
  basis: Type.String(),
  supports: Type.Array(
    Type.Object({
      property,
      work: id,
      concept: id,
      scheme: id,
      slot: id,
      candidate: id,
      schemeSlot: id,
      membership: id,
      source: Type.Integer({ minimum: 0, maximum: 31 }),
    }),
    { maxItems: perProperty * 2 },
  ),
  after: Type.Optional(Type.Object({ work: Type.Optional(key), scheme: Type.Optional(key) })),
});

function shortlist(rows: Support[]) {
  const groups = new Map<string, Support>();
  const compare = (a: string, b: string) => (a === b ? 0 : a < b ? -1 : 1);
  for (const row of rows) groups.set([row.property, row.concept, row.scheme].join('/'), row);
  return (['schema:keywords', 'schema:genre'] as const).flatMap((name) =>
    [...groups.values()]
      .filter((row) => row.property === name)
      .sort((a, b) => compare(a.concept, b.concept) || compare(a.scheme, b.scheme))
      .slice(0, perProperty),
  );
}

/** The Union supplies its own settled ID frontier. The association and scheme frontiers remain
 * inside those rows until both are exhausted. Only the smallest distinct native keys can survive
 * the next merge, irrespective of how often a work or its statement occurs.
 */
export async function advanceBookClassifications(
  input: Pick<Input, 'node' | 'position' | 'languages'>,
  membership: ZoneMembership,
  source: Pick<Source, 'generation' | 'page' | 'disclose' | 'windowSize'>,
  remaining: () => number,
): Promise<Result> {
  const { node, position } = input;
  const name = 'book-classification/' + node;
  const generation = await source.generation();
  const basis = zoneDigest({ membership: membership.basis, node, generation, languages: input.languages ?? [] });
  const saved = position.reads[name];
  const prior =
    saved && 'book' in saved && Value.Check(prepared, saved.book) && saved.book.basis === basis
      ? saved.book
      : undefined;
  const book: Preparation = prior ? structuredClone(prior) : { basis, supports: [] };
  let cursor: ZoneUnionPosition = prior && saved ? structuredClone(saved) : initialUnionPosition(membership.basis);

  function retained() {
    return { ...cursor, book };
  }
  function progress(): Result {
    const next = retained();
    if (saved && zoneDigest(saved) === zoneDigest(next)) return zoneUnavailable();
    position.reads[name] = next;
    return { status: 202 };
  }

  if (cursor.rows.length < source.windowSize && !cursor.exhausted) {
    const step = await advanceZoneUnion(membership, cursor, source.windowSize, remaining);
    cursor = step.position;
    if (!step.complete) {
      if (!step.advanced) return zoneUnavailable();
      return progress();
    }
  }
  if (cursor.rows.length) {
    // Two keyed ranges per work, then at most one per distinct Concept, including lookahead.
    if (remaining() < 3 * source.windowSize * (source.windowSize + 1)) return progress();
    const owners = new Map(cursor.rows.map((row) => [row.id, row.source]));
    const page = await source.page([...owners.keys()], book.after ?? {});
    const current = page.supports.map((support) => {
      const owner = owners.get(support.work);
      if (owner === undefined) return zoneUnavailable();
      return { ...support, source: owner };
    });
    book.supports = shortlist([...book.supports, ...current]);
    if (page.next) {
      book.after = page.next;
      return progress();
    }
    delete book.after;
    cursor.rows = [];
    if (!cursor.exhausted) return progress();
  }

  // A retained witness can have become private while another work or another page read was pending.
  // Restart on a lost witness: another work or another statement may still supply this exact group.
  function restart(): Result {
    cursor = initialUnionPosition(membership.basis);
    book.supports = [];
    return progress();
  }
  const works = new Map(book.supports.map(({ work, source }) => [work, source]));
  for (const [work, owner] of works) {
    const match = await membership.contains(work, cursor.pending?.subject === work ? cursor.pending : undefined, owner);
    if (match.value === false) return restart();
    if (match.value === 'not_proven') {
      if (match.pending) cursor.pending = match.pending;
      return progress();
    }
    if (cursor.pending?.subject === work) delete cursor.pending;
  }
  const verified = await source.disclose(book.supports);
  if (verified.length !== book.supports.length || (await source.generation()) !== generation) return restart();
  position.reads[name] = retained();
  return {
    status: 200,
    entries: verified.map(({ support: { property, scheme, concept }, label }) => ({
      node,
      property,
      scheme,
      concept,
      label,
    })),
  };
}

function producer(dependencies: ZoneSourceDependencies, input: Base & { languages?: readonly string[] | undefined }) {
  return bookClassificationSource({
    ...dependencies,
    actor: input.actor,
    deadline: input.deadline,
    work: input.work,
    releaseDigest: input.sources.releaseDigest,
    languages: input.languages,
  });
}

async function admitted<T>(base: Base, operation: () => Promise<T>): Promise<T> {
  requireAccessDeadline(base.deadline);
  base.work.select('book-classification', 'id', 2 * perProperty);
  try {
    const result = await operation();
    requireAccessDeadline(base.deadline);
    return result;
  } catch (error) {
    if (error instanceof SearchOperationError) throw new ProblemError(error.code);
    throw error;
  }
}

/** Only the configured Book TypeList predicate is accepted; the admitted sources and release
 * are the same ones passed to the native ordered list. Never derive groups from its visible rows.
 */
export function readBookClassifications(dependencies: ZoneSourceDependencies, input: Input): Promise<Result> {
  return admitted(input, async () => {
    const filter = parseFilter(input.filter);
    const clauses = 'and' in filter ? filter.and : [filter];
    if (!clauses.some((node) => 'type' in node && node.type.in.length === 1 && node.type.in[0] === 'schema:Book'))
      throw new ProblemError('unsupported_query');
    const membership = await createZoneMembership(dependencies, {
      actor: input.actor,
      at: input.at,
      deadline: input.deadline,
      sources: input.sources,
      work: input.work,
      order: 'id',
      filter,
    });
    return advanceBookClassifications(
      input,
      membership,
      producer(dependencies, input),
      () => input.work.allowance().remaining.candidateKeys,
    );
  });
}

/** Reauthorize a restored selection by identity. Never infer the scheme from text or require that
 * it still ranks among the first eight groups.
 */
export function validateBookSelections(
  dependencies: ZoneSourceDependencies,
  input: Base & { selections: readonly BookClassificationSelection[] },
): Promise<void> {
  return admitted(input, async () => {
    const source = producer(dependencies, input);
    const generation = await source.generation();
    if (!(await source.validate(input.selections))) throw new ProblemError('not_found');
    if (generation !== (await source.generation())) return zoneUnavailable();
  });
}
