import type {
  TemplateArchive,
  TemplateDetail,
  TemplateList,
  TemplateQuery,
  TemplateSelection,
  TemplateRevision,
} from '@rezics/document/template-library';
import { isTemplateDefinition, templateInputSchema, templateKind } from '@rezics/document/templates';
import type { AccessClient, Actor } from '../request/access.ts';
import { mintReadTime } from '../command/command.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { withBoundedReadConnection, withBoundedReadOnlyTransaction, partitionReadClient } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf } from '../route/route.ts';
import { seal, unseal } from '../tokens/seal.ts';
import { activeTemplateKinds, templatesEnabled } from './availability.ts';
import {
  accessFor,
  activeOwners,
  checkText,
  denied,
  forbidden,
  invalid,
  prepareRealm,
  present,
  requireActor,
  requireMode,
  requireRoute,
  viewerId,
  type Config,
  type Head,
  type Item,
  type RealmPermission,
} from './policy.ts';
import sourcesSql from './sources.sql';
import headSql from './head.sql';
import lockSql from './lock.sql';
import revisionSql from './revision.sql';
import historySql from './history.sql';
import browseSql from './browse.sql';

export async function getHead(db: AccessClient, id: string, lock = false) {
  const route = requireRoute(id);
  const query = lock ? lockSql : headSql;
  const head = (await db.query<Head>(query.sql, nativeQueryValues(query, { route, id }))).rows[0];
  if (!head) throw denied();
  return head;
}

// Only the immutable home is used before Access preparation. Read the live selection again on the real snapshot.
export async function home(config: Config, id: string, deadline: number) {
  return withBoundedReadConnection(config.pool, deadline, async (db) => {
    await partitionReadClient(db, partitionOf(requireRoute(id)));
    return (await getHead(db, id)).realm_id;
  });
}

async function citations(
  db: AccessClient,
  heads: Head[],
  viewer: string | null,
  permissions: Map<string, RealmPermission>,
) {
  const sources = heads.flatMap((head) =>
    head.source_id && head.source_revision ? [{ id: head.source_id, revision: head.source_revision }] : [],
  );
  const result = new Set<string>();
  if (!sources.length) return result;
  const rows = await nativeSourceQuery(db, sourcesSql, {
    routes: sources.map((item) => requireRoute(item.id)),
    ids: sources.map((item) => item.id),
    revisions: sources.map((item) => item.revision),
  });
  const owners = await activeOwners(db, rows);
  for (const row of rows) {
    const permission = row.realm_id ? permissions.get(row.realm_id) : undefined;
    const manages = row.realm_id ? permission?.manage : viewer === row.owner_id;
    const published =
      row.published === row.revision &&
      !row.retired &&
      templatesEnabled(row.kind) &&
      (row.realm_id ? row.visibility === 'realm' && permission?.read : row.visibility === 'public');
    if (owners.has(row.owner_id) && (manages || published)) result.add(row.id + '/' + row.revision);
  }
  return result;
}
function cited(allowed: Set<string>, head: Head) {
  return allowed.has(head.source_id + '/' + head.source_revision);
}

type Revision = Item & { definition: unknown; created_at: Date };
async function storedRevision(db: AccessClient, head: Head, revision: number | null, viewer: string | null) {
  if (!revision) throw denied();
  const values = nativeQueryValues(revisionSql, { route: head.route, id: head.id, revision, viewer });
  const item = (await db.query<Revision>(revisionSql.sql, values)).rows[0];
  if (!item) throw denied();
  return item;
}
export async function getRevision(db: AccessClient, head: Head, revision: number | null, viewer: string | null) {
  const item = await storedRevision(db, head, revision, viewer);
  if (
    item.format_version !== 1 ||
    !isTemplateDefinition(item.definition) ||
    item.kind !== templateKind(item.definition)
  )
    throw denied();
  return { ...item, definition: item.definition };
}

async function history(db: AccessClient, head: Head, before: number | undefined) {
  const values = nativeQueryValues(historySql, { route: head.route, id: head.id, before: before ?? 2147483647 });
  const { rows } = await db.query<Omit<TemplateRevision, 'createdAt'> & { created_at: Date }>(historySql.sql, values);
  return {
    history: rows
      .slice(0, 20)
      .map(({ revision, title, kind, created_at }) => ({ revision, title, kind, createdAt: created_at.toISOString() })),
    nextHistory: rows.length > 20 ? rows[19]!.revision : null,
  };
}

type AuthorizedSelection = {
  db: AccessClient;
  head: Head;
  viewer: string | null;
  permission: RealmPermission;
  editable: boolean;
  selected: number | null;
};
async function withSelection<T>(
  config: Config,
  actor: Actor,
  selection: TemplateSelection,
  deadline: number,
  read: (context: AuthorizedSelection) => Promise<T>,
): Promise<T> {
  requireMode();
  const { id, revision } = selection;
  const viewer = viewerId(actor);
  const realm = await home(config, id, deadline);
  if (realm && !viewer) throw denied();
  const authorize = await prepareRealm(config, actor, realm, deadline);
  return withBoundedReadOnlyTransaction(config.pool, deadline, async (db) => {
    const head = await getHead(db, id);
    if (head.realm_id !== realm || !(await activeOwners(db, [head])).has(head.owner_id)) throw denied();
    const time = await mintReadTime(db, config.clock);
    const permission = await authorize(db, time);
    const { editable, visible } = accessFor(head, viewer, permission);
    if (!visible || (!editable && revision !== undefined && revision !== head.published)) throw denied();
    return read({
      db,
      head,
      viewer,
      permission,
      editable,
      selected: revision ?? (editable ? head.latest : head.published),
    });
  });
}

export function archiveTemplate(
  config: Config,
  actor: Actor,
  selection: TemplateSelection,
  deadline: number,
): Promise<TemplateArchive> {
  requireActor(actor);
  return withSelection<TemplateArchive>(
    config,
    actor,
    selection,
    deadline,
    async ({ db, head, viewer, editable, selected }) => {
      if (!editable) throw denied();
      const item = await storedRevision(db, head, selected, viewer);
      const { title, description, tags, language, definition } = item;
      return {
        archiveVersion: 1,
        id: head.id,
        revision: item.revision,
        latest: head.latest,
        realmId: head.realm_id,
        formatVersion: item.format_version,
        kind: item.kind,
        createdAt: item.created_at.toISOString(),
        draft: { title, description, tags, language, definition, subjectIds: item.subject_ids },
      };
    },
  );
}

export function readTemplate(
  config: Config,
  actor: Actor,
  selection: TemplateSelection,
  deadline: number,
): Promise<TemplateDetail> {
  return withSelection(
    config,
    actor,
    selection,
    deadline,
    async ({ db, head, viewer, permission, editable, selected }) => {
      const realm = head.realm_id;
      const item = await getRevision(db, head, selected, viewer);
      if (!editable && !templatesEnabled(item.kind)) throw denied();
      const allowed = await citations(db, [head], viewer, new Map(realm ? [[realm, permission]] : []));
      return {
        ...present(head, item, editable, cited(allowed, head)),
        definition: item.definition,
        inputSchema: templateInputSchema(item.definition),
        latest: editable ? head.latest : item.revision,
        ...(editable ? await history(db, head, selection.before) : { history: [], nextHistory: null }),
      };
    },
  );
}

type Row = Head & Item & { changed: Date; weight: string | null };
const noRealm: RealmPermission = { read: false, manage: false };
const start = ['9223372036854775807', 'infinity', 'ffffffff-ffff-ffff-ffff-ffffffffffff'];

function isGalleryCursor(value: unknown): value is [string, string, string] {
  return Array.isArray(value) && value.length === 3 && value.every((part) => typeof part === 'string');
}

export async function listTemplates(
  config: Config,
  actor: Actor,
  query: TemplateQuery,
  deadline: number,
): Promise<TemplateList> {
  requireMode();
  const { scope = 'public', realmId, ownerId, sort = 'recent', cursor, q, subjectId, language, tag, kind } = query;
  const viewer = viewerId(actor);
  if (scope !== 'public') {
    requireActor(actor);
    if (!viewer) throw forbidden();
  }
  if ((scope === 'realm') !== !!realmId) throw invalid();
  for (const v of [q, language, tag]) if (v !== undefined) checkText(v);
  const kinds = activeTemplateKinds();
  // Keep the filter order stable for previously issued v1 cursors.
  const filters = {
    scope,
    viewer,
    realm: realmId ?? null,
    ordering: sort,
    kind: kind ?? null,
    language: language ?? null,
    subject: subjectId ?? null,
    tag: tag ?? null,
    owner: ownerId ?? null,
    query: q?.trim() || null,
    kinds,
  };
  const scopeKey = JSON.stringify(['template.list.v1', ...Object.values(filters)]);
  const after = cursor ? unseal(config.tokens, scopeKey, cursor) : start;
  if (!isGalleryCursor(after)) throw new ProblemError('invalid_cursor');
  const [after_weight, after_changed, after_id] = after;
  const page = (db: AccessClient, manage: boolean) =>
    db.query<Row>(
      browseSql.sql,
      nativeQueryValues(browseSql, { ...filters, manage, after_weight, after_changed, after_id }),
    );
  // A saved list can span Realms. Prepare only those on this bounded page, never while holding a client.
  const checks = new Map<string, Awaited<ReturnType<typeof prepareRealm>>>();
  if (realmId) checks.set(realmId, await prepareRealm(config, actor, realmId, deadline));
  if (scope === 'saved') {
    const ids = await withBoundedReadConnection(
      config.pool,
      deadline,
      async (db) => new Set((await page(db, false)).rows.flatMap((r) => (r.realm_id ? [r.realm_id] : []))),
    );
    for (const id of ids) checks.set(id, await prepareRealm(config, actor, id, deadline));
  }
  return withBoundedReadOnlyTransaction(config.pool, deadline, async (db) => {
    const time = await mintReadTime(db, config.clock);
    const permissions = new Map<string, RealmPermission>();
    for (const [id, check] of checks) {
      await partitionReadClient(db, partitionOf(requireRoute(id)));
      permissions.set(id, await check(db, time));
    }
    const realm = realmId ? permissions.get(realmId) : undefined;
    if (realmId && !realm?.read) throw denied();
    const canManageRealm = !!realm?.manage;
    const rows = (await page(db, canManageRealm)).rows;
    const selected = rows.slice(0, 20);
    const owners = await activeOwners(db, selected);
    const allowed = await citations(db, selected, viewer, permissions);
    const items = selected.flatMap((row) => {
      const { visible, editable } = accessFor(row, viewer, permissions.get(row.realm_id ?? '') ?? noRealm);
      if (!visible || !owners.has(row.owner_id)) return [];
      // Public search, including a writer's own hits, is always about the published selection.
      const managed = editable && (scope === 'mine' || scope === 'realm');
      return [present(row, row, managed, cited(allowed, row))];
    });
    const last = selected.at(-1);
    const next =
      rows.length > 20 && last
        ? seal(config.tokens, scopeKey, [String(last.weight ?? 0), last.changed.toISOString(), last.id])
        : null;
    return { items, next, canManageRealm };
  });
}
