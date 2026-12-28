import { useLayoutEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { ResourceIdentifier } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import { roleLabel } from './filters';
import type { Row, Run } from './launcher-file';
import type { ImportProps } from './launcher-import';
import { subjectRoles } from './model';
import { runDifferences, type OnlineEntry } from './run-differences';
import { sameReader } from './run-timeline';
import { readLauncherRecord } from './server';
import type { ProgressPickerSubject } from './subject-picker';

type Props = Pick<ImportProps, 'viewer' | 'csrfToken' | 'disabled'> & {
  id: string;
  title: string;
  row: Row;
  device: ProgressPickerSubject | undefined;
  software: ProgressPickerSubject | undefined;
  uncertain: boolean;
};
type Reading = Awaited<ReturnType<typeof readLauncherRecord>>;

export function interval({ startedAt, endedAt }: Pick<Run, 'startedAt' | 'endedAt'>) {
  const start = startedAt.slice(0, 10);
  const end = endedAt.slice(0, 10);
  const clock = (value: string) => value.slice(11, -1).replace(/\.000$/, '');
  return start + ' · ' + clock(startedAt) + ' – ' + (start === end ? '' : end + ' · ') + clock(endedAt) + ' UTC';
}

export function duration(seconds: number | undefined) {
  return seconds === undefined
    ? m.footprint_unknown_duration()
    : m.footprint_duration({
        hours: String(Math.floor(seconds / 3600)),
        minutes: String(Math.floor((seconds % 3600) / 60)),
        seconds: String(seconds % 60),
      });
}

function Facts({
  label,
  id,
  entry,
  titles,
  peers,
}: {
  label: string;
  id: string;
  entry: Pick<
    OnlineEntry,
    | 'targetId'
    | 'deviceId'
    | 'softwareId'
    | 'platformId'
    | 'progressSessionId'
    | 'startedAt'
    | 'endedAt'
    | 'day'
    | 'durationSeconds'
    | 'measurement'
  >;
  titles: Record<string, string>;
  peers: string[];
}) {
  const { targetId, startedAt, endedAt } = entry;
  return (
    <section className="space-y-1">
      <h3 className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
        {label}
        <ResourceIdentifier value={id} label={label} />
      </h3>
      <div className="flex flex-wrap items-center gap-x-3">
        <strong>{(targetId && titles[targetId]) || m.footprint_unknown_subject()}</strong>
        {targetId && <ResourceIdentifier value={targetId} peers={peers} label={m.footprint_target()} />}
      </div>
      <p className="tabular-nums">
        {startedAt && endedAt ? interval({ startedAt, endedAt }) : (entry.day ?? m.footprint_undated())}
      </p>
      <p className="tabular-nums">
        {duration(entry.durationSeconds)} ·{' '}
        {entry.measurement === 'process_elapsed' ? m.footprint_process() : m.footprint_reported()}
      </p>
      {subjectRoles.slice(1).map((role) => {
        const value = entry[role];
        return (
          value && (
            <p key={role} className="flex flex-wrap items-center gap-x-2">
              {roleLabel(role)} · {titles[value] || m.footprint_unknown_subject()}
              <ResourceIdentifier value={value} peers={peers} label={roleLabel(role)} />
            </p>
          )
        );
      })}
      {entry.progressSessionId && (
        <p>
          {m.library_rule_session()} · <ResourceIdentifier value={entry.progressSessionId} />
        </p>
      )}
    </section>
  );
}

function Comparison({
  reading,
  row,
  title,
  device,
  software,
  id,
  uncertain,
}: Props & { reading: Reading | undefined }) {
  const { run } = row;
  const original = { run, deviceId: device?.id, softwareId: software?.id };
  const titles: Record<string, string> = { [run.targetId]: title };
  if (device) titles[device.id] = device.title;
  if (software) titles[software.id] = software.title;
  const online = reading?.kind === 'ready' ? reading : undefined;
  const peers = [
    ...new Set([
      ...Object.keys(titles),
      ...subjectRoles.flatMap((role) => (online?.record[role] ? [online.record[role]] : [])),
    ]),
  ];
  const changes =
    online &&
    runDifferences(original, online.record).map((field) => {
      switch (field) {
        case 'interval':
          return m.footprint_interval();
        case 'duration':
          return m.footprint_run_duration();
        case 'measurement':
          return m.footprint_time_type();
        case 'progress':
          return m.library_rule_session();
        default:
          return roleLabel(field);
      }
    });
  return (
    <div className="min-w-0 space-y-4 text-sm wrap-anywhere">
      <p role="status" className="font-medium">
        {reading === undefined
          ? m.candidate_loading()
          : !reading
            ? m.footprint_run_unavailable()
            : reading.kind === 'missing'
              ? m.footprint_run_missing()
              : changes?.length
                ? m.footprint_run_differences({ fields: changes.join(' · ') })
                : m.footprint_run_same()}
      </p>
      <Facts
        label={m.footprint_run_original()}
        id={run.originId}
        titles={titles}
        peers={peers}
        entry={{
          ...run,
          measurement: 'process_elapsed',
          ...(device && { deviceId: device.id }),
          ...(software && { softwareId: software.id }),
        }}
      />
      <div className="border-t pt-3">
        {online ? (
          <Facts label={m.footprint_run_online()} id={id} entry={online.record} titles={online.titles} peers={peers} />
        ) : (
          <p className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
            {m.footprint_run_online()}
            <ResourceIdentifier value={id} label={m.footprint_run_online()} />
          </p>
        )}
      </div>
      {uncertain && <p className="text-muted-foreground">{m.footprint_run_unconfirmed()}</p>}
    </div>
  );
}

export function RunComparison(props: Props) {
  const { viewer, csrfToken, id, disabled, row } = props;
  const client = useQueryClient();
  const trigger = useRef<HTMLButtonElement>(null);
  const request = useRef<AbortController | null>(null);
  const [open, show] = useState(false);
  const [reading, set] = useState<Reading>();
  useLayoutEffect(() => () => request.current?.abort(), [id, viewer, csrfToken]);
  async function inspect() {
    if (disabled || request.current || !sameReader(client, props)) return;
    const next = new AbortController();
    request.current = next;
    set(undefined);
    show(true);
    const result = await readLauncherRecord({
      data: { viewer, id },
      headers: { 'X-CSRF-Token': csrfToken },
      signal: next.signal,
    }).catch(() => null);
    if (next.signal.aborted || !sameReader(client, props)) return;
    set(result?.kind === 'ready' && result.record.id !== id ? null : result);
  }
  function close() {
    request.current?.abort();
    request.current = null;
    show(false);
    set(undefined);
  }
  const label = m.footprint_run_compare() + ' · ' + m.footprint_run_line({ line: row.line });
  return (
    <>
      <Button
        ref={trigger}
        variant="outline"
        type="button"
        className="ui-control"
        aria-haspopup="dialog"
        disabled={disabled}
        aria-label={label}
        onClick={() => void inspect()}
      >
        {m.footprint_run_compare()}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={(value) => {
          if (!value) close();
        }}
        title={label}
        description={m.footprint_run_readonly()}
        closeLabel={m.library_destination_close()}
        finalFocus={() => trigger.current ?? false}
      >
        {open && <Comparison {...props} reading={reading} />}
      </ResponsiveDialog>
    </>
  );
}
