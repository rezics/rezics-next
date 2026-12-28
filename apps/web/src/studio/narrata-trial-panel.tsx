import { useEffect, useReducer, useRef, useState } from 'react';
import { InvalidStoryBlock, type TrialAddress, type TrialReason, type TrialRoute } from '@rezics/narrata';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { inspectCoverage, followChoice, type Coverage } from './narrata-coverage';
import { CoverageView } from './narrata-coverage-view';
import { coverageCopy } from './narrata-coverage-copy';
import { DraftAudit } from './narrata-audit';
import { AuditView } from './narrata-audit-view';
import { DraftIssue } from './narrata-draft';
import { explainReport, type PlaytestReport } from './narrata-report';
import { ReportPicker, type ReportList } from './narrata-report-picker';
import { ReportView } from './narrata-report-view';
import { reportCopy } from './narrata-report-copy';
import { trialCopy } from './narrata-trial-copy';
import type { TrialCommand, TrialEditor } from './narrata-trial-entry';
import { TrialInspector, type Inspection } from './narrata-trial-inspector';
import {
  chooseTrial,
  recordedRoute,
  rerunTrial,
  resumeTrial,
  rewindTrial,
  startTrial,
  TrialBook,
  type TrialPlay,
} from './narrata-trial-session';
import { focusStoryBlock, sourceMarker, type StoryJump } from './narrata-source-address';
import { TrialSourceView, type TrialOrigin } from './narrata-trial-source';
import { stepTitle, TrialPlayView } from './narrata-trial-view';

export type CapturedRoute = { key: string; route: TrialRoute; title: string };

type PanelProps = TrialEditor & {
  command: TrialCommand;
  available: (state: { paused: boolean; recorded: boolean }) => void;
};

function captured(book: TrialBook, route: TrialRoute): CapturedRoute {
  return {
    route,
    key: JSON.stringify(route),
    title:
      route.steps
        .slice(0, 2)
        .map((step) => stepTitle(book, step))
        .join(' → ') || book.title(route.entry),
  };
}

/** No account or device storage. Closing keeps a draft route only for the lifetime of this editor visit. */
export function TrialPanel({ binding, command, editor, restore, bookHref, opening, available }: PanelProps) {
  const { locale } = binding;
  const copy = trialCopy(locale);
  const [coverage, setCoverage] = useState<Coverage>();
  const [reports, setReports] = useState<ReportList>({ files: [] });
  const reportReturn = useRef<number | undefined>(undefined);
  const [reporting, setReporting] = useState(false);
  const [open, setOpen] = useState(false);
  const [play, setPlay] = useState<TrialPlay>();
  const [pendingAssumptions, setPendingAssumptions] = useState(false);
  const [audit, setAudit] = useState<DraftAudit>();
  const [, progress] = useReducer((n) => n + 1, 0);
  const [inspection, setInspection] = useState<Inspection>();
  const [origin, setOrigin] = useState<TrialOrigin>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ message: string; retry?: () => void }>();
  const [saved, setSaved] = useState<CapturedRoute[]>([]);
  const [entry, setEntry] = useState<string>();
  const paused = useRef<TrialPlay | undefined>(undefined);
  const request = useRef<AbortController | null>(null);
  const focus = useRef<{ marker: string; address: StoryJump } | null>(null);
  const auditReturn = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const issued = useRef<TrialCommand | null>(null);

  function listed(trial: TrialPlay | undefined) {
    return reports.files.length > 1 && trial?.report && reports.files.find((file) => file.data === trial.report);
  }

  function remember(trial: TrialPlay | undefined) {
    if (!trial || trial.simulation || !trial.steps.length || trial.problem) return;
    save(captured(trial.book, recordedRoute(trial)));
  }

  function save(item: CapturedRoute) {
    setSaved((previous) => [item, ...previous.filter(({ key }) => key !== item.key)]);
  }

  function stop() {
    request.current?.abort();
    request.current = null;
    setBusy(false);
  }

  function close() {
    stop();
    if (!inspection && !listed(play)) remember(play);
    setOpen(false);
  }

  function retire() {
    setReports({ files: [] });
    setCoverage(undefined);
    setReporting(false);
    setAudit(undefined);
    setPlay(undefined);
    setInspection(undefined);
    setOrigin(undefined);
    setSaved([]);
    paused.current = undefined;
    available({ paused: false, recorded: false });
  }

  function run(work: (signal: AbortSignal) => Promise<void>) {
    request.current?.abort();
    const control = new AbortController();
    request.current = control;
    setBusy(true);
    setFailure(undefined);
    void work(control.signal)
      .catch((error: unknown) => {
        if (control.signal.aborted) return;
        if (!binding.current() || (error instanceof DraftIssue && error.kind === 'retired')) {
          retire();
          setFailure({ message: m.studio_workspace_ended({}, { locale }) });
        } else if (error instanceof InvalidStoryBlock || (error instanceof DraftIssue && error.kind === 'invalid'))
          setFailure({ message: copy.invalid });
        else if (error instanceof DraftIssue && error.kind === 'missing') setFailure({ message: copy.missing });
        else setFailure({ message: m.studio_workspace_unavailable({}, { locale }), retry: () => run(work) });
      })
      .finally(() => {
        if (request.current !== control) return;
        request.current = null;
        setBusy(false);
      });
  }

  function show(next: TrialPlay) {
    setCoverage(undefined);
    setReporting(false);
    setOrigin(undefined);
    setInspection(undefined);
    setPendingAssumptions(false);
    setPlay(next);
    if (!next.simulation && !listed(next)) paused.current = next;
  }

  async function fresh(signal: AbortSignal) {
    const book = new TrialBook(binding);
    await book.verify(book.local.occurrenceId, signal);
    return book;
  }

  function replay(route: TrialRoute, report?: PlaytestReport) {
    run(async (signal) => {
      const next = await rerunTrial(await fresh(signal), route, signal);
      show(report ? await explainReport(next, report, signal) : next);
    });
  }

  function explore(book: TrialBook, first: string) {
    run(async (signal) => {
      const result = await inspectCoverage(book, first, listed(play) ? play : paused.current, saved, signal);
      signal.throwIfAborted();
      setCoverage(result);
    });
  }

  function inspect() {
    run(async (signal) => {
      const book = await fresh(signal);
      const frame = await book.frame(book.local.occurrenceId, signal);
      const first = entry ?? opening ?? (await book.opening(signal));
      if (!book.directory.size) await book.next(signal);
      if (!book.directory.has(first)) await book.verify(first, signal);
      setAudit(undefined);
      setInspection({ book, frame, first });
    });
  }

  function launch(next: TrialCommand) {
    setCoverage(undefined);
    auditReturn.current = null;
    setOpen(true);
    setReporting(false);
    setFailure(undefined);
    setAudit(undefined);
    setOrigin(undefined);
    setInspection(undefined);
    setPlay(undefined);
    if (next.kind === 'report') {
      if (reports.files.length < 2) {
        setReports({ files: [] });
        setReporting(true);
        return;
      }
      run(async (signal) => {
        await fresh(signal);
        signal.throwIfAborted();
        setReporting(true);
      });
      return;
    }
    if (next.kind === 'audit') {
      let scan: DraftAudit | undefined;
      run(async (signal) => {
        if (!scan) {
          const book = await fresh(signal);
          const first = entry ?? opening ?? (await book.opening(signal));
          if (!book.directory.size && book.more) await book.next(signal);
          if (!book.directory.has(first)) await book.verify(first, signal);
          scan = new DraftAudit(book, first);
          setAudit(scan);
        }
        await scan.advance(signal, progress);
      });
      return;
    }
    if (next.kind === 'inspect') return inspect();
    if (next.kind === 'replay') {
      const prior = paused.current;
      if (
        prior?.report &&
        (prior.problem || !prior.steps.length || saved[0]?.key === JSON.stringify(prior.report.route))
      )
        return replay(prior.report.route, prior.report);
      if (saved[0]) return replay(saved[0].route);
    }
    run(async (signal) => {
      const prior = paused.current;
      if (next.kind === 'resume' && prior) {
        show(await resumeTrial(prior, signal));
        return;
      }
      const book = await fresh(signal);
      if (next.kind === 'simulate') show(await startTrial(book, book.local.occurrenceId, signal, next.markerId));
      else show(await startTrial(book, entry ?? opening ?? (await book.opening(signal)), signal));
    });
  }

  function jump(
    book: TrialBook,
    address: TrialAddress & { reason?: TrialReason; failedRule?: number },
    route?: TrialRoute,
  ) {
    run(async (signal) => {
      const frame = await book.readDocument(address.occurrenceId, signal);
      const { reason, failedRule } = address;
      const target: StoryJump = {
        ...address,
        ...(address.ruleGroup && { field: 'rules' as const }),
        ...(reason === 'missing' || reason === 'changed_outcome' ? { field: 'destination' as const } : {}),
        ...(reason === 'disabled' || reason === 'hidden'
          ? {
              field: 'rules' as const,
              ruleGroup: reason === 'disabled' ? ('enabledIf' as const) : ('visibleIf' as const),
              ...(failedRule !== undefined && { ruleRow: failedRule }),
            }
          : {}),
      };
      if (address.occurrenceId === binding.local.occurrenceId && editor.current) {
        const marker = sourceMarker(binding.local.body, address);
        if (marker && editor.current.querySelector('[data-block-id="' + CSS.escape(marker) + '"]')) {
          if (route) save(captured(book, route));
          focus.current = { marker, address: target };
          close();
          return;
        }
      }
      setOrigin({ book, frame, address: target });
    });
  }

  useEffect(() => {
    if (issued.current === command) return;
    issued.current = command;
    launch(command);
  }, [command]);
  useEffect(
    () => () => {
      request.current?.abort();
      issued.current = null;
    },
    [],
  );
  useEffect(() => {
    available({
      paused: !!paused.current,
      recorded:
        !!saved.length || !!(paused.current?.report && (paused.current.problem || !paused.current.steps.length)),
    });
  }, [available, play, saved]);
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      // Editing an assumption retires an interrupted operation without taking focus from the input.
      if (play?.simulation && !failure && panel.current?.querySelector('form:focus-within')) return;
      if (reporting && !play && reportReturn.current !== undefined) {
        const row = panel.current?.querySelector<HTMLButtonElement>('[data-report="' + reportReturn.current + '"]');
        reportReturn.current = undefined;
        if (row && !row.disabled) {
          row.focus({ preventScroll: true });
          row.closest('li')?.scrollIntoView({ block: 'center' });
          return;
        }
      }
      const target = auditReturn.current;
      if (audit && !origin && !play && !failure && target?.isConnected) {
        auditReturn.current = null;
        target.focus({ preventScroll: true });
        target.closest('li')?.scrollIntoView({ block: 'center' });
        return;
      }
      panel.current?.focus({ preventScroll: true });
      panel.current?.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [play, open, origin, inspection, audit, failure, reporting, coverage]);
  const active = origin ?? inspection ?? play ?? audit;
  const book = active?.book;
  useEffect(() => {
    if (!open) return;
    const check = () => {
      if (!binding.current()) {
        stop();
        retire();
        setOpen(false);
      } else if (!request.current && !failure && reporting && !play && reports.files.length > 1) {
        run(async (signal) => {
          await fresh(signal);
        });
      } else if (active && !request.current && !failure)
        run(async (signal) => {
          const { book } = active;
          const frame = 'frame' in active ? active.frame : undefined;
          await book.verify(book.local.occurrenceId, signal);
          if (frame && frame.row.occurrenceId !== book.local.occurrenceId)
            await book.verify(frame.row.occurrenceId, signal);
        });
    };
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
  }, [open, active, binding, failure, reporting, play, reports]);

  const selectedReport = listed(play);
  const activeRoute = play && saved.length ? JSON.stringify(recordedRoute(play)) : undefined;
  const description = book?.overlay ? copy[book.overlay] + ' · ' + book.local.title : copy.session;
  const changed =
    play &&
    (play.book.binding.local.body !== binding.local.body ||
      play.book.binding.outline.revision !== binding.outline.revision);
  return (
    <ResponsiveDialog
      open={open}
      title={
        coverage
          ? coverageCopy(locale).title
          : reporting
            ? play
              ? reportCopy(locale).save
              : copy.report
            : origin
              ? copy.source
              : inspection
                ? copy.inspect
                : audit && !play
                  ? copy.audit
                  : play?.simulation
                    ? copy.simulation
                    : copy.trial
      }
      description={description}
      className="sm:max-w-4xl"
      closeLabel={copy.editor}
      onOpenChange={(value) => {
        if (!value) close();
      }}
      finalFocus={() => false}
      onOpenChangeComplete={(value) => {
        if (value || !binding.current()) return;
        const target = focus.current;
        focus.current = null;
        if (target?.address.variantId && changed) return restore();
        if (target && editor.current && focusStoryBlock(editor.current, target.marker, target.address)) return;
        restore();
      }}
    >
      <div ref={panel} tabIndex={-1} data-private-writing className="grid min-w-0 scroll-mt-28 gap-3 py-1 outline-none">
        {failure && !(play?.simulation && changed) && (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
            {failure.message}
            {failure.retry && (
              <Button variant="outline" type="button" className="ui-control" onClick={failure.retry}>
                {m.studio_workspace_retry({}, { locale })}
              </Button>
            )}
          </div>
        )}
        {busy && (
          <p role="status" className="text-sm text-muted-foreground">
            {m.studio_draft_point_loading({}, { locale })}
          </p>
        )}
        {busy && (inspection || audit || reporting || play) && (
          <Button type="button" className="ui-control w-fit" variant="outline" onClick={stop}>
            {m.action_cancel({}, { locale })}
          </Button>
        )}
        <fieldset disabled={busy} className="grid min-w-0 gap-3">
          {origin && <TrialSourceView origin={origin} bookHref={bookHref} back={() => setOrigin(undefined)} />}
          {reporting && !play && (
            <ReportPicker
              binding={binding}
              list={reports}
              update={(list) => {
                setFailure(undefined);
                setReports(list);
              }}
              run={run}
              fresh={fresh}
              replay={(report) => replay(report.route, report)}
              close={close}
            />
          )}
          {reporting && play && (
            <ReportView
              binding={binding}
              play={play}
              run={run}
              edited={() => setFailure(undefined)}
              back={() => {
                setFailure(undefined);
                setReporting(false);
              }}
            />
          )}
          {coverage && (
            <CoverageView
              coverage={coverage}
              back={() => {
                setCoverage(undefined);
                setFailure(undefined);
              }}
              follow={(item) =>
                run(async (signal) => {
                  const prior = listed(play) ? play : paused.current;
                  const next = await followChoice(coverage, item, prior, signal);
                  signal.throwIfAborted();
                  remember(prior);
                  show(next);
                })
              }
            />
          )}
          <div hidden={!!origin || reporting || !!coverage} className="min-w-0">
            {audit && (
              <div hidden={!!play}>
                <AuditView
                  audit={audit}
                  busy={busy || !!failure}
                  advance={(all) => run((signal) => audit.advance(signal, progress, all))}
                  jump={(from, address, route) => {
                    auditReturn.current = from;
                    jump(audit.book, address, route);
                  }}
                  replay={(from, route) => {
                    auditReturn.current = from;
                    replay(route);
                  }}
                  inspect={inspect}
                />
              </div>
            )}
            {selectedReport && !inspection && (
              <Button
                type="button"
                variant="outline"
                className="ui-control mb-3"
                onClick={() => {
                  reportReturn.current = selectedReport.id;
                  setFailure(undefined);
                  setPlay(undefined);
                  setReporting(true);
                }}
              >
                {reportCopy(locale).back}
              </Button>
            )}
            {audit && play && (
              <Button
                type="button"
                className="ui-control mb-3"
                variant="outline"
                onClick={() => {
                  remember(play);
                  setPlay(undefined);
                }}
              >
                {m.atlas_reader_back({}, { locale })} · {copy.audit}
              </Button>
            )}
            {inspection ? (
              <TrialInspector
                inspection={inspection}
                explore={() => explore(inspection.book, inspection.first)}
                audit={() => launch({ kind: 'audit' })}
                saved={saved}
                run={run}
                jump={(address) => jump(inspection.book, address)}
                replay={replay}
                forget={(key) => setSaved(saved.filter((item) => item.key !== key))}
                setEntry={(first) => {
                  setEntry(first);
                  setInspection({ ...inspection, first });
                }}
                start={() => run(async (signal) => show(await startTrial(inspection.book, inspection.first, signal)))}
                resume={paused.current ? () => launch({ kind: 'resume' }) : undefined}
              />
            ) : (
              play && (
                <TrialPlayView
                  play={play}
                  busy={busy}
                  changed={!!changed}
                  pendingAssumptions={pendingAssumptions}
                  editAssumptions={() => {
                    setPendingAssumptions(true);
                    setFailure(undefined);
                  }}
                  recorded={saved.some(({ key }) => key === activeRoute)}
                  choose={(ids) => run(async (signal) => show(await chooseTrial(play, ids, signal)))}
                  reset={(values) =>
                    run(async (signal) => {
                      const point = play.visits[0]!.position.point;
                      const chapter = play.frame.chapter;
                      const marker = String(chapter.blocks[chapter.offsets[point]!]!.attrs!.id);
                      show(await startTrial(play.book, play.book.local.occurrenceId, signal, marker, values));
                    })
                  }
                  jump={(address) => jump(play.book, address)}
                  rewind={(step) =>
                    run(async (signal) => {
                      const next = await rewindTrial(play, step, signal);
                      remember(play);
                      show(next);
                    })
                  }
                  restoreOriginal={() => {
                    const original = play.branch?.original;
                    if (!original) return;
                    run(async (signal) => {
                      const next = await resumeTrial(original, signal);
                      remember(play);
                      show(next);
                    });
                  }}
                  record={() => remember(play)}
                  explore={() => explore(play.book, play.visits[0]!.position.occurrenceId)}
                  report={() => setReporting(true)}
                  replay={() => replay(recordedRoute(play), play.report)}
                  inspect={() => {
                    remember(play);
                    inspect();
                  }}
                />
              )
            )}
          </div>
        </fieldset>
      </div>
    </ResponsiveDialog>
  );
}
