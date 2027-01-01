import { firstCursorPage, type CursorPage } from '../../search/visited-pages';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { personalRead } from '../../session/reading-policy';
import { Exposure, useOperation, type GatedOperation } from '../../kernel/exposure';
import { useLibraryWorkspaceAdmission } from '../workspace/library-workspace-admission';
import { usePageResultFocus } from '@rezics/ui/hooks/use-page-result-focus';
import { csrfHeaders } from '../../session/browser-state';
import type { useSession } from '../../session';
import type { Release } from '../../subject/definitions';
import type { CopyItem, CopyRemoved } from '../copies-read';
import { readConfiguredLibraryVisit } from './actions';
import { ConfiguredCopyPanel, configuredCopyOrigin } from './copy-panel';
import { ConfiguredProgressPanel } from './progress-panel';
import type { ConfiguredLibraryVisit, ConfiguredVisitInput } from './visit';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';

type ReaderSession = ReturnType<typeof useSession>;
type SessionPosition = { unit: string } & ({ cursor: string; id?: never } | { id: string; cursor?: never });

const operations = [
  'copy.list',
  'copy.get',
  'copy.create',
  'copy.update',
  'copy.delete',
  'progress_session.list',
  'progress_session.create',
  'progress_session.read',
  'progress_session.record',
  'progress_session.changes',
] as const;

const quiet = 'ui-control shrink-0';
const linkClass = buttonVariants({
  variant: 'link',
  className: 'ui-control',
});

function ConfiguredRetry({
  message,
  disabled,
  onRetry,
  restart,
  resultRef,
}: {
  message: string;
  disabled?: boolean;
  onRetry: () => void;
  restart?: boolean | undefined;
  resultRef?: (element: HTMLParagraphElement | null) => void;
}) {
  const statusId = useId();
  return (
    <div className="min-w-0 space-y-2">
      <p
        ref={resultRef}
        tabIndex={-1}
        role="status"
        id={statusId}
        className="h-auto min-w-0 scroll-mt-20 text-sm [overflow-wrap:anywhere]"
      >
        {message}
      </p>
      <Button
        type="button"
        variant="outline"
        className={quiet}
        disabled={disabled}
        aria-describedby={statusId}
        onClick={onRetry}
      >
        {restart ? m.footprint_first() : m.library_configured_retry()}
      </Button>
    </div>
  );
}

export function configuredLibraryVisitQuery(
  subjectId: string,
  type: string,
  locale: string,
  copyCursor: string | null,
  ready: boolean,
  lifetime: string,
  scope?: ConfiguredVisitInput['scope'],
  position?: SessionPosition,
) {
  return queryOptions({
    ...personalRead,
    queryKey: ['configured-library-visit', subjectId, type, locale, copyCursor, lifetime, scope, position] as const,
    queryFn: () =>
      readConfiguredLibraryVisit({
        data: {
          subjectId,
          type,
          locale,
          ...(copyCursor ? { copyCursor } : {}),
          ...(position ? { sessionUnit: position.unit } : {}),
          ...(position?.cursor ? { sessionCursor: position.cursor } : {}),
          ...(position?.id ? { sessionId: position.id } : {}),
          ...(scope ? { scope } : {}),
        },
      }),
    placeholderData: (previous: ConfiguredLibraryVisit | undefined) => {
      if (previous?.state !== 'ready' || !position) return;
      const progress = previous.progress;
      // Keep the continuation mounted only while reading the page it offered.
      if (progress.meaning === 'more')
        return position.cursor === progress.next && position.unit === progress.unit ? previous : undefined;
      // Preserve a conflict draft only when rechecking the reviewed session.
      return 'session' in progress && progress.session.id === position.id ? previous : undefined;
    },
    enabled: personalRead.enabled && ready,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

function identityLabel(identity: 'series' | 'volume'): string {
  return identity === 'series' ? m.library_configured_series() : m.library_configured_volume();
}

export function ConfiguredLibraryVisitView({
  visit,
  subject,
  locale,
  release,
  credential,
  current,
  returnTo,
  copyListAdmitted,
  progressListAdmitted,
  copyPages,
  copyPending = false,
  onCopyPage,
  onProgressPage,
  onRefresh,
  progressRefresh,
}: {
  visit: ConfiguredLibraryVisit;
  subject: { id: string; type: string; label: string };
  locale: string;
  release: Release | undefined;
  credential: string;
  current: (operation?: GatedOperation) => boolean;
  returnTo: string;
  copyListAdmitted: boolean;
  progressListAdmitted: boolean;
  copyPages?: CursorPage[];
  copyPending?: boolean;
  onCopyPage: (pages: CursorPage[]) => void;
  onProgressPage: (position?: SessionPosition) => void;
  onRefresh: () => void;
  progressRefresh?: { pending: boolean; read: () => void };
}) {
  const [copies, setCopies] = useState(visit.state === 'ready' ? visit.copies.items : []);
  const turn = usePageResultFocus(subject.id);
  const result = useRef<HTMLElement | null>(null);
  const resultRef = (element: HTMLElement | null) => {
    result.current = element;
  };
  useLayoutEffect(() => {
    if (!progressRefresh?.pending)
      turn.settle(progressListAdmitted && current('progress_session.list') ? result.current : null);
  }, [visit, progressRefresh?.pending, progressListAdmitted]);
  const visitKey = visit.state === 'ready' ? visit.copies.addKey : '';
  const seen = useRef(visitKey);
  if (seen.current !== visitKey) {
    seen.current = visitKey;
    setCopies(visit.state === 'ready' ? visit.copies.items : []);
  }
  const origin = useMemo(
    () =>
      visit.state === 'ready' && copyListAdmitted
        ? configuredCopyOrigin({
            isCurrent: (operation) => current('copy.list') && current(operation ?? 'copy.list'),
            headers: (operation) => (current('copy.list') && current(operation ?? 'copy.list') ? csrfHeaders() : null),
            profile: visit.copies.profile,
            subjectId: subject.id,
            subjectLabel: subject.label,
            subjectType: subject.type,
          })
        : undefined,
    [visit, subject, current, copyListAdmitted],
  );

  if (visit.state === 'signed-out') return null;
  if (visit.state === 'refused')
    return (
      <p
        ref={resultRef}
        tabIndex={-1}
        role="status"
        className="h-auto min-w-0 scroll-mt-20 text-sm [overflow-wrap:anywhere]"
      >
        {m.library_configured_refused()}
      </p>
    );
  if (visit.state === 'unavailable')
    return (
      <ConfiguredRetry
        resultRef={resultRef}
        message={
          visit.restartProgress
            ? m.library_progress_discovery_stale()
            : visit.closed
              ? m.library_subject_closed()
              : m.library_configured_unavailable()
        }
        restart={visit.restartProgress}
        onRetry={() => current() && (visit.restartProgress ? onProgressPage() : onRefresh())}
      />
    );
  if (visit.state === 'unsupported')
    return (
      <p
        ref={resultRef}
        tabIndex={-1}
        role="status"
        className="h-auto min-w-0 scroll-mt-20 text-sm text-muted-foreground [overflow-wrap:anywhere]"
      >
        {m.library_configured_unsupported()}
      </p>
    );

  const progress = visit.progress;
  const onCreated = (copy: CopyItem) => {
    if (!current()) return;
    setCopies((items) => [copy, ...items.filter((item) => item.id !== copy.id)]);
    onRefresh();
  };
  const onSaved = (copy: CopyItem) => {
    if (!current()) return;
    setCopies((items) => items.map((item) => (item.id === copy.id ? copy : item)));
    onRefresh();
  };
  const onRemoved = (id: string, _result: CopyRemoved, _deadline: number) => {
    if (!current()) return;
    setCopies((items) => items.filter((item) => item.id !== id));
    onRefresh();
  };

  return (
    <div className="h-auto mt-4 min-w-0 space-y-6 border-t border-border pt-4 [overflow-wrap:anywhere]">
      <div className="min-w-0 space-y-2">
        <h2 className="text-lg font-medium">{m.library_configured_heading()}</h2>
        {visit.identity && <p className="text-sm text-muted-foreground">{identityLabel(visit.identity)}</p>}
        {visit.entry.meaning === 'unsupported' ? null : visit.entry.meaning === 'absent' ? (
          <p className="text-sm text-muted-foreground">{m.library_configured_absent_state()}</p>
        ) : visit.entry.meaning === 'historical' ? (
          <p className="text-sm text-muted-foreground">
            {m.library_configured_historical()} {visit.entry.label}
          </p>
        ) : (
          <p className="text-sm">{visit.entry.label}</p>
        )}
        {visit.capabilities.states.length ? (
          <p className="text-sm text-muted-foreground">
            {m.library_configured_admitted_states()}
            {': '}
            {visit.capabilities.states.map((state) => state.label.text).join(', ')}
          </p>
        ) : null}
      </div>
      {origin ? (
        <ConfiguredCopyPanel
          subjectId={subject.id}
          subjectType={subject.type}
          subjectLabel={subject.label}
          profile={visit.copies.profile}
          items={copies}
          next={visit.copies.next}
          pages={
            visit.copies.cursorRestarted
              ? firstCursorPage()
              : copyPages && (copyPages.at(-1)?.cursor ?? null) === visit.copies.requestedCursor
                ? copyPages
                : firstCursorPage(visit.copies.requestedCursor ?? undefined)
          }
          reading={copyPending}
          addKey={visit.copies.addKey}
          originating={origin}
          onPage={onCopyPage}
          onCreated={onCreated}
          onSaved={onSaved}
          onRemoved={onRemoved}
        />
      ) : null}
      {progressListAdmitted && progress.meaning === 'more' && (
        <section className="min-w-0 space-y-3">
          <h3 className="text-base font-medium">{m.library_configured_progress_heading()}</h3>
          <Button
            type="button"
            ref={resultRef}
            variant="outline"
            disabled={progressRefresh?.pending}
            onClick={(event) => {
              if (!current('progress_session.list')) return;
              turn.capture(event.currentTarget);
              onProgressPage({ cursor: progress.next, unit: progress.unit });
            }}
          >
            {m.library_configured_check_more()}
          </Button>
          <a
            className={linkClass}
            href={`/${locale}/library/progress?subjectId=${encodeURIComponent(subject.id)}&state=active`}
          >
            {m.book_reader_progress_active()}
          </a>
        </section>
      )}
      {progressListAdmitted &&
        progress.meaning !== 'more' &&
        (visit.entry.meaning !== 'unsupported' || progress.meaning !== 'unsupported') && (
          <ConfiguredProgressPanel
            resultRef={resultRef}
            subjectId={subject.id}
            type={subject.type}
            locale={locale}
            release={release}
            progress={progress}
            credential={credential}
            current={() => current('progress_session.list')}
            onAcknowledged={() => {
              if ('session' in progress && current('progress_session.read'))
                onProgressPage({ id: progress.session.id, unit: progress.session.unit });
              else onProgressPage();
            }}
            {...(progressRefresh ? { refresh: progressRefresh } : {})}
          />
        )}
      <Exposure operation="library_entry.get">
        <a className={linkClass} href={returnTo}>
          {m.library_configured_return()}
        </a>
      </Exposure>
    </div>
  );
}

/** Mounted owner-private Library visit using the current released Subject profile. */
export function ConfiguredProfileControls(props: ConfiguredProfileProps) {
  const { session, subject, locale } = props;
  return <ConfiguredVisit key={JSON.stringify([session.subject, subject.id, subject.type, locale])} {...props} />;
}

type ConfiguredProfileProps = {
  subject: { id: string; type: string; label: string };
  locale: string;
  session: ReaderSession;
  returnTo: string;
  visit?: ConfiguredLibraryVisit;
  release?: Release;
};

function ConfiguredVisit({ subject, locale, session, returnTo, visit: supplied, release }: ConfiguredProfileProps) {
  const copyListAdmitted = useOperation('copy.list');
  const progressListAdmitted = useOperation('progress_session.list');
  const { store: admission } = useLibraryWorkspaceAdmission(operations);
  const [copyPages, setCopyPages] = useState(() => firstCursorPage());
  const copyCursor = copyPages.at(-1)?.cursor ?? null;
  const [position, setPosition] = useState<SessionPosition>();
  const lifetime = useRef({ id: crypto.randomUUID(), active: true });
  const latestSession = useRef(session);
  latestSession.current = session;
  useEffect(
    () => () => {
      lifetime.current.active = false;
    },
    [],
  );
  const ready =
    session.state === 'signed-in' &&
    !!session.subject &&
    !!session.csrfToken &&
    (copyListAdmitted || progressListAdmitted);
  const isCurrent = (operation?: GatedOperation) => {
    if (
      !lifetime.current.active ||
      session.state !== 'signed-in' ||
      !session.subject ||
      latestSession.current.state !== 'signed-in' ||
      latestSession.current.subject !== session.subject ||
      latestSession.current.csrfToken !== session.csrfToken
    )
      return false;
    if (!operation) return admission.allowed('copy.list') || admission.allowed('progress_session.list');
    if (!(operations as readonly string[]).includes(operation)) return false;
    return admission.allowed(operation as (typeof operations)[number]);
  };
  const scope = copyListAdmitted ? (progressListAdmitted ? undefined : 'copies') : 'progress';
  const query = configuredLibraryVisitQuery(
    subject.id,
    subject.type,
    locale,
    copyListAdmitted ? copyCursor : null,
    ready && !supplied,
    lifetime.current.id,
    scope,
    progressListAdmitted ? position : undefined,
  );
  const loaded = useQuery(query);
  const visit = supplied ?? loaded.data;
  if (!ready || (visit && 'viewer' in visit && visit.viewer !== session.subject)) return null;
  if (!visit) {
    return loaded.isError ? (
      <ConfiguredRetry
        message={m.library_configured_unavailable()}
        disabled={loaded.isFetching}
        onRetry={() => isCurrent() && void loaded.refetch()}
      />
    ) : null;
  }
  const progressPage = (next?: SessionPosition) => {
    if (supplied || !isCurrent('progress_session.list')) return;
    if ((!next && !position) || (next?.id && next.id === position?.id)) void loaded.refetch();
    else setPosition(next);
  };
  const progressRefresh =
    supplied || !progressListAdmitted
      ? undefined
      : {
          pending: loaded.isFetching,
          read: () => {
            if (isCurrent('progress_session.list')) void loaded.refetch();
          },
        };
  return (
    <ConfiguredLibraryVisitView
      visit={visit}
      subject={subject}
      locale={locale}
      release={release}
      credential={session.csrfToken ?? ''}
      current={isCurrent}
      returnTo={returnTo}
      copyListAdmitted={copyListAdmitted}
      progressListAdmitted={progressListAdmitted}
      onProgressPage={progressPage}
      copyPages={copyPages}
      copyPending={loaded.isFetching}
      onCopyPage={(pages) => isCurrent('copy.list') && !loaded.isFetching && setCopyPages(pages)}
      onRefresh={() => {
        if (supplied || !isCurrent()) return;
        void loaded.refetch();
      }}
      {...(progressRefresh ? { progressRefresh } : {})}
    />
  );
}
