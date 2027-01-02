import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SearchProgress, useSearchWindow } from './search-window';
import { useContinuousSearch, type WindowReport } from './search-window/continuous';
import { SearchReadingEdge } from './search-window/navigation';
import type { ReaderOrigin } from '../session/reader';
import { ReleaseChildWindow, useReleaseChildOwner } from './release-child-window';
import { ReleaseResultRow } from './release-child-row';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { discoveryMessage } from './discovery-results';
import { ResultEmptyState } from './result-empty-state';
import { readReleaseSearch, type ReleaseSearchState } from './release-search-query';
import { ReleaseSearchFormView } from './release-criteria-form';
import {
  releaseSearchHref,
  type ParsedReleaseSearch,
  type ReleaseSearchSelections,
  type ReleaseSearchType,
} from './release-search';

function releaseWindow(state: ReleaseSearchState): WindowReport {
  if (state.status === 'ready')
    return {
      kind: 'ready',
      ids: state.page.groups.map((group) => `${group.kind}:${group.id}`),
      next: state.page.next,
      checkpoint: state.page.as_of,
    };
  return {
    kind: ['unavailable', 'not-ready', 'preparing'].includes(state.status) ? 'retry' : 'blocked',
    ids: [],
    retry: state.status === 'preparing' ? state.page.next : undefined,
  };
}

/** Grouped cards use server-confirmed current links and independent child cursors. */
export function ReleaseSearchPage({
  locale,
  parsed,
  types = [],
  selections,
  state: incoming,
  retryHref,
  reader,
}: {
  locale: string;
  parsed?: ParsedReleaseSearch;
  types?: ReleaseSearchType[];
  selections?: ReleaseSearchSelections;
  state: ReleaseSearchState;
  retryHref?: string;
  reader?: ReaderOrigin;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const subtype = types.find((type) => type.id === parsed?.search.subtype && type.label !== type.id);
  const criteria = parsed?.search.criteria;
  const filterCount = criteria
    ? Object.values(criteria).filter((value) => value != null).length + Number(Boolean(parsed?.search.condition))
    : 0;
  const current = () => !reader || reader.isCurrent();
  const criteriaKey = JSON.stringify([parsed?.form, parsed?.search.cursor, locale]);
  const attempt = useMemo(() => ({}), [incoming, reader?.lifetime, criteriaKey]);
  const [prepared, setPrepared] = useState<{ attempt: object; state: ReleaseSearchState; cursor: string }>();
  const applied = prepared?.attempt === attempt ? prepared : undefined;
  const initial = applied?.state ?? incoming;
  const cursor = applied?.cursor ?? parsed?.search.cursor;
  const request = useRef<AbortController | null>(null);
  const source = current() && 'page' in initial ? initial.page : undefined;
  const restartHref = parsed
    ? releaseSearchHref(locale, parsed.form)
    : (retryHref ?? `/${encodeURIComponent(locale)}/search/releases`);

  const visit = useSearchWindow<ReleaseSearchState>({
    cursor,
    href: (cursor) => (parsed ? releaseSearchHref(locale, parsed.form, cursor) : restartHref),
    isCurrent: current,
    locale,
    session: 'public',
    resultReturn: true,
    readWindow: {
      root: initial,
      async read(cursor, signal) {
        if (!parsed) throw new Error('Missing release criteria');
        const rawJson = JSON.stringify({ ...parsed.form, cursor });
        const result = await readReleaseSearch({ data: { locale, rawJson }, signal });
        return result.state;
      },
    },
    ready: source?.status === 'ready',
    preparing: source?.status === 'preparing',
    settled: initial.status !== 'loading' && initial.status !== 'preparing',
    checkpoint: source?.as_of,
    recoverable: initial.status === 'unavailable' || initial.status === 'preparing',
    enabled: !!parsed && !parsed.invalid.length,
  });

  useLayoutEffect(() => {
    const cancel = () => {
      request.current?.abort();
      request.current = null;
    };
    const stop = visit.router?.subscribe('onBeforeNavigate', cancel);
    return () => {
      stop?.();
      cancel();
    };
  }, [attempt, visit.router]);

  async function follow(target: string) {
    if (!visit.current() || request.current || !visit.readWindow) return;
    const controller = new AbortController();
    request.current = controller;
    const state = await visit.readWindow
      .read(target, controller.signal)
      .catch(() => ({ status: 'unavailable' as const }));
    if (controller.signal.aborted || request.current !== controller) return;
    request.current = null;
    if (visit.current()) setPrepared({ attempt, state, cursor: target });
  }

  const reading = useContinuousSearch({
    visit,
    source: initial,
    describe: releaseWindow,
    enabled: !!source && source.status === 'ready',
  });
  const state = reading.failure?.blocked && reading.failure.page ? reading.failure.page : initial;
  const page = current() && 'page' in state ? state.page : undefined;
  const ready = page?.status === 'ready';
  const failed = reading.failure && !reading.failure.blocked && !reading.failure.repeated;
  const retry = state.status === 'preparing' ? (state.page.next ?? undefined) : cursor;
  const canRetry = state.status === 'unavailable' || state.status === 'not-ready' || state.status === 'preparing';

  const owner = useReleaseChildOwner(
    JSON.stringify([locale, parsed?.form, parsed?.search, parsed?.invalid, page ?? state.status]),
    reader,
  );

  return (
    <div className="mx-auto max-w-5xl space-y-3 px-4 py-4">
      <PageHeading>{m.release_search_heading({}, options)}</PageHeading>
      {parsed && (
        <NativeDisclosure
          key={JSON.stringify(parsed.form)}
          open={parsed.invalid.length > 0}
          label={
            <>
              {m.search_edit_criteria({}, options)}
              {!parsed.invalid.length && (
                <span className="text-muted-foreground">
                  {subtype && (
                    <>
                      {' '}
                      · <bdi>{subtype.label}</bdi>
                    </>
                  )}
                  {parsed.search.text && (
                    <>
                      {' '}
                      · <bdi>{parsed.search.text}</bdi>
                    </>
                  )}
                  {filterCount > 0 && (
                    <>
                      {' '}
                      · {m.search_filters({}, options)} ({new Intl.NumberFormat(locale).format(filterCount)})
                    </>
                  )}
                  {parsed.search.threshold > 0 && (
                    <>
                      {' · '}
                      {parsed.search.threshold === 1
                        ? m.release_search_spoilers_1({}, options)
                        : m.release_search_spoilers_2({}, options)}
                    </>
                  )}
                </span>
              )}
            </>
          }
        >
          <ReleaseSearchFormView
            parsed={parsed}
            types={types}
            locale={locale}
            {...(selections ? { selections } : {})}
          />
        </NativeDisclosure>
      )}
      <section
        ref={visit.regionRef}
        tabIndex={-1}
        aria-label={m.release_search_window_results({}, options)}
        aria-busy={state.status === 'loading' || reading.busy || undefined}
        onClick={(event) => visit.followResult(event)}
        className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)]"
        data-release-group-results
      >
        {(!parsed?.invalid.length || parsed.invalid.every((field) => field === 'cursor')) && !page && (
          <div
            role={
              ['unavailable', 'restart', 'invalid', 'unsupported', 'denied'].includes(state.status) ? 'alert' : 'status'
            }
            data-search-recovery={state.status}
            aria-busy={state.status === 'loading'}
            className="grid justify-items-start gap-3"
          >
            <p>{discoveryMessage(state.status, locale)}</p>
            {state.status !== 'loading' && !canRetry && (
              <a href={restartHref} data-window-action="first" className={buttonVariants({ variant: 'outline' })}>
                {state.status === 'restart'
                  ? m.discovery_restart_action({}, options)
                  : m.search_facet_retry({}, options)}
              </a>
            )}
          </div>
        )}
        {canRetry &&
          (!retry || visit.nextAllowed(retry) || retry === cursor ? (
            state.status === 'preparing' && parsed && retry ? (
              <div
                role="status"
                aria-live="polite"
                className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"
              >
                <SearchProgress
                  key={criteriaKey}
                  receipt={state}
                  limit={32}
                  locale={locale}
                  progress={discoveryMessage('preparing', locale)}
                  suspended={visit.busy || !visit.authoritative}
                  read={() => void follow(retry)}
                />
              </div>
            ) : (
              <a
                href={parsed ? visit.href(retry) : restartHref}
                data-window-action="retry"
                className={buttonVariants({ variant: 'outline' })}
                aria-disabled={visit.busy || undefined}
                onClick={parsed ? (event) => visit.activate(event, retry, 'retry') : undefined}
              >
                {m.search_facet_retry({}, options)}
              </a>
            )
          ) : (
            <a href={restartHref} data-window-action="first" className={buttonVariants({ variant: 'outline' })}>
              {m.discovery_restart_action({}, options)}
            </a>
          ))}
        {ready && (
          <>
            <SearchReadingEdge
              visit={visit}
              reading={reading}
              locale={locale}
              before
              retry
              restartInResults={!!applied && !parsed?.search.cursor}
            />
            <div>
              {reading.pages.map(({ page: batch, cursor }) =>
                batch.status === 'ready' && batch.page.groups.length > 0 ? (
                  <ul
                    key={cursor ?? ''}
                    data-search-batch={cursor ?? ''}
                    role="list"
                    data-slot="release-search-results"
                    className="space-y-2"
                  >
                    {batch.page.groups.map((group) => {
                      const key = `${group.kind}:${group.id}`;
                      return (
                        <li key={key} data-search-hit={key} tabIndex={-1}>
                          <ul role="list" className="space-y-2">
                            <ReleaseResultRow
                              card={group.kind === 'release' ? group.release : group.work}
                              locale={locale}
                            />
                            {group.kind === 'work' && (
                              <ReleaseChildWindow
                                key={owner.id}
                                owner={owner}
                                group={group}
                                locale={locale}
                                {...(parsed ? { parsed } : {})}
                                firstResultsHref={restartHref}
                              />
                            )}
                          </ul>
                        </li>
                      );
                    })}
                  </ul>
                ) : null,
              )}
            </div>
            {reading.sparse && !reading.scan && !reading.failure && (
              <p role="status" className="text-sm text-muted-foreground">
                {m.release_search_page_empty({}, options)}
              </p>
            )}
            {failed && (
              <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
                {discoveryMessage(reading.failure?.page?.status ?? 'unavailable', locale)}
              </p>
            )}
            {!reading.next &&
              !reading.failure &&
              !reading.repeated &&
              (!reading.pages.some(({ report }) => report.ids.length) && !parsed?.search.cursor ? (
                <ResultEmptyState locale={locale} />
              ) : (
                <p role="status" className="text-sm text-muted-foreground">
                  {m.release_search_terminal({}, options)}
                </p>
              ))}
            <SearchReadingEdge
              visit={visit}
              reading={reading}
              locale={locale}
              retry
              label={m.release_search_continue({}, options)}
            />
          </>
        )}
      </section>
    </div>
  );
}
