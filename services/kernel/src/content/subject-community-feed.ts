import { CommandUnavailableError } from '../command/command.ts';
import { readRealm } from '../community/realm.ts';
import { readSubjectCommunityRealmSources } from '../community/subject-community-realms.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { GLOBAL_CONTEXT } from '../semantic/contract/global-context.ts';
import {
  readSubjectCommunityQuotationKeys,
  readSubjectCommunityQuotations,
} from '../semantic/subject-community-quotations.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import type { AnchoredPosition, ReadContext } from './model.ts';
import page from './page-subject-community-candidates.sql';
import { ContentNotFoundError, discloseThreads, type ThreadView } from './reads.ts';
import { withSubjectDiscussionReadSnapshot } from './subject-discussion-read-connection.ts';
import { prepareSubjectThreadEntry } from './subject-entry.ts';
import { projectSubjectThreadCards, type SubjectThreadCardEntry } from './subject-threads-cards.ts';
import { prepareSubjectThreadContext, type SubjectThreadContext } from './subject-threads-context.ts';
import { selectSubjectThreadConversationActivity } from './subject-threads-conversation-activity.ts';
import type { SubjectThreadDependencies } from './subject-threads.ts';

export const subjectCommunityKinds = ['discussion', 'review', 'question'] as const;
export type SubjectCommunityKind = (typeof subjectCommunityKinds)[number];
export type SubjectCommunityRequest = Readonly<{
  kind: 'all' | SubjectCommunityKind | 'quotation';
  cursor?: string;
  limit: number;
}>;

export type SubjectCommunityKey = Readonly<{ id: string; publishedAt: string }>;
type CommunityEntry =
  | Readonly<{
      kind: SubjectCommunityKind;
      thread: SubjectThreadCardEntry;
      context: SubjectThreadContext;
      publishedAt: string;
    }>
  | Readonly<{ kind: 'quotation'; id: string; label: string | null; publishedAt: string }>;
type ThreadCandidate = SubjectCommunityKey & Readonly<{ source: 'thread'; placeId: string }>;
type QuotationCandidate = SubjectCommunityKey & Readonly<{ source: 'quotation' }>;
type Candidate = ThreadCandidate | QuotationCandidate;
type Position = Pick<Candidate, 'source' | 'id' | 'publishedAt'>;

const rawPageFactor = 4;
const minimumId = '00000000-0000-0000-0000-000000000000';
const preciseUtc = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/;

function lane(kind: SubjectCommunityKind, realmId?: string) {
  return {
    realm_id: realmId ?? null,
    realm_route: realmId ? routeOf(realmId) : null,
    kind: kind === 'question' ? 'discussion' : kind,
    question: kind === 'question',
  };
}

function sources(kind: SubjectCommunityRequest['kind'], realms: readonly string[]) {
  if (kind === 'quotation') return [];
  const kinds = kind === 'all' ? subjectCommunityKinds : [kind];
  return kinds.flatMap((value) => [
    lane(value),
    ...(value === 'question' ? [] : realms.map((realmId) => lane(value, realmId))),
  ]);
}

async function cursorAfter(
  dependencies: SubjectThreadDependencies,
  query: Readonly<{ scope: ListCursorBinding; cursor: string; epoch: number; now: Date }>,
): Promise<Position> {
  const decoded = await decodeListCursor(dependencies.tokens, query.scope, query.cursor, query.now);
  const [publishedAt, id, source] = decoded.ok ? decoded.after : [];
  if (
    !decoded.ok ||
    decoded.epoch !== query.epoch ||
    decoded.after.length !== 3 ||
    typeof publishedAt !== 'string' ||
    !preciseUtc.test(publishedAt) ||
    !Number.isFinite(Date.parse(publishedAt)) ||
    typeof id !== 'string' ||
    routeOf(id) === null ||
    (source !== 'thread' && source !== 'quotation')
  )
    throw new ProblemError('invalid_cursor');
  return { id, publishedAt, source };
}

function kindOf(thread: ThreadView): SubjectCommunityKind {
  return thread.question ? 'question' : thread.kind;
}

function admits(
  thread: ThreadView,
  candidate: ThreadCandidate,
  subjectId: string,
  kind: SubjectCommunityRequest['kind'],
  realms: ReadonlySet<string>,
) {
  const currentKind = kindOf(thread);
  return (
    thread.placeId === candidate.placeId &&
    thread.publishedAt !== undefined &&
    thread.publishedAt === candidate.publishedAt &&
    (thread.visibility === 'published' || thread.visibility === 'protected') &&
    thread.availability === 'available' &&
    thread.firstPost.availability === 'available' &&
    (thread.firstPost.visibility === 'published' || thread.firstPost.visibility === 'protected') &&
    (kind === 'all' || kind === currentKind) &&
    (thread.subjectIds.includes(subjectId) || (currentKind !== 'question' && realms.has(thread.placeId)))
  );
}

async function readPlace(
  dependencies: SubjectThreadDependencies,
  placeId: string,
  context: ReadContext,
): Promise<SubjectThreadContext['place']> {
  if (placeId === GLOBAL_CONTEXT) return { kind: 'global', id: placeId };
  const realm = await readRealm(dependencies, context.actor, placeId, { deadline: context.deadline });
  if (!realm) throw new ProblemError('dependency_unavailable');
  return {
    kind: 'realm',
    id: realm.realmId,
    title: realm.title,
    spaceId: realm.spaceId,
    headRevisionId: realm.headRevisionId,
  };
}

function newestFirst(left: Candidate, right: Candidate): number {
  if (left.publishedAt !== right.publishedAt) return left.publishedAt > right.publishedAt ? -1 : 1;
  if (left.id !== right.id) return left.id > right.id ? -1 : 1;
  return left.source === right.source ? 0 : left.source === 'quotation' ? -1 : 1;
}

function quotationKeys(candidates: readonly QuotationCandidate[]): SubjectCommunityKey[] {
  return candidates.map(({ id, publishedAt }) => ({ id, publishedAt }));
}

async function readThreadKeys(
  dependencies: SubjectThreadDependencies,
  subjectId: string,
  subjectRoute: number,
  context: ReadContext,
  input: SubjectCommunityRequest,
  realms: readonly string[],
  rawLimit: number,
  now: Date,
) {
  const subjectPartition = partitionOf(subjectRoute);
  const partitions = new Set([subjectPartition, ...realms.map((realm) => partitionOf(routeOf(realm)!))]);
  return withSubjectDiscussionReadSnapshot(dependencies.pool, context.deadline, async (client) => {
    const anchors = new Map<number, AnchoredPosition>();
    for (const partitionNo of partitions) {
      const partition = await readPartition(client, partitionNo);
      if (!partition) throw new CommandUnavailableError('deadline', partitionNo);
      if (partition.writeState === 'moved') throw new CommandUnavailableError('moved', partitionNo, partition.movedTo);
      anchors.set(partitionNo, { partition, epoch: partition.epoch, position: partition.position });
    }
    const anchor = anchors.get(subjectPartition)!;
    const scope: ListCursorBinding = {
      route: 'subject_community.list',
      viewer: context.actor.kind === 'account' ? context.actor.accountId : null,
      query: {
        subjectId,
        kind: input.kind,
        limit: input.limit,
        realms: realms.join(','),
        epochs: [...anchors].map(([partition, value]) => `${partition}:${value.epoch}`).join(','),
      },
    };
    const after = input.cursor
      ? await cursorAfter(dependencies, { scope, cursor: input.cursor, epoch: anchor.epoch, now })
      : null;
    if (input.kind === 'quotation') return { anchors: [...anchors.values()], anchor, scope, candidates: [], after };
    const parameters = {
      subject_route: subjectRoute,
      subject_id: subjectId,
      sources: JSON.stringify(sources(input.kind, realms)),
      after_at: after?.publishedAt ?? 'infinity',
      after_id: after?.id ?? minimumId,
      inclusive: after?.source === 'quotation',
      limit: rawLimit + 1,
    };
    const result = await client.query<(typeof page)['~reylo']['element']>(
      page.sql,
      page.params.map((name) => parameters[name as keyof typeof parameters]),
    );
    const candidates: ThreadCandidate[] = result.rows.map((row) => ({
      source: 'thread',
      id: row.thread_id,
      placeId: row.place_id!,
      publishedAt: row.published_at!,
    }));
    return { anchors: [...anchors.values()], anchor, scope, candidates, after };
  });
}

/** Pages a single bounded frontier across direct, Realm and quotation candidates. */
export async function listSubjectCommunity(
  dependencies: SubjectThreadDependencies,
  subjectId: string,
  context: ReadContext,
  input: SubjectCommunityRequest,
) {
  const subjectRoute = routeOf(subjectId);
  if (subjectRoute === null) throw new ContentNotFoundError();
  if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 20) throw new ProblemError('invalid_request');

  const subjectContext = await prepareSubjectThreadContext(
    dependencies,
    subjectId,
    GLOBAL_CONTEXT,
    'discussion',
    context,
  );
  const entryPage = await prepareSubjectThreadEntry(dependencies, subjectContext.initial, context);
  const realms =
    input.kind === 'question' || input.kind === 'quotation'
      ? []
      : await readSubjectCommunityRealmSources(dependencies, subjectId, context);
  const includedRealms = new Set(realms);
  const now = new Date(dependencies.cursorNow());
  const rawLimit = input.limit * rawPageFactor;
  const selected = await readThreadKeys(dependencies, subjectId, subjectRoute, context, input, realms, rawLimit, now);
  const quoteKeys =
    input.kind === 'all' || input.kind === 'quotation'
      ? await readSubjectCommunityQuotationKeys(
          dependencies.pool,
          subjectId,
          context.deadline,
          selected.after,
          rawLimit + 1,
        )
      : [];
  const candidates: Candidate[] = [
    ...selected.candidates,
    ...quoteKeys.map((key) => ({ ...key, source: 'quotation' as const })),
  ];
  candidates.sort(newestFirst);
  const threadKeys = new Map(selected.candidates.map((candidate) => [candidate.id, candidate]));
  const anchors = [...selected.anchors];
  const visible = new Map<string, ThreadView>();
  const visibleQuotes: QuotationCandidate[] = [];
  let processed = 0;
  async function observeThreads(ids: readonly string[], current: ReadContext) {
    const disclosed = await discloseThreads(dependencies, ids, current);
    return disclosed.map((observation, index) => {
      const candidate = threadKeys.get(ids[index]!);
      const thread = observation.value;
      if (thread && candidate && admits(thread, candidate, subjectId, input.kind, includedRealms)) return observation;
      return { ...observation, value: null };
    });
  }
  const scanCount = Math.min(candidates.length, rawLimit);
  while (processed < scanCount && visible.size + visibleQuotes.length < input.limit) {
    const size = Math.min(input.limit - visible.size - visibleQuotes.length, scanCount - processed);
    const batch = candidates.slice(processed, processed + size);
    const movedThreads = batch.flatMap((candidate) => (candidate.source === 'thread' ? [candidate.id] : []));
    const movedQuotes = batch.filter((candidate) => candidate.source === 'quotation');
    if (movedThreads.length) {
      for (const row of await observeThreads(movedThreads, context)) {
        anchors.push(row.anchor);
        if (row.value) visible.set(row.value.id, row.value);
      }
    }
    if (movedQuotes.length) {
      const admitted = await readSubjectCommunityQuotations(
        dependencies,
        subjectId,
        context,
        quotationKeys(movedQuotes),
      );
      visibleQuotes.push(...movedQuotes.filter((candidate) => admitted.has(candidate.id)));
    }
    processed += size;
  }

  const positions = new Map<string, SubjectThreadContext['place']>();
  for (const { placeId } of visible.values()) {
    if (!positions.has(placeId)) positions.set(placeId, await readPlace(dependencies, placeId, context));
  }
  const activity = await selectSubjectThreadConversationActivity(
    dependencies.pool,
    [...visible.keys()],
    context.deadline,
  );
  const projected = await projectSubjectThreadCards(
    dependencies,
    { observeThreads },
    [...visible.values()],
    context,
    activity,
    async () => {
      for (const [placeId, initial] of positions) {
        if (JSON.stringify(initial) !== JSON.stringify(await readPlace(dependencies, placeId, context)))
          throw new ProblemError('dependency_unavailable');
      }
    },
  );
  anchors.push(...projected.anchors);
  const entry = await entryPage.finish();
  anchors.push(...entry.anchors);
  if (input.kind !== 'question' && input.kind !== 'quotation') {
    const currentRealms = await readSubjectCommunityRealmSources(dependencies, subjectId, context);
    if (currentRealms.join(',') !== realms.join(',')) throw new ProblemError('dependency_unavailable');
  }
  const quotes = visibleQuotes.length
    ? await readSubjectCommunityQuotations(dependencies, subjectId, context, quotationKeys(visibleQuotes))
    : undefined;
  const current = await subjectContext.finish();
  const cards = new Map(projected.entries.map((thread) => [thread.id, thread]));
  const entries: CommunityEntry[] = [];
  for (const candidate of candidates.slice(0, processed)) {
    if (candidate.source === 'quotation') {
      const quote = quotes?.get(candidate.id);
      if (quote) entries.push(quote);
      continue;
    }
    const thread = cards.get(candidate.id);
    if (!thread) continue;
    entries.push({
      kind: kindOf(thread),
      thread,
      context: { subject: current.subject, place: positions.get(thread.placeId)!, kind: thread.kind },
      publishedAt: candidate.publishedAt,
    });
    cards.delete(candidate.id);
  }
  const last = candidates[processed - 1];
  return {
    anchors,
    entry: entry.entry,
    entries,
    next:
      last && processed < candidates.length
        ? await encodeListCursor(
            dependencies.tokens,
            selected.scope,
            { epoch: selected.anchor.epoch, after: [last.publishedAt, last.id, last.source] },
            now,
          )
        : null,
  };
}
