import { cn } from '@rezics/ui/utils';
import { type ReactNode, lazy, Suspense, useLayoutEffect, useRef, useState } from 'react';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { RealmClaims } from './realm-claims';
import { PlatformReturn } from '../platform/return-link';
import { PageHeading } from '../shell/page-heading';
import { WorkspaceSectionButton } from '../shell/workspace-section';
import type { StaffAddress } from './address';
import { destinations, StaffDirectory, useStaffGroups } from './navigation';
import { useStaffWorkspace } from './workspace';

const Accounts = lazy(() =>
  import('./accounts/page').then(({ StaffAccountsPage }) => ({ default: StaffAccountsPage })),
);
const Permissions = lazy(() =>
  import('./permissions/page').then(({ StaffPermissionsPage }) => ({ default: StaffPermissionsPage })),
);
const Audit = lazy(() => import('./audit/page').then(({ StaffAuditPage }) => ({ default: StaffAuditPage })));
const Activity = lazy(() =>
  import('./audit/page').then(({ RecentStaffActivity }) => ({ default: RecentStaffActivity })),
);
const Tasks = lazy(() => import('./moderation').then(({ ModerationTasks }) => ({ default: ModerationTasks })));

function Pending() {
  return <Skeleton className="h-20 w-full" role="status" aria-label={m.route_loading_page()} />;
}

// An established editor owns its draft and authorizes all reads and commands independently.
// Never mount a new editor on expired advice. A definite denial or reader change retires it.
function PermissionView({ query }: { query: string }) {
  const { permitted, duties } = useStaffWorkspace();
  const admitted = !!permitted('permissions');
  const denied = duties?.permissions.state === 'denied';
  const [editing, setEditing] = useState(admitted);
  useLayoutEffect(() => {
    if (admitted || denied) setEditing(admitted);
  }, [admitted, denied]);
  if (denied) return <p role="status">{m.staff_nav_unavailable()}</p>;
  return admitted || editing ? <Permissions initialQuery={query} /> : null;
}

function StaffContent({ address }: { address: StaffAddress }) {
  const { permitted, unavailable, tasks } = useStaffWorkspace();
  const { view, q, targetId, reportId } = address;
  if (!view || view === 'overview')
    return (
      <>
        {(tasks || permitted('audit')) && (
          <div
            className={cn(
              'grid min-w-0 gap-8',
              tasks && permitted('audit') && 'xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]',
            )}
          >
            {tasks && (
              <Suspense fallback={<Pending />}>
                <Tasks />
              </Suspense>
            )}
            {permitted('audit') && (
              <Suspense fallback={<Pending />}>
                <Activity />
              </Suspense>
            )}
          </div>
        )}
        <StaffDirectory />
      </>
    );
  if (view === 'claims' && permitted(view)) return <RealmClaims />;
  if (view === 'tasks' && tasks) return <Tasks expanded {...(reportId ? { reportId } : {})} />;
  if (view === 'accounts' && permitted(view)) return <Accounts {...(q ? { initialQuery: q } : {})} />;
  if (view === 'permissions') return <PermissionView query={q ?? ''} />;
  if (view === 'audit' && permitted(view)) return <Audit {...(targetId ? { targetId } : {})} />;
  return unavailable ? null : <p role="status">{m.staff_nav_unavailable()}</p>;
}

export function StaffToolsPage({ address }: { address: StaffAddress }) {
  return (
    <StaffToolsFrame address={address}>
      <StaffContent address={address} />
    </StaffToolsFrame>
  );
}

export function StaffToolsFrame({ address, children }: { address: StaffAddress; children: ReactNode }) {
  const { revision, loading, refreshing, unavailable, retry } = useStaffWorkspace();
  const groups = useStaffGroups();
  const heading = useRef<HTMLHeadingElement>(null);
  const recovering = useRef(false);
  const { view = 'overview' } = address;
  const previous = useRef(view);
  useLayoutEffect(() => {
    if (view !== previous.current || (recovering.current && !unavailable && document.activeElement === document.body))
      heading.current?.focus();
    previous.current = view;
    if (!refreshing) recovering.current = false;
  }, [view, refreshing, unavailable]);
  useLoadingFeedback(refreshing && unavailable);
  const title = view === 'overview' ? m.staff_tools_title() : destinations[view].label();
  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-6 pb-8 wrap-anywhere">
      <div className="flex items-center justify-between gap-2">
        <PlatformReturn to={view === 'overview' ? 'accounts' : 'staff'} />
        <WorkspaceSectionButton label={m.staff_nav_workspace()} current={title} compact />
      </div>
      <PageHeading ref={heading} tabIndex={-1}>
        {title}
      </PageHeading>
      {loading && (
        <div className="space-y-3">
          <p role="status">{m.staff_tools_loading()}</p>
          <Pending />
        </div>
      )}
      {unavailable && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-y py-3">
          <p role="status" className="text-sm">
            {refreshing ? m.staff_tools_loading() : m.staff_tools_unavailable()}
          </p>
          {retry && (
            <Button
              variant="outline"
              className="ui-control"
              disabled={refreshing}
              focusableWhenDisabled
              onClick={() => {
                recovering.current = true;
                retry();
              }}
            >
              {m.editorial_retry()}
            </Button>
          )}
        </div>
      )}
      {!loading && !unavailable && !groups.length && <p role="status">{m.staff_tools_empty()}</p>}
      {!loading && (!!groups.length || (view === 'permissions' && unavailable)) && (
        <Suspense key={JSON.stringify([revision, address])} fallback={<Pending />}>
          {children}
        </Suspense>
      )}
    </div>
  );
}
