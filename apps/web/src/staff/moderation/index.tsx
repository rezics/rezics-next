import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ArrowRight, ArrowUpRight, ChevronRight, RefreshCw } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { privateReaderSessionSource } from '../../moderation/private-reader-lifetime';
import { privateReaderFingerprint, samePrivateReader } from '../../moderation/private-reader-origin';
import { Assignment } from '../../moderation/triage-panel';
import type { ModerationTasksPage } from '../../moderation/triage-model';
import { workbenchCaseHref, workbenchQueueHref, workbenchSearch } from '../../moderation/workbench-queue/scope';
import { workbenchTriageTargetKind } from '../../moderation/workbench-triage/labels';
import { StaffLink } from '../navigation';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ReportTime, submittedReason } from '../../report/submission';
import { loadStaffModeration, type ModerationOverview } from './read';

type Props = { expanded?: boolean; reportId?: string | undefined };
type Task = ModerationTasksPage['entries'][number];
const tasksHref = '/platform/staff?view=tasks';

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
  const [addresses, setAddresses] = useState<(string | undefined)[]>([undefined]);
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
  return (
    <section
      aria-label={m.staff_triage_mine()}
      className="min-w-0 space-y-4 wrap-anywhere"
      onClickCapture={(event) => {
        if (
          (event.target as Element).closest('a') &&
          (source.snapshot() !== revision || !observation || observation.validUntil <= Date.now())
        )
          event.preventDefault();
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
        <p role="status" className="text-sm">
          {m.moderation_queue_loading()}
        </p>
      ) : null}
      {!loading && (!tasks || (!expanded && !reportId && !queues)) ? (
        <p role="status" className="text-sm">
          {m.staff_tools_unavailable()}
        </p>
      ) : null}
      {tasks && !tasks.entries.length ? (
        <p role="status" className="text-sm text-muted-foreground">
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
            <li key={entry.reportId}>
              <StaffLink className="group flex min-w-0 items-center gap-3 py-3" href={taskHref(entry)}>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-medium group-hover:underline">
                    {submittedReason(entry.reason)} ·{' '}
                    {entry.targetKind === 'account'
                      ? m.catalogue_reports_account_reports()
                      : entry.targetKind === 'manuscript'
                        ? m.catalogue_reports_manuscript_reports()
                        : workbenchTriageTargetKind(entry.targetKind)}
                  </p>
                  {entry.pending ? (
                    <Assignment state={entry.triage} viewer={subject} />
                  ) : (
                    <p>{m.moderation_filter_resolved()}</p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    <ReportTime instant={entry.createdAt} /> · {entry.reportId}
                  </p>
                </div>
                <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
              </StaffLink>
            </li>
          ))}
        </ul>
      ) : null}
      {expanded && (cursor || tasks?.next) ? (
        <div className="flex flex-wrap gap-2">
          {cursor && (
            <Button
              variant="outline"
              className="ui-control"
              onClick={() => {
                setAddresses([undefined]);
                reload();
              }}
            >
              {m.moderation_workbench_first()}
            </Button>
          )}
          {addresses.length > 1 && (
            <Button
              variant="outline"
              className="ui-control"
              onClick={() => {
                setAddresses(addresses.slice(0, -1));
                reload();
              }}
            >
              {m.moderation_workbench_previous()}
            </Button>
          )}
          {tasks?.next && (
            <Button
              variant="outline"
              className="ui-control"
              onClick={() => {
                setAddresses([...addresses.slice(-8), tasks.next!]);
                reload();
              }}
            >
              {m.threads_next_page()}
            </Button>
          )}
        </div>
      ) : null}
    </section>
  );
}
