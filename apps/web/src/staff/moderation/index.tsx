import { ResourceIdentifier } from '../../resource-identifier';
import { type AnyRouter, useRouter } from '@tanstack/react-router';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowRight, ArrowUpRight, ChevronRight, RefreshCw } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { privateReaderSessionSource } from '../../moderation/private-reader-lifetime';
import { privateReaderFingerprint, samePrivateReader } from '../../moderation/private-reader-origin';
import { Assignment } from '../../moderation/triage-panel';
import type { ModerationTasksPage } from '../../moderation/triage-model';
import { workbenchCaseHref, workbenchQueueHref, workbenchSearch } from '../../moderation/workbench-queue/scope';
import { workbenchTriageTargetKind } from '../../moderation/workbench-triage/labels';
import { openCaseVisit } from '../../moderation/case-visit';
import { StaffLink } from '../navigation';
import { m } from '../../paraglide/messages.js';
import { getLocale, localizeHref } from '../../paraglide/runtime.js';
import { ReportTime, submittedReason } from '../../report/submission';
import { loadStaffModeration, type ModerationOverview } from './read';

type Props = { expanded?: boolean; reportId?: string | undefined };
type Task = ModerationTasksPage['entries'][number];
const tasksHref = '/platform/staff?view=tasks';

// Only reuse an in-memory page address for a fresh read in the same staff visit.
const pages = new WeakMap<
  AnyRouter,
  { owner: string; entry: string; href: string; addresses: (string | undefined)[] }
>();

function taskHref(task: Task) {
  if (task.targetKind === 'account' || task.targetKind === 'manuscript')
    return `/moderation/catalogue?targetKind=${task.targetKind}&reportId=${task.reportId}`;
  const scope =
    task.targetKind === 'realm'
      ? { scope: 'realm', container: task.targetId }
      : task.targetKind === 'subject'
        ? { scope: 'catalogue' }
        : { place: task.placeId, publicationKind: task.publicationKind };
  return workbenchCaseHref(
    { kind: 'report', id: task.reportId },
    workbenchSearch({ ...scope, queue: task.pending ? 'reports' : 'resolved' }),
  );
}

function Metrics({
  queues,
  onSelect,
}: {
  queues: NonNullable<ModerationOverview['queues']>;
  onSelect: (scope: string) => void;
}) {
  const catalogue = queues.selected === 'catalogue';
  const scope = catalogue ? { scope: 'catalogue' } : { place: queues.selected };
  const options = queues.scopes.map(({ key, label }) => ({ value: key, label }));
  const columns = [
    { label: m.moderation_filter_pending(), count: queues.pending, search: { queue: 'reports' } },
    { label: m.staff_triage_urgent(), count: queues.urgent, search: { queue: 'reports', triage: 'urgent' } },
    ...(!catalogue
      ? [{ label: m.moderation_workbench_queue_appeals(), count: queues.appeals, search: { queue: 'appeals' } }]
      : []),
  ];
  return (
    <div className="space-y-2">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        {options.length > 1 ? (
          <Select
            value={queues.selected}
            items={options}
            onValueChange={(value) => {
              if (value) onSelect(value);
            }}
          >
            <SelectTrigger aria-label={m.moderation_scope_label()} className="min-w-0 max-w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <h3 className="text-sm font-semibold">{options[0]?.label}</h3>
        )}
        <span className="text-xs text-muted-foreground">{m.staff_triage_window()}</span>
      </div>
      <div className="flex min-w-0 flex-wrap gap-x-6 gap-y-2 border-y py-2">
        {columns.map(({ label, count, search }) =>
          count === null ? (
            <p className="min-w-0 flex-1 basis-28 text-sm" key={label}>
              {label} · {m.moderation_queue_read_denied()}
            </p>
          ) : (
            <StaffLink
              key={label}
              href={workbenchQueueHref(workbenchSearch({ ...scope, ...search }))}
              className="group min-w-0 flex-1 basis-28 space-y-1 rounded-sm py-1 hover:text-primary"
            >
              <span className="flex items-center gap-1 text-sm text-muted-foreground group-hover:underline">
                {label}
                <ArrowUpRight aria-hidden className="size-3.5 shrink-0" />
              </span>
              <span className="text-2xl font-semibold tabular-nums">{count}</span>
            </StaffLink>
          ),
        )}
      </div>
      {queues.more && <p className="text-xs text-muted-foreground">{m.moderation_workbench_empty_next()}</p>}
    </div>
  );
}

export function ModerationTasks({ expanded = false, reportId }: Props) {
  const source = privateReaderSessionSource(useQueryClient());
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, () => -1);
  const session = source.read();
  if (session?.state !== 'signed-in' || !session.subject || source.query()?.state.status !== 'success') return null;
  return (
    <TaskPage
      key={JSON.stringify([source.id, revision, getLocale(), expanded, reportId])}
      source={source}
      revision={revision}
      subject={session.subject}
      csrf={session.csrfToken ?? null}
      expanded={expanded}
      {...(reportId ? { reportId } : {})}
    />
  );
}

function TaskPage({
  source,
  revision,
  subject,
  csrf,
  expanded = false,
  reportId,
}: Props & {
  source: ReturnType<typeof privateReaderSessionSource>;
  revision: number;
  subject: string;
  csrf: string | null;
}) {
  const [scope, setScope] = useState<string>();
  const router = useRouter();
  const owner = JSON.stringify([source.id, revision, subject]);
  const [addresses, setAddresses] = useState<(string | undefined)[]>(() => {
    const saved = pages.get(router);
    const { state, href } = router.history.location;
    return expanded && !reportId && saved?.owner === owner && saved.entry === state.__TSR_key && saved.href === href
      ? saved.addresses
      : [undefined];
  });
  const [attempt, setAttempt] = useState(0);
  const [observation, setObservation] = useState<ModerationOverview | null>();
  const cursor = addresses.at(-1);
  const reload = () => {
    setObservation(undefined);
    setAttempt((value) => value + 1);
  };
  useEffect(() => {
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && source.snapshot() === revision;
    void (async () => {
      try {
        const csrfFingerprint = await privateReaderFingerprint(csrf);
        if (!current()) return;
        const page = await loadStaffModeration({
          signal: controller.signal,
          data: {
            expanded,
            ...(cursor ? { cursor } : {}),
            ...(reportId ? { reportId } : {}),
            ...(scope ? { scope } : {}),
          },
        });
        if (!current()) return;
        if (!page || !samePrivateReader({ subject, csrfFingerprint }, page.origin) || page.validUntil <= Date.now()) {
          setObservation(null);
          return;
        }
        setObservation(page);
      } catch {
        if (current()) setObservation(null);
      }
    })();
    return () => controller.abort();
  }, [attempt, csrf, cursor, expanded, reportId, revision, scope, source, subject]);
  const loading = observation === undefined;
  useEffect(() => {
    if (!observation) return;
    const remaining = observation.validUntil - Date.now();
    const checkExpiry = () => {
      if (document.hidden || observation.validUntil > Date.now() || source.snapshot() !== revision) return;
      // A near-expired reply must not turn into a tight retry loop.
      if (remaining < 1000) {
        setObservation(null);
        return;
      }
      setObservation(undefined);
      setAttempt((value) => value + 1);
    };
    const expiry = setTimeout(checkExpiry, Math.max(1, remaining));
    document.addEventListener('visibilitychange', checkExpiry);
    window.addEventListener('pageshow', checkExpiry);
    return () => {
      clearTimeout(expiry);
      document.removeEventListener('visibilitychange', checkExpiry);
      window.removeEventListener('pageshow', checkExpiry);
    };
  }, [observation, revision, source]);
  const tasks = observation?.tasks;
  const queues = observation?.queues;
  const page = useRef<HTMLElement>(null);
  const turnPage = (nextAddresses: typeof addresses) => {
    page.current?.focus();
    setAddresses(nextAddresses);
    reload();
  };
  useLayoutEffect(() => {
    const root = page.current;
    if (!root || loading) return;
    if (document.activeElement === root) {
      root.querySelector<HTMLElement>('li a[href], [role="status"]')?.focus();
      return;
    }
    restoreHistoryReturnFocus(router, 'staff-tasks', root, owner, (key) =>
      Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href]')).find((link) => link.href === key),
    );
  }, [owner, loading, router]);
  const accounts =
    tasks?.entries
      .flatMap(({ triage }) => [triage?.assigneeId, triage?.offeredTo])
      .filter((id): id is string => !!id) ?? [];
  const reports = tasks?.entries.map((entry) => entry.reportId) ?? [];
  return (
    <section
      ref={page}
      tabIndex={-1}
      aria-label={m.staff_triage_mine()}
      className="min-w-0 space-y-4 wrap-anywhere"
      onClickCapture={(event) => {
        const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
        if (!link) return;
        if (source.snapshot() !== revision || !observation || observation.validUntil <= Date.now())
          return event.preventDefault();
        if (!rememberHistoryReturnFocus(router, 'staff-tasks', event, owner, { link, key: link.href })) return;
        const { state, href } = router.history.location;
        if (expanded && cursor && state.__TSR_key)
          pages.set(router, { owner, entry: state.__TSR_key, href, addresses });
        else pages.delete(router);
        const target = link.getAttribute('href');
        if (target && link.hasAttribute('data-staff-task')) {
          event.preventDefault();
          openCaseVisit(router, target, expanded ? m.staff_triage_mine : m.staff_nav_overview, () => source.snapshot() === revision);
        }
      }}
    >
      {queues ? (
        <Metrics
          queues={queues}
          onSelect={(key) => {
            setScope(key);
            reload();
          }}
        />
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {reportId ? (
          <h2 className="font-semibold">{m.moderation_queue_details_report_id()}</h2>
        ) : (
          !expanded && (
            <h2 className="font-semibold">
              <StaffLink className="ui-control inline-flex items-center gap-2 hover:underline" href={tasksHref}>
                {m.staff_triage_mine()} <ArrowRight aria-hidden className="size-4 rtl:rotate-180" />
              </StaffLink>
            </h2>
          )
        )}
        <div className="flex flex-wrap items-center gap-3">
          {reportId && (
            <StaffLink className="text-sm text-primary hover:underline" href={tasksHref}>
              {m.staff_triage_view()}
            </StaffLink>
          )}
          <Button size="sm" variant="ghost" className="ui-control-sm" disabled={loading} onClick={reload}>
            <RefreshCw aria-hidden className="size-4" />
            {m.moderation_queue_refresh()}
          </Button>
        </div>
      </div>
      {loading ? (
        <p role="status" tabIndex={-1} className="text-sm">
          {m.moderation_queue_loading()}
        </p>
      ) : null}
      {!loading && (!tasks || (!expanded && !reportId && !queues)) ? (
        <p role="status" tabIndex={-1} className="text-sm">
          {m.staff_tools_unavailable()}
        </p>
      ) : null}
      {tasks && !tasks.entries.length ? (
        <p role="status" tabIndex={-1} className="text-sm text-muted-foreground">
          {reportId
            ? m.moderation_target_unavailable()
            : tasks.next
              ? m.moderation_workbench_empty_next()
              : m.staff_triage_empty()}
        </p>
      ) : null}
      {tasks?.entries.length ? (
        <ul className="min-w-0 divide-y">
          {tasks.entries.map((entry) => (
            <li className="min-w-0 py-2" key={entry.reportId}>
              <a
                data-staff-task
                className="flex min-h-11 min-w-0 items-center gap-3 hover:bg-accent/60"
                href={localizeHref(taskHref(entry))}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-medium">
                    {submittedReason(entry.reason)} ·{' '}
                    {entry.targetKind === 'account'
                      ? m.catalogue_reports_account_reports()
                      : entry.targetKind === 'manuscript'
                        ? m.catalogue_reports_manuscript_reports()
                        : workbenchTriageTargetKind(entry.targetKind)}
                  </p>
                  {entry.pending ? (
                    <Assignment state={entry.triage} viewer={subject} peers={accounts} summary />
                  ) : (
                    <p>{m.moderation_filter_resolved()}</p>
                  )}
                </div>
                <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
              </a>
              <div className="mt-1 flex min-w-0 flex-wrap items-center justify-between gap-x-2 text-xs text-muted-foreground">
                <ReportTime instant={entry.createdAt} />
                <ResourceIdentifier value={entry.reportId} peers={reports} />
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {expanded && (cursor || tasks?.next) ? (
        <div className="flex flex-wrap gap-2">
          {cursor && (addresses.length !== 2 || addresses[0] !== undefined) && (
            <Button variant="outline" className="ui-control" disabled={loading} onClick={() => turnPage([undefined])}>
              {m.moderation_workbench_first()}
            </Button>
          )}
          {addresses.length > 1 && (
            <Button
              variant="outline"
              className="ui-control"
              disabled={loading}
              onClick={() => turnPage(addresses.slice(0, -1))}
            >
              {m.moderation_workbench_previous()}
            </Button>
          )}
          {tasks?.next && (
            <Button
              variant="outline"
              className="ui-control"
              disabled={loading}
              onClick={() => turnPage([...addresses.slice(-8), tasks.next!])}
            >
              {m.threads_next_page()}
            </Button>
          )}
        </div>
      ) : null}
    </section>
  );
}
