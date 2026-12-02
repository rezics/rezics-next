import type { Static } from 'typebox';
import { allowRealmRead } from '../community/realm.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { readCurrentSubjectSummaries } from '../semantic/current-subject-summaries.ts';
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
import tagKeys from './realm-thread-tag-keys.sql';
import tagThreads from './realm-thread-tag-threads.sql';
import {
  REALM_TAGGED_THREAD_LIMIT,
  REALM_THREAD_TAG_COUNT_WITNESS_LIMIT,
  REALM_THREAD_TAG_LIMIT,
  type RealmThreadTagsQuerySchema,
  type RealmThreadTagsResponseSchema,
} from './realm-thread-tag-schemas.ts';

const zero = '00000000-0000-0000-0000-000000000000';
const directoryCandidates = 8;
const selectionAnchorCandidates = 6;
const anonymous = { kind: 'anonymous' } as const;

type Query = Static<typeof RealmThreadTagsQuerySchema>;
type Response = Static<typeof RealmThreadTagsResponseSchema>;
type Association = Awaited<ReturnType<typeof tagThreads.run>>[number];

export async function readRealmThreadTags(
  dependencies: ContentBoardDependencies & { routeKey: Uint8Array },
  realmId: string,
  context: ReadContext,
  query: Query,
): Promise<Response> {
  const actor = context.actor;
  const route = routeOf(realmId);
  if (route === null) throw new ContentNotFoundError();
  if (actor.kind !== 'account') throw new ProblemError('platform_closed');
  if (query.threadCursor && query.tag === undefined) throw new ProblemError('invalid_cursor');
  const now = new Date(dependencies.cursorNow());
  const openingContext = { ...context, authorRealmId: realmId };
  // Both the current caller and the unauthenticated public floor must admit the Realm.
  const checkRealm = async () => {
    const viewer = await prepareRealmRead(dependencies, actor, realmId, context.deadline);
    const publicly = await prepareRealmRead(dependencies, anonymous, realmId, context.deadline);
    if (!viewer || !publicly) throw new ContentNotFoundError();
    return async (client: AccessClient) => {
      if (!(await allowRealmRead(viewer, client)) || !(await allowRealmRead(publicly, client)))
        throw new ContentNotFoundError();
    };
  };
  const directoryBinding = { route: 'realm.thread_tags.directory', viewer: actor.accountId, query: { realmId } };
  const threadBinding = {
    route: 'realm.thread_tags.threads',
    viewer: actor.accountId,
    query: { realmId, tag: query.tag ?? null },
  };
  const cursor = async (binding: ListCursorBinding, token?: string) => {
    if (token === undefined) return null;
    const decoded = await decodeListCursor(dependencies.tokens, binding, token, now);
    if (
      !decoded.ok ||
      decoded.after.length !== 1 ||
      typeof decoded.after[0] !== 'string' ||
      routeOf(decoded.after[0]) === null
    )
      throw new ProblemError('invalid_cursor');
    return { epoch: decoded.epoch, id: decoded.after[0] };
  };
  const [tagAfter, threadAfter] = await Promise.all([
    cursor(directoryBinding, query.tagCursor),
    cursor(threadBinding, query.threadCursor),
  ]);
  const realm = await checkRealm();
  const selected = await snapshot(dependencies, realmId, context, async (client) => {
    await realm(client);
    const keyRows = await tagKeys.run(client, {
      route,
      realm_id: realmId,
      after_tag: tagAfter?.id ?? zero,
      limit: directoryCandidates,
    });
    const keys = keyRows.map(({ tag }) => {
      if (typeof tag !== 'string') throw new ProblemError('dependency_unavailable');
      return { tag };
    });
    const associations = new Map<string, Association[]>();
    const find = (tag: string, afterThread: string, limit: number) =>
      tagThreads.run(client, { route, realm_id: realmId, tag, after_thread: afterThread, limit });
    for (const { tag } of keys.slice(0, directoryCandidates))
      associations.set(tag, await find(tag, zero, REALM_THREAD_TAG_COUNT_WITNESS_LIMIT));
    const threads =
      query.tag === undefined ? [] : await find(query.tag, threadAfter?.id ?? zero, REALM_TAGGED_THREAD_LIMIT + 1);
    // A resumed selection can be empty. A current association is still required to disclose its label.
    const first =
      query.tag !== undefined && threadAfter !== null
        ? await find(query.tag, zero, selectionAnchorCandidates)
        : threads;
    return { keys, associations, threads, first };
  });
  if ([tagAfter, threadAfter].some((after) => after !== null && after.epoch !== selected.anchor.epoch))
    throw new ProblemError('invalid_cursor');
  const { keys, associations, threads, first } = selected.value;
  const labels = await readCurrentSubjectSummaries({ ...dependencies, ...context }, [
    ...associations.keys(),
    ...(query.tag !== undefined && (threads.length || first.length) ? [query.tag] : []),
  ]);
  const name = (id: string) => {
    const label = labels.summaries.get(id);
    return label?.id === id && label.type === 'skos:Concept' ? label.label?.value.trim().slice(0, 512) || null : null;
  };
  const prefixes = [...associations.entries()].filter(([tag]) => name(tag) !== null);
  const tagSelected = query.tag !== undefined && name(query.tag) !== null;
  const candidates = [
    ...prefixes.flatMap(([, rows]) => rows),
    ...(tagSelected ? [...threads, ...first.slice(0, selectionAnchorCandidates)] : []),
  ];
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
    if (!verify || !(await verify()).value) openings.delete(id);
  }
  await labels.verify();
  if (!(await boards.current())) throw new ProblemError('dependency_unavailable');

  const admitted = (tag: string, row: Association) => {
    const opening = openings.get(row.thread_id);
    return opening?.id === row.opening_id && opening.revisionId === row.revision_id && opening.subjectIds.includes(tag)
      ? { id: row.thread_id, title: opening.title, boardId: row.board_id }
      : null;
  };
  const frontier = (binding: ListCursorBinding, id: string) =>
    encodeListCursor(dependencies.tokens, binding, { epoch: selected.anchor.epoch, after: [id] }, now);
  const visibleTags: Response['tags'] = [];
  for (const { tag } of keys.slice(0, directoryCandidates)) {
    const rows = associations.get(tag)!;
    const label = name(tag);
    if (!label) continue;
    const minimumTopicCount = rows.filter((row) => admitted(tag, row)).length;
    if (minimumTopicCount === 0) continue;
    visibleTags.push({ id: tag, name: label, minimumTopicCount });
  }
  const tags = visibleTags.slice(0, REALM_THREAD_TAG_LIMIT);
  const nextTagCursor = visibleTags.length > tags.length ? await frontier(directoryBinding, tags.at(-1)!.id) : null;
  let selection: Response['selection'] = null;
  const tag = query.tag;
  if (tag !== undefined && tagSelected) {
    const visible = threads.flatMap((row) => admitted(tag, row) ?? []);
    const discussions = visible.slice(0, REALM_TAGGED_THREAD_LIMIT);
    if (discussions.length > 0 || first.some((row) => admitted(tag, row))) {
      selection = {
        id: tag,
        name: name(tag)!,
        discussions,
        nextThreadCursor:
          visible.length > discussions.length ? await frontier(threadBinding, discussions.at(-1)!.id) : null,
      };
    }
  }
  const finalRealm = await checkRealm();
  const current = await snapshot(dependencies, realmId, context, finalRealm);
  if (current.anchor.epoch !== selected.anchor.epoch) throw new ProblemError('dependency_unavailable');
  await admitGroup({
    pool: dependencies.pool,
    access: () => dependencies.access,
    actor,
    group: 'realm_thread_tags',
    clientAction: 'realm:read',
    deadline: context.deadline,
    clock: dependencies.clock,
  });
  return { realmId, tags, nextTagCursor, selection };
}
