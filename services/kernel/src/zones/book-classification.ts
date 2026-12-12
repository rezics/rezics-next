import type { BookFilter } from '@rezics/composition';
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
  membership?: ZoneMembership;
  replay?: boolean;
  node: string;
  filter: FilterDocument;
  position: ZonePagePosition;
  languages?: readonly string[] | undefined;
  filters?: readonly BookFilter[] | undefined;
};

export type BookClassificationEntry = BookClassificationSelection & { node: string; label: string };
type Progress = { status: 202 };
type Result = Progress | { status: 200; entries: BookClassificationEntry[] };
export type PreparedBookClassifications = { status: 'prepared'; disclose(): Promise<Result> };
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

function groupKey({ property, concept, scheme }: BookClassificationSelection) {
  return [property, concept, scheme].join('/');
}

function shortlist(rows: Support[], selected: ReadonlySet<string>) {
  const groups = new Map<string, Support>();
  for (const row of rows) groups.set(groupKey(row), row);
  return (['schema:keywords', 'schema:genre'] as const).flatMap((name) => {
    const keys = [...groups.keys()].filter((key) => groups.get(key)!.property === name).sort();
    // Reserve places only for witnessed selections. Keep native order stable when a shortcut is toggled.
    const chosen = keys.filter((key) => selected.has(key)).slice(0, perProperty);
    const rest = keys.filter((key) => !selected.has(key)).slice(0, perProperty - chosen.length);
    return [...chosen, ...rest].sort().map((key) => groups.get(key)!);
  });
}

/** The Union supplies its own settled ID frontier. The association and scheme frontiers remain
 * inside those rows until both are exhausted. Retain the first distinct native keys among selected
 * groups, then other groups, irrespective of how often a work or its statement occurs.
 */
async function prepareBookClassifications(
  input: Pick<Input, 'node' | 'position' | 'languages' | 'filters' | 'replay'>,
  membership: ZoneMembership,
  source: Pick<Source, 'generation' | 'page' | 'disclose' | 'windowSize'>,
  remaining: () => number,
): Promise<Progress | PreparedBookClassifications> {
  const { node, position } = input;
  const name = 'book-classification/' + node;
  const generation = await source.generation();
  const selected = new Set(input.filters?.filter((filter) => filter.node === node).map(groupKey));
  const basis = zoneDigest({
    membership: membership.basis,
    node,
    generation,
    languages: input.languages ?? [],
    selected: [...selected].sort(),
  });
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
  function progress(): Progress {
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
    book.supports = shortlist([...book.supports, ...current], selected);
    if (page.next) {
      book.after = page.next;
      return progress();
    }
    delete book.after;
    cursor.rows = [];
    if (!cursor.exhausted) return progress();
  }

  // A sibling read can still issue 202. Keep only the completed scan's locators in that case.
  position.reads[name] = retained();
  return { status: 'prepared', disclose };

  // Restart on a lost witness. Another work or statement can still support the group.
  function restart(): Progress {
    cursor = initialUnionPosition(membership.basis);
    book.supports = [];
    return progress();
  }
  async function disclose(): Promise<Result> {
    const works = new Map(book.supports.map(({ work, source }) => [work, source]));
    for (const [work, owner] of works) {
      const match = await membership.contains(
        work,
        cursor.pending?.subject === work ? cursor.pending : undefined,
        owner,
      );
      if (match.value === false) return restart();
      if (match.value === 'not_proven') {
        // A replay cannot retain new work. Uncertain membership cannot invalidate the old window.
        if (input.replay) return zoneUnavailable();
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
}

export async function advanceBookClassifications(
  ...args: Parameters<typeof prepareBookClassifications>
): Promise<Result> {
  const step = await prepareBookClassifications(...args);
  return step.status === 202 ? step : step.disclose();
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
export function readBookClassifications(
  dependencies: ZoneSourceDependencies,
  input: Input,
  mode: 'prepare',
): Promise<Result | PreparedBookClassifications>;
export function readBookClassifications(dependencies: ZoneSourceDependencies, input: Input): Promise<Result>;
export function readBookClassifications(
  dependencies: ZoneSourceDependencies,
  input: Input,
  mode?: 'prepare',
): Promise<Result | PreparedBookClassifications> {
  return admitted(input, async () => {
    const filter = parseFilter(input.filter);
    const clauses = 'and' in filter ? filter.and : [filter];
    if (!clauses.some((node) => 'type' in node && node.type.in.length === 1 && node.type.in[0] === 'schema:Book'))
      throw new ProblemError('unsupported_query');
    const membership =
      input.membership ??
      (await createZoneMembership(dependencies, {
        actor: input.actor,
        at: input.at,
        deadline: input.deadline,
        sources: input.sources,
        work: input.work,
        order: 'id',
        filter,
      }));
    const source = producer(dependencies, input);
    const remaining = () => input.work.allowance().remaining.candidateKeys;
    if (!mode) return advanceBookClassifications(input, membership, source, remaining);
    const step = await prepareBookClassifications(input, membership, source, remaining);
    if (step.status === 202) return step;
    // The caller may have selected another ledger entry while assembling the page.
    return { status: 'prepared' as const, disclose: () => admitted(input, step.disclose) };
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
