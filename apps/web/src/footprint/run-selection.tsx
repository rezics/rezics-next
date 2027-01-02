import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { ResourceIdentifier } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import { RunComparison, interval, duration } from './run-comparison';
import { RunTimeline, sameReader } from './run-timeline';
import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { runDifferences } from './run-differences';
import { importLauncherRun, readFootprintRecord } from './server';
import type { Row } from './launcher-file';
import type { ImportProps } from './launcher-import';
import type { ProgressPickerSubject } from './subject-picker';
import { Pages } from './run-pages';

export type Outcome = Awaited<ReturnType<typeof importLauncherRun>>;
export type RunCommand = Pick<ImportProps, 'viewer' | 'csrfToken'> & {
  run: Row['run'];
  deviceId?: string;
  softwareId?: string;
};
type Props = ImportProps & {
  title: string;
  targetId: string;
  requests: RefObject<Map<number, RunCommand>>;
  busy: boolean;
  setBusy: (value: boolean) => void;
  chosen: number[];
  choose: (update: (old: number[]) => number[]) => void;
  rows: Row[];
  device: ProgressPickerSubject | undefined;
  software: ProgressPickerSubject | undefined;
  outcomes: Map<number, Outcome>;
  report: (batch: [number, Outcome][]) => void;
  back: () => void;
};

export function RunSelection({
  viewer,
  csrfToken,
  disabled,
  reload,
  title,
  targetId,
  requests,
  busy,
  setBusy,
  chosen,
  choose,
  rows,
  device,
  software,
  outcomes,
  report,
  back,
}: Props) {
  const client = useQueryClient();
  const [page, turn] = useState(() => {
    const first = rows.findIndex((row) => chosen.includes(row.line));
    if (first >= 0) return Math.floor(first / 12);
    const retry = rows.findIndex((row) => outcomes.get(row.line)?.state === 'retry');
    return Math.max(0, Math.floor(retry / 12));
  });
  const [confirm, setConfirm] = useState<boolean | 'title'>(false);
  const pause = useRef<AbortController | null>(null);
  const bulk = confirm === 'title';
  const unsubmitted = useMemo(() => rows.filter((row) => !outcomes.has(row.line)), [rows, outcomes]);
  const scope = useMemo(() => {
    if (!bulk || !unsubmitted.length) return;
    let { startedAt, endedAt } = unsubmitted[0]!.run;
    let seconds = 0;
    for (const { run } of unsubmitted) {
      if (run.startedAt < startedAt) startedAt = run.startedAt;
      if (run.endedAt > endedAt) endedAt = run.endedAt;
      seconds += run.durationSeconds;
    }
    return { range: interval({ startedAt, endedAt }), duration: duration(seconds) };
  }, [bulk, unsubmitted]);
  const controller = useRef<AbortController | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const current = rows.slice(page * 12, page * 12 + 12);
  const selected = bulk ? unsubmitted : current.filter((row) => chosen.includes(row.line));
  const visible = bulk ? [] : confirm ? selected : current;
  const verified = rows.filter((row) => outcomes.get(row.line)?.state === 'verified').length;
  const available = current.filter((row) => !outcomes.has(row.line));
  const locked = disabled || busy;
  useLayoutEffect(
    () => () => {
      pause.current?.abort();
      controller.current?.abort();
    },
    [],
  );
  function focus() {
    requestAnimationFrame(() => {
      panel.current?.focus({ preventScroll: true });
      panel.current?.scrollIntoView({ block: 'start' });
    });
  }
  async function send(batch: Row[]) {
    if (locked || controller.current) return;
    const request = new AbortController();
    controller.current = request;
    const continuation = new AbortController();
    pause.current = continuation;
    setBusy(true);
    let refresh = false;
    let replies: [number, Outcome][] = [];
    function publish() {
      if (!replies.length) return;
      report(replies);
      replies = [];
    }
    try {
      for (const row of batch) {
        if (row !== batch[0]) {
          try {
            await nextVisibleRead(continuation.signal);
          } catch {
            break;
          }
        }
        if (continuation.signal.aborted || request.signal.aborted || !sameReader(client, { viewer, csrfToken })) break;
        const data = requests.current.get(row.line) ?? {
          viewer,
          csrfToken,
          run: row.run,
          ...(software && { softwareId: software.id }),
          ...(device && { deviceId: device.id }),
        };
        requests.current.set(row.line, data);
        const previous = outcomes.get(row.line);
        let result: Outcome;
        if (previous?.state === 'retry' && previous.id) {
          // A receipt already exists. Only the private record check failed.
          const id = previous.id;
          const current = await readFootprintRecord({
            data: { viewer, id },
            headers: { 'X-CSRF-Token': csrfToken },
            signal: request.signal,
          }).catch(() => null);
          if (!current || (current.kind === 'ready' && current.record.id !== id)) result = previous;
          else if (current.kind === 'missing') result = { state: 'missing', id };
          else result = { state: runDifferences(data, current.record).length ? 'changed' : 'verified', id };
        } else {
          result = await importLauncherRun({ data, signal: request.signal }).catch(() => ({ state: 'retry' }) as const);
        }
        if (request.signal.aborted || !sameReader(client, data)) return;
        if (result.state !== 'retry') requests.current.delete(row.line);
        replies.push([row.line, result]);
        if (!bulk || replies.length >= 12) publish();
        if (!bulk) choose((previous) => previous.filter((line) => line !== row.line));
        if (bulk && result.state !== 'verified') {
          turn(Math.floor(rows.indexOf(row) / 12));
          refresh = true;
          break;
        }
        if (result.state === 'verified' || result.state === 'changed' || result.state === 'missing') refresh = true;
        else break;
      }
      if (!request.signal.aborted && sameReader(client, { viewer, csrfToken })) {
        publish();
        if (refresh) await reload();
      }
    } finally {
      controller.current = null;
      pause.current = null;
      if (!request.signal.aborted) {
        setBusy(false);
        setConfirm(false);
        focus();
      }
    }
  }
  const status = {
    verified: m.footprint_run_match,
    changed: m.footprint_run_changed,
    missing: m.footprint_run_missing,
    retry: m.footprint_failed_retryable,
    refused: m.footprint_failed,
  };
  return (
    <div ref={panel} tabIndex={-1} className="scroll-mt-24 space-y-3 outline-offset-4">
      <div className="flex flex-wrap items-center gap-x-4">
        <ResourceIdentifier value={targetId} label={m.footprint_target()} />
        {software && (
          <span>
            {m.footprint_software()} · {software.title}
          </span>
        )}
        {device && (
          <span>
            {m.footprint_device()} · {device.title}
          </span>
        )}
        <span>{m.footprint_run_count({ count: rows.length })}</span>
        <RunTimeline
          rows={rows}
          viewer={viewer}
          csrfToken={csrfToken}
          targetId={targetId}
          title={title}
          disabled={locked}
        />
        <Button variant="link" className="ui-control px-0" type="button" disabled={locked} onClick={back}>
          {m.library_menu_back()}
        </Button>
      </div>
      {bulk && scope && (
        <div className="space-y-1">
          <p className="font-medium">{m.footprint_volume_scope()}</p>
          <p className="flex flex-wrap gap-x-3 tabular-nums">
            <span className="text-muted-foreground">{scope.range}</span>
            <strong className="whitespace-nowrap">{scope.duration}</strong>
          </p>
          {busy && (
            <Button
              type="button"
              className="ui-control"
              variant="outline"
              onClick={() => {
                pause.current?.abort();
              }}
            >
              {m.footprint_volume_pause()}
            </Button>
          )}
        </div>
      )}
      {(busy || confirm || verified > 0) && (
        <p role="status">
          {busy
            ? bulk
              ? m.footprint_run_verified({ count: verified })
              : m.candidate_loading()
            : confirm
              ? m.footprint_run_confirm({ count: selected.length })
              : m.footprint_run_verified({ count: verified })}
        </p>
      )}
      <ul className="divide-y border-y empty:hidden">
        {visible.map((row) => {
          const outcome = outcomes.get(row.line);
          const receipt = outcome && 'id' in outcome ? outcome.id : undefined;
          const label = m.footprint_run_line({ line: row.line });
          return (
            <li key={row.line} className="py-2">
              <div className="flex items-center gap-3">
                {!confirm && !outcome && (
                  <Checkbox
                    checked={chosen.includes(row.line)}
                    disabled={locked}
                    aria-label={label + ' · ' + interval(row.run)}
                    onCheckedChange={(checked) =>
                      choose((old) => (checked ? [...old, row.line] : old.filter((line) => line !== row.line)))
                    }
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-medium tabular-nums">{interval(row.run)}</p>
                  <div className="flex flex-wrap items-center gap-x-3 text-muted-foreground">
                    <span>{label}</span>
                    <ResourceIdentifier value={row.run.originId} peers={current.map((item) => item.run.originId)} />
                  </div>
                </div>
                <span className="tabular-nums">{duration(row.run.durationSeconds)}</span>
              </div>
              {outcome && (
                <div className="flex flex-wrap items-center gap-2">
                  <span role={outcome.state === 'verified' ? 'status' : 'alert'}>
                    {receipt && outcome.state === 'retry' ? m.footprint_run_check_pending() : status[outcome.state]()}
                  </span>
                  {receipt && outcome.state !== 'retry' && (
                    <RunComparison
                      id={receipt}
                      row={row}
                      title={title}
                      device={device}
                      software={software}
                      viewer={viewer}
                      csrfToken={csrfToken}
                      disabled={locked}
                    />
                  )}
                  {outcome.state === 'retry' && (
                    <Button className="ui-control" type="button" disabled={locked} onClick={() => void send([row])}>
                      {receipt ? m.footprint_record_retry() : m.footprint_retry()}
                    </Button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        {confirm ? (
          <>
            <Button
              type="button"
              className="ui-control"
              disabled={locked || !selected.length}
              onClick={() => void send(selected)}
            >
              {m.footprint_run_save({ count: selected.length })}
            </Button>
            <Button
              variant="outline"
              type="button"
              className="ui-control"
              disabled={locked}
              onClick={() => {
                setConfirm(false);
                focus();
              }}
            >
              {m.footprint_cancel()}
            </Button>
          </>
        ) : (
          <>
            {available.length > 0 && (
              <>
                <Button
                  className="ui-control"
                  type="button"
                  disabled={locked || !chosen.length}
                  onClick={() => {
                    setConfirm(true);
                    focus();
                  }}
                >
                  {m.library_selection_review()} · {chosen.length}
                </Button>
                <Button
                  className="ui-control"
                  variant="outline"
                  type="button"
                  disabled={locked}
                  onClick={() => choose(() => (chosen.length ? [] : available.map((row) => row.line)))}
                >
                  {chosen.length ? m.library_selection_clear() : m.footprint_run_page()}
                </Button>
              </>
            )}
            {rows.length > 12 && !chosen.length && unsubmitted.length > 0 && (
              <Button
                type="button"
                className="ui-control h-auto whitespace-normal"
                variant="outline"
                disabled={locked || rows.some((row) => outcomes.get(row.line)?.state === 'retry')}
                onClick={() => {
                  setConfirm('title');
                  focus();
                }}
              >
                {m.footprint_volume_review()} · {unsubmitted.length}
              </Button>
            )}
            <Pages
              page={page}
              total={Math.ceil(rows.length / 12)}
              disabled={locked || !!chosen.length}
              change={(value) => {
                turn(value);
                focus();
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}
