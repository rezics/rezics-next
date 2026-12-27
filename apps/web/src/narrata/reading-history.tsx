import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowLeft, History, Route } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { narrataReaderCopy } from './reader-copy';
import { ReadingRoute } from './route-panel';
import type { GamebookSession, Reading } from './session';
import { VisitList } from './visit-list';

type Props = { session: GamebookSession; reading: Reading; disabled: boolean };
type Dialog = 'route' | 'history' | 'endings';

export function ReadingHistory({ session, reading, disabled }: Props) {
  const { locale } = session.scope;
  const copy = narrataReaderCopy(locale);
  const [dialog, setDialog] = useState<Dialog>();
  const [center, setCenter] = useState<number>();
  const opener = useRef<HTMLButtonElement | null>(null);
  const back = useRef<HTMLButtonElement>(null);
  const origin = useRef<HTMLButtonElement | null>(null);
  const move = useRef<number | null>(null);
  const revisit = (step: number) => {
    if (step !== reading.step && !reading.timeline.page.writable) return;
    move.current = step === reading.step ? null : step;
    setDialog(undefined);
  };
  useLayoutEffect(() => {
    if (center !== undefined) back.current?.focus();
    else if (origin.current) {
      origin.current.focus();
      origin.current = null;
    }
  }, [center]);
  function open(button: HTMLButtonElement, view: Dialog) {
    opener.current = button;
    setCenter(undefined);
    setDialog(view);
  }
  const { count, endings } = reading.timeline.page;
  return (
    <>
      {reading.passage.status === 'finished' && !!endings?.length && (
        <Button
          type="button"
          variant="ghost"
          className="ui-control px-2"
          disabled={disabled}
          aria-haspopup="dialog"
          onClick={(e) => open(e.currentTarget, 'endings')}
        >
          {copy.endings}
        </Button>
      )}
      {count > 0 || reading.timeline.page.markers?.length ? (
        <Button
          variant="ghost"
          type="button"
          className="ui-control gap-2 px-2"
          disabled={disabled}
          aria-haspopup="dialog"
          onClick={(e) => open(e.currentTarget, 'history')}
        >
          <History aria-hidden />
          {copy.history}
          <span className="text-muted-foreground tabular-nums">{count + 1}</span>
        </Button>
      ) : null}
      <Button
        variant="ghost"
        type="button"
        className="ui-control gap-2 px-2"
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={(e) => open(e.currentTarget, 'route')}
      >
        <Route aria-hidden />
        {copy.route}
      </Button>
      <ResponsiveDialog
        open={!!dialog}
        onOpenChange={(open) => {
          if (!open) setDialog(undefined);
        }}
        title={dialog === 'route' || center !== undefined ? copy.route : copy.history}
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
        {dialog && dialog !== 'route' && (
          <div hidden={center !== undefined}>
            <VisitList
              session={session}
              reading={reading}
              disabled={disabled}
              revisit={revisit}
              map={(step, button) => {
                origin.current = button;
                setCenter(step);
              }}
              initial={dialog === 'endings' ? 'endings' : 'all'}
            />
          </div>
        )}
        {dialog && center !== undefined && (
          <Button
            ref={back}
            type="button"
            variant="ghost"
            className="ui-control justify-self-start"
            onClick={() => setCenter(undefined)}
          >
            <ArrowLeft aria-hidden className="rtl:rotate-180" />
            {copy.history}
          </Button>
        )}
        {dialog && (dialog === 'route' || center !== undefined) && (
          <ReadingRoute
            session={session}
            reading={reading}
            onRevisit={revisit}
            center={center}
            reset={() => {
              setCenter(undefined);
              setDialog('route');
            }}
            busy={disabled}
          />
        )}
      </ResponsiveDialog>
    </>
  );
}

export function PreviousStep({ session, reading, disabled }: Props) {
  const copy = narrataReaderCopy(session.scope.locale);
  if (!reading.step || !reading.timeline.page.writable) return null;
  const unavailable = reading.selection === null;
  const end = reading.passage.status === 'finished' || reading.passage.status === 'blocked';
  const { parent, lastFork } = reading.visit;
  const fork = end ? lastFork : undefined;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      {fork !== undefined && (!unavailable || fork !== parent) && (
        <Button
          onClick={() => void session.revisit(fork)}
          variant="outline"
          type="button"
          className="ui-control h-auto whitespace-normal"
          disabled={disabled}
        >
          <ArrowLeft aria-hidden className="rtl:rotate-180" />
          {fork === 0 ? copy.restart : copy.lastFork}
        </Button>
      )}
      {unavailable ? (
        <span className="text-sm text-muted-foreground">
          {copy.previous} · {copy.unavailableChapter}
        </span>
      ) : (
        fork !== parent && (
          <Button
            onClick={() => void session.revisit(parent)}
            variant={fork === undefined ? 'outline' : 'ghost'}
            type="button"
            className="ui-control"
            disabled={disabled}
          >
            {fork === undefined && <ArrowLeft aria-hidden className="rtl:rotate-180" />}
            {end && parent === 0 ? copy.restart : copy.previous}
          </Button>
        )
      )}
      {parent > 0 && fork !== 0 && (unavailable || end) && (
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
