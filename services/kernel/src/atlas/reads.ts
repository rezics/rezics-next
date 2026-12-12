import {
  isAtlasDefinition,
  type AtlasDetail,
  type AtlasList,
  type AtlasQuery,
  type AtlasSelection,
} from '@rezics/document/atlas';
import { mintReadTime } from '../command/command.ts';
import {
  partitionReadClient,
  partitionReadClients,
  withBoundedReadConnection,
  withBoundedReadOnlyTransaction,
} from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessClient, Actor } from '../request/access.ts';
import { partitionOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor } from '../tokens/list-cursor.ts';
import {
  activeAccounts,
  canEdit,
  card,
  checkText,
  denied,
  hasAudience,
  invalid,
  prepareRealm,
  requireAccount,
  requireRoute,
  viewerId,
  type Config,
  type Head,
  type Item,
  type Permission,
} from './policy.ts';
import headSql from './head.sql';
import revisionSql from './revision.sql';
import historySql from './history.sql';
import sourcesSql from './sources.sql';
import browseSql from './browse.sql';

type Publication = Head & { published_author: string | null };
type Selection = AtlasSelection & { before?: number; published?: '1' };
type Revision = Item & { definition: unknown; released: boolean };
type Citation = Publication & Pick<Revision, 'author_id' | 'revision' | 'released'>;
type HistoryEntry = Pick<Item, 'author_id' | 'revision' | 'title'> & { created_at: Date };

export async function getHead(db: AccessClient, id: string) {
  const route = requireRoute(id);
  await partitionReadClient(db, partitionOf(route));
  const head = (await db.query<Publication>(headSql.sql, [route, id])).rows[0];
  if (!head) throw denied();
  return head;
}

// Only use the immutable home for Access preparation. The decision uses the second read.
export function home(config: Config, id: string, deadline: number) {
  return withBoundedReadConnection(config.pool, deadline, async (db) => (await getHead(db, id)).realm_id);
}

function releasedTo(head: Publication, item: Pick<Revision, 'released'>, permission: Permission, active: Set<string>) {
  return !!head.published_author && active.has(head.published_author) && item.released && hasAudience(head, permission);
}

function accountIds(head: Publication, item: Pick<Revision, 'author_id'>) {
  const ids = [head.owner_id, item.author_id];
  if (head.published_author) ids.push(head.published_author);
  return ids;
}

// Details and forks share the same exact selection rule. A lower revision number alone proves nothing.
export async function selectRevision(
  db: AccessClient,
  head: Publication,
  permission: Permission,
  editable: boolean,
  revision?: number,
) {
  const selected = revision ?? (editable ? head.latest : head.published);
  if (!selected || (!editable && !hasAudience(head, permission))) throw denied();
  const item = (await db.query<Revision>(revisionSql.sql, [head.route, head.id, selected, editable])).rows[0];
  if (!item) throw denied();
  const active = await activeAccounts(db, accountIds(head, item));
  if (
    !active.has(head.owner_id) ||
    !active.has(item.author_id) ||
    (!editable && !releasedTo(head, item, permission, active))
  )
    throw denied();
  if (!isAtlasDefinition(item.definition)) throw denied();
  return { ...item, definition: item.definition };
}

async function citations(db: AccessClient, heads: Head[], viewer: string | null, permission: Permission) {
  const sources = heads.flatMap((head) =>
    head.source_id && head.source_revision ? [{ id: head.source_id, revision: head.source_revision }] : [],
  );
  const allowed = new Set<string>();
  if (!sources.length) return allowed;
  const routes = sources.map(({ id }) => requireRoute(id));
  await partitionReadClients(db, [...new Set(routes.map(partitionOf))]);
  const rows = (
    await db.query<Citation>(sourcesSql.sql, [
      routes,
      sources.map(({ id }) => id),
      sources.map(({ revision }) => revision),
    ])
  ).rows;
  const active = await activeAccounts(
    db,
    rows.flatMap((row) => accountIds(row, row)),
  );
  for (const row of rows) {
    if (row.retired || !active.has(row.owner_id) || !active.has(row.author_id)) continue;
    if ((viewer && canEdit(row, viewer, permission)) || releasedTo(row, row, permission, active))
      allowed.add(row.id + '/' + row.revision);
  }
  return allowed;
}

async function history(db: AccessClient, head: Head, editable: boolean, before: number | undefined) {
  const rows = (await db.query<HistoryEntry>(historySql.sql, [head.route, head.id, before ?? null, editable])).rows;
  const page = rows.slice(0, 20);
  const active = await activeAccounts(
    db,
    page.map((row) => row.author_id),
  );
  return {
    history: page
      .filter((row) => active.has(row.author_id))
      .map(({ revision, title, created_at }) => ({ revision, title, createdAt: created_at.toISOString() })),
    nextHistory: rows.length > 20 ? page[19]!.revision : null,
  };
}

export async function readAtlas(
  config: Config,
  actor: Actor,
  selection: Selection,
  deadline: number,
): Promise<AtlasDetail> {
  const viewer = viewerId(actor);
  const realm = await home(config, selection.id, deadline);
  if (realm && !viewer) throw denied();
  const authorize = await prepareRealm(config, actor, realm, deadline);
  return withBoundedReadOnlyTransaction(config.pool, deadline, async (db) => {
    const head = await getHead(db, selection.id);
    if (head.realm_id !== realm) throw denied();
    const permission = await authorize(db, await mintReadTime(db, config.clock));
    const editable = !selection.published && canEdit(head, viewer, permission);
    const item = await selectRevision(db, head, permission, editable, selection.revision);
    const allowed = await citations(db, [head], editable ? viewer : null, permission);
    return {
      ...card(head, item, editable, allowed.has(head.source_id + '/' + head.source_revision)),
      definition: item.definition,
      latest: editable ? head.latest : head.published!,
      ...(await history(db, head, editable, selection.before)),
    };
  });
}

type Row = Head & Item & { changed: Date };

export async function listAtlases(
  config: Config,
  actor: Actor,
  query: AtlasQuery,
  deadline: number,
): Promise<AtlasList> {
  const { scope = 'public', realmId = null, subjectId = null, cursor } = query;
  const viewer = viewerId(actor);
  if (scope !== 'public') requireAccount(actor);
  if ((scope === 'realm') !== !!realmId) throw invalid();
  const q = query.q?.trim() || null;
  if (q) checkText(q);
  const authorize = await prepareRealm(config, actor, realmId, deadline);
  return withBoundedReadOnlyTransaction(config.pool, deadline, async (db) => {
    if (realmId) await partitionReadClient(db, partitionOf(requireRoute(realmId)));
    const permission = await authorize(db, await mintReadTime(db, config.clock));
    if (realmId && !permission.read) throw denied();
    const managed = scope === 'mine' || permission.manage;
    const binding = { route: 'GET /v1/atlases', viewer, query: { scope, realmId, managed, subjectId, q } };
    const now = config.clock();
    let after = ['infinity', 'ffffffff-ffff-ffff-ffff-ffffffffffff'];
    if (cursor) {
      const position = await decodeListCursor(config.tokens, binding, cursor, now);
      if (
        !position.ok ||
        position.epoch !== 1 ||
        position.after.length !== 2 ||
        typeof position.after[0] !== 'string' ||
        typeof position.after[1] !== 'string'
      )
        throw new ProblemError('invalid_cursor');
      after = [position.after[0], position.after[1]];
    }
    const rows = (await db.query<Row>(browseSql.sql, [scope, viewer, realmId, managed, subjectId, q, ...after])).rows;
    const page = rows.slice(0, 20);
    if (page.length) await partitionReadClients(db, [...new Set(page.map((row) => partitionOf(row.route)))]);
    const active = await activeAccounts(
      db,
      page.flatMap((row) => [row.owner_id, row.author_id]),
    );
    const visible = page.filter(
      (row) =>
        active.has(row.owner_id) &&
        active.has(row.author_id) &&
        (managed ? canEdit(row, viewer, permission) : hasAudience(row, permission)),
    );
    const allowed = await citations(db, visible, managed ? viewer : null, permission);
    const items = visible.map((row) => card(row, row, managed, allowed.has(row.source_id + '/' + row.source_revision)));
    const last = page.at(-1);
    const next =
      rows.length > 20 && last
        ? await encodeListCursor(
            config.tokens,
            binding,
            { epoch: 1, after: [last.changed.toISOString(), last.id] },
            now,
          )
        : null;
    return { items, next, canManageRealm: permission.manage };
  });
}
