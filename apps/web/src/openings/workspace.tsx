import type { OpeningCommand, OpeningDefinition, OpeningQuery } from '@rezics/openings';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { useQuery } from '@tanstack/react-query';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSparseNavigation } from '../search/use-sparse-navigation';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { advanceTrail, startTrail, type PageMove, type PageTrail } from '../search/visited-pages';
import type { BrowserSession } from '../session/browser-state';
import { assertReaderCurrent, useOperationAdmission, useReaderCurrentOrigin } from '../session/reader';
import { websiteSignInHref } from '../session/return-target';
import { PageHeading } from '../shell/page-heading';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { readOpenings, sendOpening, type Failure } from './api';
import { Detail, Directory, History } from './board';
import { Editor } from './editor';
import { RequestEditor } from './participant';
import { action, href, line, link, OpeningLink, type Actions, type Address } from './shared';

type Pending = {
  command: OpeningCommand;
  key: string;
  saved?: (() => void) | undefined;
  duplicate?: ((id: string) => void) | undefined;
};
const Standing = lazy(() => import('./standing'));
const Studio = lazy(() => import('../openings-studio'));

const operations = ['opening.read', 'opening.change'] as const;
type Position = { cursor: string | undefined; trail: PageTrail };
// Save a bounded trail of keys, never page data, for one return visit.
const positions = new WeakMap<AnyRouter, { scope: string; position: Position; opener: string; search: Address }>();

function failure(reason: Failure) {
  switch (reason) {
    case 'denied':
      return m.opening_denied();
    case 'missing':
      return m.opening_missing();
    case 'cursor':
      return m.settings_watches_invalid_cursor();
    case 'conflict':
      return m.opening_stale();
    case 'invalid':
      return m.opening_invalid();
    case 'uncertain':
      return m.studio_result_unknown();
    default:
      return m.opening_unavailable();
  }
}

function Loading() {
  useLoadingFeedback(true, 'cover');
  return (
    <div role="status" aria-label={m.candidate_loading()} className="grid gap-5">
      <Skeleton className="h-10 w-1/2" />
      <Skeleton className="h-32 w-full" />
    </div>
  );
}

export function Openings({ session, search }: { session: BrowserSession; search: Address }) {
  const reader = useReaderCurrentOrigin(JSON.stringify(['openings', getLocale(), search]), operations);
  const access = useOperationAdmission(operations[0], undefined, true);
  if (session.state === 'unknown') return <Loading />;
  if (session.state === 'signed-in' && (!reader.hydrated || access === 'unknown')) return <Loading />;
  return (
    <div className="@container mx-auto grid w-full min-w-0 max-w-5xl gap-4 py-3 wrap-anywhere sm:gap-5 sm:py-5">
      {session.state === 'signed-in' &&
      session.subject &&
      reader.subject === session.subject &&
      reader.allowed[0] &&
      access === 'available' ? (
        <Workspace key={reader.readKey(0)} search={search} accountId={session.subject} reader={reader} />
      ) : (
        <>
          <PageHeading>{m.opening_title()}</PageHeading>
          {session.state === 'signed-out' ? (
            <a
              className={buttonVariants({ className: action + ' justify-self-start' })}
              href={websiteSignInHref(href(search))}
            >
              {m.account_sign_in()}
            </a>
          ) : (
            <div className={line}>
              <p role="alert">{access === 'denied' ? m.opening_denied() : m.opening_unavailable()}</p>
              <a href={href(search)} className={link}>
                {m.knowledge_retry()}
              </a>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Workspace({
  reader,
  accountId,
  search,
}: {
  reader: ReturnType<typeof useReaderCurrentOrigin>;
  accountId: string;
  search: Address;
}) {
  const router = useRouter();
  const { edit, ...address } = search;
  const [draft, setDraft] = useState<OpeningDefinition>();
  const standing = edit === 'standing' || search.view === 'standing';
  const filter: OpeningQuery = standing
    ? { view: 'standing', ...(search.standingId ? { standingId: search.standingId } : {}) }
    : address;
  const sessionKey = [reader.admissionKey(0), getLocale()];
  const scope = JSON.stringify([...sessionKey, filter]);
  const [returning] = useState(() =>
    !search.id && !edit && positions.get(router)?.scope === scope ? positions.get(router) : undefined,
  );
  const [position, setPosition] = useState<Position>(
    () => returning?.position ?? { cursor: undefined, trail: startTrail(undefined) },
  );
  const { cursor, trail } = position;
  const query = { ...filter, ...(cursor ? { cursor } : {}) };
  const [error, setError] = useState<Failure>();
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState<Pending>();
  const [busy, setBusy] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const status = useRef<HTMLDivElement>(null);
  const restore = useRef<string | undefined>(returning?.opener);
  const read = useQuery({
    queryKey: ['openings', reader.readKey(0), query],
    queryFn: async ({ signal }) => {
      assertReaderCurrent(() => reader.current(0), signal);
      const result = await readOpenings({ data: { accountId, query }, signal });
      assertReaderCurrent(() => reader.current(0), signal);
      if (!result.ok && result.reason === 'unavailable') throw new Error('Opening unavailable');
      return result;
    },
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const page = read.data?.ok ? read.data.value : undefined;
  const detail = page?.detail;
  // Directory eligibility and standing matches are checked after the raw page limit.
  const sparse = useSparseNavigation({
    cursor: cursor ?? null,
    prior: trail.prior,
    next:
      !edit &&
      !read.isFetching &&
      !read.error &&
      !busy &&
      !error &&
      page &&
      !page.items.length &&
      !page.matches?.length &&
      !page.standingRequests?.length &&
      !page.history?.length
        ? page.nextCursor
        : null,
    replace(next) {
      if (reader.current(0)) setPosition({ cursor: next, trail });
    },
  });
  const pending = busy || !!retry || sparse.pending;
  const locked = !reader.allowed[1] || pending || read.isFetching || !!read.error || (!edit && error === 'conflict');
  const departure = useAuthoringDeparture(busy || !!retry, busy || !!retry, 'opening-command');
  useLoadingFeedback(busy || read.isFetching || sparse.pending);
  useEffect(() => () => operation.current?.abort(), []);
  useLayoutEffect(() => {
    if (error || notice || (restore.current && !read.isPending && !sparse.pending)) {
      const target = restore.current ? document.getElementById('opening-' + restore.current) : null;
      restore.current = undefined;
      (target ?? status.current)?.focus({ preventScroll: true });
      (target ?? status.current)?.scrollIntoView({ block: 'nearest' });
    }
  }, [error, notice, read.isPending, sparse.pending]);

  async function run(request: Pending) {
    if (operation.current) return;
    const csrf = reader.credential(1);
    if (!csrf || !reader.current(0)) {
      setError('denied');
      return;
    }
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setError(undefined);
    setNotice('');
    const current = () => !controller.signal.aborted && reader.current(0) && reader.current(1);
    try {
      const result = await sendOpening({ accountId, csrf }, request.key, request.command, controller.signal);
      if (!current()) return;
      setRetry(undefined);
      if (!result.ok) {
        if (result.duplicateStandingId && request.duplicate) {
          request.duplicate(result.duplicateStandingId);
          return;
        }
        // A linked catalogue entry can disappear between lookup and save.
        // Keep the editable fields available so the author can choose another entry.
        setError(edit && result.reason === 'missing' ? 'invalid' : result.reason);
        if (result.reason === 'uncertain') setRetry(request);
        return;
      }
      const kind = request.command.kind;
      request.saved?.();
      if (standing || edit || kind === 'book') {
        departure.release();
        const next =
          kind === 'saveStanding'
            ? href({ view: 'standing', standingId: result.value.id })
            : kind === 'removeStanding'
              ? href({ view: 'standing' })
              : href({ id: result.value.id, ...(kind === 'book' ? { view: 'history' } : {}) });
        try {
          await router.navigate({ href: next, replace: !!edit || standing });
        } catch {
          // The command already committed. Recover by reading the receipt destination.
          if (current()) window.location.replace(next);
        }
      } else {
        const refreshed = await read.refetch();
        if (current() && refreshed.isSuccess && refreshed.data.ok) setNotice(m.collection_reading_saved());
      }
    } finally {
      operation.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const send: Actions['send'] = (command, saved, duplicate) => {
    if (!locked) void run({ command, key: crypto.randomUUID(), saved, duplicate });
  };
  function refresh() {
    setError(undefined);
    setNotice('');
    void read.refetch();
  }
  function turn(next: string | undefined, move: PageMove) {
    if (!reader.current(0) || pending) return;
    setPosition({ cursor: next, trail: advanceTrail(trail, cursor, next, move) });
    setError(undefined);
    setNotice('');
    restore.current = 'start';
  }

  const issue = sparse.cycle
    ? 'cursor'
    : (error ?? (read.data && !read.data.ok ? read.data.reason : read.error ? 'unavailable' : undefined));
  const previous = positions.get(router);
  const back: Address =
    search.id && search.roundId
      ? { id: search.id, view: 'history' }
      : search.id && (search.view === 'history' || edit)
        ? { id: search.id }
        : previous &&
            previous.opener === search.id &&
            previous.scope === JSON.stringify([...sessionKey, previous.search])
          ? previous.search
          : search.subjectId && edit
            ? { subjectId: search.subjectId }
            : standing && search.standingId && edit
              ? { view: 'standing', standingId: search.standingId }
              : {};
  const accessLost = issue === 'denied' || issue === 'missing';
  const historyView = search.view === 'history';
  const blocked = <p role="alert">{m.opening_stale()}</p>;
  return (
    <>
      <header className={line + ' justify-between'}>
        {!search.id && !edit && !standing ? (
          <PageHeading>{m.opening_title()}</PageHeading>
        ) : (
          <OpeningLink className={link} search={back}>
            <ArrowLeft aria-hidden className="size-4" />
            {search.roundId ? m.opening_history() : Object.keys(back).length ? m.contribute_back() : m.opening_title()}
          </OpeningLink>
        )}
        {!edit && (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            title={m.managed_refresh()}
            aria-label={m.managed_refresh()}
            disabled={pending || read.isFetching}
            onClick={refresh}
          >
            <RefreshCw aria-hidden className="size-4" />
          </Button>
        )}
      </header>
      <div ref={status} tabIndex={-1} className={line + ' scroll-mt-20 empty:hidden'}>
        {issue && (
          <p role="alert" className="text-destructive">
            {failure(issue)}
          </p>
        )}
        {!issue && notice && <p role="status">{notice}</p>}
        {retry ? (
          <Button variant="outline" disabled={busy} onClick={() => void run(retry)}>
            {m.buyer_history_retry()}
          </Button>
        ) : issue === 'cursor' ? (
          <Button variant="outline" onClick={() => turn(undefined, 'first')}>
            {m.knowledge_collaboration_first_page()}
          </Button>
        ) : issue === 'conflict' && edit ? (
          <OpeningLink className={link} search={back}>
            {m.contribute_back()}
          </OpeningLink>
        ) : (
          issue &&
          issue !== 'invalid' && (
            <Button variant="outline" disabled={busy || read.isFetching} onClick={refresh}>
              {m.knowledge_retry()}
            </Button>
          )
        )}
      </div>
      {read.isPending || sparse.pending ? (
        <Loading />
      ) : (
        page &&
        !sparse.cycle &&
        !accessLost && (
          <div className="grid min-w-0 gap-4 scroll-mt-20" id="opening-start" tabIndex={-1}>
            {standing ? (
              <Suspense fallback={<Loading />}>
                <Standing
                  page={page}
                  search={search}
                  restart={() => (cursor ? turn(undefined, 'first') : refresh())}
                  send={send}
                  locked={locked}
                />
              </Suspense>
            ) : edit === 'studio' && !draft ? (
              <Suspense fallback={<Loading />}>
                <Studio
                  onCreate={setDraft}
                  onClose={() => void router.navigate({ href: href({ edit: 'create' }), replace: true })}
                />
              </Suspense>
            ) : edit === 'create' || draft ? (
              <Editor draft={draft} subjectId={search.subjectId} send={send} locked={locked} />
            ) : edit === 'revise' ? (
              detail?.organizer && detail.phase === 'pool' ? (
                <Editor
                  original={{
                    id: detail.id,
                    version: detail.version,
                    visibility: detail.visibility,
                    definition: detail.organizer.definition,
                  }}
                  send={send}
                  locked={locked}
                />
              ) : (
                blocked
              )
            ) : edit === 'request' ? (
              detail &&
              detail.phase !== 'retired' &&
              !detail.booked &&
              (!detail.full || detail.mine) &&
              (!detail.mine || detail.phase === 'pool') ? (
                <RequestEditor detail={detail} send={send} locked={locked} />
              ) : (
                blocked
              )
            ) : historyView ? (
              detail ? (
                <History
                  detail={detail}
                  records={page.history ?? []}
                  single={!!search.roundId}
                  send={send}
                  locked={locked}
                />
              ) : (
                blocked
              )
            ) : detail ? (
              <Detail detail={detail} send={send} locked={locked} />
            ) : (
              <Directory
                search={search}
                items={page.items}
                remember={(opener) => positions.set(router, { scope, position, opener, search })}
              />
            )}
            {!edit && (!detail || historyView) && (cursor || page.nextCursor) && (
              <VisitedPageNavigation
                current={cursor}
                offered={page.nextCursor}
                trail={trail}
                section={historyView ? m.opening_history() : m.opening_title()}
                busy={pending || read.isFetching}
                onSelect={turn}
              />
            )}
          </div>
        )
      )}
    </>
  );
}
