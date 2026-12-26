import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { decision, saveLimits } from '@rezics/narrata';
import { ArrowLeft, ArrowRight, Check, History, Route } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { narrataReaderCopy } from './reader-copy';
import { ReadingRoute } from './route-panel';
import { chapterReader, selectedOptions, type GamebookSession, type Reading } from './session';

type Props = { session: GamebookSession; reading: Reading; disabled: boolean };
type HistoryRow = { step: number; parent: number; title: string; choice: string; ending: boolean; available: boolean };

function Visits({ session, reading, revisit }: Omit<Props, 'disabled'> & { revisit: (step: number) => void }) {
  const { timeline } = reading;
  const { count, writable } = timeline.page;
  const copy = narrataReaderCopy(session.scope.locale);
  const [last, setLast] = useState(count);
  const [page, setPage] = useState<HistoryRow[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const read = chapterReader(session.source, reading.preference, reading.chapter);
    setPage(undefined);
    setFailed(false);
    void timeline
      .history(last)
      .then((stops) => {
        const parents = new Map(stops.map(({ step, visit }) => [step, visit]));
        return Promise.all(
          stops.map(async ({ step, visit }) => {
            const body = await read(visit.position.occurrenceId).catch(() => null);
            // A single page can contain eight unrelated branches. Do not open eight earlier pages for captions.
            const parent = parents.get(visit.parent);
            const selected =
              step === reading.step ? reading.selection : parent ? await selectedOptions(read, parent, visit) : [];
            return {
              step,
              parent: visit.parent,
              title: body?.title ?? copy.unavailableChapter,
              choice: selected?.map((o) => o.label).join(' · ') ?? '',
              available: !!body,
              ending: body ? decision(body.program, visit).status === 'finished' : false,
            };
          }),
        );
      })
      .then(
        (rows) => {
          if (active) setPage(rows);
        },
        () => {
          if (active) setFailed(true);
        },
      );
    return () => {
      active = false;
    };
  }, [timeline, last, reading, session, copy.unavailableChapter, attempt]);

  if (failed)
    return (
      <p role="alert" className="text-sm">
        {copy.failed}
        <Button type="button" variant="link" className="ui-control" onClick={() => setAttempt((i) => i + 1)}>
          {copy.retry}
        </Button>
      </p>
    );
  if (!page)
    return (
      <p role="status" className="text-sm">
        {copy.loading}
      </p>
    );
  return (
    <div className="grid min-w-0 gap-3">
      <ol className="divide-y text-sm" reversed>
        {page.map((row) => {
          const current = row.step === reading.step;
          return (
            <li key={row.step}>
              <Button
                type="button"
                variant="ghost"
                aria-current={current ? 'step' : undefined}
                className="ui-control h-auto w-full justify-start gap-3 px-2 py-3 text-start font-normal whitespace-normal aria-[current=step]:bg-muted disabled:text-muted-foreground disabled:opacity-100"
                disabled={!row.available || (!current && !writable)}
                onClick={() => revisit(row.step)}
              >
                <span className="min-w-6 text-muted-foreground tabular-nums">
                  {String(row.step + 1).padStart(2, '0')}
                </span>
                <span className="grid min-w-0 flex-1 gap-1 wrap-anywhere">
                  <bdi className="font-medium">{row.title}</bdi>
                  {row.step > 0 && (
                    <span className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                      <span className="inline-flex shrink-0 items-center gap-1">
                        {copy.visit} {row.parent + 1}
                        <ArrowRight className="size-3 rtl:rotate-180" aria-hidden />
                      </span>
                      {row.choice ? (
                        <bdi className="line-clamp-2 min-w-0 flex-1" title={row.choice}>
                          {row.choice}
                        </bdi>
                      ) : (
                        row.step + 1
                      )}
                      {row.ending && <span className="ms-2 font-medium text-foreground">{copy.ending}</span>}
                    </span>
                  )}
                </span>
                {current ? (
                  <>
                    <Check aria-hidden />
                    {copy.current}
                  </>
                ) : (
                  row.available && writable && <ArrowRight aria-hidden className="rtl:rotate-180" />
                )}
              </Button>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        {last >= saveLimits.page && (
          <Button
            type="button"
            className="ui-control"
            variant="outline"
            onClick={() => setLast(last - saveLimits.page)}
          >
            {copy.older}
          </Button>
        )}
        {last < count && (
          <Button
            type="button"
            variant="outline"
            className="ui-control ms-auto"
            onClick={() => setLast(Math.min(last + saveLimits.page, count))}
          >
            {copy.newer}
          </Button>
        )}
      </div>
    </div>
  );
}

export function ReadingHistory({ session, reading, disabled }: Props) {
  const { locale } = session.scope;
  const copy = narrataReaderCopy(locale);
  const [dialog, setDialog] = useState<'route' | 'history'>();
  const opener = useRef<HTMLButtonElement | null>(null);
  const move = useRef<number | null>(null);
  const revisit = (step: number) => {
    if (step !== reading.step && !reading.timeline.page.writable) return;
    move.current = step === reading.step ? null : step;
    setDialog(undefined);
  };
  return (
    <>
      {reading.timeline.page.count > 0 && (
        <Button
          variant="ghost"
          type="button"
          className="ui-control gap-2 px-2"
          disabled={disabled}
          aria-haspopup="dialog"
          onClick={(e) => {
            opener.current = e.currentTarget;
            setDialog('history');
          }}
        >
          <History aria-hidden />
          {copy.history}
          <span className="text-muted-foreground tabular-nums">{reading.timeline.page.count + 1}</span>
        </Button>
      )}
      <Button
        variant="ghost"
        type="button"
        className="ui-control gap-2 px-2"
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={(e) => {
          opener.current = e.currentTarget;
          setDialog('route');
        }}
      >
        <Route aria-hidden />
        {copy.route}
      </Button>
      <ResponsiveDialog
        open={!!dialog}
        onOpenChange={(open) => {
          if (!open) setDialog(undefined);
        }}
        title={dialog === 'history' ? copy.history : copy.route}
        description={copy.keep}
        className="sm:max-w-2xl"
        closeLabel={m.library_entry_reading_close({}, { locale })}
        finalFocus={() => (move.current !== null ? false : (opener.current ?? false))}
        onOpenChangeComplete={(open) => {
          if (open || move.current === null) return;
          const step = move.current;
          move.current = null;
          void session.revisit(step);
        }}
      >
        {dialog === 'history' && <Visits session={session} reading={reading} revisit={revisit} />}
        {dialog === 'route' && <ReadingRoute session={session} reading={reading} onRevisit={revisit} busy={disabled} />}
      </ResponsiveDialog>
    </>
  );
}

export function PreviousStep({ session, reading, disabled }: Props) {
  const copy = narrataReaderCopy(session.scope.locale);
  if (!reading.step || !reading.timeline.page.writable) return null;
  const unavailable = reading.selection === null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2">
      {unavailable ? (
        <span className="text-sm text-muted-foreground">
          {copy.previous} · {copy.unavailableChapter}
        </span>
      ) : (
        <Button
          onClick={() => void session.revisit(reading.visit.parent)}
          variant="outline"
          type="button"
          className="ui-control"
          disabled={disabled}
        >
          <ArrowLeft aria-hidden className="rtl:rotate-180" />
          {copy.previous}
        </Button>
      )}
      {reading.visit.parent > 0 &&
        (unavailable || reading.passage.status === 'finished' || reading.passage.status === 'blocked') && (
          <Button
            variant="ghost"
            className="ui-control"
            type="button"
            disabled={disabled}
            onClick={() => void session.revisit(0)}
          >
            {copy.restart}
          </Button>
        )}
    </div>
  );
}
