import type { BenchmarkCommand, BenchmarkQuery } from '@rezics/document/benchmarks';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { BrowserSession } from '../session/browser-state';
import { websiteSignInHref } from '../session/return-target';
import { PageHeading } from '../shell/page-heading';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { readBenchmarks, sendBenchmark, type Failure, type Viewer } from './api';
import { Directory } from './directory';
import { Publish } from './publish';
import { Version } from './version';
import { help, href, link, row, type Send } from './shared';

type Address = Omit<BenchmarkQuery, 'cursor'> & { publish?: '1'; compare?: string };
type Intent = { command: BenchmarkCommand; key: string; confirmed?: (() => void) | undefined };

function failure(reason: Failure) {
  switch (reason) {
    case 'denied':
      return m.benchmark_denied();
    case 'missing':
      return m.benchmark_missing();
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

export function Benchmarks({ session, search }: { session: BrowserSession; search: Address }) {
  if (session.state === 'unknown') return <Loading />;
  const accountId = (session.state === 'signed-in' && session.subject) || null;
  const viewer = accountId && session.csrfToken ? { accountId, csrf: session.csrfToken } : null;
  return (
    <div className="@container mx-auto grid w-full min-w-0 max-w-5xl gap-6 px-4 py-6 wrap-anywhere sm:gap-8">
      <header className={row + ' justify-between'}>
        {Object.keys(search).length === 0 ? (
          <PageHeading>{m.benchmark_title()}</PageHeading>
        ) : (
          <a href={href()} className={link}>
            {m.benchmark_title()}
          </a>
        )}
        {session.state === 'signed-out' && (
          <a className={buttonVariants({ variant: 'outline' })} href={websiteSignInHref(href(search))}>
            {m.account_sign_in()}
          </a>
        )}
      </header>
      {session.state === 'unavailable' ? (
        <div className={row}>
          <p role="alert">{failure('unavailable')}</p>
          <a className={link} href={href(search)}>
            {m.knowledge_retry()}
          </a>
        </div>
      ) : search.publish && !viewer ? (
        <p role="alert">{failure('denied')}</p>
      ) : (
        <Workspace search={search} accountId={accountId} viewer={viewer} />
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
  const { publish, compare, ...filter } = search;
  const [history, setHistory] = useState<string[]>([]);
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
    queryKey: ['benchmarks', getLocale(), accountId, query],
    queryFn: async ({ signal }) => {
      const result = await readBenchmarks({ data: { accountId, query }, signal });
      // A temporary refresh failure must not erase an in-progress form. Confirmed disclosure changes replace it.
      if (!result.ok && result.reason === 'unavailable') throw new Error('Benchmark read unavailable');
      return result;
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
    } else {
      intent.confirmed?.();
      if (intent.command.kind === 'publish' || intent.command.kind === 'withdraw') {
        departure.release();
        window.location.replace(
          intent.command.kind === 'publish'
            ? href({ id: result.value.id })
            : href(page?.detail ? { subjectId: page.detail.subjectId } : {}),
        );
        return;
      }
      setNotice(
        intent.command.kind === 'run' || intent.command.kind === 'match' ? m.benchmark_queued() : m.benchmark_saved(),
      );
      if (cursor && ['pair', 'run', 'match', 'submit'].includes(intent.command.kind)) setHistory([]);
      else await read.refetch();
    }
    if (controller.signal.aborted) return;
    operation.current = null;
    setBusy(false);
  }

  const send: Send = (command, confirmed) => {
    if (!locked) void run({ key: crypto.randomUUID(), command, confirmed });
  };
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
        <p role="alert">{failure(error)}</p>
        <a className={link} href={href(search)}>
          {m.knowledge_retry()}
        </a>
      </div>
    );
  if (read.isPending) return <Loading />;
  if (!page)
    return (
      <div className={row}>
        <p role="alert">{failure(read.data && !read.data.ok ? read.data.reason : 'unavailable')}</p>
        <Button variant="outline" onClick={refresh} disabled={read.isFetching}>
          {m.knowledge_retry()}
        </Button>
        {cursor && (
          <Button variant="outline" onClick={() => setHistory([])}>
            {m.contribute_back()}
          </Button>
        )}
      </div>
    );

  return (
    <>
      <div ref={status} className="grid gap-2 empty:hidden scroll-mt-24" aria-live="polite">
        {notice && (
          <p role="status" className={help}>
            {notice}
          </p>
        )}
        {(read.isError || error) && <p role="alert">{failure(error ?? 'unavailable')}</p>}
        {retry && (
          <Button className="justify-self-start" disabled={busy} onClick={() => void run(retry)}>
            {m.access_retry_operation()}
          </Button>
        )}
      </div>
      {publish ? (
        <Publish providers={page.providers} subjectId={search.subjectId} send={send} locked={locked} />
      ) : page.detail ? (
        <Version
          detail={page.detail}
          providers={page.providers}
          releaseId={search.releaseId}
          send={viewer ? send : null}
          locked={locked}
        />
      ) : (
        <Directory initialComparison={compare} page={page} query={filter} accountId={accountId} canPublish={!!viewer} />
      )}
      {!publish && (
        <nav className={row} aria-label={m.benchmark_title()}>
          {cursor && (
            <Button variant="outline" disabled={locked} onClick={() => setHistory(history.slice(0, -1))}>
              {m.geography_previous()}
            </Button>
          )}
          {page.nextCursor && page.nextCursor !== cursor && (
            <Button variant="outline" disabled={locked} onClick={() => setHistory([...history, page.nextCursor!])}>
              {m.geography_next()}
            </Button>
          )}
          <Button variant="ghost" onClick={refresh} disabled={locked || read.isFetching}>
            {m.managed_refresh()}
          </Button>
        </nav>
      )}
    </>
  );
}
