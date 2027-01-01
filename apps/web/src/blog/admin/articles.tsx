import type { ArticleKind, ManagedPage, PageQueryFor } from '@rezics/blog';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ListRow, ListRowControl, ListRowLink } from '@rezics/ui/list-row';
import { fullDateTime } from '@rezics/ui/relative-time';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { PenLine, Trash2, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { useRegisterHeaderSearchPreset } from '../../search/header-search/preset';
import { firstCursorPage } from '../../search/visited-pages';
import { getBlogLinks, type BlogPrivateProps } from '../bridge';
import { actions, audience, Confirm, link, outline, primary, secondary, subheading } from './controls';
import { useDeskPager, useDeskRead, useDeskWrite } from './operations';

type Status = NonNullable<PageQueryFor<'articles'>['status']> | '' | 'trash';
type Filter = { kind: ArticleKind | ''; status: Status; query: string };
const clear: Filter = { kind: '', status: '', query: '' };
const storage = 'rezics.articles.return';

function returning(scope: string) {
  try {
    const value = JSON.parse(window.sessionStorage.getItem(storage) ?? 'null');
    if (
      value?.scope === scope &&
      ['article', 'page', ''].includes(value.kind) &&
      ['', 'draft', 'published', 'scheduled', 'changes', 'trash'].includes(value.status) &&
      typeof value.query === 'string' &&
      value.query.length <= 256 &&
      typeof value.cursor === 'string' &&
      value.cursor.length <= 4096
    ) {
      return {
        filters: { kind: value.kind, status: value.status, query: value.query } as Filter,
        cursor: value.cursor as string,
      };
    }
  } catch {
    // The first page is always available without tab storage.
  }
  return { filters: clear, cursor: '' };
}

export function Articles({ owner, page }: { owner: BlogPrivateProps; page: ManagedPage }) {
  const links = getBlogLinks(owner.locale);
  const title = m.studio_workspace_articles();
  const scope = JSON.stringify([owner.subject, owner.locale, page.id]);
  const [start] = useState(() => returning(scope));
  useEffect(() => {
    try {
      window.sessionStorage.removeItem(storage);
    } catch {
      // Navigation can continue without a retained address.
    }
  }, []);
  const [filters, update] = useState(start.filters);
  const { kind, status, query } = filters;
  const trash = status === 'trash';
  const pager = useDeskPager(title, firstCursorPage(start.cursor));
  const write = useDeskWrite(owner);
  const { data, notice, refresh } = useDeskRead(owner.api, {
    op: 'articles',
    pageId: page.id,
    ...pager.query,
    limit: '20',
    ...(kind && { kind }),
    ...(query && { query }),
    ...(trash ? { deleted: 'yes' as const } : status && { status }),
  });
  function change(next: Partial<Filter>) {
    update((current) => ({ ...current, ...next }));
    pager.reset();
  }
  function remember() {
    try {
      window.sessionStorage.setItem(storage, JSON.stringify({ scope, ...filters, cursor: pager.query.cursor ?? '' }));
    } catch {
      // Storage restrictions must not prevent opening a draft.
    }
  }
  const search = useMemo(
    () => ({
      list: {
        label: m.blog_admin_article_search(),
        scopeLabel: page.name,
        maxLength: 256,
        draftKey: scope,
        query,
        onSubmit: (value: string) => change({ query: value.trim() }),
      },
    }),
    [scope, page.name, query],
  );
  const hosted = useRegisterHeaderSearchPreset(search);
  const narrowed = !!(query || status || kind);

  return (
    <section className="space-y-4 scroll-mt-20" tabIndex={-1} ref={pager.top}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={subheading}>{title}</h2>
        <div className={actions}>
          <a href={links.write(page.id, 'page')} className={outline} onClick={remember}>
            {m.blog_admin_new_page()}
          </a>
          <a href={links.write(page.id, 'article')} className={primary} onClick={remember}>
            <PenLine className="size-4" aria-hidden />
            {m.blog_admin_new_article()}
          </a>
        </div>
      </div>
      {!hosted && (
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            search.list.onSubmit(String(new FormData(event.currentTarget).get('q') ?? ''));
          }}
        >
          <Input
            key={query}
            name="q"
            type="search"
            aria-label={search.list.label}
            placeholder={search.list.label}
            maxLength={256}
            defaultValue={query}
          />
          <Button type="submit" variant="outline">
            {m.status_search()}
          </Button>
        </form>
      )}
      <div className={actions}>
        <ChoiceField<Filter['kind']>
          className="w-auto min-w-32"
          aria-label={m.home_kind_label()}
          value={kind}
          onValueChange={(kind) => change({ kind })}
          items={[
            { value: '', label: m.home_kind_all() },
            { value: 'article', label: title },
            { value: 'page', label: m.blog_admin_site_page() },
          ]}
        />
        <ChoiceField<Status>
          className="w-auto min-w-36"
          aria-label={m.library_column_status()}
          value={status}
          onValueChange={(status) => change({ status })}
          items={[
            { value: '', label: m.moderation_filter_all_status() },
            { value: 'draft', label: m.creator_editions_draft() },
            { value: 'published', label: m.studio_books_published() },
            { value: 'scheduled', label: m.access_scheduled() },
            { value: 'changes', label: m.blog_admin_changes() },
            { value: 'trash', label: m.knowledge_memo_trash() },
          ]}
        />
        {narrowed && (
          <Button className="ui-control" variant="ghost" onClick={() => change(clear)}>
            {m.refinement_clear()}
          </Button>
        )}
      </div>
      {notice}
      {write.notice}
      {data?.items.length === 0 && (
        <p>
          {data.next || pager.query.cursor
            ? m.blog_admin_sparse()
            : narrowed
              ? m.editor_workbench_no_matches()
              : m.blog_admin_no_articles()}
        </p>
      )}
      <ul>
        {data?.items.map((item) => {
          const current = item.current;
          const scheduled = item.scheduled;
          const allowed = page.role !== 'author' || (!current && !scheduled);
          const edit = links.edit(page.id, item.articleId);
          return (
            <ListRow key={item.articleId} className="flex items-start justify-between gap-2 px-2 py-3 sm:items-center">
              {!trash && (
                <ListRowLink href={edit} onClick={remember}>
                  {m.thread_content_edit()} · {item.title} · {item.slug}
                </ListRowLink>
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <h3 className="font-semibold group-hover:underline underline-offset-4">{item.title}</h3>
                <p className={secondary}>
                  {item.kind === 'page' && m.blog_admin_site_page() + ' · '}
                  {item.language} · /{item.slug}
                </p>
                {current && (
                  <p className="text-sm">
                    {m.studio_books_published()} · {audience(current.visibility)}
                    {current.revisionId !== item.headRevisionId && ' · ' + m.blog_admin_changes()}
                  </p>
                )}
                {scheduled && (
                  <p className="text-sm">
                    {m.access_scheduled()} · {audience(scheduled.visibility)} ·{' '}
                    <time dateTime={scheduled.publishedAt} title={fullDateTime(scheduled.publishedAt, owner.locale)}>
                      {new Date(scheduled.publishedAt).toLocaleString(owner.locale, {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                        timeZoneName: 'short',
                      })}
                    </time>
                  </p>
                )}
                {!current && !scheduled && (
                  <p className={secondary}>
                    {trash ? m.knowledge_memo_trash() : m.creator_editions_draft()} ·{' '}
                    <time dateTime={item.updatedAt} title={fullDateTime(item.updatedAt, owner.locale)}>
                      {new Date(item.updatedAt).toLocaleDateString(owner.locale, { dateStyle: 'medium' })}
                    </time>
                  </p>
                )}
              </div>
              <ListRowControl className="flex flex-col items-center sm:flex-row sm:gap-2">
                {current && !trash && (
                  <a href={links.entry(page.id, item.slug, page.blogEnabled)} className={link}>
                    {m.blog_admin_visit()}
                  </a>
                )}
                {allowed && (
                  <Confirm
                    title={item.title}
                    detail={trash ? item.slug : m.blog_admin_trash_article()}
                    label={trash ? m.trash_restore() : m.thread_delete_confirm()}
                    disabled={write.busy}
                    icon={
                      trash ? (
                        <RotateCcw aria-hidden className="size-4" />
                      ) : (
                        <Trash2 aria-hidden className="size-4 text-muted-foreground" />
                      )
                    }
                    destructive={!trash}
                    compact
                    confirm={() =>
                      void write.submit(
                        {
                          op: trash ? 'restoreArticle' : 'trashArticle',
                          pageId: page.id,
                          articleId: item.articleId,
                          expectedVersionId: item.versionId,
                        },
                        refresh,
                        refresh,
                      )
                    }
                  >
                    {!trash && <p className="wrap-anywhere">/{item.slug}</p>}
                  </Confirm>
                )}
              </ListRowControl>
            </ListRow>
          );
        })}
      </ul>
      {pager.controls(data?.next)}
    </section>
  );
}
