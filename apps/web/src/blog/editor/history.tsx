import type { ManagedArticle, PageResultFor } from '@rezics/blog';
import type { BlogClient } from '@rezics/client/blog';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, type CursorPage } from '../../search/visited-pages';
import { exactTime } from './draft';

export function History({
  article,
  pages,
  setPages,
  locale,
  api,
  preview,
}: {
  article: ManagedArticle;
  pages: CursorPage[];
  setPages: (next: CursorPage[]) => void;
  locale: string;
  api: BlogClient;
  preview: (revisionId: string) => void;
}) {
  const { pageId, articleId } = article;
  const [result, setResult] = useState<PageResultFor<'revisions'> | null>(null);
  const [failed, setFailed] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    const request = new AbortController();
    const cursor = pages.at(-1)?.cursor;
    setFailed(false);
    setResult(null);
    api.read({ op: 'revisions', pageId, articleId, limit: '10', ...(cursor ? { cursor } : {}) }, request.signal).then(
      (page) => {
        if (!request.signal.aborted) setResult(page);
      },
      () => {
        if (!request.signal.aborted) setFailed(true);
      },
    );
    return () => request.abort();
  }, [pages, api, pageId, articleId]);
  useEffect(() => {
    if ((result || failed) && moved.current) list.current?.focus();
  }, [result, failed]);
  return (
    <div ref={list} tabIndex={-1} className="min-w-0 space-y-3 outline-none">
      {failed ? (
        <>
          <p role="alert">{m.own_drafts_unavailable()}</p>
          <Button type="button" className="ui-control" onClick={() => setPages([...pages])}>
            {m.own_drafts_retry()}
          </Button>
          {pages.length > 1 && (
            <Button type="button" className="ui-control" variant="outline" onClick={() => setPages(firstCursorPage())}>
              {m.own_drafts_first_page()}
            </Button>
          )}
        </>
      ) : result ? (
        <>
          {!result.items.length && <p>{m.studio_workspace_empty_page()}</p>}
          <ol className="divide-y">
            {result.items.map((row) => (
              <li key={row.revisionId} className="flex flex-wrap items-center gap-2 py-3">
                <div className="min-w-0 flex-1 basis-52">
                  <p className="font-medium wrap-anywhere">
                    <bdi>{row.title}</bdi>
                  </p>
                  <div className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                    <time dateTime={row.createdAt}>{exactTime(row.createdAt, locale)}</time>
                    <ResourceIdentifier
                      label={m.own_drafts_revision()}
                      value={row.revisionId}
                      peers={result.items.map((item) => item.revisionId)}
                    />
                    {row.revisionId === article.headRevisionId && <span>{m.gapmixpages_latest()}</span>}
                    {row.revisionId === article.current?.revisionId && <span>{m.knowledge_published()}</span>}
                    {row.revisionId === article.scheduled?.revisionId && <span>{m.access_scheduled()}</span>}
                  </div>
                </div>
                <Button
                  type="button"
                  className="ui-control"
                  variant="outline"
                  aria-label={[m.studio_workspace_preview(), row.title, exactTime(row.createdAt, locale)].join(' · ')}
                  onClick={() => preview(row.revisionId)}
                >
                  {m.studio_workspace_preview()}
                </Button>
              </li>
            ))}
          </ol>
          <VisitedPageNavigation
            section={m.studio_workspace_versions()}
            locale={locale}
            {...cursorPageNavigation(pages, result.next, (next) => {
              moved.current = true;
              setPages(next);
            })}
          />
        </>
      ) : (
        <p role="status">{m.studio_workspace_loading_versions()}</p>
      )}
    </div>
  );
}
