import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { StaffAuditQuery } from '@rezics/client';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { verificationPageTimeout, withVerificationDeadline } from '../../account-verification/deadline';
import { privateReaderSessionSource } from '../../moderation/private-reader-lifetime';
import { privateReaderFingerprint, samePrivateReader } from '../../moderation/private-reader-origin';
import { validGroup } from '../../platform/exposure/data';
import { exposureGroupName } from '../../platform/exposure/groups';
import { StaffLink } from '../navigation';
import { m } from '../../paraglide/messages.js';
import { readStaffAudit } from './actions';
import { type AuditResult } from './data';
import { AuditFilters } from './filters';
import { ActivityRows } from './rows';

type Selection = { filters: StaffAuditQuery; cursors: string[] };
type Session = ReturnType<typeof privateReaderSessionSource>;
type Mode = { compact: boolean; targetId: string };

function AuditWindow({
  source,
  revision,
  subject,
  csrf,
  compact,
  targetId,
}: Mode & {
  source: Session;
  revision: number;
  subject: string;
  csrf: string | null;
}) {
  const [selection, setSelection] = useState<Selection>({
    filters: { limit: compact ? 4 : 20, ...(targetId && { targetId }) },
    cursors: [],
  });
  const [response, setResponse] = useState<{ selection: Selection; result: AuditResult } | null>(null);
  const result = response?.selection === selection ? response.result : null;
  const { filters, cursors } = selection;
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && source.snapshot() === revision;
    const publish = (value: AuditResult) => {
      if (current()) setResponse({ selection, result: value });
    };
    const cursor = selection.cursors.at(-1);
    void (async () => {
      try {
        const csrfFingerprint = await privateReaderFingerprint(csrf);
        if (!current()) return;
        const read = await withVerificationDeadline(
          (signal) => readStaffAudit({ data: { ...selection.filters, ...(cursor && { cursor }) }, signal }),
          controller.signal,
          verificationPageTimeout,
        );
        publish(
          read && samePrivateReader(read.origin, { subject, csrfFingerprint }) ? read.result : { state: 'unavailable' },
        );
      } catch {
        publish({ state: 'unavailable' });
      }
    })();
    return () => controller.abort();
  }, [selection, source, revision, csrf, subject]);

  useEffect(() => {
    function retire() {
      setResponse(null);
      if (document.visibilityState === 'visible') setSelection((value) => ({ ...value }));
    }
    window.addEventListener('pageshow', retire);
    document.addEventListener('visibilitychange', retire);
    return () => {
      window.removeEventListener('pageshow', retire);
      document.removeEventListener('visibilitychange', retire);
    };
  }, []);

  function move(next: Selection) {
    setSelection(next);
    list.current?.focus();
  }
  const next = result?.state === 'ready' ? result.page.next : null;
  const filterForm = (
    <AuditFilters
      viewer={subject}
      current={() => source.snapshot() === revision}
      targetId={targetId}
      onApply={(query) => move({ filters: query, cursors: [] })}
    />
  );
  return (
    <div className="@container min-w-0 space-y-4 wrap-anywhere">
      {!compact && (
        <>
          <p className="text-sm text-muted-foreground">{m.staff_audit_scope()}</p>
          {validGroup(targetId) ? (
            <details>
              <NativeDisclosureSummary className="ui-control mb-2 w-fit max-w-full text-sm font-medium">
                {m.search_filters()}
                {filters.targetId && (
                  <>
                    {' '}
                    ·{' '}
                    <bdi>
                      {validGroup(filters.targetId)
                        ? exposureGroupName(filters.targetId)
                        : shortenIdentifier(filters.targetId)}
                    </bdi>
                  </>
                )}
              </NativeDisclosureSummary>
              {filterForm}
            </details>
          ) : (
            filterForm
          )}
        </>
      )}
      <div ref={list} tabIndex={-1} className="min-w-0 scroll-mt-24 border-t outline-none" aria-busy={!result}>
        {!result ? (
          <div role="status" className="space-y-2 py-3 text-sm text-muted-foreground">
            {m.staff_audit_loading()}
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        ) : result.state === 'ready' ? (
          result.page.items.length ? (
            <ActivityRows items={result.page.items} compact={compact} />
          ) : (
            <p className="py-4 text-sm text-muted-foreground" role="status">
              {next ? m.staff_audit_sparse() : m.staff_audit_empty()}
            </p>
          )
        ) : (
          <div className="flex flex-wrap items-center gap-3 py-3 text-sm">
            <p role="alert">
              {result.state === 'denied'
                ? m.staff_audit_denied()
                : result.state === 'invalid'
                  ? m.staff_audit_invalid()
                  : m.staff_audit_unavailable()}
            </p>
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              onClick={() => move(result.state === 'invalid' ? { filters, cursors: [] } : { ...selection })}
            >
              {result.state === 'invalid' ? m.staff_audit_latest() : m.moderation_queue_retry()}
            </Button>
          </div>
        )}
      </div>
      {!compact && result?.state === 'ready' && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            className="ui-control me-auto"
            onClick={() => move({ filters, cursors: [] })}
          >
            <RefreshCw aria-hidden className="size-4" />
            {m.staff_audit_latest()}
          </Button>
          {cursors.length > 0 && (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              onClick={() => move({ filters, cursors: cursors.slice(0, -1) })}
            >
              {m.av_previous_page()}
            </Button>
          )}
          {next && (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              onClick={() => move({ filters, cursors: [...cursors.slice(-31), next] })}
            >
              {m.av_next_page()}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** Reader, filters, disclosed details and continuation travel together. */
function BoundActivity(props: Mode) {
  const source = privateReaderSessionSource(useQueryClient());
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, () => -1);
  const session = source.read();
  if (revision < 0 || session?.state !== 'signed-in' || !session.subject || source.query()?.state.status !== 'success')
    return null;
  return (
    <AuditWindow
      key={JSON.stringify([source.id, revision, props.targetId])}
      source={source}
      revision={revision}
      subject={session.subject}
      csrf={session.csrfToken ?? null}
      {...props}
    />
  );
}

export function StaffAuditPage({ targetId }: { targetId?: string | undefined }) {
  return <BoundActivity compact={false} targetId={targetId ?? ''} />;
}

export function RecentStaffActivity() {
  return (
    <section className="min-w-0 space-y-2" aria-labelledby="staff-recent-heading">
      <h2 id="staff-recent-heading" className="text-base font-semibold">
        <StaffLink
          href="/platform/staff?view=audit"
          className="ui-control inline-flex items-center gap-2 hover:underline"
        >
          {m.staff_audit_recent()} <ArrowRight className="size-4 rtl:rotate-180" aria-hidden />
        </StaffLink>
      </h2>
      <BoundActivity compact targetId="" />
    </section>
  );
}
