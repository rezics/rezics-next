import {
  isArticleSlug,
  isBlogDate,
  isBlogLanguage,
  type ArticleKind,
  type ArticleRelease,
  type PageCommandFor,
  type PageFiling,
  type PageReceipt,
} from '@rezics/blog';
import { hasDocumentContent } from '@rezics/document';
import { newId } from '../../../route/route.ts';
import { conflict, deny, invalid, missing, query, requireRole, type PageWrite } from '../operation.ts';
import { claimBlogImages } from './media.ts';
import { address, articleImages, checkFiling, exactRevision, saveRevision } from './revision.ts';
import advance from './advance.sql';
import clear from './clear.sql';
import create from './create.sql';
import lock from './lock.sql';
import releases from './releases.sql';
import select from './select.sql';
import stamp from './stamp.sql';

type Change = PageCommandFor<
  'createArticle' | 'saveArticle' | 'publish' | 'withdraw' | 'cancelSchedule' | 'trashArticle' | 'restoreArticle'
>;
type Head = {
  kind: ArticleKind;
  author_id: string | null;
  head_revision_id: string;
  version_id: string;
  removed_at: Date | null;
  filing: PageFiling;
};
type Slot = {
  revision_id: string;
  starts_at: Date;
  published_at: Date;
  ends_at: Date | null;
  visibility: ArticleRelease['visibility'];
  choices: string[];
};

async function start(ctx: PageWrite, input: PageCommandFor<'createArticle'>): Promise<PageReceipt> {
  const { route, pageId } = ctx;
  if (!isArticleSlug(input.slug) || !isBlogLanguage(input.language)) invalid();
  const articleId = newId(route);
  const revisionId = newId(route);
  const versionId = newId(route);
  const created = await query(ctx.tx)(create, {
    ...address(ctx, articleId),
    author_id: ctx.accountId,
    kind: input.kind,
    language: input.language,
    slug: input.slug,
    revision_id: revisionId,
    version_id: versionId,
    at: ctx.now.toISOString(),
  });
  if (created.rowCount !== 1) conflict();
  await saveRevision(ctx, articleId, revisionId, input.draft, []);
  return { pageId, articleId, versionId, revisionId };
}

async function insertSlot(ctx: PageWrite, articleId: string, slot: Slot) {
  await query(ctx.tx)(select, {
    ...address(ctx, articleId),
    revision_id: slot.revision_id,
    starts_at: slot.starts_at.toISOString(),
    published_at: slot.published_at.toISOString(),
    ends_at: slot.ends_at?.toISOString() ?? null,
    visibility: slot.visibility,
    choices: slot.choices,
  });
}

// Rebuild at most two rows under the same article lock as the private head.
// A due schedule is already the current release. Cancelling it is a conflict.
async function release(
  ctx: PageWrite,
  input: PageCommandFor<'publish' | 'withdraw' | 'cancelSchedule' | 'trashArticle'>,
  head: Head,
  versionId: string,
) {
  const key = address(ctx, input.articleId);
  const { rows } = await query<Slot>(ctx.tx)(releases, key);
  const current = rows.find((r) => r.starts_at <= ctx.now && (r.ends_at === null || r.ends_at > ctx.now));
  const scheduled = rows.find((r) => r.starts_at > ctx.now);
  if (ctx.role === 'author' && rows.length) deny();
  if (input.op === 'withdraw' && !rows.length) conflict();
  if (input.op === 'cancelSchedule' && !scheduled) conflict();

  const next: Slot[] = [];
  if (input.op === 'publish') {
    const { draft } = await exactRevision(ctx, input.articleId, input.revisionId);
    if (!hasDocumentContent(draft.body)) invalid();
    await claimBlogImages(ctx, input.articleId, articleImages(draft.body.doc, draft.coverUrl), false);
    const filing = { ...draft.filing, policyRevision: ctx.page.classification.revision };
    // A historical selection cannot bypass the current policy by changing a
    // protected branch or by withdrawing the article before reselecting it.
    for (const previous of [head.filing.choices, current?.choices ?? [], scheduled?.choices]) {
      if (previous) checkFiling(ctx, filing, previous, head.kind === 'article');
    }
    let starts = ctx.now;
    if (input.publishAt !== undefined) {
      if (!isBlogDate(input.publishAt)) invalid();
      starts = new Date(input.publishAt);
      if (starts <= ctx.now) invalid();
      if (current) next.push({ ...current, ends_at: starts });
    }
    // The edition may start later than its original publication. A correction
    // keeps the article in its archive month unless the publisher supplies another date.
    const published = draft.originalDate ? new Date(draft.originalDate) : (current?.published_at ?? starts);
    if (published > starts) invalid();
    next.push({
      revision_id: input.revisionId,
      starts_at: starts,
      published_at: published,
      ends_at: null,
      visibility: input.visibility,
      choices: filing.choices,
    });
  } else if (input.op === 'cancelSchedule' && current) {
    next.push({ ...current, ends_at: null });
  }
  if (!rows.length && !next.length) return;
  await query(ctx.tx)(clear, key);
  for (const slot of next) await insertSlot(ctx, input.articleId, slot);
  await query(ctx.tx)(stamp, { route: ctx.route, page_id: ctx.pageId, version_id: versionId });
}

export async function change(ctx: PageWrite, input: Change): Promise<PageReceipt> {
  const role = requireRole(ctx, 'owner', 'admin', 'editor', 'author');
  if (input.op === 'createArticle') return start(ctx, input);
  if (input.op === 'publish' || input.op === 'withdraw' || input.op === 'cancelSchedule') {
    requireRole(ctx, 'owner', 'admin', 'editor');
  }
  const { articleId } = input;
  const key = address(ctx, articleId);
  const { rows } = await query<Head>(ctx.tx)(lock, key);
  const head = rows[0] ?? missing();
  if (role === 'author' && head.author_id !== ctx.accountId) missing();
  if ((input.op === 'restoreArticle') !== (head.removed_at !== null)) missing();
  if (head.version_id !== input.expectedVersionId) conflict();

  const versionId = newId(ctx.route);
  let headId = head.head_revision_id;
  if (input.op === 'saveArticle') {
    headId = newId(ctx.route);
    await saveRevision(ctx, articleId, headId, input.draft, head.filing.choices);
  } else if (input.op !== 'restoreArticle') {
    await release(ctx, input, head, versionId);
  }
  const at = ctx.now.toISOString();
  const updated = await query(ctx.tx)(advance, {
    ...key,
    version_id: versionId,
    head: headId,
    expected: head.version_id,
    at,
    removed_at: input.op === 'trashArticle' ? at : null,
  });
  if (updated.rowCount !== 1) conflict();
  const revisionId = input.op === 'publish' ? input.revisionId : headId;
  return { pageId: ctx.pageId, articleId, versionId, revisionId };
}
