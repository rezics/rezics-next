import { useEffect, useRef, useState } from 'react';
import { InvalidStoryBlock, type TrialAddress, type TrialReason, type TrialRoute } from '@rezics/narrata';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { DraftIssue } from './narrata-draft';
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

function captured(play: TrialPlay): CapturedRoute {
  const route = recordedRoute(play);
  return {
    route,
    key: JSON.stringify(route),
    title: play.steps
      .slice(0, 2)
      .map((step) => stepTitle(play.book, step))
      .join(' → '),
  };
}

/** No account or device storage. Closing keeps a draft route only for the lifetime of this editor visit. */
export function TrialPanel({ binding, command, editor, restore, bookHref, opening, available }: PanelProps) {
  const { locale } = binding;
  const copy = trialCopy(locale);
  const [open, setOpen] = useState(false);
  const [play, setPlay] = useState<TrialPlay>();
  const [inspection, setInspection] = useState<Inspection>();
  const [origin, setOrigin] = useState<TrialOrigin>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ message: string; retry?: () => void }>();
  const [saved, setSaved] = useState<CapturedRoute[]>([]);
  const [entry, setEntry] = useState<string>();
  const paused = useRef<TrialPlay | undefined>(undefined);
  const request = useRef<AbortController | null>(null);
  const focus = useRef<{ marker: string; address: StoryJump } | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const issued = useRef<TrialCommand | null>(null);

  function remember(trial: TrialPlay | undefined) {
    if (!trial || trial.simulation || !trial.steps.length || trial.problem) return;
    const item = captured(trial);
    setSaved((previous) => [item, ...previous.filter(({ key }) => key !== item.key)]);
  }

  function stop() {
    request.current?.abort();
    request.current = null;
    setBusy(false);
  }

  function close() {
    stop();
    if (!inspection) remember(play);
    setOpen(false);
  }

  function retire() {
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
    setOrigin(undefined);
    setInspection(undefined);
    setPlay(next);
    if (!next.simulation) paused.current = next;
  }

  async function fresh(signal: AbortSignal) {
    const book = new TrialBook(binding);
    await book.verify(book.local.occurrenceId, signal);
    return book;
  }

  function replay(route: TrialRoute) {
    run(async (signal) => show(await rerunTrial(await fresh(signal), route, signal)));
  }

  function inspect() {
    run(async (signal) => {
      const book = await fresh(signal);
      const frame = await book.frame(book.local.occurrenceId, signal);
      const first = entry ?? opening ?? (await book.opening(signal));
      if (!book.directory.size) await book.next(signal);
      if (!book.directory.has(first)) await book.verify(first, signal);
      setInspection({ book, frame, first });
    });
  }

  function launch(next: TrialCommand) {
    setOpen(true);
    setOrigin(undefined);
    setInspection(undefined);
    setPlay(undefined);
    if (next.kind === 'inspect') return inspect();
    if (next.kind === 'replay' && saved[0]) return replay(saved[0].route);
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

  function jump(book: TrialBook, address: TrialAddress & { reason?: TrialReason; failedRule?: number }) {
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
    available({ paused: !!paused.current, recorded: !!saved.length });
  }, [available, play, saved]);
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      panel.current?.focus({ preventScroll: true });
      panel.current?.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [play, open, origin, inspection, failure]);
  const active = origin ?? inspection ?? play;
  const book = active?.book;
  useEffect(() => {
    if (!open) return;
    const check = () => {
      if (!binding.current()) {
        stop();
        retire();
        setOpen(false);
      } else if (active && !request.current && !failure)
        run(async (signal) => {
          const { book, frame } = active;
          await book.verify(book.local.occurrenceId, signal);
          if (frame.row.occurrenceId !== book.local.occurrenceId) await book.verify(frame.row.occurrenceId, signal);
        });
    };
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
  }, [open, active, binding, failure]);

  const activeRoute = play && saved.length ? JSON.stringify(recordedRoute(play)) : undefined;
  const description = book?.overlay ? copy[book.overlay] + ' · ' + book.local.title : copy.session;
  const changed =
    play &&
    !play.simulation &&
    (play.book.binding.local.body !== binding.local.body ||
      play.book.binding.outline.revision !== binding.outline.revision);
  return (
    <ResponsiveDialog
      open={open}
      title={origin ? copy.source : inspection ? copy.inspect : play?.simulation ? copy.simulation : copy.trial}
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
        if (target && editor.current && focusStoryBlock(editor.current, target.marker, target.address)) return;
        restore();
      }}
    >
      <div ref={panel} tabIndex={-1} data-private-writing className="grid min-w-0 gap-3 py-1 outline-none">
        {failure && (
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
        {busy && inspection && (
          <Button type="button" className="ui-control w-fit" variant="outline" onClick={stop}>
            {m.action_cancel({}, { locale })}
          </Button>
        )}
        <fieldset disabled={busy} className="grid min-w-0 gap-3">
          {origin && <TrialSourceView origin={origin} bookHref={bookHref} back={() => setOrigin(undefined)} />}
          <div hidden={!!origin} className="min-w-0">
            {inspection ? (
              <TrialInspector
                inspection={inspection}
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
                  replay={() => replay(recordedRoute(play))}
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
