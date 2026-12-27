import type { Static } from 'typebox';
import { allowRealmRead } from '../community/realm.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import {
  READ_CLASSIFICATIONS_ACTION,
  classificationLabels,
  requireOpenDiscussionDirectory,
} from './classification-evidence.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import { admitGroup } from './access-port.ts';
import { prepareRealmRead, type ContentBoardDependencies } from './boards.ts';
import type { ReadContext } from './model.ts';
import {
  ContentNotFoundError,
  observeBoardRecords,
  readPublishedThreadOpeningMetadata,
  snapshot,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';
import { createRealmSubjectCandidates } from './realm-subject-candidates.ts';
import { observeRealmSubjectPopulation } from './realm-subject-lifecycle.ts';
import typeKeys from './realm-discussion-type-keys.sql';
import subjectKeys from './realm-discussion-subject-keys.sql';
import witnesses from './realm-discussion-witnesses.sql';
import {
  DIRECTORY_LIMIT,
  DISCUSSION_LIMIT,
  WITNESS_LIMIT,
  type RealmDiscussionSubjectsQuerySchema,
  type RealmDiscussionSubjectsResponseSchema,
  type PublicDiscussionSubjectsResponseSchema,
} from './realm-discussion-subject-schemas.ts';

const zero = '00000000-0000-0000-0000-000000000000';
const last = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
const anonymous = { kind: 'anonymous' } as const;
type Query = Static<typeof RealmDiscussionSubjectsQuerySchema>;
type Response = Static<typeof RealmDiscussionSubjectsResponseSchema>;
type Association = Awaited<ReturnType<typeof witnesses.run>>[number];

type Dependencies = ContentBoardDependencies & { routeKey: Uint8Array };

export function readRealmDiscussionSubjects(
  dependencies: Dependencies,
  realmId: string,
  context: ReadContext,
  query: Query,
): Promise<Response> {
  return linkedWindow(dependencies, realmId, context, query, 'private');
}

export async function readPublicDiscussionSubjects(
  dependencies: Dependencies,
  realmId: string,
  context: ReadContext,
  query: Query,
): Promise<Static<typeof PublicDiscussionSubjectsResponseSchema>> {
  const { coverage, types, subjects, selection, discussions, nextDirectoryCursor, nextThreadCursor } =
    await linkedWindow(dependencies, realmId, context, query, 'public');
  return {
    realmId,
    coverage,
    types,
    subjects,
    selection,
    discussions: discussions.map(({ id, title }) => ({ id, title })),
    nextDirectoryCursor,
    nextThreadCursor,
  };
}

async function linkedWindow(
  dependencies: Dependencies,
  realmId: string,
  context: ReadContext,
  query: Query,
  audience: 'public' | 'private',
) {
  const actor = context.actor;
  const route = routeOf(realmId);
  if (route === null) throw new ContentNotFoundError();
  if (audience === 'public') await requireOpenDiscussionDirectory(dependencies, context.deadline);
  else if (actor.kind !== 'account') throw new ProblemError('platform_closed');
  const { subjectId, subjectType } = query;
  if (subjectId && !subjectType) throw new ProblemError('invalid_request');
  if (query.threadCursor && !subjectId) throw new ProblemError('invalid_cursor');
  const now = new Date(dependencies.cursorNow());
  const openingContext = { ...context, authorRealmId: realmId };
  // Both the current caller and the unauthenticated public floor must admit the Realm.
  const checkRealm = async () => {
    const viewer = await prepareRealmRead(dependencies, actor, realmId, context.deadline);
    const publicly =
      actor.kind === 'anonymous' ? viewer : await prepareRealmRead(dependencies, anonymous, realmId, context.deadline);
    if (!viewer || !publicly) throw new ContentNotFoundError();
    return async (client: AccessClient) => {
      if (!(await allowRealmRead(viewer, client)) || (publicly !== viewer && !(await allowRealmRead(publicly, client))))
        throw new ContentNotFoundError();
    };
  };
  const store = createRealmSubjectCandidates(dependencies.pool);
  const observe = async () =>
    observeRealmSubjectPopulation(
      dependencies.pool,
      realmId,
      await store.observe(realmId, context.deadline),
      context.deadline,
    );
  const realm = await checkRealm();
  await snapshot(dependencies, realmId, context, realm);
  const population = await observe();
  // Directory progress survives switching Subjects. Thread progress never crosses a selection.
  const common = { realmId, subjectType: subjectType ?? null, revision: population.revision };
  const stream = audience === 'public' ? 'realm.publicDiscussionSubjects' : 'realm.discussionSubjects';
  const viewer = actor.kind === 'account' ? actor.accountId : null;
  const directoryBinding = {
    route: stream + '.type-subject-thread',
    viewer,
    query: common,
  };
  const threadBinding = {
    route: stream + '.thread',
    viewer,
    query: { ...common, subjectId: subjectId ?? null },
  };
  const cursor = async (binding: ListCursorBinding, size: number, token?: string) => {
    if (token === undefined) return null;
    const decoded = await decodeListCursor(dependencies.tokens, binding, token, now);
    if (!decoded.ok || decoded.after.length !== size || !decoded.after.every((v) => typeof v === 'string'))
      throw new ProblemError('invalid_cursor');
    return { epoch: decoded.epoch, keys: decoded.after as readonly string[] };
  };
  const [directory, thread] = await Promise.all([
    cursor(directoryBinding, 3, query.directoryCursor),
    cursor(threadBinding, 2, query.threadCursor),
  ]);

  // All seeks are inclusive. Save the first unexamined association, even inside a single hot group.
  const selected = await snapshot(dependencies, realmId, context, async (client) => {
    await realm(client);
    const scope = { route, realm_id: realmId };
    const [startType, startSubject, startThread] = directory?.keys ?? [];
    const keys = subjectType
      ? await subjectKeys.run(client, {
          ...scope,
          subject_type: subjectType,
          start_subject: startSubject ?? zero,
          limit: DIRECTORY_LIMIT + 1,
        })
      : await typeKeys.run(client, { ...scope, start_type: startType?.trimEnd() ?? '', limit: DIRECTORY_LIMIT + 1 });
    const find = (type: string, first: string, through: string, from: string, limit: number) =>
      witnesses.run(client, {
        ...scope,
        subject_type: type,
        start_subject: first,
        last_subject: through,
        start_thread: from,
        limit,
      });
    const groups: { type: string; rows: Association[] }[] = [];
    for (const [index, { value }] of keys.slice(0, DIRECTORY_LIMIT).entries()) {
      if (!value) throw new ProblemError('dependency_unavailable');
      const type = subjectType ?? value;
      const id = subjectType ? value : null;
      const rows = await find(
        type,
        id ?? (index === 0 ? (startSubject ?? zero) : zero),
        id ?? last,
        index === 0 ? (startThread ?? zero) : zero,
        WITNESS_LIMIT + 1,
      );
      groups.push({ type, rows });
    }
    const threads =
      subjectId && subjectType
        ? await find(subjectType, subjectId, subjectId, thread?.keys[0] ?? zero, DISCUSSION_LIMIT + 1)
        : [];
    // An empty resumed window can keep its name only through a freshly verified exact opening.
    const previous = thread?.keys[1];
    const anchor =
      subjectType && subjectId && previous && previous !== zero
        ? (await find(subjectType, subjectId, subjectId, previous, 1))[0]
        : undefined;
    return {
      groups,
      more: keys[DIRECTORY_LIMIT]?.value,
      threads,
      anchor: anchor?.thread_id === previous ? anchor : undefined,
    };
  });
  const epoch = selected.anchor.epoch;
  if ([directory, thread].some((position) => position && position.epoch !== epoch))
    throw new ProblemError('invalid_cursor');

  const { groups, more, threads, anchor } = selected.value;
  const raw = [
    ...groups.flatMap(({ rows }) => rows.slice(0, WITNESS_LIMIT)),
    ...threads.slice(0, DISCUSSION_LIMIT),
    ...(anchor ? [anchor] : []),
  ];
  const originals = [...new Set(raw.map((row) => row.subject_id))];
  const labels = await classificationLabels(dependencies, context, originals, audience);
  const names = new Map(labels.subjects.map((subject) => [subject.id, subject]));
  const identity = (id: string, type: string) => {
    const subject = names.get(id);
    return subject?.type === type ? subject : null;
  };
  const candidates = raw.filter(({ subject_id }) => labels.eligible.has(subject_id));
  const boards = await observeBoardRecords(dependencies, [...new Set(candidates.map((row) => row.board_id))], context);
  const visibleBoards = new Set(
    boards.records.flatMap(({ value }) =>
      value?.availability === 'available' &&
      value.visibility === 'published' &&
      value.purpose === 'discussion' &&
      value.realmId === realmId
        ? [value.id]
        : [],
    ),
  );
  const openings = new Map<string, NativePostMetadata>();
  const retained = new Map<string, Parameters<RetainContentRead<NativePostMetadata>>[0]>();
  for (const row of new Map(candidates.map((candidate) => [candidate.thread_id, candidate])).values()) {
    if (!visibleBoards.has(row.board_id)) continue;
    // Ordinary Board/Thread/opening/revision disclosure without loading the document body.
    const observed = await readPublishedThreadOpeningMetadata(
      dependencies,
      row.thread_id,
      openingContext,
      (current) => {
        retained.set(row.thread_id, current);
      },
    );
    const opening = observed.value;
    if (opening?.documentKind === 'opening' && opening.kind === 'discussion' && opening.visibility === 'published')
      openings.set(row.thread_id, opening);
  }
  for (const id of openings.keys()) {
    const verify = retained.get(id);
    const current = verify && (await verify()).value;
    if (!current || current.revisionId !== openings.get(id)?.revisionId) openings.delete(id);
  }
  await labels.verify();
  if (!(await boards.current())) throw new ProblemError('dependency_unavailable');

  const admitted = (row: Association) => {
    const opening = openings.get(row.thread_id);
    return opening?.id === row.opening_id &&
      opening.revisionId === row.revision_id &&
      opening.subjectIds.includes(row.subject_id)
      ? { id: row.thread_id, title: opening.title, boardId: row.board_id }
      : null;
  };
  const frontier = (binding: ListCursorBinding, after: string[]) =>
    encodeListCursor(dependencies.tokens, binding, { epoch, after }, now);
  // Type names have variable length. Padding the sealed position also hides which group is being resumed.
  const resumeDirectory = (type: string, id: string, thread: string) =>
    frontier(directoryBinding, [type.padEnd(256), id, thread]);
  const types: string[] = [];
  const subjects: Response['subjects'] = [];
  let nextDirectoryCursor: string | null = null;
  for (const { type, rows } of groups) {
    const visible = rows.slice(0, WITNESS_LIMIT).filter((row) => identity(row.subject_id, type) && admitted(row));
    if (visible.length) {
      if (subjectType) subjects.push({ ...identity(visible[0]!.subject_id, type)!, minimumTopicCount: visible.length });
      else types.push(type);
      continue;
    }
    const next = rows[WITNESS_LIMIT];
    if (next && (!subjectType || identity(next.subject_id, type))) {
      nextDirectoryCursor = await resumeDirectory(type, next.subject_id, next.thread_id);
      break;
    }
  }
  if (!nextDirectoryCursor && more)
    nextDirectoryCursor = await resumeDirectory(subjectType ?? more, subjectType ? more : zero, zero);

  const target = subjectId && subjectType ? identity(subjectId, subjectType) : null;
  const discussions = target ? threads.slice(0, DISCUSSION_LIMIT).flatMap((row) => admitted(row) ?? []) : [];
  const witness = discussions[0]?.id ?? (anchor && admitted(anchor)?.id) ?? zero;
  const selection = witness !== zero ? target : null;
  const next = threads[DISCUSSION_LIMIT];
  const nextThreadCursor = target && next ? await frontier(threadBinding, [next.thread_id, witness]) : null;

  const finalPopulation = await observe();
  if (finalPopulation.revision !== population.revision) throw new ProblemError('dependency_unavailable');
  const finalRealm = await checkRealm();
  const current = await snapshot(dependencies, realmId, context, finalRealm);
  if (current.anchor.epoch !== selected.anchor.epoch) throw new ProblemError('dependency_unavailable');
  if (audience === 'public') await requireOpenDiscussionDirectory(dependencies, context.deadline);
  else
    await admitGroup({
      pool: dependencies.pool,
      access: () => dependencies.access,
      actor,
      group: 'realm_discussion_classification',
      clientAction: READ_CLASSIFICATIONS_ACTION,
      deadline: context.deadline,
      clock: dependencies.clock,
    });
  const coverage: Response['coverage'] = population.complete && finalPopulation.complete ? 'current' : 'incomplete';
  return {
    realmId,
    coverage,
    types,
    subjects,
    nextDirectoryCursor,
    selection,
    discussions,
    nextThreadCursor,
  };
}
