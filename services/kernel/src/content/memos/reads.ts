import { createHash } from 'node:crypto';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import type { AccessClient } from '../../request/access.ts';
import { routeOf } from '../../route/route.ts';
import { decodeCursor, encodeCursor, type CursorBinding } from '../../tokens/cursor.ts';
import { accessCheck } from '../access-port.ts';
import { readCanonicalBody } from '../document.ts';
import { KNOWLEDGE_RESTORE_WINDOW_MS } from '../knowledge-lifecycle.ts';
import {
  KNOWLEDGE_PAGE_LIMIT,
  KnowledgeInvalidCursorError,
  KnowledgeInvalidInputError,
  KnowledgeNotFoundError,
  KnowledgeStaleCursorError,
  type KnowledgeDependencies,
  type KnowledgePageInput,
  type KnowledgeReadContext,
} from '../knowledge-model.ts';
import { snapshot } from '../reads.ts';
import { currentPersonalAccount, memoOwner, prepareMemoLinks } from './authority.ts';
import { memoRevision, type MemoSummaryRow } from './store.ts';
import { countMemoDays, findMemoTags, memoFilters, searchMemoWindow, type MemoSearch } from './search.ts';
import active from './active.sql';
import current from './current.sql';
import history from './history.sql';
import relationPage from './relation-page.sql';
import topicSlot from './topic.sql';
import trash from './trash.sql';

async function reader(deps: KnowledgeDependencies, owner: string, context: KnowledgeReadContext) {
  const source = memoOwner(context.actor, owner);
  const check = await accessCheck(
    deps.access,
    source.actor,
    'account:read',
    { route: source.route, id: owner },
    { pool: deps.pool, deadline: context.deadline },
  );
  return {
    ...source,
    read<T>(select: (client: AccessClient) => Promise<T>) {
      return snapshot(deps, owner, context, async (client) => {
        if (!(await currentPersonalAccount(client, source)) || !(await check(client)))
          throw new KnowledgeNotFoundError();
        return select(client);
      });
    },
  };
}

async function currentVersion(client: AccessClient, route: number, owner: string, memo: string) {
  const row = (
    await client.query<{ version_id: string }>(current.sql, nativeQueryValues(current, { route, owner, memo }))
  ).rows[0];
  if (!row) throw new KnowledgeNotFoundError();
  return row.version_id;
}

function audience({ owner, actor }: ReturnType<typeof memoOwner>) {
  return {
    owner,
    clientId: actor.clientId,
    requestedBy: actor.requestedBy,
    authnEpoch: actor.authnEpoch,
    scopes: createHash('sha256')
      .update(JSON.stringify([...actor.scopes].sort()))
      .digest('hex'),
  };
}

// A selection proves which released identity the reader saw. It never replaces live permission checks.
function topicBinding(
  viewer: ReturnType<typeof memoOwner>,
  source: { memoId: string; versionId: string },
  slot: number,
  mapping: { original: string; terminal: string; epoch: bigint },
): CursorBinding {
  return {
    operation: 'knowledge_memo.read.subject',
    parameters: {
      ...audience(viewer),
      memoId: source.memoId,
      versionId: source.versionId,
      slot,
      original: mapping.original,
      terminal: mapping.terminal,
      released: mapping.epoch.toString(),
    },
  };
}

export async function readMemo(
  deps: KnowledgeDependencies,
  owner: string,
  memoId: string,
  revisionId: string | undefined,
  context: KnowledgeReadContext,
) {
  const viewer = await reader(deps, owner, context);
  const { route, actor, read } = viewer;
  if (routeOf(memoId) !== route || (revisionId !== undefined && routeOf(revisionId) !== route))
    throw new KnowledgeNotFoundError();
  const initial = await read((client) => memoRevision(client, route, owner, memoId, revisionId));
  const row = initial.value;
  if (!row) throw new KnowledgeNotFoundError();
  const sha256 = row.body_sha256.toString('hex');
  const body = readCanonicalBody(row.canonical_bytes, sha256);
  if (body?.profile !== 'text') throw new Error('Invalid stored memo revision');
  const detail = {
    memoId,
    revisionId: row.revision_id,
    versionId: row.version_id,
    createdAt: row.created_at.toISOString(),
    originalCapturedAt: row.original_captured_at?.toISOString() ?? null,
    savedAt: row.saved_at.toISOString(),
    pinned: row.pinned,
    tags: row.tags,
    body,
    sha256,
  };
  if (!row.subject_ids.length) return { anchor: initial.anchor, value: { ...detail, subjectIds: [] } };
  const disclose = await prepareMemoLinks(deps, actor, row.subject_ids, context.deadline);
  const { anchor, value: links } = await read(async (client) => {
    if ((await currentVersion(client, route, owner, memoId)) !== row.version_id) throw new KnowledgeNotFoundError();
    return disclose(client);
  });
  const value = { ...detail, subjectIds: links.map((link) => link?.original ?? null) };
  if (revisionId !== undefined) return { anchor, value };
  const now = deps.clock().getTime();
  const subjectSearch = links.map(
    (link, slot) =>
      link && {
        terminalId: link.terminal,
        proof: encodeCursor(
          deps.tokens,
          topicBinding(viewer, detail, slot, link),
          { epoch: anchor.epoch, after: [] },
          now,
        ),
      },
  );
  return { anchor, value: { ...value, subjectSearch } };
}

type HistoryRow = { revision_id: string; saved_at: Date; excerpt: string; time_key: string };
type ListRow = MemoSummaryRow & { time_key: string };
type SearchScope =
  | (ReturnType<typeof memoFilters> & { topic?: string })
  | { relationMemoId: string; direction: string };
type RelationRow = { relation_id: string; time_key: string } & (MemoSummaryRow | { memo_id: null });

function pageWindow(
  deps: KnowledgeDependencies,
  viewer: ReturnType<typeof memoOwner>,
  scope: { memoId: string } | { state: 'active' | 'trashed' } | SearchScope,
  input: KnowledgePageInput,
) {
  const { route } = viewer;
  const limit = input.limit ?? 20;
  if (!Number.isInteger(limit) || limit < 1 || limit > KNOWLEDGE_PAGE_LIMIT) throw new KnowledgeInvalidInputError();
  const binding: CursorBinding = {
    operation:
      'memoId' in scope ? 'knowledge_memo.history' : 'state' in scope ? 'knowledge_memo.list' : 'knowledge_memo.search',
    parameters: {
      ...audience(viewer),
      ...scope,
      limit,
    },
  };
  const now = deps.clock().getTime();
  const token = input.cursor === undefined ? null : decodeCursor(deps.tokens, binding, input.cursor, now);
  const ascending = 'order' in scope && scope.order === 'oldest';
  let before_at = ascending ? '-infinity' : 'infinity';
  let before_id = ascending ? '00000000-0000-0000-0000-000000000000' : 'ffffffff-ffff-ffff-ffff-ffffffffffff';
  if (token) {
    if (!token.ok) {
      if (token.reason === 'expired') throw new KnowledgeStaleCursorError();
      throw new KnowledgeInvalidCursorError();
    }
    const [at, id] = token.after;
    if (
      token.after.length !== 2 ||
      typeof at !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(at) ||
      !Number.isFinite(Date.parse(at)) ||
      typeof id !== 'string' ||
      routeOf(id) !== route
    )
      throw new KnowledgeInvalidCursorError();
    before_at = at;
    before_id = id;
  }
  function resume(epoch: number, last?: { time_key: string; memo_id: string } | HistoryRow | RelationRow) {
    if (token?.ok && token.epoch !== epoch) throw new KnowledgeStaleCursorError();
    if (!last) return null;
    const id = 'relation_id' in last ? last.relation_id : 'memo_id' in last ? last.memo_id : last.revision_id;
    return encodeCursor(deps.tokens, binding, { epoch, after: [last.time_key, id] }, now);
  }
  return {
    limit,
    resume,
    params: { route, before_at, before_id, size: limit + 1 },
    next(epoch: number, rows: readonly (HistoryRow | ListRow)[]) {
      return resume(epoch, rows.length > limit ? rows[limit - 1] : undefined);
    },
  };
}

function saved(row: Pick<HistoryRow, 'revision_id' | 'saved_at' | 'excerpt'>) {
  return { revisionId: row.revision_id, savedAt: row.saved_at.toISOString(), excerpt: row.excerpt };
}

function summary(row: MemoSummaryRow) {
  return {
    memoId: row.memo_id,
    versionId: row.version_id,
    createdAt: row.created_at.toISOString(),
    originalCapturedAt: row.original_captured_at?.toISOString() ?? null,
    pinned: row.pinned,
    tags: row.tags,
    ...(row.task_total > 0 ? { checklist: { total: row.task_total, open: row.task_open } } : {}),
    ...saved(row),
    deletedAt: row.deleted_at?.toISOString() ?? null,
    restoreUntil: row.deleted_at
      ? new Date(row.deleted_at.getTime() + KNOWLEDGE_RESTORE_WINDOW_MS).toISOString()
      : null,
  };
}

async function prepareTopic(
  deps: KnowledgeDependencies,
  viewer: Awaited<ReturnType<typeof reader>>,
  topic: NonNullable<MemoSearch['topic']>,
  deadline: number,
) {
  const { route, owner, actor } = viewer;
  const { memoId, versionId, slot, proof } = topic;
  if (routeOf(memoId) !== route || routeOf(versionId) !== route) throw new KnowledgeNotFoundError();
  const params = nativeQueryValues(topicSlot, { route, owner, memo: memoId, version: versionId, slot });
  const original = async (client: AccessClient) => {
    const row = (await client.query<{ original: string | null }>(topicSlot.sql, params)).rows[0];
    if (!row?.original) throw new KnowledgeNotFoundError();
    return row.original;
  };
  const initial = await viewer.read(original);
  const disclose = await prepareMemoLinks(deps, actor, [initial.value], deadline);
  return {
    epoch: initial.anchor.epoch,
    async check(client: AccessClient) {
      if ((await original(client)) !== initial.value) throw new KnowledgeNotFoundError();
      const [link] = await disclose(client);
      if (!link) throw new KnowledgeNotFoundError();
      const selection = decodeCursor(
        deps.tokens,
        topicBinding(viewer, topic, slot, link),
        proof,
        deps.clock().getTime(),
      );
      if (!selection.ok || selection.epoch !== initial.anchor.epoch) throw new KnowledgeNotFoundError();
      return link.original;
    },
  };
}

export async function searchMemos(
  deps: KnowledgeDependencies,
  owner: string,
  input: MemoSearch,
  context: KnowledgeReadContext,
) {
  const viewer = await reader(deps, owner, context);
  if (input.relations !== undefined) {
    if (Object.keys(input).some((key) => key !== 'relations' && key !== 'cursor' && key !== 'limit'))
      throw new KnowledgeInvalidInputError();
    const { memoId, direction } = input.relations;
    if (direction !== 'incoming' && direction !== 'outgoing') throw new KnowledgeInvalidInputError();
    if (routeOf(memoId) !== viewer.route) throw new KnowledgeNotFoundError();
    const page = pageWindow(deps, viewer, { relationMemoId: memoId, direction }, input);
    const incoming = direction === 'incoming';
    const { anchor, value } = await viewer.read(async (client) => {
      const versionId = await currentVersion(client, viewer.route, owner, memoId);
      const params = nativeQueryValues(relationPage, { ...page.params, owner, memo: memoId, incoming });
      const { rows } = await client.query<RelationRow>(relationPage.sql, params);
      return { versionId, rows };
    });
    const { rows, versionId } = value;
    const items = rows.slice(0, page.limit).flatMap((row) => {
      if (incoming && row.memo_id === null) return [];
      return [{ relationId: row.relation_id, memo: row.memo_id === null ? null : summary(row) }];
    });
    return {
      anchor,
      value: {
        relations: { versionId, items },
        items: [],
        examined: Math.min(rows.length, page.limit),
        next: page.resume(anchor.epoch, rows.length > page.limit ? rows[page.limit - 1] : undefined),
      },
    };
  }
  if (input.tagLookup !== undefined) {
    const { anchor, value } = await viewer.read((client) => findMemoTags(client, viewer.route, owner, input));
    return { anchor, value: { tagPage: value, items: [], examined: 0, next: null } };
  }
  if (input.dayBounds !== undefined) {
    const { anchor, value } = await viewer.read((client) => countMemoDays(client, viewer.route, owner, input));
    return { anchor, value: { dayCounts: value, items: [], examined: 0, next: null } };
  }
  const filters = memoFilters(input);
  // Bind the original query spelling too. Only the timestamp and opaque ID enter the cursor payload.
  const page = pageWindow(
    deps,
    viewer,
    {
      ...filters,
      term: input.q ?? null,
      tag: input.tag ?? null,
      ...(input.topic && { topic: input.topic.proof }),
    },
    input,
  );
  const topic = input.topic && (await prepareTopic(deps, viewer, input.topic, context.deadline));
  const { anchor, value } = await viewer.read(async (client) =>
    searchMemoWindow(client, owner, filters, page.params, topic ? await topic.check(client) : null),
  );
  if (topic && topic.epoch !== anchor.epoch) throw new KnowledgeNotFoundError();
  return {
    anchor,
    value: {
      items: value.rows.map(summary),
      examined: value.examined,
      next: page.resume(anchor.epoch, value.last),
    },
  };
}

export async function listMemos(
  deps: KnowledgeDependencies,
  owner: string,
  input: KnowledgePageInput & { state?: 'active' | 'trashed' },
  context: KnowledgeReadContext,
) {
  const viewer = await reader(deps, owner, context);
  const state = input.state ?? 'active';
  const page = pageWindow(deps, viewer, { state }, input);
  const { anchor, value } = await viewer.read(async (client) => {
    const params = { ...page.params, owner };
    const cutoff = new Date(deps.clock().getTime() - KNOWLEDGE_RESTORE_WINDOW_MS).toISOString();
    const result =
      state === 'active'
        ? await client.query<ListRow>(active.sql, nativeQueryValues(active, params))
        : await client.query<ListRow>(trash.sql, nativeQueryValues(trash, { ...params, cutoff }));
    return result.rows;
  });
  const next = page.next(anchor.epoch, value);
  const items = value.slice(0, page.limit).map(summary);
  return { anchor, value: { items, next } };
}

export async function memoHistory(
  deps: KnowledgeDependencies,
  owner: string,
  memoId: string,
  input: KnowledgePageInput,
  context: KnowledgeReadContext,
) {
  const viewer = await reader(deps, owner, context);
  if (routeOf(memoId) !== viewer.route) throw new KnowledgeNotFoundError();
  const page = pageWindow(deps, viewer, { memoId }, input);
  const { anchor, value } = await viewer.read(async (client) => {
    await currentVersion(client, viewer.route, owner, memoId);
    return (await client.query<HistoryRow>(history.sql, nativeQueryValues(history, { ...page.params, memo: memoId })))
      .rows;
  });
  return { anchor, value: { items: value.slice(0, page.limit).map(saved), next: page.next(anchor.epoch, value) } };
}
