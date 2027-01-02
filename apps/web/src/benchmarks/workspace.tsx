import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { DecisionSheet } from './decision-sheet';
import type { BenchmarkCommand, BenchmarkQuery } from '@rezics/document/benchmarks';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { browserObservation } from '../reader/lifetime/index';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, useId } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { BrowserSession } from '../session/browser-state';
import { useRouter } from '@tanstack/react-router';
import { versionReturn } from './version-visit';
import { DirectoryLink, origin, returnedChoices } from './navigation';
import { PageHeading } from '../shell/page-heading';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { readBenchmarks, sendBenchmark, type Failure, type Viewer } from './api';
import { Directory } from './directory';
import { Publish } from './publish';
import type { Labels } from '../subject/public-labels';
import { PublicationSummary, retryPublicationLabel } from './publication-summary';
import { ReportEditor } from './report-editor';
import { MySubmissions, MySubmissionsLink, ReportDetail, ReportDirectory } from './reports';
import { Version, useResultSelection } from './version';
import { BenchmarkUsage } from './usage';
import { BenchmarkVisit, help, href, link, row, type Send } from './shared';

type Address = Omit<BenchmarkQuery, 'cursor'> & {
  publish?: '1';
  compare?: string;
  baseline?: string;
  scoreFor?: string;
  releaseA?: string;
  releaseB?: string;
  sheet?: '1';
};
type Intent = Readonly<{
  command: BenchmarkCommand;
  key: string;
  confirmed?: (() => void) | undefined;
  labels?: Labels | undefined;
}>;

function failure(reason: Failure, reports = false) {
  switch (reason) {
    case 'denied':
      return m.benchmark_denied();
    case 'missing':
      return reports ? m.benchmark_report_missing() : m.benchmark_missing();
    case 'cursor':
      return m.settings_watches_invalid_cursor();
    case 'invalid':
      return m.benchmark_invalid();
    case 'conflict':
      return m.benchmark_conflict();
    case 'uncertain':
      return m.studio_result_unknown();
    case 'unavailable':
      return m.benchmark_unavailable();
  }
}

function Loading() {
  useLoadingFeedback(true, 'cover');
  return (
    <div role="status" aria-label={m.candidate_loading()} className="grid gap-4">
      <Skeleton className="h-10 w-1/2" />
      <Skeleton className="h-32 w-full" />
    </div>
  );
}

function Restart({ run }: { run: () => void }) {
  useVisibleRead('restart', 0, run);
  return <Loading />;
}

export function Benchmarks({ session, search }: { session: BrowserSession; search: Address }) {
  const owner = browserObservation(useQueryClient());
  const current = useSyncExternalStore(owner.subscribe, owner.getSnapshot, owner.getServerSnapshot);
  if (session.state === 'unknown') return <Loading />;
  const accountId = (session.state === 'signed-in' && session.subject) || null;
  const viewer = accountId && session.csrfToken ? { accountId, csrf: session.csrfToken } : null;
  return (
    <div className="@container mx-auto grid w-full min-w-0 max-w-5xl gap-3 py-2 wrap-anywhere sm:gap-5 sm:py-4">
      <header className={row + ' justify-between'}>
        {Object.keys(search).every((key) => key === 'view') ? (
          <PageHeading>{m.benchmark_title()}</PageHeading>
        ) : (
          <DirectoryLink
            accountId={accountId}
            reports={!!search.view}
            fallback={
              search.view && search.publish
                ? href({
                    view: 'reports',
                    ...(search.subjectId
                      ? { subjectId: search.subjectId }
                      : search.releaseId
                        ? { releaseId: search.releaseId }
                        : {}),
                  })
                : undefined
            }
          />
        )}
        {accountId && !search.view && !search.publish && <BenchmarkUsage key={accountId} accountId={accountId} />}
      </header>
      {session.state === 'unavailable' ? (
        <div className={row}>
          <p role="alert">{failure('unavailable')}</p>
          <a className={link} href={href(search)}>
            {m.knowledge_retry()}
          </a>
        </div>
      ) : search.sheet ? (
        <DecisionSheet accountId={accountId} />
      ) : (search.publish || search.mine) && !viewer ? (
        <p role="alert">{failure('denied')}</p>
      ) : (
        <Workspace
          key={current.state === 'signed-in' ? current.observation.id : current.state}
          search={search}
          accountId={accountId}
          viewer={viewer}
        />
      )}
    </div>
  );
}

// The route keys this boundary by account, locale and address. Keep a pending page in the same disclosure scope only.
function Workspace({
  search,
  accountId,
  viewer,
}: {
  search: Address;
  accountId: string | null;
  viewer: Viewer | null;
}) {
  const { publish, compare, baseline, scoreFor, releaseA, releaseB, ...filter } = search;
  const router = useRouter();
  const [visit] = useState(() => (search.id && !search.view ? versionReturn(router, accountId) : undefined));
  const selection = useResultSelection(origin(router, accountId)?.cohort, visit?.choices);
  const [returned] = useState(() => returnedChoices(router, accountId));
  const [firstReport, setFirstReport] = useState(returned ? returned.firstReport : baseline);
  const [history, setHistory] = useState<string[]>(visit?.choices.history ?? returned?.history ?? []);
  // A saved comparison can expire while its first page is still on screen.
  const [listRevision, setListRevision] = useState(0);
  const [restarted, setRestarted] = useState(false);
  const workspace = useId();
  const cursor = history.at(-1);
  const query = { ...filter, ...(cursor ? { cursor } : {}) };
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<Intent>();
  const [error, setError] = useState<Failure>();
  const [notice, setNotice] = useState('');
  const [manual, setManual] = useState(false);
  const status = useRef<HTMLDivElement>(null);
  const operation = useRef<AbortController | null>(null);
  const blocked = !publish && (error === 'missing' || error === 'denied');
  const read = useQuery({
    queryKey: ['benchmarks', workspace, getLocale(), accountId, query, listRevision],
    queryFn: async ({ signal }) => {
      const result = await readBenchmarks({
        data: { accountId, query, continueEmpty: !publish && !search.id },
        ...(viewer && { headers: { 'x-csrf-token': viewer.csrf } }),
        signal,
      });
      // A temporary refresh failure must not erase an in-progress form. Confirmed disclosure changes replace it.
      if (!result.ok && result.reason === 'unavailable') throw new Error('Benchmark read unavailable');
      // Keep the evidence window keyed to the displayed read while its successor is pending.
      return { ...result, cursor };
    },
    placeholderData: keepPreviousData,
    retry: false,
    gcTime: 0,
    refetchInterval: ({ state }) =>
      state.data?.ok && state.data.value.detail?.jobs.some((job) => job.state === 'pending') ? 5000 : false,
  });
  const page = read.data?.ok ? read.data.value : null;
  const locked = busy || !!retry || read.isPlaceholderData;
  const departure = useAuthoringDeparture(busy || !!retry, busy || !!retry, 'benchmark');
  useLoadingFeedback(busy || read.isPlaceholderData || manual);
  useEffect(() => () => operation.current?.abort(), []);
  useEffect(() => {
    if (error || notice === m.benchmark_queued()) status.current?.scrollIntoView({ block: 'nearest' });
  }, [error, notice]);

  async function run(intent: Intent) {
    if (!viewer || operation.current || blocked || read.isPlaceholderData) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setNotice('');
    setError(undefined);
    const result = await sendBenchmark(viewer, intent.key, intent.command, controller.signal);
    if (controller.signal.aborted) return;
    setRetry(undefined);
    if (!result.ok) {
      setError(publish && result.reason === 'missing' ? 'invalid' : result.reason);
      if (result.reason === 'uncertain') setRetry(intent);
      if (result.reason === 'conflict' && !result.deferred && !publish && (search.id || search.mine))
        await read.refetch();
    } else {
      intent.confirmed?.();
      if (search.mine && intent.command.kind === 'withdrawReport') {
        setNotice(m.benchmark_receipt_withdrawn());
        await read.refetch();
      } else if (intent.command.kind === 'report' || intent.command.kind === 'withdrawReport') {
        departure.release();
        const subjectId = page?.reports?.[0]?.subjectId;
        const next =
          intent.command.kind === 'report'
            ? href({ view: 'reports', id: result.value.id })
            : href({ view: 'reports', ...(subjectId ? { subjectId } : {}) });
        await router.navigate({ href: next, replace: true });
        return;
      } else if (intent.command.kind === 'publish' || intent.command.kind === 'withdraw') {
        departure.release();
        window.location.replace(
          intent.command.kind === 'publish'
            ? href({ id: result.value.id })
            : href(page?.detail ? { subjectId: page.detail.subjectId } : {}),
        );
        return;
      } else {
        setNotice(
          intent.command.kind === 'run' || intent.command.kind === 'match' ? m.benchmark_queued() : m.benchmark_saved(),
        );
        if (cursor && ['pair', 'run', 'match', 'submit'].includes(intent.command.kind)) setHistory([]);
        else await read.refetch();
      }
    }
    if (controller.signal.aborted) return;
    operation.current = null;
    setBusy(false);
  }

  const send: Send = (command, confirmed, labels) => {
    if (!locked) void run({ key: crypto.randomUUID(), command, confirmed, labels });
  };
  // Reading another page replaces the activating control. Leave focus alone for background
  // refreshes and whenever the reader has already moved to another control.
  const pageStart = useRef<HTMLButtonElement | null>(null);
  const directoryStart = useRef<HTMLElement | null>(null);
  const turn = useRef<HTMLButtonElement | null>(null);
  function turnPage(button: HTMLButtonElement, next: string[]) {
    turn.current = button;
    setRestarted(false);
    setHistory(next);
  }
  useLayoutEffect(() => {
    const button = turn.current;
    if (!button || read.isPlaceholderData || read.isPending || manual) return;
    if (!restarted && read.data && !read.data.ok && read.data.reason === 'cursor') return;
    turn.current = null;
    const { activeElement, body } = button.ownerDocument;
    if (activeElement !== body && activeElement !== button) return;
    const target = pageStart.current ?? directoryStart.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
  });

  const refresh = async () => {
    setManual(true);
    setError(undefined);
    setNotice('');
    await read.refetch();
    setManual(false);
  };
  if (blocked)
    return (
      <div className={row}>
        <p role="alert">{failure(error, !!search.view)}</p>
        <a className={link} href={href(search)}>
          {m.knowledge_retry()}
        </a>
      </div>
    );
  if (read.isPending) return <Loading />;
  // Restart the original scope once. A write and its exact retry identity are independent of pagination.
  const restartList = () => {
    selection.setPages(new Map());
    selection.setAnswers(new Map());
    if (search.id) selection.setPanel('evidence');
    setRestarted(true);
    setListRevision((value) => value + 1);
    setHistory([]);
  };
  const restart =
    busy || read.isPlaceholderData ? (
      <Loading />
    ) : !restarted ? (
      <Restart run={restartList} />
    ) : (
      <div className={row}>
        <p role="alert">{failure('cursor')}</p>
        <Button
          ref={page ? undefined : pageStart}
          className="scroll-mt-24"
          variant="outline"
          onClick={(event) => {
            turn.current = event.currentTarget;
            restartList();
          }}
        >
          {m.knowledge_collaboration_first_page()}
        </Button>
      </div>
    );
  if (read.data && !read.data.ok && read.data.reason === 'cursor') return restart;
  if (!page)
    return (
      <div className={row}>
        <p role="alert">{failure(read.data && !read.data.ok ? read.data.reason : 'unavailable', !!search.view)}</p>
        <Button
          ref={pageStart}
          className="scroll-mt-24"
          variant="outline"
          onClick={(event) => {
            turn.current = event.currentTarget;
            void refresh();
          }}
          disabled={read.isFetching}
        >
          {m.knowledge_retry()}
        </Button>
        {viewer && search.view && search.id && <MySubmissionsLink />}
        {cursor && (
          <Button variant="outline" onClick={(event) => turnPage(event.currentTarget, history.slice(0, -1))}>
            {m.contribute_back()}
          </Button>
        )}
      </div>
    );

  const pager = (cursor || page.nextCursor) && (
    <VisitedPageNavigation
      section={page.reports ? m.benchmark_reports() : page.detail ? m.authored_evidence() : m.benchmark_versions()}
      current={cursor}
      offered={page.nextCursor}
      trail={{ page: history.length + 1, prior: cursor ? [undefined, ...history.slice(0, -1)] : [] }}
      busy={locked}
      onSelect={(target, movement, trigger) => {
        if (movement === 'first') turnPage(trigger, []);
        else if (target && movement === 'next') turnPage(trigger, [...history, target]);
        else if (target && history.includes(target))
          turnPage(trigger, history.slice(0, history.lastIndexOf(target) + 1));
      }}
    />
  );
  const publication = retry?.command.kind === 'report' || retry?.command.kind === 'publish' ? retry.command : undefined;
  return (
    <BenchmarkVisit.Provider value={{ id: workspace, ...(viewer && { headers: { 'x-csrf-token': viewer.csrf } }) }}>
      <div ref={status} className="grid min-w-0 gap-2 empty:hidden scroll-mt-24" aria-live="polite">
        {restarted && !read.isPlaceholderData && (
          <p role="status" className={help}>
            {m.benchmark_restarted()}
          </p>
        )}
        {notice && (
          <p role="status" className={help}>
            {notice}
          </p>
        )}
        {(read.isError || error) && <p role="alert">{failure(error ?? 'unavailable', !!search.view)}</p>}
        {retry && (
          <div className="grid min-w-0 max-w-prose gap-2">
            {publication && (
              <div id="benchmark-retry-details" aria-live="off">
                <PublicationSummary item={publication} labels={retry.labels} />
              </div>
            )}
            <Button
              className="ui-control justify-self-start"
              aria-describedby={publication ? 'benchmark-retry-details' : undefined}
              disabled={busy}
              onClick={() => void run(retry)}
            >
              {publication ? retryPublicationLabel(publication) : m.access_retry_operation()}
            </Button>
          </div>
        )}
      </div>
      {page.receipts ? (
        <MySubmissions
          receipts={page.receipts}
          send={send}
          locked={locked || read.isFetching}
          pageStart={directoryStart}
        />
      ) : page.reports ? (
        publish ? (
          <ReportEditor subjectId={search.subjectId} releaseId={search.releaseId} send={send} locked={locked} />
        ) : search.id ? (
          <ReportDetail
            accountId={accountId}
            reports={page.reports}
            comparison={page.comparison}
            scoreFor={scoreFor}
            pair={releaseA && releaseB ? [releaseA, releaseB] : undefined}
            send={viewer ? send : null}
            locked={locked}
          />
        ) : (
          <ReportDirectory
            reports={page.reports}
            refresh={refresh}
            refreshing={locked || read.isFetching}
            pageStart={directoryStart}
            returned={returned}
            history={history}
            first={firstReport}
            setFirst={setFirstReport}
            accountId={accountId}
            canPublish={!!viewer}
            query={filter}
          />
        )
      ) : publish ? (
        <Publish providers={page.providers} subjectId={search.subjectId} send={send} locked={locked} />
      ) : page.detail ? (
        <Version
          pageStart={pageStart}
          accountId={accountId}
          history={history}
          visit={visit}
          updatedAt={read.isPlaceholderData ? 0 : read.dataUpdatedAt}
          detail={page.detail}
          pager={pager}
          restart={restart}
          cursor={read.data?.cursor}
          selection={selection}
          providers={page.providers}
          releaseId={search.releaseId}
          send={viewer ? send : null}
          locked={locked}
        />
      ) : (
        <Directory
          refresh={refresh}
          refreshing={locked || read.isFetching}
          pageStart={directoryStart}
          returned={returned}
          history={history}
          initialComparison={compare}
          page={page}
          query={filter}
          accountId={accountId}
          canPublish={!!viewer}
        />
      )}
      {!publish && (
        <div className={row}>
          {!search.id && pager}
          {(search.id || search.mine) && (
            <Button variant="ghost" onClick={refresh} disabled={locked || read.isFetching}>
              {m.managed_refresh()}
            </Button>
          )}
        </div>
      )}
    </BenchmarkVisit.Provider>
  );
}
