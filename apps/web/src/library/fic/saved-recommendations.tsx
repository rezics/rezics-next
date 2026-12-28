import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { advanceTrail, startTrail } from '../../search/visited-pages';
import { csrfHeaders } from '../../session/browser-state';
import { CurrentCard } from './community';
import { readFicEntry, type Entry } from './community/actions';
import { discoveryLabels } from './discovery/copy';
import { formatFicPoint } from './point';
import { readCopy } from './read-copy';
import { savedLinks } from './saved-links';
import { senderCopy } from './sender-copy';
import { FicError, type FicShelf } from './shelf';
import { covered } from './today';
import { control, message, useFic } from './visit';

const first = (text = '') => ({ text, cursor: undefined as string | undefined, trail: startTrail(undefined) });
type SearchWindow = ReturnType<typeof first>;
type Result = {
  window: SearchWindow;
  shelf: FicShelf;
  page?: Awaited<ReturnType<typeof savedLinks<Entry>>>;
  error?: string;
  changed?: boolean;
};

export function SavedRecommendations({ viewer, active }: { viewer: string; active: boolean }) {
  const { shelf, open, openPost } = useFic();
  const locale = getLocale();
  const copy = readCopy[locale];
  const t = discoveryLabels(locale);
  const words = senderCopy[locale];
  const heading = useRef<HTMLDivElement>(null);
  const [query, write] = useState('');
  const [filter, change] = useState(() => first());
  const [result, set] = useState<Result>();
  const { text, cursor, trail } = filter;
  const answer =
    active && result?.shelf === shelf && result.window === filter && shelf.isCurrent() ? result : undefined;
  const page = answer?.page;

  useEffect(() => {
    set(undefined);
    if (!active) return;
    let controller: AbortController | undefined;
    function clear() {
      controller?.abort();
      set(undefined);
    }
    function read() {
      clear();
      if (document.hidden || !shelf.isCurrent()) return;
      controller = new AbortController();
      const { signal } = controller;
      const current = () => !signal.aborted && shelf.isCurrent();
      const lookup = (postId: string) =>
        readFicEntry({ data: { viewer, locale, postId, query: { view: 'card' } }, headers: csrfHeaders(), signal });
      void savedLinks(shelf, cursor, text, lookup, signal)
        .then((page) => {
          if (current()) set({ shelf, window: filter, page });
        })
        .catch((error) => {
          if (current())
            set({
              shelf,
              window: filter,
              error: message(error),
              changed: error instanceof FicError && error.code === 'changed',
            });
        });
    }
    read();
    document.addEventListener('visibilitychange', read);
    window.addEventListener('pageshow', read);
    window.addEventListener('pagehide', clear);
    return () => {
      controller?.abort();
      document.removeEventListener('visibilitychange', read);
      window.removeEventListener('pageshow', read);
      window.removeEventListener('pagehide', clear);
    };
  }, [shelf, filter, active, viewer, locale]);

  return (
    <div className="min-w-0 space-y-3" ref={heading} tabIndex={-1}>
      <form
        autoComplete="off"
        className="flex min-w-0 flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          change(first(query.trim()));
        }}
      >
        <label className="grid min-w-0 flex-1 basis-48 gap-1 font-medium">
          {words.name}
          <Input type="search" maxLength={160} value={query} onChange={(event) => write(event.target.value)} />
        </label>
        <Button className={control} type="submit" variant="outline">
          <Search aria-hidden className="size-4" />
          {t.search}
        </Button>
        {!!text && (
          <Button
            type="button"
            className={control}
            variant="ghost"
            onClick={() => {
              write('');
              change(first());
            }}
          >
            {t.clear}
          </Button>
        )}
      </form>
      <p className="max-w-prose text-muted-foreground">{words.scope}</p>
      {text && (
        <p className="font-medium">
          {t.search} · <bdi>{text}</bdi>
        </p>
      )}
      {!answer ? (
        <p role="status">{t.loading}</p>
      ) : answer.error ? (
        <div>
          <p role="alert">{answer.error}</p>
          <Button
            type="button"
            variant="outline"
            className={control}
            onClick={() => change(answer.changed ? first(text) : { ...filter })}
          >
            {answer.changed ? t.start : t.retry}
          </Button>
        </div>
      ) : null}
      {page && (
        <>
          {page.rows.length ? (
            <ul className="min-w-0 divide-y border-y">
              {page.rows.map(({ item, postId, card }) => (
                <li key={item.id + postId} className="min-w-0 py-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2">
                    <button
                      data-fic-return={item.id + '/' + postId}
                      type="button"
                      className="ui-control min-w-0 text-start text-base font-medium hover:underline"
                      onClick={() => open(item)}
                    >
                      <bdi>
                        {covered(item)
                          ? formatFicPoint(item.waiting!, locale)
                          : [item.label, item.version].filter(Boolean).join(' · ')}
                      </bdi>
                    </button>
                    <ResourceIdentifier value={item.id} label={t.label} />
                  </div>
                  {card ? (
                    <CurrentCard
                      versionId={item.id}
                      viewer={viewer}
                      entry={card}
                      canon={item.canon}
                      postId={postId}
                      isCurrent={shelf.isCurrent}
                      onOpen={(id) => openPost(id, item.id)}
                    />
                  ) : (
                    <span className="text-muted-foreground">
                      {words.unavailable} · <ResourceIdentifier value={postId} label={copy.groups} />
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p>{page.checked || page.next || cursor ? words.empty : t.noItems}</p>
          )}
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <p role="status">
              {words.checked} · {page.checked} · {page.next ? t.unfinished : t.end}
            </p>
            {page.unavailable > 0 && (
              <Button type="button" variant="ghost" className={control} onClick={() => change({ ...filter })}>
                {words.unavailable} · {page.unavailable} · {t.retry}
              </Button>
            )}
          </div>
          <VisitedPageNavigation
            current={cursor}
            offered={page.next}
            trail={trail}
            section={copy.groups}
            locale={locale}
            onSelect={(target, movement) => {
              if (!shelf.isCurrent()) return;
              change({ text, cursor: target, trail: advanceTrail(trail, cursor, target, movement) });
              heading.current?.focus();
            }}
          />
        </>
      )}
    </div>
  );
}
