import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import { QueryClientContext } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { AnonymousSessionContext, useSession } from '../../session/query';
import { bookWorkReturn } from './address';
import { BookPublicationsList } from './book-publications-list';
import { withBookCatalogueReturn } from './catalogue-navigation';
import { ChapterContentsList, ChapterContentsRow } from './chapter-contents-list';
import { ContentsPagination } from './contents-pagination';
import type { HostedPage, HostedRead } from './native-api';
import {
  hostedSubjectChapterHref,
  type HostedSubjectCatalogue,
  type HostedSubjectContentsSource,
} from './subject-contents-model';
import { readHostedSubjectCatalogues, readHostedSubjectChildren } from './subject-contents-read';

export type { HostedSubjectContentsSource } from './subject-contents-model';

const depthLimit = 16;
const previousLimit = 8;
type WindowResult<T> = HostedRead<T> | { state: 'loading' };
type Position = { cursor: string | null; previous: (string | null)[] };
type Part = { occurrenceId: string; title: string; origin: Position };

function useContentsWindow<T>(read: (cursor: string | null, signal: AbortSignal) => Promise<HostedRead<T>>) {
  const [position, setPosition] = useState<Position>({ cursor: null, previous: [] });
  const [attempt, retry] = useState(0);
  const request = useMemo(() => ({ read, position, attempt }), [read, position, attempt]);
  const [response, setResponse] = useState<{ request: typeof request; value: HostedRead<T> }>();
  const region = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    const accept = (value: HostedRead<T>) => {
      if (!controller.signal.aborted) setResponse({ request, value });
    };
    void request.read(request.position.cursor, controller.signal).then(accept, () => accept({ state: 'unavailable' }));
    return () => controller.abort();
  }, [request]);

  const pending = response?.request !== request;
  useLoadingFeedback(pending && !!response);
  // Only a page change in this same branch can keep its previous rows while loading.
  const shown = !pending || (response?.request.read === read && response.value.state === 'ready') ? response : null;
  const result: WindowResult<T> = shown?.value ?? { state: 'loading' };
  function move(next: Position) {
    region.current?.focus();
    setPosition(next);
  }
  return {
    result,
    pending,
    request,
    region,
    position,
    move,
    cursor: (shown?.request.position ?? position).cursor,
    canGoBack: position.previous.length > 0,
    forward(cursor: string) {
      move({ cursor, previous: [...position.previous, position.cursor].slice(-previousLimit) });
    },
    back() {
      move({ cursor: position.previous.at(-1) ?? null, previous: position.previous.slice(0, -1) });
    },
    first() {
      move({ cursor: null, previous: [] });
    },
    retry() {
      region.current?.focus();
      retry((count) => count + 1);
    },
  };
}

function ContentsStatus({
  state,
  locale,
}: {
  state: Exclude<WindowResult<unknown>['state'], 'ready'>;
  locale: Locale;
}) {
  const labels = {
    loading: m.book_reader_loading,
    unavailable: m.book_reader_unavailable,
    denied: m.book_reader_denied,
    'not-found': m.book_reader_not_found,
    changed: m.book_reader_changed,
  };
  return (
    <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
      {labels[state]({}, { locale })}
    </p>
  );
}

function WindowControls<T extends { nextCursor: string | null }>({
  window,
  locale,
  catalogues = false,
}: {
  window: ReturnType<typeof useContentsWindow<T>>;
  locale: Locale;
  catalogues?: boolean;
}) {
  const { result, canGoBack, cursor } = window;
  if (window.pending) return null;
  const next = result.state === 'ready' ? result.value.nextCursor : null;
  const failed = result.state !== 'ready';
  return (
    <ContentsPagination
      locale={locale}
      publications={catalogues}
      className="py-2"
      actions={[
        canGoBack && { kind: 'previous', onClick: window.back },
        cursor !== null && { kind: 'first', onClick: window.first },
        failed && { kind: 'retry', onClick: window.retry },
        next ? { kind: 'more', onClick: () => window.forward(next) } : null,
      ]}
    />
  );
}

type Scope = {
  source: HostedSubjectContentsSource;
  subjectId: string;
  locale: Locale;
  workReturn?: string | undefined;
};
type BranchProps = Scope & {
  catalogue: HostedSubjectCatalogue;
  catalogueCursor: string | null;
};

function HostedBranch(props: BranchProps) {
  const { source, subjectId, catalogue, locale } = props;
  const [path, setPath] = useState<Part[]>([]);
  const current = path.at(-1);
  const parent = path.at(-2);
  const parentId = current?.occurrenceId ?? null;
  const focus = useRef<string | null>(null);
  const read = useMemo(
    () => (cursor: string | null, signal: AbortSignal) =>
      source.children(subjectId, catalogue, parentId, cursor, signal),
    [source, subjectId, catalogue, parentId],
  );
  const window = useContentsWindow(read);
  const { result, region } = window;
  const options = { locale };
  function open(occurrenceId: string, title: string) {
    focus.current = 'first';
    setPath([...path, { occurrenceId, title, origin: window.position }]);
    window.first();
  }
  function up(index: number) {
    const part = path[index]!;
    focus.current = part.occurrenceId;
    setPath(path.slice(0, index));
    window.move(part.origin);
  }
  useEffect(() => {
    if (result.state === 'loading' || !focus.current) return;
    const target = focus.current;
    focus.current = null;
    if (!region.current || region.current.ownerDocument.activeElement !== region.current) return;
    const row = target === 'first' ? 'li' : `li[data-occurrence="${CSS.escape(target)}"]`;
    region.current.querySelector<HTMLElement>(`${row} :is(a, button:enabled)`)?.focus();
  }, [result.state, region]);

  return (
    <div
      ref={region}
      tabIndex={-1}
      aria-busy={window.pending}
      data-slot="hosted-contents-branch"
      onKeyDown={(event) => {
        if (
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          event.repeat ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')
        )
          return;
        const forward = getComputedStyle(event.currentTarget).direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
        if (event.key === forward) {
          if (!(event.target instanceof HTMLButtonElement) || !event.target.hasAttribute('data-open-part')) return;
          event.preventDefault();
          event.target.click();
        } else if (current) {
          event.preventDefault();
          up(path.length - 1);
        }
      }}
    >
      {current && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 border-b pb-2 text-sm">
          <Button
            type="button"
            variant="ghost"
            className="h-auto min-h-11 max-w-full justify-start px-2 text-start whitespace-normal sm:min-h-9"
            onClick={() => up(path.length - 1)}
          >
            <ArrowLeft aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
            <bdi className="min-w-0 wrap-anywhere">{parent?.title ?? m.book_reader_root({}, options)}</bdi>
          </Button>
          {parent && (
            <Button
              type="button"
              variant="link"
              className="ms-auto h-auto min-h-11 max-w-full px-2 whitespace-normal sm:min-h-9"
              onClick={() => up(0)}
            >
              {m.book_reader_root({}, options)}
            </Button>
          )}
          <h3 className="w-full px-2 pt-1 font-semibold wrap-anywhere" aria-live="polite">
            <bdi>{current.title}</bdi>
          </h3>
        </div>
      )}
      {result.state === 'ready' ? (
        result.value.items.length ? (
          <div inert={window.pending}>
            <BranchRows {...props} page={result.value} cursor={window.cursor} open={open} depth={path.length + 1} />
          </div>
        ) : (
          <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
            {m.book_reader_empty({}, options)}
          </p>
        )
      ) : (
        <ContentsStatus state={result.state} locale={locale} />
      )}
      <WindowControls window={window} locale={locale} />
    </div>
  );
}

function BranchRows(
  props: BranchProps & {
    page: HostedPage;
    cursor: string | null;
    depth: number;
    open(occurrenceId: string, title: string): void;
  },
) {
  const { page, locale, subjectId, catalogue, cursor, depth, workReturn } = props;
  const options = { locale };
  return (
    <ChapterContentsList>
      {page.items.map((row) => {
        if (row.availability === 'unavailable') {
          return (
            <ChapterContentsRow
              key={row.occurrenceId}
              occurrenceId={row.occurrenceId}
              unavailable={m.book_reader_selection_unavailable({}, options)}
            />
          );
        }
        if (row.kind === 'chapter') {
          return (
            <ChapterContentsRow
              key={row.occurrenceId}
              occurrenceId={row.occurrenceId}
              chapter={
                <a
                  href={withBookCatalogueReturn(
                    hostedSubjectChapterHref(subjectId, catalogue, row, cursor, locale, workReturn),
                    { subjectId, cursor: props.catalogueCursor },
                  )}
                  className="flex min-h-11 min-w-0 items-center rounded px-2 py-2 text-sm [overflow-wrap:anywhere] hover:underline focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8"
                >
                  <bdi className="min-w-0">{row.title}</bdi>
                </a>
              }
            />
          );
        }
        return (
          <ChapterContentsRow
            key={row.occurrenceId}
            occurrenceId={row.occurrenceId}
            chapter={
              <Button
                type="button"
                variant="ghost"
                data-open-part
                disabled={depth >= depthLimit}
                className="h-auto min-h-11 w-full min-w-0 justify-between px-2 py-2 text-start whitespace-normal"
                onClick={() => props.open(row.occurrenceId, row.title)}
              >
                <bdi className="min-w-0 wrap-anywhere">{row.title}</bdi>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
              </Button>
            }
          />
        );
      })}
    </ChapterContentsList>
  );
}

function ContentsSession({ source, subjectId, locale, workReturn }: Scope) {
  const read = useMemo(
    () => (cursor: string | null, signal: AbortSignal) => source.discover(subjectId, cursor, signal),
    [source, subjectId],
  );
  const window = useContentsWindow(read);
  const { result } = window;
  const [selection, setSelection] = useState<{ request: object; id: string }>();
  const options = { locale };
  const page = result.state === 'ready' ? result.value : null;
  const deliberateSelection = selection?.request === window.request ? selection.id : undefined;
  const autoSelect = page?.items.length === 1 && page.nextCursor === null && window.cursor === null;
  const selected = autoSelect
    ? page.items[0]
    : page?.items.find(({ catalogueId }) => catalogueId === deliberateSelection);
  return (
    <section aria-label={m.book_reader_contents({}, options)} className="min-w-0" data-slot="hosted-subject-contents">
      <div ref={window.region} tabIndex={-1} aria-busy={window.pending}>
        {result.state === 'ready' ? (
          page?.items.length ? (
            autoSelect ? null : (
              <fieldset className="min-w-0 space-y-2 pb-2" disabled={window.pending}>
                <legend className="text-sm font-medium">{m.book_reader_catalogues_heading({}, options)}</legend>
                <BookPublicationsList
                  items={page.items}
                  locale={locale}
                  actionFor={(item) => ({
                    kind: 'select',
                    selected: selected === item,
                    onClick: () => setSelection({ request: window.request, id: item.catalogueId }),
                  })}
                />
              </fieldset>
            )
          ) : (
            <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
              {m.book_reader_catalogues_empty({}, options)}
            </p>
          )
        ) : (
          <ContentsStatus state={result.state} locale={locale} />
        )}
        <WindowControls window={window} locale={locale} catalogues />
      </div>
      {selected?.sourceRevisionId ? (
        <HostedBranch
          key={`${selected.catalogueId}:${selected.revisionId}`}
          source={source}
          subjectId={subjectId}
          locale={locale}
          workReturn={workReturn}
          catalogue={selected}
          catalogueCursor={window.cursor}
        />
      ) : selected ? (
        <ContentsStatus state="unavailable" locale={locale} />
      ) : null}
    </section>
  );
}

function NativeContents({ subjectId, locale, workReturn }: Omit<Scope, 'source'>) {
  const browserSession = useSession();
  const anonymous = useContext(AnonymousSessionContext);
  const client = useContext(QueryClientContext);
  const session = readerSessionSource(client);
  const credentialRevision = useSyncExternalStore(session.subscribe, session.snapshot, session.serverSnapshot);
  const observed = session.read();
  const viewer = !anonymous && observed?.state === 'signed-in' ? (observed.subject ?? null) : null;
  const source = useMemo<HostedSubjectContentsSource>(
    () => ({
      discover: (subjectId, cursor, signal) =>
        readHostedSubjectCatalogues({ data: { subjectId, locale, viewer, cursor }, signal }),
      children: (_subjectId, item, parentId, cursor, signal) => {
        if (!item.sourceRevisionId) return Promise.resolve({ state: 'unavailable' });
        const catalogue = {
          catalogueId: item.catalogueId,
          revisionId: item.revisionId,
          sourceRevisionId: item.sourceRevisionId,
        };
        return readHostedSubjectChildren({ data: { locale, viewer, catalogue, parentId, cursor }, signal });
      },
    }),
    [locale, viewer],
  );
  const [visit, setVisit] = useState({ active: true, generation: 0 });
  useEffect(() => {
    const hide = () => setVisit(({ generation }) => ({ active: false, generation: generation + 1 }));
    const show = (event: PageTransitionEvent) => {
      if (event.persisted) setVisit(({ generation }) => ({ active: true, generation }));
    };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', show);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', show);
    };
  }, []);
  if (!visit.active) return null;
  if (!anonymous && (browserSession.state === 'unavailable' || observed?.state === 'unavailable'))
    return <ContentsStatus state="unavailable" locale={locale} />;
  if (
    !anonymous &&
    (browserSession.state === 'unknown' || (observed?.state !== 'signed-in' && observed?.state !== 'signed-out'))
  )
    return <ContentsStatus state="loading" locale={locale} />;
  return (
    <ContentsSession
      key={`${subjectId}:${locale}:${credentialRevision}:${visit.generation}:${anonymous}`}
      source={source}
      subjectId={subjectId}
      locale={locale}
      workReturn={workReturn}
    />
  );
}

/** Show one level of one publication. Returning to a part reads its original window. */
export function HostedSubjectContents({
  subjectId,
  locale,
  source,
  workReturn,
}: {
  subjectId: string;
  locale: string;
  source?: HostedSubjectContentsSource;
  workReturn?: string | undefined;
}) {
  const scope = { subjectId, locale: locale as Locale, workReturn: bookWorkReturn(workReturn, locale as Locale) };
  return source ? (
    <ContentsSession key={`${subjectId}:${locale}`} {...scope} source={source} />
  ) : (
    <NativeContents {...scope} />
  );
}
