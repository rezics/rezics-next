import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { BookMarkedIcon, BookOpenIcon, ChevronDownIcon, Columns2Icon, NotebookPenIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { advanceTrail, startTrail } from '../../search/visited-pages';
import { languageName } from '../../subject/language';
import { useLibraryApplication, type RecoveryObserver, type RecoveryObservation } from '../application';
import {
  readPassageDirectory,
  type PassageKey,
  type PassagePage,
  type PassageRead,
  type PassageResult,
} from './passage-directory-read';
import type { ComparisonKey } from './comparison-key';
import { usePassageNotes } from './passage-notes-view';
import { noteTarget, type NotePlace } from './passage-notes';
import { useComparisonNotes } from './comparison-notes-view';
import { useReadingReport } from '../passage-notebook/report-view';
import { RemoveDirectoryBookmark } from './remove-directory-bookmark';
import { ComparePassage, ParallelReading } from './parallel-reading';
import { useStudyCards, type StudyAction } from './study-cards';
import { passageId as keyOf } from './study-deck';
import { openLibraryPassage, passageOrigin, type Comparison, type DirectoryWindow } from './passage-directory-return';

const first = { cursor: undefined, trail: startTrail(undefined) };
type Choice = { key: string; result?: PassageResult };
type Owner = { observer: RecoveryObserver; session: RecoveryObservation; locale: Locale };

export function AccountPassageDirectory({ locale, linked }: { locale: Locale; linked: boolean }) {
  const client = useQueryClient();
  const application = useLibraryApplication();
  const observer = useMemo(() => application.recoveryObservation(client), [application, client]);
  const session = useSyncExternalStore<RecoveryObservation | null>(observer.subscribe, observer.read, () => null);
  // Equal-value session or exposure replacements must unmount the private page too.
  const [generation, setGeneration] = useState({ session, key: 0 });
  if (generation.session !== session) {
    setGeneration({ session, key: generation.key + 1 });
    return null;
  }
  if (!session || session.initializing) return null;
  return (
    <Directory
      key={[locale, generation.key, linked].join('/')}
      observer={observer}
      session={session}
      locale={locale}
      linked={linked}
    />
  );
}

function Directory({ observer, session, locale, linked }: Owner & { linked: boolean }) {
  const router = useRouter();
  const [visit] = useState(() => (session.subject ? passageOrigin(router, locale, session.subject) : undefined));
  const [expanded, setExpanded] = useState(linked || !!visit);
  const [windowPage, setWindowPage] = useState<DirectoryWindow>(visit?.origin.window ?? first);
  const [result, setResult] = useState<PassageResult>();
  const [choice, setChoice] = useState<Choice>();
  const [pair, setPair] = useState<Comparison | undefined>(visit?.origin.comparison);
  const [showAll, setShowAll] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const heading = useRef<HTMLButtonElement>(null);
  const returning = useRef(visit);
  const row = useRef<HTMLButtonElement>(null);
  const [opening, setOpening] = useState(false);
  const options = { locale };
  const label = m.book_reader_bookmarks({}, options);

  useLayoutEffect(() => {
    if (!linked || visit) return;
    const frame = requestAnimationFrame(() => {
      if (
        document.activeElement === document.body ||
        document.activeElement === document.getElementById('main-content')
      ) {
        heading.current?.focus({ preventScroll: true });
        heading.current?.scrollIntoView({ block: 'nearest' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [linked, visit]);

  const request = useCallback(
    async (action: PassageRead['action'], signal: AbortSignal): Promise<PassageResult | undefined> => {
      if (observer.read() !== session) return;
      const { subject, csrfToken } = session;
      if (!subject || !csrfToken) return { state: 'denied' };
      const outcome = await readPassageDirectory({
        data: { locale, expectedReader: subject, expectedCredential: csrfToken, action },
        headers: { 'X-CSRF-Token': csrfToken },
        signal,
      }).catch(() => ({ state: 'unavailable' }) as const);
      if (!signal.aborted && observer.read() === session) return outcome;
    },
    [locale, observer, session],
  );

  const read = useCallback(
    async (action: PassageRead['action']): Promise<PassageResult | undefined> => {
      pending.current?.abort();
      const controller = new AbortController();
      pending.current = controller;
      const { signal } = controller;
      const stop = action.kind === 'open' ? router.history.subscribe(() => controller.abort()) : undefined;
      try {
        return await request(action, signal);
      } finally {
        stop?.();
        if (pending.current === controller) pending.current = null;
      }
    },
    [request, router],
  );

  const denied = useCallback(() => {
    pending.current?.abort();
    setChoice(undefined);
    setPair(undefined);
    setResult({ state: 'denied' });
  }, []);

  useLayoutEffect(() => {
    if (!expanded) return;
    setResult(undefined);
    setChoice(undefined);
    setOpening(false);
    setShowAll(false);
    const origin = returning.current;
    void read({ kind: 'list', ...(windowPage.cursor && { cursor: windowPage.cursor }) }).then((next) => {
      if (!next) return;
      if (next.state === 'denied') return denied();
      if (origin) setShowAll(true);
      setResult(next);
    });
    return () => pending.current?.abort();
  }, [expanded, windowPage, read, denied]);

  useLayoutEffect(() => {
    // Editing locks the heading until denial retires the editor.
    if (result?.state === 'denied') heading.current?.focus();
    const origin = returning.current;
    if (!origin || !result) return;
    returning.current = undefined;
    origin.retire();
    if (origin.origin.source !== 'directory') return;
    if (
      document.activeElement === document.body ||
      document.activeElement === document.getElementById('main-content')
    ) {
      (row.current ?? heading.current)?.focus();
    }
  }, [result]);

  // Removing the excerpts can move the focused heading behind the sticky phone header.
  useLayoutEffect(() => {
    if (!pair && heading.current === document.activeElement) heading.current?.scrollIntoView({ block: 'center' });
  }, [pair]);

  function change(pair: Comparison | undefined) {
    if (opening || editing) return;
    if (studying) pauseStudy();
    if (result) pending.current?.abort();
    setChoice(undefined);
    setPair(pair);
    if (!pair) heading.current?.focus();
  }

  function jump(target: ComparisonKey, address: NotePlace['address'], source: 'directory' | 'study' | 'comparison') {
    if (!session.subject || observer.read() !== session) return Promise.resolve(false);
    return openLibraryPassage(
      router,
      observer,
      locale,
      session.subject,
      {
        window: windowPage,
        target,
        source,
        ...(pair && { comparison: pair }),
        ...(report.draft.rows.length && { report: report.draft }),
        // The source controls focus on return. A paused round survives any bookmark jump.
        ...(practice && { practice }),
      },
      address,
    ).catch(() => false);
  }

  async function select(
    target: ComparisonKey,
    open?: true | { source: 'comparison' | 'study'; failed: (failure: PassageResult) => void },
  ) {
    if (opening || editing) return;
    const { source, failed } = typeof open === 'object' ? open : { source: 'directory' as const, failed: undefined };
    const key = keyOf(target);
    if (!open && choice?.key === key && choice.result?.state === 'inspected') {
      pending.current?.abort();
      setChoice(undefined);
      return;
    }
    if (open) setOpening(true);
    else setChoice({ key });
    const cancel = () => pending.current?.abort();
    if (open) {
      window.addEventListener('blur', cancel);
      document.addEventListener('pointerdown', cancel, true);
      document.addEventListener('focusin', cancel);
    }
    try {
      const response = await read({ kind: open ? 'open' : 'inspect', target });
      if (!response || observer.read() !== session) return;
      if (failed && response.state !== 'open' && response.state !== 'denied') return failed(response);
      if (open && response.state !== 'open')
        (response.state === 'denied' ? heading : row).current?.focus({ preventScroll: true });
      if (response.state === 'denied') {
        denied();
      } else if (response.state === 'open' && session.subject) {
        const moved = await jump(target, response.address, source);
        if (!moved && failed) return failed({ state: 'unavailable' });
        if (!moved) setChoice({ key, result: { state: 'unavailable' } });
      } else setChoice({ key, result: response });
    } finally {
      if (open) {
        window.removeEventListener('blur', cancel);
        document.removeEventListener('pointerdown', cancel, true);
        document.removeEventListener('focusin', cancel);
        setOpening(false);
      }
    }
  }

  const page = result?.state === 'listed' ? result.page : undefined;
  const {
    finder,
    note,
    observation,
    editing: editingNote,
  } = useComparisonNotes({
    reader: session.subject,
    enabled: expanded && !!session.csrfToken && result?.state !== 'denied',
    admitted: !!page,
    opening,
    pair,
    change,
    check: (signal) => request({ kind: 'list' }, signal),
    denied,
  });
  const {
    studyPanel,
    studyAction,
    practice,
    studying,
    editing: editingCard,
    pauseStudy,
  } = useStudyCards({
    reader: session.subject,
    enabled: expanded && !!session.csrfToken && result?.state !== 'denied',
    admitted: !!page,
    locale,
    resume: visit?.origin.practice,
    returning: visit?.origin.source === 'study' ? visit.origin.target : undefined,
    opening: opening || editingNote,
    dismissBookmark: () => setChoice(undefined),
    request,
    open: (target, failed) => void select(target, { source: 'study', failed }),
    denied,
  });
  const editing = editingNote || editingCard;
  const report = useReadingReport({
    reader: session.subject,
    locale,
    resume: visit?.origin.report,
    back: !!page && visit?.origin.source === 'memo',
    visitMemo(draft, openMemo) {
      const target = draft.rows.find((row) => !row.removed)?.places[0]?.target;
      if (!target || !session.subject || observer.read() !== session) return;
      void openLibraryPassage(
        router,
        observer,
        locale,
        session.subject,
        {
          window: windowPage,
          target,
          source: 'memo',
          report: draft,
          ...(pair && { comparison: pair }),
          ...(practice && { practice }),
        },
        { openMemo },
      ).catch(() => false);
    },
    disabled: opening || editing,
    request,
    denied,
    change,
    revoked: result?.state === 'denied',
  });
  const bookmarkName = (target: PassageKey) =>
    page?.items
      .find(
        (group) =>
          group.catalogueId === target.catalogueId && group.publicationRevisionId === target.publicationRevisionId,
      )
      ?.rows.find((row) => row.id === target.id)?.name;
  const annotations = usePassageNotes({
    bookmarkName,
    reader: session.subject,
    enabled: expanded && !!page && !studying && !!session.csrfToken,
    disabled: opening || editing,
    request,
    denied,
    reportFull: report.full,
    addExcerpt: (place, excerpt, opener) => {
      if (observer.read() !== session) return;
      const target = noteTarget(place);
      report.append(opener, [{ target, address: place.address }], excerpt, bookmarkName(target));
    },
    read: (place) => jump(noteTarget(place), place.address, 'directory'),
  });
  const refresh = () => {
    heading.current?.focus();
    if (pair) setPair(pair.length === 2 ? [{ ...pair[0] }, { ...pair[1] }] : [{ ...pair[0] }]);
    setWindowPage({ ...windowPage });
  };
  const retry = (failure: PassageResult, target?: PassageKey) => (
    <div className="flex flex-wrap items-center gap-2 text-sm" role="status">
      {failure.state === 'denied'
        ? m.library_passage_denied({}, options)
        : failure.state === 'stale'
          ? m.library_progress_discovery_stale({}, options)
          : failure.state === 'missing'
            ? m.library_passage_missing({}, options)
            : failure.state === 'withheld'
              ? m.library_passage_notebook_target_unavailable({}, options)
              : m.library_passage_error({}, options)}
      <Button
        variant="outline"
        size="sm"
        onClick={
          failure.state === 'stale'
            ? () => setWindowPage({ ...first })
            : target && failure.state === 'unavailable'
              ? () => select(target)
              : refresh
        }
      >
        {failure.state === 'stale'
          ? m.library_continue_first_window({}, options)
          : target && failure.state === 'unavailable'
            ? m.library_progress_retry({}, options)
            : m.library_passage_refresh({}, options)}
      </Button>
    </div>
  );

  return (
    <section id="account-bookmarks" className="min-w-0 scroll-mt-20 border-b pb-3">
      <h2>
        <button
          type="button"
          ref={heading}
          disabled={editing}
          aria-expanded={expanded}
          onClick={() => {
            if (expanded) setPair(undefined);
            setExpanded(!expanded);
          }}
          className="group flex min-h-10 w-full items-center gap-2 rounded-sm text-start text-lg font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
        >
          <BookMarkedIcon className="size-5 text-primary" aria-hidden />
          {label}
          <ChevronDownIcon className="ms-auto size-4 group-aria-expanded:rotate-180" aria-hidden />
        </button>
      </h2>
      {expanded && (
        <div className="min-w-0 space-y-3 pt-1" aria-busy={!result}>
          {report.dialog}
          {annotations.dialog}
          {studyPanel}
          {/* A comparison can give away the answer. Resume it with fresh reads after recall. */}
          {studying && studyPanel && pair && (
            <Button variant="outline" size="sm" disabled={opening || editing} onClick={pauseStudy}>
              <Columns2Icon aria-hidden />
              {m.library_passage_parallel_title({}, options)}
            </Button>
          )}
          {annotations.lookup}
          {!studying && finder}
          {!studying && pair && (
            <ParallelReading
              pair={pair}
              note={
                <>
                  {note}
                  {!editing &&
                    report.add(
                      pair.map((target) => ({ target })),
                      observation,
                    )}
                </>
              }
              locale={locale}
              returning={returning.current?.origin}
              request={request}
              opening={opening || editing || !result}
              open={(target, failed) => void select(target, { source: 'comparison', failed })}
              change={change}
              denied={denied}
            />
          )}
          {page ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {(!pair || !page.items.length) && (
                  <p className="text-sm text-muted-foreground">
                    {page.items.length ? (
                      m.library_passage_guide({}, options)
                    ) : (
                      <>
                        {m.book_reader_bookmarks_empty({}, options)} {m.library_passage_parallel_empty({}, options)}
                      </>
                    )}
                  </p>
                )}
                <div className="ms-auto flex flex-wrap items-center gap-2">
                  {report.control}
                  <Button variant="ghost" size="sm" disabled={editing} onClick={refresh}>
                    {m.library_passage_refresh({}, options)}
                  </Button>
                </div>
              </div>
              <div inert={editing} className="grid min-w-0 items-start gap-3 inert:opacity-50 md:grid-cols-2">
                {page.items.map((group) => (
                  <PassageGroup
                    key={group.catalogueId + '/' + group.publicationRevisionId}
                    pair={pair}
                    change={change}
                    annotations={annotations}
                    add={report.add}
                    studyAction={studyAction}
                    group={group}
                    page={page}
                    locale={locale}
                    showAll={showAll}
                    choice={choice}
                    select={select}
                    opening={opening}
                    returning={returning.current?.origin.target}
                    focusRef={row}
                    retry={retry}
                    observer={observer}
                    session={session}
                    refresh={refresh}
                  />
                ))}
              </div>
              {!showAll && page.items.some((group) => group.rows.length > 3) && (
                <Button variant="outline" size="sm" onClick={() => setShowAll(true)}>
                  {m.disclosure_show_more({}, options)}
                </Button>
              )}
              <VisitedPageNavigation
                section={label}
                locale={locale}
                current={windowPage.cursor}
                trail={windowPage.trail}
                offered={page.nextCursor}
                busy={opening || editing}
                onSelect={(cursor, move) => {
                  heading.current?.focus();
                  setWindowPage({ cursor, trail: advanceTrail(windowPage.trail, windowPage.cursor, cursor, move) });
                }}
              />
            </>
          ) : result ? (
            retry(result)
          ) : (
            <p role="status" className="text-sm text-muted-foreground">
              {m.library_passage_loading({}, options)}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function PassageGroup({
  pair,
  change,
  add,
  studyAction,
  annotations,
  group,
  page,
  showAll,
  locale,
  choice,
  select,
  opening,
  returning,
  focusRef,
  retry,
  observer,
  session,
  refresh,
}: Owner & {
  refresh: () => void;
  pair: Comparison | undefined;
  change: (pair: Comparison | undefined) => void;
  add: ReturnType<typeof useReadingReport>['add'];
  studyAction: StudyAction;
  annotations: ReturnType<typeof usePassageNotes>;
  group: PassagePage['items'][number];
  page: PassagePage;
  showAll: boolean;
  choice: Choice | undefined;
  select: (target: PassageKey, open?: true) => void;
  opening: boolean;
  returning: PassageKey | undefined;
  focusRef: React.Ref<HTMLButtonElement>;
  retry: (failure: PassageResult, target: PassageKey) => React.ReactNode;
}) {
  const { catalogueId, publicationRevisionId, rows } = group;
  const options = { locale };
  const peers = identityPeers(
    rows,
    (row) => row.id,
    (row) => [row.name],
  );
  const reference = shortenIdentifier(
    publicationRevisionId,
    page.items.map((item) => item.publicationRevisionId),
  );
  const publication = m.library_passage_release({ ref: reference }, options);
  return (
    <div className="min-w-0 rounded-lg border">
      <h3 className="px-3 pt-2 text-xs wrap-anywhere text-muted-foreground">{publication}</h3>
      <ul className="divide-y">
        {rows.slice(0, showAll ? rows.length : 3).map(({ id, name }) => {
          const target = { catalogueId, publicationRevisionId, id };
          const key = keyOf(target);
          const selected = choice?.key === key;
          const compared = pair?.findIndex((item) => keyOf(item) === key) ?? -1;
          const detail = selected ? choice?.result : undefined;
          const tied = peers.get(id);
          const removal = (
            <RemoveDirectoryBookmark
              target={target}
              name={name}
              publication={publication}
              reference={shortenIdentifier(id, tied)}
              locale={locale}
              observer={observer}
              session={session}
              disabled={opening}
              refresh={refresh}
            />
          );
          return (
            <li key={id}>
              <button
                type="button"
                ref={selected || (returning && keyOf(returning) === key) ? focusRef : undefined}
                className="group flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-start text-sm font-medium wrap-anywhere hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                aria-expanded={selected}
                onClick={() => select(target)}
              >
                <span>
                  {compared >= 0 && (
                    <span className="me-2 font-semibold text-destination">{compared === 0 ? 'A' : 'B'}</span>
                  )}
                  <bdi>{name}</bdi>
                  {annotations.has(target) && (
                    <>
                      <NotebookPenIcon className="ms-2 inline size-4 text-muted-foreground" aria-hidden />
                      <span className="sr-only"> · {m.library_passage_note_view()}</span>
                    </>
                  )}
                  <span className="sr-only"> · {publication}</span>
                  {tied && (
                    <bdi dir="ltr" className="ms-2 text-xs text-muted-foreground">
                      {shortenIdentifier(id, tied)}
                    </bdi>
                  )}
                </span>
                <ChevronDownIcon className="size-4 shrink-0 group-aria-expanded:rotate-180" aria-hidden />
              </button>
              {selected && (
                <div className="space-y-2 px-3 pb-3 text-sm wrap-anywhere">
                  {!detail ? (
                    <span role="status">{m.library_passage_loading({}, options)}</span>
                  ) : detail.state === 'inspected' ? (
                    <>
                      <div role="status">
                        {detail.book && (
                          <p className="text-muted-foreground">
                            {m.library_passage_current({}, options)} · <bdi>{detail.book}</bdi>
                          </p>
                        )}
                        <p className="font-medium">
                          <bdi>{detail.title}</bdi>
                          {detail.language && (
                            <>
                              {' '}
                              · <bdi>{languageName(detail.language, locale) ?? detail.language}</bdi>
                            </>
                          )}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" aria-disabled={opening} onClick={() => select(target, true)}>
                          <BookOpenIcon aria-hidden />
                          {opening ? m.book_reader_loading({}, options) : m.library_passage_open({}, options)}
                        </Button>
                        <ComparePassage
                          target={target}
                          index={compared}
                          pair={pair}
                          change={change}
                          opening={opening}
                        />
                        {annotations.action({ id, address: detail.address })}
                        {studyAction(target)}
                        {add([{ target, address: detail.address }], '', name)}
                        {removal}
                      </div>
                    </>
                  ) : (
                    <>
                      {retry(detail, target)}
                      <div className="flex flex-wrap gap-2">
                        {detail.state === 'withheld' && add([{ target }], '', name)}
                        {(detail.state === 'withheld' || detail.state === 'unavailable') && removal}
                      </div>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
