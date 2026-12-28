import {
  COLLECTION_PLAN_LIMIT,
  type PresentedReadingDestination,
  type ReadingDestination,
} from '@rezics/operations/resource';
import { t } from 'elysia';
import { Compile } from 'typebox/compile';
import { ProblemError } from '../http/problem-error.ts';
import { memoizedValue } from '../memoized.ts';
import type { Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { readChapterDestinations } from '../semantic/chapter-destinations.ts';
import type { MemberDependencies } from './member-target.ts';

const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
const reference = t.Object({ id, statement: id }, closed);
const fields = {
  context: id,
  holderId: id,
  statement: id,
  series: t.Optional(reference),
  language: t.Optional(t.String({ pattern: '^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?$' })),
  languageStatement: t.Optional(id),
  origin: t.Optional(reference),
};

export const destinationSchema = t.Object(fields, closed);
const text = t.Union([t.String(), t.Null()]);
export const presentedDestinationSchema = t.Union([
  t.Object({ state: t.Literal('unavailable') }, closed),
  t.Object(
    {
      ...fields,
      state: t.Literal('available'),
      holderTitle: text,
      position: text,
      originUnavailable: t.Optional(t.Literal(true)),
    },
    closed,
  ),
]);

export type PlanStop = { subjectId: string; destination: ReadingDestination; note?: string | null };
export function planSchema() {
  return memoizedValue(planSchema, () =>
    t.Array(
      t.Object({ subjectId: id, destination: destinationSchema, note: t.Optional(text) }, closed),
      { minItems: 1, maxItems: COLLECTION_PLAN_LIMIT },
    ),
  );
}

function validator() {
  return memoizedValue(validator, () => Compile(destinationSchema));
}

export function destinationOf(input: unknown): ReadingDestination {
  if (
    !validator().Check(input) ||
    (input.language === undefined) !== (input.languageStatement === undefined) ||
    [
      input.context,
      input.holderId,
      input.statement,
      ...(input.series ? [input.series.id, input.series.statement] : []),
      ...(input.languageStatement ? [input.languageStatement] : []),
      ...(input.origin ? [input.origin.id, input.origin.statement] : []),
    ].some((id) => routeOf(id) === null)
  )
    throw new ProblemError('invalid_request');
  return input;
}

export function parsePlan(input: readonly PlanStop[], note: (input: unknown) => string | null) {
  if (!Array.isArray(input) || !input.length || input.length > COLLECTION_PLAN_LIMIT)
    throw new ProblemError('invalid_request');
  return input.map((row: PlanStop) => {
    if (routeOf(row?.subjectId) === null) throw new ProblemError('invalid_request');
    return {
      subjectId: row.subjectId,
      destination: destinationOf(row.destination),
      note: row.note === undefined ? null : note(row.note),
    };
  });
}

/** Never persist a presentation, a missing-source indicator, or the viewer's private choice. */
export function copiedDestination(shown?: PresentedReadingDestination) {
  if (!shown) return undefined;
  if (shown.state !== 'available') throw new ProblemError('conflict');
  const { state: _state, holderTitle: _title, position: _position, originUnavailable: _lost, ...locator } = shown;
  return destinationOf(locator);
}

type Dependencies = MemberDependencies & { routeKey?: Uint8Array };
type Row = { id: string; subjectId: string | null; destination?: unknown };

export async function discloseDestinations(
  deps: Dependencies,
  viewer: Actor,
  rows: readonly Row[],
  deadline: number,
  languages?: readonly string[],
  alsoFor?: Actor,
) {
  const selected = rows.flatMap((row) =>
    row.subjectId && row.destination != null
      ? [{ id: row.id, subjectId: row.subjectId, destination: destinationOf(row.destination) }]
      : [],
  );
  const result = new Map<string, PresentedReadingDestination>();
  if (!selected.length) return result;
  if (!deps.routeKey) throw new ProblemError('dependency_unavailable');
  const presented = await readChapterDestinations(
    { ...deps, actor: viewer, routeKey: deps.routeKey, deadline },
    selected,
    languages,
  );
  const second =
    alsoFor &&
    (await readChapterDestinations(
      { ...deps, actor: alsoFor, routeKey: deps.routeKey, deadline },
      selected,
      languages,
    ));
  selected.forEach(({ id }, i) => {
    const location = presented[i]!;
    const checked = second?.[i];
    if (location.state !== 'available' || (second && checked?.state !== 'available')) {
      result.set(id, { state: 'unavailable' });
    } else if (location.origin && checked?.state === 'available' && !checked.origin) {
      const { origin: _hidden, ...disclosed } = location;
      result.set(id, { ...disclosed, originUnavailable: true });
    } else result.set(id, location);
  });
  return result;
}

/** Source and placement must both still qualify for a fresh intent. A replay never recreates a withdrawn step. */
export async function requireDestinations(
  deps: Dependencies,
  viewer: Actor,
  stops: readonly PlanStop[],
  deadline: number,
) {
  if (!deps.routeKey) throw new ProblemError('dependency_unavailable');
  const rows = await readChapterDestinations({ ...deps, actor: viewer, routeKey: deps.routeKey, deadline }, stops);
  if (rows.some((row) => row.state !== 'available' || row.originUnavailable)) throw new ProblemError('not_found');
}

export async function previewPlan(
  deps: Dependencies,
  actor: Actor,
  input: readonly PlanStop[],
  deadline: number,
  languages: readonly string[],
) {
  const stops = parsePlan(input, () => null);
  if (!deps.routeKey) throw new ProblemError('dependency_unavailable');
  const rows = await readChapterDestinations({ ...deps, actor, routeKey: deps.routeKey, deadline }, stops, languages);
  return { members: stops.map(({ subjectId }, i) => ({ subjectId, destination: rows[i]! })) };
}
