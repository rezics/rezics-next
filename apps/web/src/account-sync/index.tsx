import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@rezics/ui/shadcn/alert-dialog';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronDown } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session/query';
import { useAccountSync } from './controller';
import { copy } from './labels';
import type { SyncAdapter } from './types';

export { syncChanged, useAccountSync, useSyncEnabled } from './controller';
export { syncLimits, type SyncArea } from '@rezics/operations/account-sync';
export { SyncCapacityError } from '@rezics/account-sync/core';
export type { SyncAdapter } from './types';

type Props = {
  row?: boolean;
  adjacentLabel?: boolean;
  explain?: string | undefined;
  adapter: SyncAdapter;
  onApplied?: (() => void) | undefined;
};
export function AccountSync(props: Props) {
  const session = useSession();
  if (session.state !== 'signed-in' || session.subject !== props.adapter.owner) return null;
  return <Controls key={props.adapter.owner + props.adapter.area} {...props} />;
}
function Controls({ adapter, onApplied, explain, row, adjacentLabel }: Props) {
  const t = copy(getLocale(), adapter.area);
  const state = useAccountSync(adapter, onApplied);
  const [open, setOpen] = useState(false);
  const [clear, setClear] = useState<string>();
  const panel = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const problem = state.conflicts[0];
  const busy = state.status === 'working';
  function preview(value: string | null) {
    if (value === null) return t.deleted;
    if (!problem) return '';
    try {
      return (
        adapter.describe?.(problem.id, value, value === problem.local ? problem.remote : problem.local) ||
        problem.id.slice(0, 12)
      );
    } catch {
      return problem.id.slice(0, 12);
    }
  }
  function close() {
    if (row) toggle.current?.focus({ preventScroll: true });
    setOpen(false);
    setClear(undefined);
  }
  const controls = !state.enabled ? (
    <div className="grid max-w-prose gap-2 pb-2">
      {explain && <p>{explain}</p>}
      <p>{t.explain}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          className="ui-control-sm"
          onClick={() => {
            state.enable(true);
            close();
          }}
        >
          {t.start}
        </Button>
        <Button type="button" size="sm" className="ui-control-sm" variant="ghost" onClick={close}>
          {t.cancel}
        </Button>
      </div>
    </div>
  ) : (
    <div className="grid max-w-prose gap-2 pb-2">
      {problem && (
        <>
          <dl className="grid gap-1 [overflow-wrap:anywhere]">
            <dt className="text-muted-foreground">{t.device}</dt>
            <dd>{preview(problem.local)}</dd>
            <dt className="text-muted-foreground">{t.account}</dt>
            <dd>{preview(problem.remote)}</dd>
          </dl>
          <p>{t.replace}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ui-control-sm"
              onClick={() => {
                (row ? toggle : title).current?.focus({ preventScroll: true });
                void state.run({ ...problem, use: 'local' });
              }}
            >
              {t.local}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ui-control-sm"
              onClick={() => {
                (row ? toggle : title).current?.focus({ preventScroll: true });
                void state.run({ ...problem, use: 'remote' });
              }}
            >
              {t.remote}
            </Button>
          </div>
        </>
      )}
      <div className="flex flex-wrap items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ui-control-sm"
          disabled={busy}
          onClick={() => void state.run()}
        >
          {t.now}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="ui-control-sm"
          onClick={() => {
            state.enable(false);
            close();
          }}
        >
          {t.stop}
        </Button>
        {(state.cursor || clear) && (
          <AlertDialog open={!!clear} onOpenChange={(next) => setClear(next ? state.cursor : undefined)}>
            <AlertDialogTrigger
              render={<Button type="button" variant="ghost" size="sm" className="ui-control-sm" disabled={busy} />}
            >
              {t.clear}
            </AlertDialogTrigger>
            <AlertDialogContent initialFocus={cancel}>
              <AlertDialogHeader>
                <AlertDialogTitle>{t.clear}</AlertDialogTitle>
                <AlertDialogDescription>{t.confirm}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel ref={cancel} type="button" className="ui-control">
                  {t.cancel}
                </AlertDialogCancel>
                <AlertDialogAction
                  type="button"
                  variant="destructive"
                  className="ui-control"
                  disabled={busy || !clear}
                  onClick={() => {
                    if (!clear || busy) return;
                    void state.run({ use: 'clear', cursor: clear });
                    close();
                  }}
                >
                  {t.erase}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
    </div>
  );
  return (
    <div className="min-w-0 max-w-full text-sm" role="group" aria-label={t.name}>
      <button
        ref={toggle}
        type="button"
        aria-controls={row || open ? panel : undefined}
        aria-haspopup={row ? undefined : 'dialog'}
        aria-expanded={open}
        className={
          row
            ? 'ui-control grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b py-2 text-start'
            : 'ui-control inline-flex min-h-10 max-w-full flex-wrap items-center gap-x-1.5 text-start underline underline-offset-4'
        }
        onClick={() => (open ? close() : setOpen(true))}
      >
        {row ? (
          <>
            <span className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 wrap-anywhere">
              <span>{t.name}</span>
              <span className={state.status === 'current' || busy ? 'text-muted-foreground' : 'font-medium'}>
                {t[state.status]}
                {state.conflicts.length ? ' (' + state.conflicts.length + ')' : ''}
              </span>
            </span>
            <ChevronDown aria-hidden className={open ? 'size-4 rotate-180' : 'size-4 text-muted-foreground'} />
          </>
        ) : (
          <>
            <span className={adjacentLabel ? 'sr-only' : undefined}>{t.name}</span>
            {!adjacentLabel && <span aria-hidden>·</span>}
            <span aria-live="polite">
              {t[state.status]}
              {state.conflicts.length ? ' (' + state.conflicts.length + ')' : ''}
            </span>
          </>
        )}
      </button>
      {row ? (
        <div id={panel} hidden={!open} className="py-3">
          {controls}
        </div>
      ) : (
        <Dialog open={open} onOpenChange={(next) => !next && close()}>
          <DialogContent
            id={panel}
            initialFocus={title}
            finalFocus={toggle}
            className="data-[nested-dialog-open]:opacity-25"
          >
            <DialogTitle
              ref={title}
              tabIndex={-1}
              className="w-fit rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {t.name}
            </DialogTitle>
            <p role="status" className="text-muted-foreground">
              {t[state.status]}
              {state.conflicts.length ? ' (' + state.conflicts.length + ')' : ''}
            </p>
            {controls}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
