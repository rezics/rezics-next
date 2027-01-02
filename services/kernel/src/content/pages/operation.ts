import { createHash } from 'node:crypto';
import type { PageQuery, PageRole, PageSettings, PublisherPage } from '@rezics/blog';
import type { CommandTransaction } from '../../command/command.ts';
import type { AccountActor, Actor } from '../../request/access.ts';
import { routeOf } from '../../route/route.ts';
import { decodeListCursor, encodeListCursor } from '../../tokens/list-cursor.ts';
import { ContentForbiddenError, RevisionPreconditionError } from '../command-errors.ts';
import {
  KnowledgeInvalidCursorError,
  KnowledgeInvalidInputError,
  KnowledgeNotFoundError,
  KnowledgeStaleCursorError,
  type KnowledgeDependencies,
} from '../knowledge-model.ts';
import { query } from '../benchmark-shared/model.ts';
import load from './read.sql';
import resolveRoles from './roles.sql';

export { query };

export type PageSession = Readonly<{
  tx: CommandTransaction;
  deps: KnowledgeDependencies;
  actor: Actor;
  accountId: string | null;
  deadline: number;
  now: Date;
  generation?: string;
}>;

export type PageRead = PageSession &
  Readonly<{
    route: number;
    pageId: string;
    ownerId: string;
    publicationVersionId: string;
    page: PublisherPage;
    role: PageRole | null;
  }>;

export type PageWrite = PageRead & Readonly<{ actor: AccountActor; accountId: string }>;

export function invalid(): never {
  throw new KnowledgeInvalidInputError();
}
export function invalidCursor(): never {
  throw new KnowledgeInvalidCursorError();
}
export function missing(): never {
  throw new KnowledgeNotFoundError();
}
export function deny(): never {
  throw new ContentForbiddenError();
}
export function conflict(): never {
  throw new RevisionPreconditionError();
}

export function requireRole(ctx: PageRead, ...allowed: PageRole[]): PageRole {
  if (!ctx.role || !allowed.includes(ctx.role)) deny();
  return ctx.role;
}

export function pageSize(limit?: string) {
  if (limit === undefined) return 20;
  if (!/^[1-9][0-9]?$/.test(limit) || Number(limit) > 50) invalid();
  return Number(limit);
}

function cursorBinding(ctx: PageSession, input: PageQuery, scope: string) {
  const filters = Object.entries(input)
    .filter(([name]) => name !== 'limit' && name !== 'cursor')
    .sort(([a], [b]) => (a < b ? -1 : 1));
  const filter = createHash('sha256')
    .update(JSON.stringify([scope, filters]))
    .digest('hex');
  return { route: 'GET /v1/pages', viewer: ctx.accountId, query: { filter } };
}

export async function readCursor(ctx: PageSession, input: PageQuery, scope: string): Promise<string | null> {
  if (!('cursor' in input) || input.cursor === undefined) return null;
  const token = await decodeListCursor(ctx.deps.tokens, cursorBinding(ctx, input, scope), input.cursor, ctx.now);
  if (!token.ok) {
    if (token.reason === 'expired') throw new KnowledgeStaleCursorError();
    invalidCursor();
  }
  const [key, generation] = token.after;
  if (token.epoch !== 1 || token.after.length !== 2 || typeof key !== 'string') invalidCursor();
  if (generation !== ctx.generation) throw new KnowledgeStaleCursorError();
  return key;
}

export function nextCursor(ctx: PageSession, input: PageQuery, scope: string, key: string): Promise<string> {
  return encodeListCursor(
    ctx.deps.tokens,
    cursorBinding(ctx, input, scope),
    {
      epoch: 1,
      after: [key, ctx.generation ?? missing()],
    },
    ctx.now,
  );
}

type Role = { page_id: string; account_id: string; role: PageRole };
export async function pageRoles(ctx: Pick<PageSession, 'tx' | 'accountId' | 'now'>, ids: string[]) {
  if (ctx.accountId === null || !ids.length) return new Map<string, Role>();
  const { rows } = await query<Role>(ctx.tx)(resolveRoles, {
    ids,
    routes: ids.map((id) => routeOf(id) ?? missing()),
    actor: ctx.accountId,
    at: ctx.now.toISOString(),
  });
  return new Map(rows.map((row) => [row.page_id, row]));
}

type PageRow = Pick<PublisherPage, 'classification' | 'theme'> & {
  route: number;
  page_id: string;
  owner_id: string;
  version_id: string;
  publication_version_id: string;
  settings: PageSettings;
  deleted: boolean;
};

type Observation = { current: PageRead; deleted: boolean; grantee: string | undefined };

/** Every site address and every team operation resolves the live owner, even for direct UUID reads. */
async function observe(ctx: PageSession, ids: string[]) {
  const observations = new Map<string, Observation>();
  if (!ids.length) return observations;
  const routes = ids.map((id) => routeOf(id) ?? missing());
  const { rows } = await query<PageRow>(ctx.tx)(load, { routes, ids });
  const roles = await pageRoles(ctx, ids);
  for (const row of rows) {
    const pageId = row.page_id;
    const source = roles.get(pageId);
    const role = source?.role ?? null;
    if (row.settings.visibility === 'private' && role === null) continue;
    const page: PublisherPage = {
      ...row.settings,
      id: pageId,
      versionId: row.version_id,
      classification: row.classification,
      theme: row.theme,
    };
    const current: PageRead = {
      ...ctx,
      route: row.route,
      pageId,
      ownerId: row.owner_id,
      publicationVersionId: row.publication_version_id,
      page,
      role,
    };
    observations.set(pageId, { current, deleted: row.deleted, grantee: source?.account_id });
  }
  return observations;
}

export async function observePage(ctx: PageSession, pageId: string) {
  return (await observe(ctx, [pageId])).get(pageId);
}

export async function visiblePages(ctx: PageSession, ids: readonly string[]): Promise<Map<string, PageRead>> {
  const pages = new Map<string, PageRead>();
  for (const [id, item] of await observe(ctx, [...new Set(ids)])) {
    if (!item.deleted) pages.set(id, item.current);
  }
  return pages;
}

export async function visiblePage(ctx: PageSession, pageId: string): Promise<PageRead | null> {
  const observed = await observePage(ctx, pageId);
  return observed && !observed.deleted ? observed.current : null;
}
