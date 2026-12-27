import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, RefreshCw, Trash2 } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../paraglide/messages.js';
import { DocumentBody } from '../document-body';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { advanceTrail, startTrail, type PageMove } from '../search/visited-pages';
import { subjectHref } from '../subject/subject-href';
import { knowledgeActionLink, knowledgeControl } from './workspace';
import type { MemoDetail, MemoList, MemoPage, MemoRevision, MemoSummary } from './memo';
import type { MemoOperations } from './memo-workspace';

export function memoDate(value: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

export function MemoLinks({
  detail,
  locale,
  remove,
}: {
  detail: MemoDetail;
  locale: string;
  remove?: ((index: number) => void) | undefined;
}) {
  if (!detail.links.length) return null;
  return (
    <ul className="divide-y divide-border text-sm">
      {detail.links.map((item, i) => (
        <li key={i} className="flex min-h-11 items-center justify-between gap-3">
          {item ? (
            <a
              href={subjectHref({ id: item.id, label: item.title }, locale).href}
              target="_blank"
              rel="noreferrer"
              className={knowledgeActionLink}
            >
              <bdi>{item.title}</bdi>
            </a>
          ) : (
            <span className="text-muted-foreground">
              {m.knowledge_history_reference_unavailable()} · {i + 1}
            </span>
          )}
          {remove && (
            <Button variant="ghost" className={knowledgeControl} onClick={() => remove(i)}>
              {m.editor_unlink()}
              <span className="sr-only"> {item?.title ?? i + 1}</span>
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

type ListProps = {
  locale: string;
  operations: MemoOperations;
  list: MemoList;
  select: (row: MemoSummary | MemoRevision) => void;
  toggle?: () => void;
  disabled?: boolean;
  revision?: number;
};

export function MemoRows({ locale, operations, list, select, toggle, disabled, revision = 0 }: ListProps) {
  const [address, setAddress] = useState<{ cursor: string | undefined; trail: ReturnType<typeof startTrail> }>({
    cursor: undefined,
    trail: startTrail(undefined),
  });
  const [loaded, setLoaded] = useState<{
    address: typeof address;
    revision: number;
    result: MemoPage | 'retry' | 'stale';
  }>();
  const result = loaded?.address === address && loaded.revision === revision ? loaded.result : undefined;
  const page = typeof result === 'object' ? result : undefined;
  const failure = typeof result === 'string' ? result : undefined;
  const heading = useRef<HTMLHeadingElement>(null);
  const focus = useRef(false);
  const kind = list.kind;
  const historyId = list.kind === 'history' ? list.memoId : undefined;
  const title =
    kind === 'history'
      ? m.knowledge_history_heading()
      : kind === 'trashed'
        ? m.knowledge_memo_trash()
        : m.knowledge_memo_recent();

  useEffect(() => {
    let active = true;
    const list: MemoList = historyId
      ? { kind: 'history', memoId: historyId }
      : { kind: kind === 'trashed' ? 'trashed' : 'active' };
    void operations.read({ ...list, ...(address.cursor ? { cursor: address.cursor } : {}) }).then((result) => {
      if (!active || !operations.current()) return;
      setLoaded({
        address,
        revision,
        result:
          result.state === 'page'
            ? result.page
            : result.state === 'stale' || result.state === 'missing'
              ? 'stale'
              : 'retry',
      });
      if (focus.current) {
        focus.current = false;
        heading.current?.focus();
      }
    });
    return () => {
      active = false;
    };
  }, [address, operations, historyId, kind, revision]);

  function move(cursor: string | undefined, direction: PageMove) {
    focus.current = true;
    setAddress({ cursor, trail: advanceTrail(address.trail, address.cursor, cursor, direction) });
  }
  const dates = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }), [locale]);
  const formatted = (value: string) => dates.format(new Date(value));
  const peers = identityPeers(
    page?.items ?? [],
    (item) => ('memoId' in item ? item.memoId : item.revisionId),
    (item) => [item.excerpt, formatted('createdAt' in item ? (item.restoreUntil ?? item.createdAt) : item.savedAt)],
  );
  return (
    <section className="min-w-0" aria-label={title}>
      <div className="flex flex-wrap items-center gap-x-1 border-b border-border pb-1">
        <h2 ref={heading} tabIndex={-1} className="mr-auto scroll-mt-24 text-base font-semibold">
          {title}
        </h2>
        {toggle && (
          <Button variant="ghost" className={knowledgeControl} onClick={toggle}>
            {kind === 'active' ? <Trash2 aria-hidden /> : <ArrowLeft aria-hidden />}
            {kind === 'active' ? m.knowledge_memo_trash() : m.knowledge_memo_recent()}
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="ui-touch-target"
          aria-label={m.knowledge_memo_refresh()}
          title={m.knowledge_memo_refresh()}
          onClick={() => move(undefined, 'first')}
        >
          <RefreshCw aria-hidden />
        </Button>
      </div>
      {failure ? (
        <div className="flex flex-wrap items-center gap-2 py-3 text-sm">
          <p role="alert">
            {failure === 'retry'
              ? m.knowledge_private_unavailable()
              : kind === 'history'
                ? m.knowledge_history_stale()
                : m.knowledge_memo_stale()}
          </p>
          {failure === 'retry' ? (
            <Button variant="outline" className={knowledgeControl} onClick={() => setAddress({ ...address })}>
              {m.knowledge_navigation_retry()}
            </Button>
          ) : (
            <Button variant="outline" className={knowledgeControl} onClick={() => move(undefined, 'first')}>
              {m.knowledge_notebook_trash_restart()}
            </Button>
          )}
        </div>
      ) : !page ? (
        <p role="status" className="py-4 text-sm text-muted-foreground">
          {m.knowledge_navigation_preparing()}
        </p>
      ) : (
        <>
          {!page.items.length && (
            <p className="py-4 text-sm text-muted-foreground" role="status">
              {kind === 'history'
                ? m.knowledge_history_empty()
                : kind === 'trashed'
                  ? m.knowledge_memo_trash_empty()
                  : address.cursor
                    ? m.knowledge_memo_page_empty()
                    : m.knowledge_memo_empty()}
            </p>
          )}
          <ul className="divide-y divide-border">
            {page.items.map((item) => {
              const saved = 'memoId' in item ? item : undefined;
              const key = saved?.memoId ?? item.revisionId;
              const date = saved?.createdAt ?? item.savedAt;
              const matches = peers.get(key);
              const content = (
                <span className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                  <span className="min-w-0">
                    <bdi className="line-clamp-2 leading-snug">{item.excerpt}</bdi>
                    {matches && (
                      <span className="font-mono text-xs text-muted-foreground">{shortenIdentifier(key, matches)}</span>
                    )}
                  </span>
                  <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                    {saved?.restoreUntil ? (
                      <>
                        {m.knowledge_lifecycle_window()}{' '}
                        <time dateTime={saved.restoreUntil}>{formatted(saved.restoreUntil)}</time>
                      </>
                    ) : (
                      <time dateTime={date}>{formatted(date)}</time>
                    )}
                  </span>
                </span>
              );
              return (
                <li key={key}>
                  {kind === 'trashed' ? (
                    <div className="flex items-center gap-2 py-3">
                      {content}
                      {operations.can('restore') && (
                        <Button
                          className={knowledgeControl}
                          variant="outline"
                          disabled={disabled}
                          onClick={() => select(item)}
                        >
                          {m.knowledge_memo_restore()}
                        </Button>
                      )}
                    </div>
                  ) : operations.can('read') ? (
                    <button
                      type="button"
                      onClick={() => select(item)}
                      disabled={disabled}
                      className="group flex min-h-12 w-full cursor-pointer items-center gap-2 rounded-sm py-3 text-start hover:text-primary focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default"
                    >
                      {content}
                      <ChevronRight
                        aria-hidden
                        className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground"
                      />
                    </button>
                  ) : (
                    <div className="py-3">{content}</div>
                  )}
                </li>
              );
            })}
          </ul>
          <VisitedPageNavigation
            current={address.cursor}
            offered={page.next}
            section={title}
            trail={address.trail}
            onSelect={move}
          />
        </>
      )}
    </section>
  );
}

export function MemoHistory({
  memoId,
  operations,
  locale,
}: {
  memoId: string;
  operations: MemoOperations;
  locale: string;
}) {
  const [selection, setSelection] = useState<string>();
  const [result, setResult] = useState<MemoDetail | null>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!selection) return;
    let active = true;
    void operations.read({ kind: 'read', memoId, revisionId: selection }).then((response) => {
      if (active && operations.current()) setResult(response.state === 'detail' ? response.detail : null);
    });
    return () => {
      active = false;
    };
  }, [memoId, selection, retry, operations]);
  return (
    <>
      <div hidden={!!selection}>
        <MemoRows
          list={{ kind: 'history', memoId }}
          operations={operations}
          locale={locale}
          select={(row) => {
            setResult(undefined);
            setSelection(row.revisionId);
          }}
        />
      </div>
      {selection && (
        <section className="space-y-3 border-t border-border py-3">
          <Button variant="ghost" className={knowledgeControl} onClick={() => setSelection(undefined)}>
            <ArrowLeft aria-hidden />
            {m.knowledge_history_back()}
          </Button>
          {result === undefined ? (
            <p role="status">{m.knowledge_navigation_preparing()}</p>
          ) : !result ? (
            <div>
              <p role="alert">{m.knowledge_history_unavailable()}</p>
              <Button
                variant="outline"
                className={knowledgeControl}
                onClick={() => {
                  setResult(undefined);
                  setRetry((n) => n + 1);
                }}
              >
                {m.knowledge_retry()}
              </Button>
            </div>
          ) : (
            <>
              <h3 className="font-semibold">{memoDate(result.savedAt, locale)}</h3>
              <DocumentBody document={result.body} locale={locale} />
              <MemoLinks detail={result} locale={locale} />
            </>
          )}
        </section>
      )}
    </>
  );
}
