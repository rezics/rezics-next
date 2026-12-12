import { queryOptions, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { personalRead } from '../../session/reading-policy';
import { Exposure, useOperation, type GatedOperation } from '../../kernel/exposure';
import { useLibraryWorkspaceAdmission } from '../library-workspace-admission';
import { csrfHeaders } from '../../threads/composer';
import type { useSession } from '../../session';
import type { Release } from '../../subject/definitions';
import type { CopyItem, CopyRemoved } from '../copies-read';
import { readConfiguredLibraryVisit } from './actions';
import { ConfiguredCopyPanel, configuredCopyOrigin } from './copy-panel';
import { ConfiguredProgressPanel } from './progress-panel';
import type { ConfiguredLibraryVisit, ConfiguredVisitInput } from './visit';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';

type ReaderSession = ReturnType<typeof useSession>;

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

const quiet = `shrink-0`;
const linkClass = buttonVariants({
  variant: 'link',
  className: 'h-auto min-h-7 max-w-full whitespace-normal [overflow-wrap:anywhere]',
});

function ConfiguredRetry({ message, disabled, onRetry }: { message: string; disabled?: boolean; onRetry: () => void }) {
  const statusId = useId();
  return (
    <div className="min-w-0 space-y-2">
      <p role="status" id={statusId} className="h-auto min-w-0 text-sm [overflow-wrap:anywhere]">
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
        {m.library_configured_retry()}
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
) {
  return queryOptions({
    ...personalRead,
    queryKey: ['configured-library-visit', subjectId, type, locale, copyCursor, lifetime, scope] as const,
    queryFn: () =>
      readConfiguredLibraryVisit({
        data: {
          subjectId,
          type,
          locale,
          ...(copyCursor ? { copyCursor } : {}),
          ...(scope ? { scope } : {}),
        },
      }),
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

function VisitBody({
  visit,
  subject,
  locale,
  release,
  credential,
  current,
  returnTo,
  copyListAdmitted,
  progressListAdmitted,
  onCopyPage,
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
  onCopyPage: (cursor: string) => void;
  onRefresh: () => void;
  progressRefresh?: { pending: boolean; read: () => void };
}) {
  const [copies, setCopies] = useState(visit.state === 'ready' ? visit.copies.items : []);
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
      <p role="status" className="h-auto min-w-0 text-sm [overflow-wrap:anywhere]">
        {m.library_configured_refused()}
      </p>
    );
  if (visit.state === 'unavailable')
    return (
      <ConfiguredRetry
        message={visit.closed ? m.library_subject_closed() : m.library_configured_unavailable()}
        onRetry={() => current() && onRefresh()}
      />
    );
  if (visit.state === 'unsupported')
    return (
      <p role="status" className="h-auto min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">
        {m.library_configured_unsupported()}
      </p>
    );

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
          addKey={visit.copies.addKey}
          sendKind={visit.copies.sendKind}
          originating={origin}
          onPage={onCopyPage}
          onCreated={onCreated}
          onSaved={onSaved}
          onRemoved={onRemoved}
        />
      ) : null}
      {progressListAdmitted && (visit.entry.meaning !== 'unsupported' || visit.progress.meaning !== 'unsupported') && (
        <ConfiguredProgressPanel
          subjectId={subject.id}
          type={subject.type}
          locale={locale}
          release={release}
          progress={visit.progress}
          credential={credential}
          current={() => current('progress_session.list')}
          onAcknowledged={onRefresh}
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
export function ConfiguredProfileControls({
  subject,
  locale,
  session,
  returnTo,
  visit: supplied,
  release,
}: {
  subject: { id: string; type: string; label: string };
  locale: string;
  session: ReaderSession;
  returnTo: string;
  visit?: ConfiguredLibraryVisit;
  release?: Release;
}) {
  const copyListAdmitted = useOperation('copy.list');
  const progressListAdmitted = useOperation('progress_session.list');
  const { store: admission } = useLibraryWorkspaceAdmission(operations);
  const [copyCursor, setCopyCursor] = useState<string | null>(null);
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
    <VisitBody
      visit={visit}
      subject={subject}
      locale={locale}
      release={release}
      credential={session.csrfToken ?? ''}
      current={isCurrent}
      returnTo={returnTo}
      copyListAdmitted={copyListAdmitted}
      progressListAdmitted={progressListAdmitted}
      onCopyPage={(cursor) => isCurrent('copy.list') && setCopyCursor(cursor)}
      onRefresh={() => {
        if (supplied || !isCurrent()) return;
        void loaded.refetch();
      }}
      {...(progressRefresh ? { progressRefresh } : {})}
    />
  );
}
