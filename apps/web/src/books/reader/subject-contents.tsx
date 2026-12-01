import { QueryClientContext } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useContext, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { readerSessionSource } from '../../reader/lifetime';
import { AnonymousSessionContext, useSession } from '../../session/query';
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

  const result: WindowResult<T> = response?.request === request ? response.value : { state: 'loading' };
  return {
    result,
    request,
    region,
    cursor: position.cursor,
    canGoBack: position.previous.length > 0,
    forward(cursor: string) {
      region.current?.focus();
      setPosition({ cursor, previous: [...position.previous, position.cursor].slice(-previousLimit) });
    },
    back() {
      region.current?.focus();
      setPosition({ cursor: position.previous.at(-1) ?? null, previous: position.previous.slice(0, -1) });
    },
    first() {
      region.current?.focus();
      setPosition({ cursor: null, previous: [] });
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
  if (result.state === 'loading') return null;
  const next = result.state === 'ready' ? result.value.nextCursor : null;
  const failed = result.state !== 'ready';
  if (!next && !canGoBack && !cursor && !failed) return null;
  const options = { locale };
  return (
    <div className="flex flex-wrap gap-1 py-2">
      {canGoBack ? (
        <Button type="button" variant="ghost" size="sm" onClick={window.back}>
          {catalogues ? m.book_reader_catalogues_previous({}, options) : m.book_reader_previous_page({}, options)}
        </Button>
      ) : null}
      {cursor ? (
        <Button type="button" variant="ghost" size="sm" onClick={window.first}>
          {catalogues ? m.book_reader_catalogues_first({}, options) : m.book_reader_first_page({}, options)}
        </Button>
      ) : null}
      {failed ? (
        <Button type="button" variant="outline" size="sm" onClick={window.retry}>
          {m.book_reader_retry({}, options)}
        </Button>
      ) : null}
      {next ? (
        <Button type="button" variant="outline" size="sm" onClick={() => window.forward(next)}>
          {catalogues ? m.book_reader_catalogues_more({}, options) : m.book_reader_more({}, options)}
        </Button>
      ) : null}
    </div>
  );
}

type Scope = { source: HostedSubjectContentsSource; subjectId: string; locale: Locale };
type BranchProps = Scope & { catalogue: HostedSubjectCatalogue; depth: number; parentId: string | null };

function HostedBranch(props: BranchProps) {
  const { source, subjectId, catalogue, locale, parentId, depth } = props;
  const read = useMemo(
    () => (cursor: string | null, signal: AbortSignal) =>
      source.children(subjectId, catalogue, parentId, cursor, signal),
    [source, subjectId, catalogue, parentId],
  );
  const window = useContentsWindow(read);
  const { result } = window;
  const options = { locale };
  return (
    <div ref={window.region} tabIndex={-1} aria-busy={result.state === 'loading'} data-slot="hosted-contents-branch">
      {result.state === 'ready' ? (
        result.value.items.length ? (
          <BranchRows {...props} page={result.value} cursor={window.cursor} />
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

function BranchRows(props: BranchProps & { page: HostedPage; cursor: string | null }) {
  const { page, locale, subjectId, catalogue, cursor, depth } = props;
  const [expanded, setExpanded] = useState<string | null>(null);
  const id = useId();
  const options = { locale };
  return (
    <ol role="list" className="grid min-w-0 gap-1">
      {page.items.map((row) => {
        if (row.availability === 'unavailable') {
          return (
            <li key={row.occurrenceId} className="px-3 py-2 text-sm text-muted-foreground" data-availability="withheld">
              {m.book_reader_selection_unavailable({}, options)}
            </li>
          );
        }
        if (row.kind === 'chapter') {
          return (
            <li key={row.occurrenceId} className="min-w-0 border-b border-border/60 last:border-b-0">
              <a
                href={hostedSubjectChapterHref(subjectId, catalogue, row, cursor, locale)}
                className="block rounded px-3 py-2 text-sm [overflow-wrap:anywhere] hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                <bdi>{row.title}</bdi>
              </a>
            </li>
          );
        }
        const open = expanded === row.occurrenceId;
        const controls = `${id}-${row.occurrenceId}`;
        return (
          <li key={row.occurrenceId} className="min-w-0 rounded-md border border-border">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={controls}
              disabled={depth >= depthLimit}
              onClick={() => setExpanded(open ? null : row.occurrenceId)}
              className="flex min-h-10 w-full items-center gap-2 rounded-md px-3 py-2 text-start text-sm font-medium [overflow-wrap:anywhere] hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ChevronRight
                aria-hidden="true"
                className={`size-4 shrink-0 rtl:rotate-180 ${open ? 'rotate-90 rtl:rotate-90' : ''}`}
              />
              <bdi>{row.title}</bdi>
            </button>
            <div
              id={controls}
              hidden={!open}
              className={`min-w-0 border-t border-border py-1 ${depth < 4 ? 'px-2 sm:px-3' : ''}`}
            >
              {open ? (
                <HostedBranch
                  source={props.source}
                  subjectId={subjectId}
                  locale={locale}
                  catalogue={catalogue}
                  parentId={row.occurrenceId}
                  depth={depth + 1}
                />
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function ContentsSession({ source, subjectId, locale }: Scope) {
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
      <div ref={window.region} tabIndex={-1} aria-busy={result.state === 'loading'}>
        {result.state === 'ready' ? (
          page?.items.length ? (
            autoSelect ? null : (
              <fieldset className="min-w-0 space-y-2 pb-2">
                <legend className="text-sm font-medium">{m.book_reader_catalogues_heading({}, options)}</legend>
                <div className="flex flex-wrap gap-2">
                  {page.items.map((item, index) => (
                    <Button
                      key={item.catalogueId}
                      type="button"
                      variant={selected === item ? 'secondary' : 'outline'}
                      aria-pressed={selected === item}
                      onClick={() => setSelection({ request: window.request, id: item.catalogueId })}
                      className="h-auto min-h-9 max-w-full whitespace-normal text-start [overflow-wrap:anywhere]"
                    >
                      <bdi>{item.title || m.book_reader_publication({ number: index + 1 }, options)}</bdi>
                    </Button>
                  ))}
                </div>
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
          catalogue={selected}
          depth={1}
          parentId={null}
        />
      ) : selected ? (
        <ContentsStatus state="unavailable" locale={locale} />
      ) : null}
    </section>
  );
}

function NativeContents({ subjectId, locale }: Omit<Scope, 'source'>) {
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
    />
  );
}

/** Mount the ordinary Subject outline over one current publication and one page per expanded level. */
export function HostedSubjectContents({
  subjectId,
  locale,
  source,
}: {
  subjectId: string;
  locale: string;
  source?: HostedSubjectContentsSource;
}) {
  const scope = { subjectId, locale: locale as Locale };
  return source ? (
    <ContentsSession key={`${subjectId}:${locale}`} {...scope} source={source} />
  ) : (
    <NativeContents {...scope} />
  );
}
