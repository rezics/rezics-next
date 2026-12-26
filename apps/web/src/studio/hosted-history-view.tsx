import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { createAuthoringNavigationFocus } from '../editor/authoring-navigation-focus';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { ResourceDetails } from '../resource-details';
import { fullDateTime } from '../threads/byline-time';
import { HostedBookReaderLink } from '../books/reader/link';
import { historicalReaderSource } from '../threads/historical-reader-provenance';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { bookDocumentCopy } from './book-document-copy';
import type { StudioFailure } from './contract';
import { releaseSelectionCopy } from './hosted-release-selection-copy';
import {
  HostedHistoryVisit,
  type HostedHistoryBinding,
  type HostedHistorySelection,
  type InspectedHistoryPage,
} from './hosted-history';
import { hostedTargetId, type HostedHistoryEntry, type HostedOutlineWindowPage } from './hosted-contract';
import type { HostedReleaseReaderAddress } from './hosted-release-reader-link';

type HistoryProps = { binding: HostedHistoryBinding; inventory?: boolean; returnToBook?: ReactNode };

/** Closing this disclosure unmounts the private directory and aborts both kinds of read. */
export function HostedHistoryDisclosure({ binding, inventory = false, returnToBook }: HistoryProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const options = { locale: getLocale() };
  return (
    <div className="studio-stack">
      <Button
        type="button"
        variant="outline"
        className="ui-control min-w-0 text-start"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {open ? m.studio_book_history_hide({}, options) : m.studio_book_history_show({}, options)}
      </Button>
      <div id={id}>{open ? <MountedHistory binding={binding} inventory={inventory} /> : null}</div>
      {open ? returnToBook : null}
    </div>
  );
}

function MountedHistory({ binding, inventory = false }: HistoryProps) {
  const queryClient = useQueryClient();
  const source = useMemo(() => historicalReaderSource(queryClient), [queryClient]);
  const [visit, setVisit] = useState<HostedHistoryVisit | null>(null);
  const options = { locale: getLocale() };
  useEffect(() => {
    let mounted: HostedHistoryVisit | null = null;
    let disposed = false;
    void import('./hosted-actions').then(({ hostedOutlineWindowNative }) => {
      if (disposed) return;
      mounted = new HostedHistoryVisit(binding, source, hostedOutlineWindowNative);
      setVisit(mounted);
      void mounted.load();
    });
    return () => {
      disposed = true;
      mounted?.dispose();
    };
  }, [binding, source]);
  return visit ? (
    <HostedHistoryPanel visit={visit} inventory={inventory} />
  ) : (
    <p role="status">{m.studio_book_history_loading({}, options)}</p>
  );
}

function versionLabel(entry: HostedHistoryEntry) {
  const options = { locale: getLocale() };
  if (entry.isCurrentDraft) return m.studio_book_history_current_draft({}, options);
  if (entry.isCurrentRelease) return m.studio_book_history_current_release({}, options);
  return entry.kind === 'structure'
    ? m.studio_book_history_structure({}, options)
    : m.studio_book_history_release({}, options);
}

function versionTitle(entry: HostedHistoryEntry, peers?: readonly string[]) {
  return [
    versionLabel(entry),
    fullDateTime(entry.createdAt, getLocale()),
    peers && shortenIdentifier(entry.revisionId, peers),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Native failure kinds remain authoritative; their English transport copy does not enter the localized view. */
function HistoryFailure({ kind, outline = false }: { kind: StudioFailure['kind']; outline?: boolean }) {
  const options = { locale: getLocale() };
  switch (kind) {
    case 'denied':
      return m.studio_book_history_denied({}, options);
    case 'invalid':
      return m.studio_book_history_invalid({}, options);
    case 'withdrawn':
      return m.studio_book_history_withdrawn({}, options);
    case 'uncertain':
      return m.studio_book_history_uncertain({}, options);
    case 'stale':
    case 'block-stale':
      return outline ? m.studio_book_history_outline_stale({}, options) : m.studio_book_history_stale({}, options);
    case 'unavailable':
      return outline
        ? m.studio_book_history_outline_unavailable({}, options)
        : m.studio_book_history_unavailable({}, options);
  }
}

/** The view reads only directory metadata until the author explicitly selects one exact version. */
export function HostedHistoryPanel({ visit, inventory = false }: { visit: HostedHistoryVisit; inventory?: boolean }) {
  const state = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const locale = getLocale();
  const options = { locale };
  const headingId = useId();
  const peers = useMemo(
    () =>
      identityPeers(
        state.kind === 'ready' ? state.page.items : [],
        (entry) => entry.revisionId,
        (entry) => [versionLabel(entry), fullDateTime(entry.createdAt, locale)],
      ),
    [state, locale],
  );
  const selectedPeers =
    state.kind === 'ready' && state.selection.kind !== 'none' ? peers.get(state.selection.entry.revisionId) : undefined;
  const pageHeading = useRef<HTMLHeadingElement>(null);
  const inspector = useRef<HTMLElement>(null);
  const selectedTrigger = useRef<HTMLButtonElement | null>(null);
  const [focus] = useState(createAuthoringNavigationFocus);
  const pending = useRef<'page' | 'outline' | null>(null);
  useLayoutEffect(
    () => () => {
      pending.current = null;
      focus.cancel();
    },
    [focus, visit, locale],
  );
  useLayoutEffect(() => {
    if (state.kind !== 'ready') selectedTrigger.current = null;
    const destination = pending.current;
    if (!destination || state.kind === 'loading') return;
    if (destination === 'outline' && state.kind === 'ready' && state.selection.kind === 'loading') return;
    pending.current = null;
    const target = destination === 'outline' && state.kind === 'ready' ? inspector.current : pageHeading.current;
    focus.arrive(target);
    if (target && target === inspector.current && target.ownerDocument.activeElement === target)
      target.scrollIntoView?.({ block: 'start' });
  }, [focus, state]);

  function move(event: MouseEvent<HTMLButtonElement>, action: () => Promise<void>, destination: 'page' | 'outline') {
    const previous = visit.snapshot();
    pending.current = focus.request(
      event.currentTarget,
      event.detail === 0,
      () => visit.isCurrent() && getLocale() === locale,
    )
      ? destination
      : null;
    void action();
    if (visit.snapshot() === previous) {
      pending.current = null;
      focus.cancel();
    }
  }
  return (
    <section
      className="studio-stack studio-history-recovery"
      aria-labelledby={headingId}
      aria-busy={state.kind === 'loading'}
    >
      <h3 id={headingId} ref={pageHeading} tabIndex={-1}>
        {m.studio_book_history_heading({}, options)}
      </h3>
      {state.kind === 'loading' ? <p role="status">{m.studio_book_history_loading({}, options)}</p> : null}
      {state.kind === 'ended' ? <p role="alert">{m.studio_book_history_ended({}, options)}</p> : null}
      {state.kind === 'failed' ? (
        <div className="studio-stack" role="alert">
          <p>
            <HistoryFailure kind={state.error.kind} />
          </p>
          {state.error.kind === 'unavailable' ? (
            <Button className="ui-control" type="button" variant="outline" onClick={(event) => move(event, visit.load, 'page')}>
              {m.studio_books_retry({}, options)}
            </Button>
          ) : null}
          {state.error.kind === 'stale' ? (
            <Button className="ui-control" type="button" variant="outline" onClick={(event) => move(event, visit.restart, 'page')}>
              {m.studio_book_history_restart({}, options)}
            </Button>
          ) : null}
        </div>
      ) : null}
      {state.kind === 'ready' ? (
        <>
          {state.page.items.length ? (
            <ol className="studio-history-list" aria-label={m.studio_book_history_list({}, options)}>
              {state.page.items.map((entry) => (
                <li key={entry.revisionId} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
                  <div className="me-auto min-w-0">
                    <strong className="block [overflow-wrap:anywhere]">{versionLabel(entry)}</strong>
                    <time dateTime={entry.createdAt} title={entry.createdAt} className="studio-help">
                      {fullDateTime(entry.createdAt, locale)}
                    </time>
                    {peers.has(entry.revisionId) && (
                      <ResourceIdentifier
                        value={entry.revisionId}
                        peers={peers.get(entry.revisionId)}
                        label={versionLabel(entry)}
                        locale={locale}
                      />
                    )}
                  </div>
                  <Button
                    size="sm"
                    type="button"
                    variant="outline"
                    className="ui-control-sm text-start aria-pressed:ring-2 aria-pressed:ring-ring"
                    aria-label={m.studio_book_history_inspect_title(
                      { title: versionTitle(entry, peers.get(entry.revisionId)) },
                      options,
                    )}
                    aria-pressed={
                      state.selection.kind !== 'none' && state.selection.entry.revisionId === entry.revisionId
                    }
                    onClick={(event) => {
                      selectedTrigger.current = event.currentTarget;
                      move(event, () => visit.inspect(entry.revisionId), 'outline');
                    }}
                  >
                    {m.studio_book_history_inspect({}, options)}
                  </Button>
                </li>
              ))}
            </ol>
          ) : (
            <p>
              {state.cursor === null && state.page.nextCursor === null
                ? m.studio_book_history_empty({}, options)
                : m.studio_book_history_page_empty({}, options)}
            </p>
          )}
          <div className="studio-action-row">
            {state.hasPrevious ? (
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                onClick={(event) => move(event, visit.previous, 'page')}
              >
                {m.studio_revision_previous({}, options)}
              </Button>
            ) : null}
            {state.page.nextCursor !== null ? (
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                onClick={(event) => move(event, visit.next, 'page')}
              >
                {m.studio_book_history_older({}, options)}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              className="ui-control"
              onClick={(event) => move(event, visit.restart, 'page')}
            >
              {state.cursor === null ? m.studio_revision_refresh({}, options) : m.studio_book_history_newest({}, options)}
            </Button>
          </div>
          {state.selection.kind !== 'none' ? (
            <section
              ref={inspector}
              tabIndex={-1}
              className="studio-stack scroll-mt-20 outline-offset-4"
              aria-label={m.studio_book_history_inspector_title(
                { title: versionTitle(state.selection.entry, selectedPeers) },
                options,
              )}
              aria-busy={state.selection.kind === 'loading'}
            >
              <div className="studio-section-heading">
                <h4 className="min-w-0 font-semibold [overflow-wrap:anywhere]">
                  {m.studio_book_history_readonly_title({ title: versionLabel(state.selection.entry) }, options)}
                  <time className="studio-help block font-normal" dateTime={state.selection.entry.createdAt}>
                    {fullDateTime(state.selection.entry.createdAt, locale)}
                  </time>
                  {selectedPeers && (
                    <ResourceIdentifier
                      value={state.selection.entry.revisionId}
                      peers={selectedPeers}
                      label={versionLabel(state.selection.entry)}
                      locale={locale}
                    />
                  )}
                </h4>
                <Button
                  type="button"
                  variant="ghost"
                  className="ui-control shrink-0"
                  aria-label={m.studio_book_history_close_title(
                    { title: versionTitle(state.selection.entry, selectedPeers) },
                    options,
                  )}
                  onClick={() => {
                    pending.current = null;
                    focus.cancel();
                    visit.closeSelection();
                    selectedTrigger.current?.focus();
                  }}
                >
                  {m.revision_history_close_inspector({}, options)}
                </Button>
              </div>
              <ResourceDetails
                label={m.catalogue_technical_details({}, options)}
                key={state.selection.entry.revisionId}
                locale={options.locale}
                className="studio-technical"
              >
                <dl className="studio-help studio-break">
                  <IdentifierDetail
                    label={m.studio_book_catalogue({}, options)}
                    value={state.selection.entry.catalogueId}
                  />
                  <IdentifierDetail
                    label={versionLabel(state.selection.entry)}
                    value={state.selection.entry.revisionId}
                  />
                  {state.selection.entry.sourceRevisionId ? (
                    <>
                      <IdentifierDetail
                        label={m.studio_book_history_source({}, options)}
                        value={state.selection.entry.sourceRevisionId}
                      />
                    </>
                  ) : null}
                </dl>
                <time dateTime={state.selection.entry.createdAt}>{state.selection.entry.createdAt}</time>
              </ResourceDetails>
              {inventory && state.selection.kind === 'ready' && visit.canCheckReader(state.selection) ? (
                <HistoryReaderLink visit={visit} selection={state.selection} />
              ) : null}
              <HistorySelection
                selection={state.selection}
                peers={selectedPeers}
                onRetry={(event) => move(event, visit.retryOutline, 'outline')}
                onPrevious={(event) => move(event, visit.previousOutline, 'outline')}
                onNext={(event) => move(event, visit.nextOutline, 'outline')}
              />
            </section>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

function HistoryReaderLink({ visit, selection }: { visit: HostedHistoryVisit; selection: InspectedHistoryPage }) {
  const locale = getLocale();
  const options = { locale };
  const pending = useRef<AbortController | null>(null);
  const [result, setResult] = useState<'idle' | 'checking' | 'unavailable' | HostedReleaseReaderAddress>('idle');
  useLayoutEffect(() => {
    setResult('idle');
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [visit, selection, locale]);
  async function check() {
    if (pending.current || !visit.canCheckReader(selection)) return;
    const request = new AbortController();
    pending.current = request;
    setResult('checking');
    const link = await visit.checkReader(selection, request.signal).catch(() => null);
    if (request.signal.aborted || pending.current !== request) return;
    pending.current = null;
    if (visit.canCheckReader(selection)) setResult(link ?? 'unavailable');
  }
  return (
    <div className="studio-action-row">
      <Button className="ui-control" type="button" variant="outline" aria-disabled={result === 'checking'} onClick={() => void check()}>
        {m.arc_history_check_reader({}, options)}
      </Button>
      <span role="status">
        {result === 'checking' ? m.arc_history_checking({}, options) : null}
        {result === 'unavailable' ? m.arc_history_reader_unconfirmed({}, options) : null}
        {typeof result === 'object' ? (
          <HostedBookReaderLink {...result} locale={locale} target="_blank">
            {m.studio_hosted_view_published_book({}, options)}
            <span className="sr-only"> — {m.books_catalogue_new_tab({}, options)}</span>
          </HostedBookReaderLink>
        ) : null}
      </span>
    </div>
  );
}

function HistorySelection({
  selection,
  peers,
  onRetry,
  onPrevious,
  onNext,
}: {
  selection: HostedHistorySelection;
  peers: readonly string[] | undefined;
  onRetry: (event: MouseEvent<HTMLButtonElement>) => void;
  onPrevious: (event: MouseEvent<HTMLButtonElement>) => void;
  onNext: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const options = { locale: getLocale() };
  if (selection.kind === 'none') return null;
  if (selection.kind === 'loading') return <p role="status">{m.studio_book_history_exact_loading({}, options)}</p>;
  if (selection.kind === 'failed')
    return (
      <div role="alert" className="studio-stack">
        <p>
          <HistoryFailure kind={selection.error.kind} outline />
        </p>
        <Button className="ui-control" type="button" variant="outline" onClick={onRetry}>
          {m.studio_book_history_outline_retry({}, options)}
        </Button>
      </div>
    );
  const { page, cursor } = selection;
  const emptyVersion = cursor === null && page.nextCursor === null && page.items.length === 0;
  return (
    <div className="studio-stack">
      {page.items.length && (cursor !== null || page.nextCursor !== null) ? (
        <p className="studio-help">{m.studio_book_history_outline_help({}, options)}</p>
      ) : null}
      {page.items.length ? (
        <HistoryOutline page={page} title={versionTitle(selection.entry, peers)} />
      ) : (
        <p>
          {emptyVersion
            ? selection.entry.kind === 'publication'
              ? m.studio_book_history_release_empty({}, options)
              : m.studio_book_history_structure_empty({}, options)
            : m.studio_book_history_outline_empty({}, options)}
        </p>
      )}
      {selection.hasPrevious ? (
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          onClick={onPrevious}
        >
          {m.own_drafts_previous({}, options)}
        </Button>
      ) : null}
      {page.nextCursor !== null ? (
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          onClick={onNext}
        >
          {m.studio_book_history_outline_next({}, options)}
        </Button>
      ) : (
        <p className="studio-help">{m.studio_book_history_outline_complete({}, options)}</p>
      )}
    </div>
  );
}

/** Flat native preorder: a page can start inside an absent part, and never becomes an editable tree. */
export function HistoryOutline({ page, title }: { page: HostedOutlineWindowPage; title: string }) {
  const options = { locale: getLocale() };
  return (
    <ol className="studio-toc-branch" aria-label={m.studio_book_history_outline_title({ title }, options)}>
      {page.items.map((item) => (
        <li key={item.occurrenceId}>
          <div className="studio-toc-entry min-w-0">
            {item.availability === 'unavailable' ? (
              <p>
                {item.kind === 'part'
                  ? m.studio_book_history_part_unavailable({}, options)
                  : m.studio_book_history_chapter_unavailable({}, options)}
              </p>
            ) : (
              <>
                <strong className="studio-break">{item.title}</strong>
                {item.kind === 'chapter' ? (
                  <p className="studio-help">
                    {releaseSelectionCopy[options.locale].defaultLanguage} ·{' '}
                    <bdi>{item.selectedLanguage ?? releaseSelectionCopy[options.locale].unlabelledLanguage}</bdi>
                  </p>
                ) : (
                  <p className="studio-help">{m.book_reader_part({}, options)}</p>
                )}
              </>
            )}
            <ResourceDetails
              label={m.catalogue_technical_details({}, options)}
              locale={options.locale}
              className="studio-technical"
            >
              <dl className="studio-help studio-break">
                {item.availability !== 'unavailable' && item.kind === 'chapter' ? (
                  <>
                    <IdentifierDetail
                      label={
                        'documentId' in item.target
                          ? bookDocumentCopy[options.locale].document
                          : m.studio_revision_post({}, options)
                      }
                      value={hostedTargetId(item.target)}
                    />
                    <IdentifierDetail
                      label={m.studio_book_history_pinned({}, options)}
                      value={item.target.revisionId}
                    />
                    <div>
                      <dt>{m.studio_revision_digest({}, options)}</dt>
                      <dd className="select-all">{item.target.sha256}</dd>
                    </div>
                  </>
                ) : null}
                <IdentifierDetail label={m.studio_book_history_occurrence({}, options)} value={item.occurrenceId} />
                {item.parentId ? (
                  <IdentifierDetail label={m.studio_book_history_parent({}, options)} value={item.parentId} />
                ) : (
                  <div>
                    <dt>{m.studio_book_history_parent({}, options)}</dt>
                    <dd>{m.studio_book_history_none({}, options)}</dd>
                  </div>
                )}
                <div>
                  <dt>{m.studio_book_history_position({}, options)}</dt>
                  <dd>{item.position}</dd>
                </div>
              </dl>
            </ResourceDetails>
          </div>
        </li>
      ))}
    </ol>
  );
}
