import { catalogueWebUrl } from '@rezics/definitions/contract';
import type { PresentedReadingDestination, ReadingDestination } from '@rezics/operations/resource';
import { ProblemError } from '../http/problem-error.ts';
import { chapters, currentChapterStatements, qualifiers, summaries, value } from './chapter-discovery-source.ts';
import { authorizedContextMetadata } from './context-lifecycle-read.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';
import { effectiveRelease } from './definition-release-read.ts';
import type { Statement } from './item.ts';
import { readStatementAs, withPublicStatementReader } from './statement-disclosure.ts';
import type { SummaryReaderDependencies } from './summaries.ts';

type Stop = { subjectId: string; destination: ReadingDestination };
type Point = { subject: string; property: string; statement: string };
const membership = 'wdt:P179';
const adaptation = 'rezics:featuresWork';
const publicationLanguage = 'schema:inLanguage';

function citedAdaptation(fact: Statement) {
  const uses = fact.qualifiers.filter((q) => q.property.id === 'rezics:workUse');
  return (
    uses.length === 1 &&
    uses[0]?.property.data_type === 'string' &&
    value(uses[0]) === 'adaptation' &&
    !fact.qualifiers.some((q) => q.property.id === 'rezics:versionConstraint' || q.property.id === 'wdt:P518') &&
    fact.references.some((reference) =>
      reference.parts.some((part) => part.property.data_type === 'url' && catalogueWebUrl(value(part))),
    )
  );
}

/** One Context's exact points, independent of the holder's length, ordering and the number of repeated uses. */
async function readPoints(deps: SummaryReaderDependencies, context: string, stops: Stop[]) {
  const points = new Map<string, Point>();
  const add = (subject: string, property: string, statement: string) =>
    points.set([subject, property, statement].join('/'), { subject, property, statement });
  for (const { destination: d } of stops) {
    add(d.holderId, chapters, d.statement);
    if (d.series) add(d.holderId, membership, d.series.statement);
    if (d.languageStatement) add(d.holderId, publicationLanguage, d.languageStatement);
    if (d.origin) add(d.origin.id, adaptation, d.origin.statement);
  }
  const facts = await currentChapterStatements({ ...deps, query: { context, spoilerThreshold: 0 } }, [
    ...points.values(),
  ]);
  return (subject: string, property: string, statement: string, expected: string) => {
    const fact = facts.get(subject + '/' + statement);
    if (
      fact?.id === statement &&
      fact.property.id === property &&
      fact.property.data_type === (property === publicationLanguage ? 'string' : 'wikibase-item') &&
      value(fact) === expected
    )
      return fact;
    return undefined;
  };
}

async function resolve(
  deps: SummaryReaderDependencies,
  stops: readonly Stop[],
  languages: readonly string[],
): Promise<PresentedReadingDestination[]> {
  const groups = Map.groupBy(stops, (stop) => stop.destination.context);
  const contexts = [...groups.keys()].filter((id) => id !== GLOBAL_SUBJECT_CONTEXT);
  const available = async () => {
    const permitted = new Set([GLOBAL_SUBJECT_CONTEXT]);
    if (contexts.length) {
      const rows = await authorizedContextMetadata(deps, { actor: deps.actor, deadline: deps.deadline, ids: contexts });
      for (const row of rows) if (row.state === 'active') permitted.add(row.id);
    }
    return permitted;
  };
  const permitted = await available();
  const subjects = new Set<string>();
  for (const { subjectId, destination: d } of stops) {
    if (!permitted.has(d.context)) continue;
    subjects.add(subjectId);
    subjects.add(d.holderId);
    if (d.series) subjects.add(d.series.id);
    if (d.origin) subjects.add(d.origin.id);
  }
  const observed = await summaries({ ...deps, query: { languages: [...languages] } }, subjects);
  const exact = (id: string) => {
    const summary = observed.values.get(id);
    return summary?.id === id ? summary : undefined;
  };
  const checks: (() => Promise<void>)[] = [observed.verify];
  const resolved = new Map<Stop, PresentedReadingDestination>();
  for (const [context, group] of groups) {
    if (!permitted.has(context)) continue;
    const active = await effectiveRelease(deps.pool, context, false, deps.deadline);
    if (!active) continue;
    const point = await readPoints(deps, context, group);
    for (const stop of group) {
      const { subjectId, destination: d } = stop;
      const holder = exact(d.holderId);
      const location = point(d.holderId, chapters, d.statement, subjectId);
      if (
        !location ||
        !holder ||
        !active.release.types[holder.type]?.properties.includes(chapters) ||
        exact(subjectId)?.type !== 'schema:Chapter' ||
        (d.series &&
          (!exact(d.series.id)?.types.includes('schema:CreativeWorkSeries') ||
            !point(d.holderId, membership, d.series.statement, d.series.id))) ||
        (d.language &&
          (!d.languageStatement || !point(d.holderId, publicationLanguage, d.languageStatement, d.language)))
      )
        continue;
      const positions = qualifiers(location, 'schema:position');
      const { origin, ...destination } = d;
      const source = origin && point(origin.id, adaptation, origin.statement, subjectId);
      const sourceType = origin && exact(origin.id)?.type;
      const cited =
        source && (sourceType === 'schema:Episode' || sourceType === 'schema:Movie') && citedAdaptation(source);
      resolved.set(stop, {
        state: 'available',
        ...destination,
        holderTitle: holder.label?.value ?? null,
        position: positions.length === 1 ? (positions[0] ?? null) : null,
        ...(origin && (cited ? { origin } : { originUnavailable: true as const })),
      });
    }
    checks.push(async () => {
      const current = await effectiveRelease(deps.pool, context, false, deps.deadline);
      if (!current || current.digest !== active.digest || current.head !== active.head)
        throw new ProblemError('semantic_not_ready');
    });
  }
  for (const check of checks) await check();
  const current = await available();
  return stops.map((stop) =>
    current.has(stop.destination.context) && resolved.has(stop) ? resolved.get(stop)! : { state: 'unavailable' },
  );
}

/** Library supplies exact occurrence order. A missing source cannot invalidate a separately visible placement. */
export function readChapterDestinations(
  deps: SummaryReaderDependencies,
  stops: readonly Stop[],
  languages: readonly string[] = [],
) {
  if (stops.length > 100) throw new RangeError('Chapter destinations accept at most 100 placements');
  const read = () => resolve(deps, stops, languages);
  return deps.actor.kind === 'account'
    ? readStatementAs(deps.pool, deps.access, deps.actor, deps.deadline, read)
    : withPublicStatementReader(read);
}
