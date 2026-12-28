import type { ChapterFacetQuery, ChapterQuery, ChapterSearchPage } from '@rezics/composition/chapter-discovery';
import type { Release } from '@rezics/definitions';
import { readNativeSpoilerLevel } from '@rezics/filter';
import { accessCheck } from '../request/access.ts';
import { partitionReadClients } from '../database/pool.ts';
import { ProblemError } from '../http/problem.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { SessionComponent } from '../tokens/session.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';
import { readCurrentSubjectSummaries } from './current-subject-summaries.ts';
import { subjectReadEligibility, relatedReadEligibility } from './eligibility.ts';
import type { Statement, Snak } from './item.ts';
import { listSubjectLinks, listSubjectRelations, currentRelationStatements } from './links.ts';
import { positionKey } from './link-keys.ts';
import { waitForSubjectBatchLinks } from './link-freshness.ts';
import { refreshStatementReaderAuthorization } from './statement-disclosure.ts';
import { requireRelationRanges } from './relation-receiver-coverage.ts';
import { withReadTransaction } from './read.ts';
import {
  canBatchSummaryDecisions,
  prepareSummaryDecisions,
  summaryAuthorization,
  type SubjectSummary,
  type SummaryReaderDependencies,
} from './summaries.ts';
import lookupFacts from './chapter-discovery-facts.sql';
import lookupMembers from './chapter-discovery-members.sql';
import lookupReadings from './chapter-discovery-readings.sql';

export type DiscoveryQuery = ChapterQuery | ChapterFacetQuery;
export type DiscoveryReader = SummaryReaderDependencies & {
  subject: string;
  query: DiscoveryQuery;
  tokens: KeyRing;
  release: Release;
  releasePin: string;
  seen: readonly SessionComponent[];
  record: (component: SessionComponent) => void;
  clock: () => Date;
};
export type Row = ChapterSearchPage['items'][number];
export type Locator = { holder: string; statement: string; volume?: string };
export type Frontier = { volumeCursor?: string; chapterCursor?: string; resume?: string };
type Point = { subject: string; property: string; statement: string };
export const chapters = 'rezics:chapter';
export const kind = 'rezics:chapterKind';
export const appearance = 'schema:character';
export const keyword = 'schema:keywords';
export const reading = 'rezics:hostedChapter';
const membership = 'wdt:P179';
const empty = '00000000-0000-0000-0000-000000000000';
const maxFacts = 1200;

export function value(part: Pick<Snak, 'value'>) {
  return part.value.type === 'value' && typeof part.value.content === 'string' ? part.value.content : undefined;
}

export function qualifiers(statement: Statement, property: string) {
  return statement.qualifiers.flatMap((part) => (part.property.id === property ? [value(part)] : []));
}

export function visible(statement: Statement, threshold: number) {
  if (statement.rank === 'deprecated') return false;
  for (const q of statement.qualifiers) {
    if (q.property.id !== 'rezics:spoilerLevel') continue;
    const level = q.value.type === 'value' ? readNativeSpoilerLevel(q.value.content) : null;
    if (level === null || Number(level) > threshold) return false;
  }
  return true;
}

function options(reader: DiscoveryReader, subject: string) {
  const { pool, actor, access, deadline, release, releasePin, routeKey, seen, query } = reader;
  const route = routeOf(subject);
  if (route === null) throw new ProblemError('invalid_request');
  const authorization = () =>
    accessCheck(
      access,
      actor,
      'subject:read',
      { route, id: subject, eligibility: subjectReadEligibility({ route, id: subject }) },
      { pool, deadline },
    );
  const authorizeSummary = summaryAuthorization(
    (id, batch) => {
      const target = { id, route: routeOf(id)! };
      return accessCheck(
        access,
        actor,
        'subject:read',
        { ...target, eligibility: relatedReadEligibility(target, batch) },
        { pool, deadline },
      );
    },
    canBatchSummaryDecisions(reader) ? () => prepareSummaryDecisions(reader) : undefined,
  );
  return {
    routeKey,
    subject,
    context: query.context,
    deadline,
    release,
    releasePin,
    seen,
    languages: query.languages,
    prepareAuthorization: authorization,
    authorizeSummary,
  };
}

type Checkpoint = NonNullable<ChapterQuery['through']>;

/** A printed label alone cannot select a stop. Confirm this exact disclosed statement on every request. */
export async function confirmCheckpoint(reader: DiscoveryReader, through: Checkpoint) {
  const { query, subject, pool, tokens } = reader;
  if (
    query.scope.kind !== 'catalogue' ||
    query.spoilerThreshold !== 0 ||
    query.text ||
    query.filter ||
    query.placementKinds ||
    query.characters?.match !== 'all' ||
    routeOf(through.subject) === null ||
    routeOf(through.statement) === null ||
    reader.release.properties[chapters]?.relation?.order !== 'position'
  )
    throw new ProblemError('unsupported_query');
  const opts = options(reader, subject);
  const page = await listSubjectRelations(pool, tokens, {
    ...opts,
    authorize: await opts.prepareAuthorization(),
    property: chapters,
    limit: 1,
    start: through,
  });
  reader.record(page.component);
  if (!page.freshness.caught_up) throw new ProblemError('semantic_not_ready');
  const row = page.relations[0];
  if (
    row?.summary?.type !== 'schema:Chapter' ||
    row.summary.id !== through.subject ||
    row.target !== through.subject ||
    row.statement.id !== through.statement ||
    !visible(row.statement, 0) ||
    positionKey(position(row.statement).position) !== positionKey(through.position)
  )
    throw new ProblemError('not_found');
}

/** Recheck the current position even for witnesses carried over by a preparation cursor. */
export function withinCheckpoint(row: Row, through: Checkpoint) {
  const key = positionKey(row.placement.position);
  const end = positionKey(through.position);
  if (key !== end) return key < end;
  if (row.chapter.id !== through.subject) return row.chapter.id < through.subject;
  return row.placement.statement <= through.statement;
}

/** Walk one native page, preserving both levels of the ordered series directory. */
export async function sourceWindow(reader: DiscoveryReader, start: Frontier, viaVolumes: boolean) {
  const { tokens, pool, query, subject } = reader;
  let holder = subject;
  let volume: string | undefined;
  let following: Frontier | undefined;
  if (viaVolumes) {
    const opts = options(reader, subject);
    const page = await listSubjectLinks(pool, tokens, {
      ...opts,
      authorize: await opts.prepareAuthorization(),
      property: membership,
      limit: 1,
      includeLabels: true,
      ...(start.volumeCursor ? { cursor: start.volumeCursor } : {}),
    });
    reader.record(page.component);
    if (!page.freshness.caught_up) throw new ProblemError('semantic_not_ready');
    if (page.next) following = { volumeCursor: page.next };
    const link = page.links[0];
    if (
      !link?.assertion ||
      !link.summary ||
      !visible(link.assertion, query.spoilerThreshold) ||
      !reader.release.types[link.summary.type]?.properties.includes(chapters)
    )
      return { points: [], next: following };
    volume = link.statement;
    holder = link.subject;
  }
  const opts = options(reader, holder);
  const through = 'through' in query ? query.through : undefined;
  const first = through && !start.chapterCursor;
  const page = await listSubjectRelations(pool, tokens, {
    ...opts,
    authorize: await opts.prepareAuthorization(),
    property: chapters,
    limit: query.scope.kind === 'hosted' ? 12 : first ? 63 : 64,
    ...(through ? { descending: true, ...(first ? { start: through } : {}) } : {}),
    ...(start.chapterCursor ? { cursor: start.chapterCursor } : {}),
  });
  reader.record(page.component);
  if (!page.freshness.caught_up) throw new ProblemError('semantic_not_ready');
  const points: Locator[] = page.relations.flatMap((r) =>
    r.summary?.type === 'schema:Chapter' && r.target === r.summary.id && visible(r.statement, query.spoilerThreshold)
      ? [{ holder, statement: r.statement.id, ...(volume ? { volume } : {}) }]
      : [],
  );
  if (first) points.unshift({ holder, statement: through.statement });
  const begin = start.resume ? points.findIndex((p) => p.statement === start.resume) : 0;
  if (begin < 0) throw new ProblemError('invalid_request');
  const next: Frontier | undefined = page.next
    ? { ...(start.volumeCursor ? { volumeCursor: start.volumeCursor } : {}), chapterCursor: page.next }
    : following;
  return { points: points.slice(begin), next };
}

export async function currentChapterStatements(
  reader: SummaryReaderDependencies & { query: Pick<ChapterQuery, 'context' | 'spoilerThreshold'> },
  entries: readonly Point[],
) {
  const all = new Map<string, Statement>();
  for (let i = 0; i < entries.length; i += 100) {
    const slice = entries.slice(i, i + 100);
    const anchor = slice[0]!;
    const result = await currentRelationStatements(
      reader.pool,
      slice,
      reader.query.context,
      reader.routeKey,
      reader.deadline,
      { route: routeOf(anchor.subject)!, subject: anchor.subject, property: anchor.property, inbound: false },
    );
    for (const [key, statement] of result)
      if (visible(statement, reader.query.spoilerThreshold)) all.set(key, statement);
  }
  return all;
}

export async function summaries(
  reader: SummaryReaderDependencies & { query: Pick<ChapterQuery, 'languages'> },
  ids: Iterable<string>,
) {
  const selected = [...new Set(ids)];
  const values = new Map<string, SubjectSummary>();
  const check: (() => Promise<void>)[] = [];
  for (let i = 0; i < selected.length; i += 100) {
    const batch = await readCurrentSubjectSummaries(reader, selected.slice(i, i + 100), {
      languages: reader.query.languages,
    });
    check.push(batch.verify);
    for (const [id, summary] of batch.summaries) if (summary) values.set(id, summary);
  }
  return {
    values,
    async verify() {
      for (const next of check) await next();
    },
  };
}

export function placementKey(p: Locator) {
  return [p.holder, p.volume ?? '', p.statement].join('/');
}
function position(fact: Statement) {
  const parts = qualifiers(fact, 'schema:position');
  return parts.length === 1 && parts[0] ? { position: parts[0] } : {};
}

export type Placement = { point: Locator; row: Row; chapterKind?: string };

export async function placements(reader: DiscoveryReader, points: Locator[]) {
  const entries = new Map<string, Point>();
  for (const { holder, statement, volume } of points) {
    entries.set(statement, { subject: holder, property: chapters, statement });
    if (volume) entries.set(volume, { subject: holder, property: membership, statement: volume });
  }
  const facts = await currentChapterStatements(reader, [...entries.values()]);
  const subjects = new Set<string>();
  for (const p of points) {
    subjects.add(p.holder);
    const statement = facts.get(p.holder + '/' + p.statement);
    const target = statement && value(statement);
    if (target && routeOf(target) !== null) subjects.add(target);
  }
  const batch = await summaries(reader, subjects);
  const rows: Placement[] = [];
  for (const point of points) {
    const { holder, statement, volume } = point;
    const member = facts.get(holder + '/' + statement);
    const container = batch.values.get(holder);
    if (!member || container?.id !== holder || !reader.release.types[container.type]?.properties.includes(chapters))
      continue;
    const id = value(member);
    const chapter = id && batch.values.get(id);
    if (!chapter || chapter.type !== 'schema:Chapter' || chapter.id !== id) continue;
    const parent = volume ? facts.get(holder + '/' + volume) : undefined;
    if (volume ? !parent || value(parent) !== reader.subject : holder !== reader.subject) continue;
    const kinds = qualifiers(member, kind);
    const chapterKind = kinds.length === 1 ? kinds[0] : undefined;
    rows.push({
      point,
      ...(chapterKind && routeOf(chapterKind) !== null ? { chapterKind } : {}),
      row: {
        placement: { holder, statement, ...position(member) },
        chapter: { id: chapter.id, label: chapter.label ?? { value: '', language: 'und' } },
        ...(volume && parent
          ? {
              volume: {
                id: holder,
                statement: volume,
                label: container.label ?? { value: '', language: 'und' },
                ...position(parent),
              },
            }
          : {}),
        matched: { tags: [], characters: [] },
      },
    });
  }
  return { rows, verify: batch.verify };
}

/** Read all required predicates in bounded batches, then verify the selected native assertions.
 * A projection hit alone cannot expose a role, character name or chapter selection. */
export async function chapterFacts(reader: DiscoveryReader, rows: Placement[], properties: Set<string>) {
  const ids = [...new Set(rows.map((x) => x.row.chapter.id))];
  const indexed = new Map<string, { route: number; subject_id: string; property: string; filter_value: string }>();
  const want = (id: string, property: string, filter = empty) => {
    indexed.set([id, property, filter].join('/'), {
      route: routeOf(id)!,
      subject_id: id,
      property,
      filter_value: filter,
    });
  };
  for (const id of ids) for (const property of [keyword, appearance]) if (properties.has(property)) want(id, property);
  if (properties.has(appearance)) for (const { row } of rows) want(row.placement.holder, appearance, row.chapter.id);
  const requests = [...indexed.values()];
  const context = reader.query.context;
  const layers = context === GLOBAL_SUBJECT_CONTEXT ? [context] : [GLOBAL_SUBJECT_CONTEXT, context];
  const per = 256;
  const parameters = { per_property: per + 1, page_limit: maxFacts + 1 };
  if (!requests.length && !properties.has(reading)) return new Map<string, Statement[]>();
  // A successful holder seek cannot certify the projection of an edited chapter on another home.
  const subjects = [...new Set([...ids, ...rows.map((row) => row.point.holder)])];
  if (!subjects.length) return new Map<string, Statement[]>();
  if (!(await waitForSubjectBatchLinks(reader.pool, reader.seen, subjects, reader.deadline)))
    throw new ProblemError('semantic_not_ready');
  await refreshStatementReaderAuthorization();
  const candidates = await withReadTransaction(
    reader.pool,
    async (client) => {
      const homes = new Set(subjects.map((id) => partitionOf(routeOf(id)!)));
      await partitionReadClients(client, [...homes]);
      const ranges = requests.map((r) => ({
        route: r.route,
        subject: r.subject_id,
        property: r.property,
        inbound: false,
      }));
      for (let i = 0; i < ranges.length; i += 100) await requireRelationRanges(client, ranges.slice(i, i + 100));
      const found = requests.length ? await lookupFacts.run(client, { ...parameters, requests, contexts: layers }) : [];
      if (properties.has(reading)) {
        const readings = await lookupReadings.run(client, {
          ...parameters,
          requests: ids.map((subject_id) => ({ route: routeOf(subject_id)!, subject_id })),
        });
        const members = await lookupMembers.run(client, {
          ...parameters,
          contexts: layers,
          requests: [
            ...new Map(
              rows.map(({ row }) => [
                row.placement.holder + '/' + row.chapter.id,
                {
                  route: routeOf(row.placement.holder)!,
                  subject_id: row.placement.holder,
                  chapter_id: row.chapter.id,
                },
              ]),
            ).values(),
          ],
        });
        return [...found, ...readings, ...members];
      }
      return found;
    },
    reader.deadline,
  );
  // Do not turn an exceeded expansion budget into a negative match.
  if (candidates.length > maxFacts) throw new ProblemError('unsupported_query');
  const unique = new Map<string, Point>();
  const counts = new Map<string, number>();
  for (const { subject, property, statement } of candidates) {
    if (!subject || !statement || !property) throw new ProblemError('semantic_not_ready');
    const key = subject + '/' + property;
    const n = (counts.get(key) ?? 0) + 1;
    if (n > per) throw new ProblemError('unsupported_query');
    counts.set(key, n);
    unique.set(subject + '/' + statement, { subject, property, statement });
  }
  const facts = await currentChapterStatements(reader, [...unique.values()]);
  const result = new Map<string, Statement[]>();
  for (const { subject, statement } of unique.values()) {
    const adopted = facts.get(subject + '/' + statement);
    if (!adopted) continue;
    const list = result.get(subject) ?? [];
    list.push(adopted);
    result.set(subject, list);
  }
  return result;
}
