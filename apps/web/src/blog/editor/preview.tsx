import type { ManagedPage, PublishedArticle } from '@rezics/blog';
import { isBlogDate } from '@rezics/blog';
import { BlogView } from '@rezics/blog-theme';
import '@rezics/blog-theme/styles.css';
import { useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getBlogLinks } from '../bridge';
import { BlogDocument } from '../reader/document';
import { normalized, type EditorProps, type SavedDraft, type WorkingDraft } from './draft';

export function Preview({
  page,
  work,
  selected,
  locale,
  subject,
}: {
  page: ManagedPage;
  work: WorkingDraft;
  selected: SavedDraft | null;
} & Pick<EditorProps, 'locale' | 'subject'>) {
  const [now] = useState(() => new Date().toISOString());
  const { draft, ...address } = normalized(work);
  const links = getBlogLinks(locale);
  const publication = [selected?.article.current, selected?.article.scheduled].find(
    (release) => release && release.revisionId === selected?.revision.revisionId,
  );
  const { originalDate, ...content } = draft;
  const article: PublishedArticle = {
    ...address,
    ...content,
    ...(isBlogDate(originalDate) ? { originalDate } : {}),
    title: content.title || m.own_drafts_no_title(),
    pageId: page.id,
    articleId: selected?.article.articleId ?? '',
    authorId: selected ? selected.article.authorId : subject,
    revisionId: selected?.revision.revisionId ?? 'preview',
    updatedAt: selected?.revision.createdAt ?? now,
    publishedAt: publication?.publishedAt ?? now,
    visibility: publication?.visibility ?? 'unlisted',
  };
  return (
    <BlogView
      page={page}
      locale={locale}
      homeHref={page.blogEnabled ? links.blog(page.id) : links.page(page.id)}
      entryHref={(entry) => links.entry(page.id, entry.slug, page.blogEnabled)}
      view={{
        kind: 'article',
        article,
        body: <BlogDocument document={article.body} locale={locale} visitKey={article.revisionId} />,
      }}
    />
  );
}
