import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { ResourceIdentifier } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { cachedBrowserSession } from '../session/browser-state';
import { footprintTargetHref } from './target-href';
import { importLauncherRun } from './server';
import type { Row } from './launcher-file';
import type { ImportProps } from './launcher-import';
import type { ProgressPickerSubject } from './subject-picker';
import { Pages } from './run-pages';

export type Outcome = Awaited<ReturnType<typeof importLauncherRun>>;
type Props = ImportProps & {
  targetId: string;
  rows: Row[];
  device: ProgressPickerSubject | undefined;
  software: ProgressPickerSubject | undefined;
  outcomes: Map<number, Outcome>;
  report: (line: number, value: Outcome) => void;
  back: () => void;
};

function interval(row: Row) {
  const { startedAt, endedAt } = row.run;
  const start = startedAt.slice(0, 10);
  const end = endedAt.slice(0, 10);
  const clock = (value: string) => value.slice(11, -1).replace(/\.000$/, '');
  return start + ' · ' + clock(startedAt) + ' – ' + (start === end ? '' : end + ' · ') + clock(endedAt) + ' UTC';
}

export function RunSelection({
  viewer,
  csrfToken,
  disabled,
  reload,
  targetId,
  rows,
  device,
  software,
  outcomes,
  report,
  back,
}: Props) {
  const client = useQueryClient();
  const [page, turn] = useState(() => {
    const retry = rows.findIndex((row) => outcomes.get(row.line) === 'retry');
    return Math.max(0, Math.floor(retry / 12));
  });
  const [chosen, choose] = useState<number[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const current = rows.slice(page * 12, page * 12 + 12);
  const selected = current.filter((row) => chosen.includes(row.line));
  const visible = confirm ? selected : current;
  const verified = rows.filter((row) => outcomes.get(row.line) === 'verified').length;
  const changed = rows.some((row) => outcomes.get(row.line) === 'changed');
  const available = current.filter((row) => !outcomes.has(row.line));
  const locked = disabled || busy;
  useEffect(() => () => controller.current?.abort(), []);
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
    setBusy(true);
    let refresh = false;
    try {
      for (const row of batch) {
        const session = cachedBrowserSession(client);
        if (
          request.signal.aborted ||
          session.state !== 'signed-in' ||
          session.subject !== viewer ||
          session.csrfToken !== csrfToken
        )
          break;
        const result = await importLauncherRun({
          data: {
            viewer,
            csrfToken,
            run: row.run,
            ...(software && { softwareId: software.id }),
            ...(device && { deviceId: device.id }),
          },
          signal: request.signal,
        }).catch(() => 'retry' as const);
        if (request.signal.aborted) return;
        report(row.line, result);
        choose((previous) => previous.filter((line) => line !== row.line));
        if (result === 'verified' || result === 'changed') refresh = true;
        else break;
      }
      if (refresh && !request.signal.aborted) {
        try {
          await reload();
          setStale(false);
        } catch {
          setStale(true);
        }
      }
    } finally {
      controller.current = null;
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
    retry: m.footprint_failed_retryable,
    refused: m.footprint_failed,
  };
  return (
    <div ref={panel} tabIndex={-1} className="scroll-mt-24 space-y-3">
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
        <Button variant="link" className="ui-control px-0" type="button" disabled={locked} onClick={back}>
          {m.library_menu_back()}
        </Button>
      </div>
      {(busy || confirm || verified > 0) && (
        <p role="status">
          {busy
            ? m.candidate_loading()
            : confirm
              ? m.footprint_run_confirm({ count: selected.length })
              : m.footprint_run_verified({ count: verified })}
        </p>
      )}
      {stale && <p role="alert">{m.footprint_unavailable()}</p>}
      {(verified > 0 || changed) && !busy && (
        <a
          href={footprintTargetHref(getLocale(), targetId, 'history')}
          className="ui-touch-target inline-flex items-center text-destination hover:underline"
        >
          {m.footprint_timeline()}
        </a>
      )}
      <ul className="divide-y border-y">
        {visible.map((row) => {
          const outcome = outcomes.get(row.line);
          const seconds = row.run.durationSeconds;
          const label = m.footprint_run_line({ line: row.line });
          return (
            <li key={row.line} className="py-2">
              <div className="flex items-center gap-3">
                {!confirm && !outcome && (
                  <Checkbox
                    checked={chosen.includes(row.line)}
                    disabled={locked}
                    aria-label={label + ' · ' + interval(row)}
                    onCheckedChange={(checked) =>
                      choose((old) => (checked ? [...old, row.line] : old.filter((line) => line !== row.line)))
                    }
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-medium tabular-nums">{interval(row)}</p>
                  <div className="flex flex-wrap items-center gap-x-3 text-muted-foreground">
                    <span>{label}</span>
                    <ResourceIdentifier value={row.run.originId} peers={current.map((item) => item.run.originId)} />
                  </div>
                </div>
                <span className="tabular-nums">
                  {m.footprint_duration({
                    hours: String(Math.floor(seconds / 3600)),
                    minutes: String(Math.floor((seconds % 3600) / 60)),
                    seconds: String(seconds % 60),
                  })}
                </span>
              </div>
              {outcome && (
                <p role={outcome === 'verified' ? 'status' : 'alert'} className="flex flex-wrap items-center gap-2">
                  {status[outcome]()}
                  {outcome === 'retry' && (
                    <Button className="ui-control" type="button" disabled={locked} onClick={() => void send([row])}>
                      {m.footprint_retry()}
                    </Button>
                  )}
                </p>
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
                  onClick={() => choose(chosen.length ? [] : available.map((row) => row.line))}
                >
                  {chosen.length ? m.library_selection_clear() : m.footprint_run_page()}
                </Button>
              </>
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
