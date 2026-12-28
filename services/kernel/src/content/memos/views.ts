import { createHmac } from 'node:crypto';
import { principalCommandIdentity, runCommand, type CommandAuthorization } from '../../command/command.ts';
import { requestDigest } from '../../command/request.ts';
import { jsonArrayParameter } from '../../database/json.ts';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import type { Actor } from '../../request/access.ts';
import { newId, partitionOf } from '../../route/route.ts';
import { lockKnowledgeRevisionAccounts, resourceAuthorization } from '../access-port.ts';
import { RevisionPreconditionError } from '../commands.ts';
import {
  KnowledgeInvalidInputError,
  KnowledgeNotFoundError,
  type KnowledgeCommandContext,
  type KnowledgeDependencies,
  type KnowledgeReadContext,
} from '../knowledge-model.ts';
import { currentPersonalAccount, personalOwner, personalReader } from '../knowledge-personal.ts';
import { declarePersonalHistory } from '../knowledge-personal-history.ts';
import { memoTags } from './organization.ts';
import { memoFilters, type MemoSearch } from './search.ts';
import create from './create-views.sql';
import read from './read-views.sql';
import replace from './replace-views.sql';

export const MEMO_VIEW_LIMIT = 24;
export const MEMO_VIEW_NAME = 64;
type Filters = Pick<MemoSearch, 'q' | 'tag' | 'tasks' | 'pinned' | 'order' | 'from' | 'until'> & { alsoTag?: string };
type View = { id: string; name: string; filters: Filters };

function savedViews(views: View[]): View[] {
  if (views.length > MEMO_VIEW_LIMIT) throw new KnowledgeInvalidInputError();
  const names = new Set<string>();
  const ids = new Set<string>();
  return views.map(({ id, name: input, filters }) => {
    const name = input.normalize('NFKC').trim().replace(/\s+/gu, ' ');
    const key = name.toLowerCase();
    if (
      !name ||
      /[\p{Cc}\p{Cs}]/u.test(name) ||
      Array.from(name).length > MEMO_VIEW_NAME ||
      names.has(key) ||
      ids.has(id)
    )
      throw new KnowledgeInvalidInputError();
    names.add(key);
    ids.add(id);

    // Validate the same literal query and UTC range as search. The second tag is a local refinement.
    memoFilters(filters);
    const { q, tag, alsoTag, order, pinned, tasks, from, until } = filters;
    if (alsoTag !== undefined && !tag) throw new KnowledgeInvalidInputError();
    const labels = memoTags(tag === undefined ? [] : alsoTag === undefined ? [tag] : [tag, alsoTag]);
    const criteria: Filters = {
      ...(q ? { q } : {}),
      ...(labels[0] ? { tag: labels[0] } : {}),
      ...(labels[1] ? { alsoTag: labels[1] } : {}),
      ...(order ? { order } : {}),
      ...(pinned !== undefined ? { pinned } : {}),
      ...(tasks ? { tasks } : {}),
      ...(from ? { from } : {}),
      ...(until ? { until } : {}),
    };
    if (!Object.keys(criteria).length) throw new KnowledgeInvalidInputError();
    return { id, name, filters: criteria };
  });
}

export async function readMemoViews(deps: KnowledgeDependencies, owner: string, context: KnowledgeReadContext) {
  const source = await personalReader(deps, owner, context);
  return source.read(async (client) => {
    const { rows } = await client.query<{ version_id: string; views: View[] }>(
      read.sql,
      nativeQueryValues(read, { route: source.route, owner }),
    );
    const row = rows[0];
    return { versionId: row?.version_id ?? null, views: row?.views ?? [] };
  });
}

export async function replaceMemoViews(
  deps: KnowledgeDependencies,
  actor: Actor,
  owner: string,
  input: { expectedVersionId: string | null; views: View[] },
  context: KnowledgeCommandContext,
) {
  const viewer = personalOwner(actor, owner);
  const { route } = viewer;
  const { deadline, idempotencyKey } = context;
  const partition = partitionOf(route);
  const expected = input.expectedVersionId;
  const views = savedViews(input.views);
  const kind = 'content.knowledge.memo.replace_views';
  const base = resourceAuthorization({
    access: deps.access,
    actor: viewer.actor,
    action: 'account:update',
    anchor: { resource: { id: owner, route }, validate: (client) => currentPersonalAccount(client, viewer) },
    context: { pool: deps.pool, deadline, partition },
  });
  const authorization: CommandAuthorization = {
    ...base,
    async authorize(tx, attempt, evidence) {
      if (
        (await lockKnowledgeRevisionAccounts(tx, owner, owner, route)) !== 'active' ||
        !(await currentPersonalAccount(tx, viewer))
      )
        throw new KnowledgeNotFoundError();
      return base.authorize(tx, attempt, evidence);
    },
  };
  const options = {
    ...principalCommandIdentity(viewer.actor),
    partition,
    deadline,
    authorization,
    receipt: {
      kind,
      key: idempotencyKey,
      digest: createHmac('sha256', deps.routeKey)
        .update('rezics.content.knowledge.memo.views.receipt.v1\0')
        .update(requestDigest(kind, viewer.actor, { owner, expected, views }))
        .digest(),
    },
  };
  return runCommand<{ versionId: string }>(deps.pool, options, async (tx) => {
    const version = newId(route);
    const values = { route, owner, version, views: jsonArrayParameter(views) };
    await declarePersonalHistory(tx, kind, owner, route);
    // Check the version atomically after replay. Two first writers cannot both claim the empty resource.
    const changed =
      expected === null
        ? await tx.query(create.sql, nativeQueryValues(create, values))
        : await tx.query(replace.sql, nativeQueryValues(replace, { ...values, expected }));
    if (changed.rowCount !== 1) throw new RevisionPreconditionError();
    return {
      value: { versionId: version },
      events: [{ type: 'com.rezics.content.knowledge.memo-views.changed.v1', subject: version, data: {} }],
    };
  });
}
