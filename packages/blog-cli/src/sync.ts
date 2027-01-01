import { join } from 'node:path';
import {
  type ManagedPage,
  type ManagedArticle,
  type PageClassification,
  type PageResultFor,
  isBlogDate,
} from '@rezics/blog';
import { draft, download } from './documents.ts';
import { choiceStamp, classification } from './classification.ts';
import { digest, filename, json, privateDir, read, save, slugs, source, type Project } from './project.ts';
import { binding, remember, type Session, type Binding } from './session.ts';

async function* inventory({ client }: Session, pageId: string, slug?: string) {
  let cursor: string | null = null;
  do {
    const page: PageResultFor<'articles'> = await client.read({
      op: 'articles',
      pageId,
      limit: '50',
      ...(slug && { query: slug }),
      ...(cursor && { cursor }),
    });
    yield* page.items;
    if (page.next && cursor === page.next) throw new Error('The article cursor did not advance.');
    cursor = page.next;
  } while (cursor);
}

export function compare(
  entry: Pick<ManagedArticle, 'articleId' | 'headRevisionId' | 'versionId'>,
  local: Binding | undefined,
  raw: string | undefined,
  policy: PageClassification,
) {
  if (raw === undefined) return 'remote only';
  if (local?.articleId !== entry.articleId) return 'collision';
  const edited = digest(raw) !== local.digest;
  if (local.revisionId !== entry.headRevisionId || local.choiceStamp !== choiceStamp(policy, local.choices))
    return edited ? 'conflict' : 'remote changes';
  if (local.versionId !== entry.versionId) return 'release changed';
  return edited ? 'local changes' : 'in sync';
}

export async function status(session: Session, page: ManagedPage) {
  const pageId = page.id;
  const files = new Set(slugs());
  for await (const entry of inventory(session, pageId)) {
    const { slug } = entry;
    files.delete(slug);
    const state = compare(entry, binding(pageId, slug), read(filename(slug)), page.classification);
    console.log(slug, state, entry.current?.visibility ?? 'unpublished', entry.scheduled?.publishedAt ?? '');
  }
  for (const slug of files) console.log(slug, binding(pageId, slug) ? 'remote unavailable' : 'local only');
}

function currentBinding(page: ManagedPage, slug: string) {
  const local = binding(page.id, slug);
  if (local && local.choiceStamp !== choiceStamp(page.classification, local.choices))
    throw new Error(`${slug} uses a changed classification. Pull the article and review its fields.`);
  return local;
}

export async function fields(session: Session, page: ManagedPage, add: boolean) {
  if (add) {
    const proposed = function* () {
      for (const slug of slugs()) {
        currentBinding(page, slug);
        yield source(slug).meta;
      }
    };
    const policy = classification(proposed(), page.classification);
    if (json(page.classification) !== json(policy)) {
      await session.write({ op: 'setFields', pageId: page.id, policy });
      page = (await session.client.read({ op: 'manage', pageId: page.id })).page;
    }
  }
  console.log(json(page.classification));
}

export async function push(session: Session, page: ManagedPage, slug: string) {
  const item = source(slug);
  const local = currentBinding(page, slug);
  if (local?.digest === item.digest) return;
  const { language, kind } = item.meta;
  if (local && (local.kind !== kind || local.language !== language))
    throw new Error('Use a new slug when changing language or article kind.');
  const content = draft(item, page.classification);
  const pageId = page.id;
  await session.write(
    local
      ? { op: 'saveArticle', pageId, articleId: local.articleId, expectedVersionId: local.versionId, draft: content }
      : { op: 'createArticle', pageId, slug, language, kind, draft: content },
    {
      slug,
      digest: item.digest,
      language,
      kind,
      choices: content.filing.choices,
      choiceStamp: choiceStamp(page.classification, content.filing.choices),
    },
  );
}

function checkpoint(article: ManagedArticle, hash: string, policy: PageClassification) {
  const { slug, language, kind, articleId, pageId, versionId, headRevisionId } = article;
  remember(slug, {
    language,
    kind,
    pageId,
    articleId,
    versionId,
    revisionId: headRevisionId,
    digest: hash,
    choices: article.filing.choices,
    choiceStamp: choiceStamp(policy, article.filing.choices),
  });
}

async function* candidates(session: Session, pageId: string, only?: string) {
  const tracked = only ? binding(pageId, only) : undefined;
  if (tracked) {
    const data = await session.client.read({ op: 'draft', pageId, articleId: tracked.articleId });
    if (data.article.slug !== only) throw new Error('The tracked slug does not match the selected article.');
    yield { summary: data.article, content: data.draft };
    return;
  }
  for await (const summary of inventory(session, pageId, only)) {
    if (!only || only === summary.slug) {
      yield { summary, content: undefined };
      if (only) return;
    }
  }
}

export async function pull(session: Session, page: ManagedPage, only: string | undefined, backup: boolean) {
  let found = false;
  for await (const { summary, content } of candidates(session, page.id, only)) {
    const { slug, articleId } = summary;
    found = true;
    const path = filename(slug);
    const local = binding(page.id, slug);
    const original = read(path);
    const state = compare(summary, local, original, page.classification);
    if (state === 'in sync' || state === 'local changes') continue;
    if (state === 'release changed') {
      // Keep the original fingerprint. A remote release cannot mark local edits as uploaded.
      checkpoint(summary, local!.digest, page.classification);
      continue;
    }
    if ((state === 'collision' || state === 'conflict') && !backup)
      throw new Error(`${slug} has local changes. Merge them manually or pull ${slug} --backup first.`);
    const { article, draft: body } = content
      ? { article: summary, draft: content }
      : await session.client.read({ op: 'draft', pageId: page.id, articleId });
    const replacement = download(
      article,
      body,
      page.classification,
      state === 'remote changes' ? source(slug) : undefined,
    );
    if (original !== undefined) {
      const copy = join(privateDir, `${slug}-${digest(original)}.md`);
      if (read(copy) !== original) save(copy, original);
      console.log(`Kept prior source in ${copy}.`);
    }
    if (read(path) !== original) throw new Error(`${path} changed while pulling. Retry after saving.`);
    save(path, replacement, original !== undefined);
    checkpoint(article, digest(replacement), page.classification);
    console.log('Pulled', path);
    if (only) return;
  }
  if (only && !found) throw new Error(`No managed article named ${only}.`);
}

export async function release(
  session: Session,
  pageId: string,
  slug: string,
  op: 'publish' | 'withdraw' | 'cancelSchedule',
  options: { at?: string; unlisted: boolean; replaceSchedule: boolean },
) {
  const local = binding(pageId, slug);
  if (!local) throw new Error('Push or pull this article first.');
  const { versionId: expectedVersionId, articleId, revisionId } = local;
  if (op === 'publish') {
    if (local.choices.length) currentBinding((await session.client.read({ op: 'manage', pageId })).page, slug);
    if (local.digest !== source(slug).digest) throw new Error('Push local changes before publishing.');
    const { article, draft } = await session.client.read({ op: 'draft', pageId, articleId });
    if (article.versionId !== expectedVersionId || article.headRevisionId !== revisionId)
      throw new Error('The article changed. Pull it and review the new revision.');
    if (article.scheduled && !options.replaceSchedule)
      throw new Error('Review the schedule before using --replace-schedule.');
    if (options.at !== undefined && (!isBlogDate(options.at) || Date.parse(options.at) <= Date.now()))
      throw new Error('--at requires a future ISO UTC timestamp including milliseconds.');
    if (draft.originalDate && Date.parse(draft.originalDate) > (options.at ? Date.parse(options.at) : Date.now()))
      throw new Error(
        'The original publication date cannot be later than the release. Choose a later --at or edit the date.',
      );
    await session.write(
      {
        op,
        pageId,
        articleId,
        expectedVersionId,
        revisionId,
        visibility: options.unlisted ? 'unlisted' : 'public',
        ...(options.at && { publishAt: options.at }),
      },
      { ...local, slug },
    );
  } else {
    await session.write({ op, pageId, articleId, expectedVersionId }, { ...local, slug });
  }
}

export async function configure(
  session: Session,
  page: ManagedPage,
  config: Project,
  scope: 'theme' | 'settings',
  version: string | undefined,
) {
  if (!version) {
    console.log(json({ current: page, proposed: config[scope], expectedVersionId: page.versionId }));
    return;
  }
  if (version !== page.versionId) throw new Error('Page changed. Review its current version.');
  const shared = { pageId: page.id, expectedVersionId: version };
  await session.write(
    scope === 'theme'
      ? { op: 'setTheme', ...shared, theme: config.theme }
      : { op: 'updatePage', ...shared, settings: config.settings },
  );
}
