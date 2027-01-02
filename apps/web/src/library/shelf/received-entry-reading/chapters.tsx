import { readSparseWindows, resolvedCursorPages } from '../../../search/read-sparse-windows';
import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, seenCursor, type CursorPage } from '../../../search/visited-pages';
import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { BookOpenIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { languageName } from '../../../subject/language';
import { LibraryDisclosureSummary } from '../../disclosure-summary';
import { PersonalShelfOrigin } from '../personal-shelf-origin';
import type { OpenShelfChapter } from '../shelf-return';
import type { ShelfRow } from '../shelf-rows';
import { chaptersSinceEntry, readEntryChapters, type ChapterPage } from './chapter-read';
import { shelfEdition } from './edition';
import { entryChapterTime } from './chapter-time';

type ChapterWindow = {
  page?: Extract<ChapterPage, { state: 'loaded' }>;
  status: ChapterPage['state'] | 'loading';
  pages?: CursorPage[];
  retry?: CursorPage[];
};

export function EntryChapters({
  row,
  locale,
  isCurrent,
  openChapter,
}: {
  row: ShelfRow;
  locale: Locale;
  isCurrent: () => boolean;
  openChapter: OpenShelfChapter;
}) {
  const origin = useContext(PersonalShelfOrigin);
  const viewer = origin?.viewer();
  const { entry } = row;
  const { subjectId } = entry;
  const created = entryChapterTime(entry.createdAt);
  if (
    !origin ||
    !viewer ||
    !created ||
    !entry.incarnationId ||
    !shelfEdition(entry) ||
    row.conflict ||
    row.unknownRemove ||
    row.unknownIntent ||
    row.failure === 'closed' ||
    row.failure === 'denied' ||
    row.failure === 'signed-out'
  )
    return null;
  return (
    <ChapterDisclosure
      key={JSON.stringify([viewer, subjectId, entry.incarnationId, locale])}
      locale={locale}
      created={created}
      viewer={viewer}
      headers={origin.headers}
      subjectId={subjectId}
      isCurrent={() => isCurrent() && origin.viewer() === viewer}
      openChapter={(event) => openChapter(event, entry)}
    />
  );
}

function ChapterDisclosure({
  locale,
  headers,
  created,
  viewer,
  subjectId,
  isCurrent,
  openChapter,
}: {
  locale: Locale;
  created: NonNullable<ReturnType<typeof entryChapterTime>>;
  headers: () => Headers;
  viewer: string;
  subjectId: string;
  isCurrent: () => boolean;
  openChapter: React.MouseEventHandler<HTMLAnchorElement>;
}) {
  const options = { locale };
  const disclosure = useRef<HTMLDetailsElement>(null);
  const request = useRef<AbortController | null>(null);
  const [result, setResult] = useState<ChapterWindow>();
  useLayoutEffect(() => () => request.current?.abort(), []);
  const page = result?.page;
  const status = result?.status;
  const loading = status === 'loading';
  const check = async (pages: CursorPage[] = firstCursorPage()) => {
    if (!disclosure.current?.open || !isCurrent() || request.current) return;
    const control = new AbortController();
    request.current = control;
    const current = () => request.current === control && !!disclosure.current?.open && isCurrent();
    const prior = pages.slice(0, -1).map((page) => page.cursor);
    let response: ChapterPage;
    try {
      const turn = await readSparseWindows<ChapterPage>({
        cursor: pages.at(-1)?.cursor ?? null,
        prior,
        current,
        signal: control.signal,
        read: async (cursor, signal) => {
          pages = resolvedCursorPages(pages, cursor);
          const read = await readEntryChapters({
            headers: headers(),
            data: { viewer, locale, subjectId, ...(cursor ? { cursor } : {}) },
            signal,
          });
          return read.state === 'loaded' ? chaptersSinceEntry(read, created) : read;
        },
        next: (value) => (value.state === 'loaded' && !value.items.length ? value.nextCursor : null),
      });
      const value = turn.value;
      response =
        value.state === 'loaded' &&
        value.nextCursor &&
        (seenCursor(turn.history, value.nextCursor) || prior.includes(value.nextCursor))
          ? { state: 'stale' }
          : value;
    } catch {
      response = { state: 'unavailable' };
    }
    if (control.signal.aborted || !disclosure.current?.open || !isCurrent()) return;
    request.current = null;
    if (
      (response.state === 'loaded' || response.state === 'denied') &&
      disclosure.current.querySelector('button:focus')
    )
      disclosure.current.querySelector('summary')?.focus({ preventScroll: true });
    if (response.state === 'loaded') {
      setResult({ status: 'loaded', pages, page: response });
    } else if (response.state === 'unavailable') {
      setResult({ ...result, retry: pages, status: 'unavailable' });
    } else {
      setResult({ status: response.state });
    }
  };
  const format = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
  const sameMinute = page?.items.some((item) => item.releasedAt.slice(0, 16) === created.instant.slice(0, 16));
  const time = (value: string) => (
    <time dateTime={value} title={value}>
      {sameMinute ? (
        <bdi dir="ltr">{value.slice(0, -1).replace('T', ' ')} UTC</bdi>
      ) : (
        format.format(new Date(value)) + ' UTC'
      )}
    </time>
  );
  if (!isCurrent()) return null;
  return (
    <details
      ref={disclosure}
      className="min-w-0 border-y py-1 text-sm"
      data-entry-chapters=""
      onToggle={(event) => {
        if (event.currentTarget.open && isCurrent()) void check();
        else {
          request.current?.abort();
          request.current = null;
          setResult(undefined);
        }
      }}
    >
      <LibraryDisclosureSummary
        className="w-fit font-medium"
        onClick={(event) => {
          if (!isCurrent()) event.preventDefault();
        }}
      >
        {m.library_entry_chapters_check({}, options)}
      </LibraryDisclosureSummary>
      <div className="space-y-2 pb-3 wrap-anywhere" aria-live="polite" aria-busy={loading}>
        <p className="text-muted-foreground">
          {m.library_entry_reading_created({}, options)} · {time(created.instant)}
        </p>
        <p className="text-muted-foreground">{m.library_entry_chapters_scope({}, options)}</p>
        {status === 'loaded' && page?.items.length === 0 ? <p>{m.library_entry_chapters_empty({}, options)}</p> : null}
        {page?.items.map((item) => (
          <div key={item.catalogueId} className="space-y-1 py-1">
            <p>
              {m.library_entry_chapters_publication({}, options)} · <bdi>{item.publication || item.catalogueId}</bdi>
              {item.publication &&
              page.items.some((other) => other !== item && other.publication === item.publication) ? (
                <code className="ms-1 text-xs">{item.catalogueId}</code>
              ) : null}
            </p>
            <a
              className="ui-control inline-flex max-w-full items-center gap-1.5 font-semibold text-destination underline-offset-4 hover:underline focus-visible:underline"
              href={item.href}
              onClick={(event) => {
                if (!isCurrent()) event.preventDefault();
                else openChapter(event);
              }}
            >
              <BookOpenIcon aria-hidden="true" className="size-4 shrink-0" />
              <bdi>{item.title}</bdi>
            </a>
            <p className="text-muted-foreground">
              {m.library_entry_chapters_body({}, options)} ·{' '}
              <bdi>
                {item.language
                  ? (languageName(item.language, locale) ?? item.language)
                  : m.library_entry_chapters_unknown({}, options)}
              </bdi>
            </p>
            <p className="text-muted-foreground">
              {m.library_entry_chapters_first({}, options)} · {time(item.releasedAt)}
            </p>
          </div>
        ))}
        {status === 'denied' ? <p>{m.library_entry_chapters_denied({}, options)}</p> : null}
        {status === 'unavailable' ? <p>{m.library_entry_chapters_unavailable({}, options)}</p> : null}
        {status === 'stale' ? <p>{m.library_entry_chapters_stale({}, options)}</p> : null}
        {loading && <p role="status">{m.library_entry_chapters_loading({}, options)}</p>}
        {status === 'unavailable' || status === 'stale' ? (
          <Button type="button" variant="outline" className="ui-control" onClick={() => void check(result?.retry)}>
            {status === 'stale'
              ? m.library_entry_chapters_restart({}, options)
              : m.library_entry_chapters_retry({}, options)}
          </Button>
        ) : null}
        {page && result?.pages && (
          <VisitedPageNavigation
            section={m.library_entry_chapters_check({}, options)}
            busy={loading}
            locale={locale}
            {...cursorPageNavigation(result.pages, result.retry ? null : page.nextCursor, (pages) => void check(pages))}
          />
        )}
      </div>
    </details>
  );
}
