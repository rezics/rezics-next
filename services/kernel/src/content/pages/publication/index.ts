import {
  isBlogDate,
  type ArticleKind,
  type ArticleRelease,
  type ManagedArticle,
  type PageQueryFor,
  type PageResultFor,
} from '@rezics/blog';
import { routeOf } from '../../../route/route.ts';
import {
  invalid,
  invalidCursor,
  missing,
  nextCursor,
  pageSize,
  query,
  readCursor,
  requireRole,
  type PageRead,
} from '../operation.ts';
import { address, exactRevision, metadata, revision, type Metadata, type Revision } from './revision.ts';
import desk from './desk.sql';
import history from './history.sql';

export { change } from './commands.ts';

type Articles = PageQueryFor<'articles'>;
type Revisions = PageQueryFor<'revisions'>;
type Visibility = ArticleRelease['visibility'];
type Summary = Metadata & {
  article_id: string;
  kind: ArticleKind;
  slug: string;
  language: string;
  author_id: string | null;
  version_id: string;
  head_revision_id: string;
  updated_at: Date;
  live_id: string | null;
  live_at: Date | null;
  live_visibility: Visibility | null;
  pending_id: string | null;
  pending_at: Date | null;
  pending_visibility: Visibility | null;
};

function release(id: string | null, at: Date | null, visibility: Visibility | null): ArticleRelease | null {
  return id && at && visibility ? { revisionId: id, publishedAt: at.toISOString(), visibility } : null;
}

function summary(ctx: PageRead, row: Summary): ManagedArticle {
  return {
    pageId: ctx.pageId,
    articleId: row.article_id,
    kind: row.kind,
    slug: row.slug,
    language: row.language,
    authorId: row.author_id,
    versionId: row.version_id,
    headRevisionId: row.head_revision_id,
    updatedAt: row.updated_at.toISOString(),
    current: release(row.live_id, row.live_at, row.live_visibility),
    scheduled: release(row.pending_id, row.pending_at, row.pending_visibility),
    ...metadata(row),
  };
}

async function cursor(ctx: PageRead, input: Articles | Revisions) {
  const key = await readCursor(ctx, input, input.op);
  if (!key) return first;
  const [at, id] = key.split('|');
  if (!isBlogDate(at) || !id || routeOf(id) !== ctx.route) invalidCursor();
  return { before_at: at, before_id: id };
}

const first = { before_at: 'infinity', before_id: '00000000-0000-0000-0000-000000000000' };
const windowSize = 64;

function deskParams(ctx: PageRead, target: string | null, deleted = false) {
  return {
    route: ctx.route,
    page_id: ctx.pageId,
    at: ctx.now.toISOString(),
    author: ctx.role === 'author' ? (ctx.accountId ?? missing()) : null,
    target,
    deleted,
    size: windowSize + 1,
  };
}

async function articles(ctx: PageRead, input: Articles): Promise<PageResultFor<'articles'>> {
  const after = await cursor(ctx, input);
  const size = pageSize(input.limit);
  const phrase = input.query?.trim().toLowerCase();
  if (input.query !== undefined && !phrase) invalid();
  const { rows } = await query<Summary>(ctx.tx)(desk, {
    ...deskParams(ctx, null, input.deleted === 'yes'),
    ...after,
  });
  const items: ManagedArticle[] = [];
  // Filters can return a sparse page. Seek past examined records only.
  let examined = 0;
  for (const row of rows) {
    if (examined === windowSize || items.length === size) break;
    examined++;
    if (input.kind && input.kind !== row.kind) continue;
    if (input.status === 'draft' && (row.live_id || row.pending_id)) continue;
    if (input.status === 'published' && !row.live_id) continue;
    if (input.status === 'scheduled' && !row.pending_id) continue;
    if (input.status === 'changes' && (!row.live_id || row.live_id === row.head_revision_id)) continue;
    if (phrase && ![row.slug, row.title, row.summary].some((value) => value.toLowerCase().includes(phrase))) continue;
    items.push(summary(ctx, row));
  }
  const last = examined < rows.length ? rows[examined - 1] : null;
  const next = last
    ? await nextCursor(ctx, input, input.op, last.updated_at.toISOString() + '|' + last.article_id)
    : null;
  return { op: input.op, items, next };
}

async function revisions(ctx: PageRead, input: Revisions): Promise<PageResultFor<'revisions'>> {
  const after = await cursor(ctx, input);
  const size = pageSize(input.limit);
  const { rows } = await query<Revision>(ctx.tx)(history, {
    ...address(ctx, input.articleId),
    ...after,
    size: size + 1,
  });
  const last = rows.length > size ? rows[size - 1] : null;
  const next = last
    ? await nextCursor(ctx, input, input.op, last.created_at.toISOString() + '|' + last.revision_id)
    : null;
  return { op: input.op, items: rows.slice(0, size).map(revision), next };
}

export async function read(
  ctx: PageRead,
  input: PageQueryFor<'articles' | 'draft' | 'revisions'>,
): Promise<PageResultFor<'articles' | 'draft' | 'revisions'>> {
  requireRole(ctx, 'owner', 'admin', 'editor', 'author');
  if (input.op === 'articles') return articles(ctx, input);
  const { rows } = await query<Summary>(ctx.tx)(desk, { ...deskParams(ctx, input.articleId), ...first });
  const article = summary(ctx, rows[0] ?? missing());
  if (input.op === 'revisions') return revisions(ctx, input);
  const selected = await exactRevision(ctx, article.articleId, input.revisionId ?? article.headRevisionId);
  return { op: input.op, article, ...selected };
}
