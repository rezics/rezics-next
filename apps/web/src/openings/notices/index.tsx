import type { OpeningNotice } from '@rezics/openings';
import { nextVisibleRead, useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { RefreshCw } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { useSparseNavigation } from '../../search/use-sparse-navigation';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { advanceTrail, startTrail, type PageTrail } from '../../search/visited-pages';
import { browserObservation } from '../../session';
import { assertReaderCurrent, useReaderCurrentOrigin } from '../../session/reader';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { readOpenings, sendOpening, type Failure } from '../api';
import { NoticeList } from './rows';

const operations = ['opening.read', 'opening.change'] as const;
const scope = 'opening-notices';
type Origin = { historyKey: string; rememberOrigin?: ((source: 'openings') => void) | undefined };
type Position = { cursor: string | undefined; trail: PageTrail };
type Dismissal = { id: string; noticeId: string; key: string; delay?: number };
// Retain only a bounded cursor trail for Back. Always re-read labels under the current account.
const positions = new WeakMap<AnyRouter, { owner: string; position: Position }>();
const first = (): Position => ({ cursor: undefined, trail: startTrail(undefined) });

export function InboxOpeningNotices({ historyKey, rememberOrigin }: Origin) {
  const locale = getLocale();
  const reader = useReaderCurrentOrigin(JSON.stringify([scope, historyKey, locale]), operations);
  if (!reader.hydrated || !reader.subject || !reader.allowed[0]) return null;
  const session = browserObservation(reader.client).getSnapshot();
  if (session.state !== 'signed-in' || session.observation.subject !== reader.subject) return null;
  const owner = JSON.stringify([session.observation, historyKey, locale]);
  return (
    <Panel
      key={reader.readKey(0)}
      reader={reader}
      accountId={reader.subject}
      owner={owner}
      rememberOrigin={rememberOrigin}
    />
  );
}

function Panel({
  reader,
  accountId,
  owner,
  rememberOrigin,
}: {
  reader: ReturnType<typeof useReaderCurrentOrigin>;
  accountId: string;
  owner: string;
  rememberOrigin: Origin['rememberOrigin'];
}) {
  const router = useRouter();
  const [position, setPosition] = useState(() => {
    const saved = positions.get(router);
    return saved?.owner === owner ? saved.position : first();
  });
  const { cursor, trail } = position;
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focus = useRef<string | null>(null);
  const operation = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [readOnly, setReadOnly] = useState(false);
  const [changed, setChanged] = useState(false);
  const [issue, setIssue] = useState<Failure>();
  const [retry, setRetry] = useState<Dismissal>();
  const [visited, setVisited] = useState(() => positions.get(router)?.owner === owner);
  const read = useQuery({
    queryKey: [scope, reader.readKey(0), cursor],
    queryFn: async ({ signal }) => {
      assertReaderCurrent(() => reader.current(0), signal);
      const query = { view: 'notices' as const, ...(cursor ? { cursor } : {}) };
      const result = await readOpenings({ data: { accountId, query }, signal });
      assertReaderCurrent(() => reader.current(0), signal);
      return result;
    },
    gcTime: 0,
    retry: false,
    // Re-admit the page when its next reply window closes. Do not poll
    // past deadlines if the client and the venue clock disagree.
    refetchInterval: ({ state }) => {
      if (!state.data?.ok || busy || issue) return false;
      const now = Date.now();
      const deadlines = (state.data.value.notices ?? []).flatMap(({ deadline }) =>
        deadline && deadline > now ? [deadline - now] : [],
      );
      return deadlines.length ? Math.min(2_147_483_647, ...deadlines) : false;
    },
  });
  // After a lost receipt, compare only the already admitted list. An absent
  // notification cannot confirm the dismissal of the original notice ID.
  useVisibleRead(retry, retry ? (retry.delay ?? 0) : null, () => {
    if (reader.current(0) && !operation.current) void read.refetch();
  });
  const failure = read.isError ? 'unavailable' : read.data && !read.data.ok ? read.data.reason : issue;
  const page = !failure && read.data?.ok ? read.data.value : undefined;
  const notices = page?.notices ?? [];
  const sparse = useSparseNavigation({
    cursor: cursor ?? null,
    prior: trail.prior,
    next: !read.isFetching && !busy && !notices.length ? page?.nextCursor : null,
    replace(next) {
      if (reader.current(0)) setPosition({ cursor: next, trail });
    },
  });
  const problem = sparse.cycle ? 'cursor' : failure;
  const pending = read.isFetching || busy || sparse.pending;
  useEffect(() => () => operation.current?.abort(), []);
  useLayoutEffect(() => {
    if (!section.current || pending) return;
    if (positions.get(router)?.owner === owner) positions.delete(router);
    restoreHistoryReturnFocus(router, scope, section.current, owner);
    if (focus.current === null) return;
    const target = Array.from(section.current.querySelectorAll<HTMLAnchorElement>('a[data-history-return-key]')).find(
      (link) => link.dataset.historyReturnKey === focus.current,
    );
    focus.current = null;
    (target ?? heading.current)?.focus();
  }, [pending, owner, router, position, problem]);

  function open(event: MouseEvent<HTMLAnchorElement>) {
    if (!reader.current(0)) {
      event.preventDefault();
      return;
    }
    if (!rememberHistoryReturnFocus(router, scope, event, owner)) return;
    positions.set(router, { owner, position });
    rememberOrigin?.('openings');
    event.preventDefault();
    void router.navigate({ href: event.currentTarget.getAttribute('href')! });
  }

  async function dismiss(attempt: Dismissal) {
    const csrf = reader.credential(1);
    if (!csrf || !reader.current(0) || pending || operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    const { key, id, noticeId } = attempt;
    const index = notices.findIndex((notice) => notice.noticeId === noticeId);
    setVisited(true);
    setBusy(true);
    setChanged(false);
    const result = await sendOpening({ accountId, csrf }, key, { kind: 'seen', id, noticeId }, controller.signal);
    if (controller.signal.aborted || !reader.current(0) || !reader.current(1)) return;
    const origin = document.activeElement;
    const anchored = section.current?.contains(origin);
    setRetry(!result.ok && result.reason === 'uncertain' ? { id, noticeId, key, delay: result.delay ?? 0 } : undefined);
    setIssue(result.ok || result.reason === 'uncertain' ? undefined : result.reason);
    if (result.ok || result.reason === 'denied' || result.reason === 'missing' || result.reason === 'conflict') {
      // A refused write cannot authorize even the old list. A new read can
      // still admit a participant who has read-only access.
      if (!result.ok && result.reason === 'denied') setReadOnly(true);
      await nextVisibleRead(controller.signal, result.ok ? 0 : (result.delay ?? 0)).catch(() => {});
      if (controller.signal.aborted || !reader.current(0)) return;
      await read.refetch();
      if (controller.signal.aborted || !reader.current(0)) return;
      setIssue(undefined);
      setChanged(!result.ok && result.reason === 'conflict');
    }
    if (anchored && (origin === document.activeElement || document.activeElement === document.body)) {
      focus.current = result.ok ? ((notices[index + 1] ?? notices[index - 1])?.noticeId ?? '') : '';
    }
    operation.current = null;
    setBusy(false);
  }

  function refresh() {
    if (pending || !reader.current(0)) return;
    setVisited(true);
    setIssue(undefined);
    setChanged(false);
    focus.current = '';
    if (cursor) setPosition(first());
    else void read.refetch();
  }

  if (problem === 'denied' || problem === 'missing') return null;
  if (!visited && !problem && !cursor && !notices.length && !page?.nextCursor) return null;
  const writable = reader.allowed[1] && !!reader.session.csrfToken && !readOnly && !retry;
  const dismissNotice = ({ id, noticeId }: OpeningNotice) => void dismiss({ id, noticeId, key: crypto.randomUUID() });
  return (
    <section
      ref={section}
      aria-label={m.opening_title()}
      aria-busy={pending}
      className="mx-auto grid w-full min-w-0 max-w-4xl gap-2 border-t pt-3 pb-8"
    >
      <header className="flex items-center justify-between gap-3">
        <h2
          ref={heading}
          data-history-return-heading=""
          tabIndex={-1}
          className="scroll-mt-20 text-lg font-semibold tracking-tight"
        >
          {m.opening_title()}
        </h2>
        {!problem && (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label={m.managed_refresh()}
            title={m.managed_refresh()}
            aria-disabled={pending || undefined}
            onClick={refresh}
          >
            <RefreshCw aria-hidden className="size-4" />
          </Button>
        )}
      </header>
      {changed && (
        <p role="status" className="text-sm">
          {m.opening_notice_changed()}
        </p>
      )}
      {retry && (
        <div className="flex flex-wrap gap-2 items-center">
          <p role="alert" className="text-sm">
            {m.inbox_notice_seen_unknown()}
          </p>
          <Button type="button" variant="outline" disabled={pending} onClick={() => void dismiss(retry)}>
            {m.inbox_retry()}
          </Button>
          <Button type="button" variant="ghost" disabled={pending} onClick={() => setRetry(undefined)}>
            {m.opening_leave_unconfirmed()}
          </Button>
        </div>
      )}
      {problem ? (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm">
            {problem === 'cursor'
              ? m.settings_watches_invalid_cursor()
              : problem === 'conflict'
                ? m.opening_notice_changed()
                : m.opening_unavailable()}
          </p>
          <Button type="button" variant="outline" aria-disabled={pending || undefined} onClick={refresh}>
            {cursor ? m.knowledge_collaboration_first_page() : m.managed_refresh()}
          </Button>
        </div>
      ) : (
        <>
          {notices.length ? (
            <NoticeList notices={notices} open={open} dismiss={writable ? dismissNotice : undefined} busy={pending} />
          ) : (
            <p role="status" className="text-sm text-muted-foreground">
              {read.isPending || sparse.pending
                ? m.candidate_loading()
                : cursor || page?.nextCursor
                  ? m.inbox_triage_no_loaded()
                  : m.opening_notice_done()}
            </p>
          )}
          <VisitedPageNavigation
            current={cursor}
            offered={sparse.pending ? null : page?.nextCursor}
            section={m.opening_title()}
            trail={trail}
            busy={pending || !!retry}
            onSelect={(target, move) => {
              if (!reader.current(0)) return;
              focus.current = '';
              setChanged(false);
              setVisited(true);
              setPosition({ cursor: target, trail: advanceTrail(trail, cursor, target, move) });
            }}
          />
        </>
      )}
    </section>
  );
}
