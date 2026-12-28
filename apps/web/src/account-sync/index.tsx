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
  explain?: string | undefined;
  adapter: SyncAdapter;
  onApplied?: (() => void) | undefined;
};
export function AccountSync(props: Props) {
  const session = useSession();
  if (session.state !== 'signed-in' || session.subject !== props.adapter.owner) return null;
  return <Controls key={props.adapter.owner + props.adapter.area} {...props} />;
}
function Controls({ adapter, onApplied, explain, row }: Props) {
  const t = copy(getLocale(), adapter.area);
  const state = useAccountSync(adapter, onApplied);
  const [open, setOpen] = useState(false);
  const [clear, setClear] = useState<string>();
  const panel = useId();
  const toggle = useRef<HTMLButtonElement>(null);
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
    toggle.current?.focus({ preventScroll: true });
    setOpen(false);
    setClear(undefined);
  }
  return (
    <div className="min-w-0 max-w-full text-sm" role="group" aria-label={t.name}>
      <button
        ref={toggle}
        type="button"
        aria-controls={panel}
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
            <span>{t.name}</span>
            <span aria-hidden>·</span>
            <span aria-live="polite">
              {t[state.status]}
              {state.conflicts.length ? ' (' + state.conflicts.length + ')' : ''}
            </span>
          </>
        )}
      </button>
      <div id={panel} hidden={!open} className={row ? 'py-3' : undefined}>
        {!state.enabled ? (
          <div className="grid max-w-prose gap-2 pb-2">
            {explain && <p>{explain}</p>}
            <p>{t.explain}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  state.enable(true);
                  close();
                }}
              >
                {t.start}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={close}>
                {t.cancel}
              </Button>
            </div>
          </div>
        ) : clear ? (
          <div className="grid max-w-prose gap-2 pb-2">
            <p>{t.confirm}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={busy}
                onClick={() => {
                  void state.run({ use: 'clear', cursor: clear });
                  close();
                }}
              >
                {t.erase}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setClear(undefined)}>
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
                    onClick={() => {
                      toggle.current?.focus();
                      void state.run({ ...problem, use: 'local' });
                    }}
                  >
                    {t.local}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      toggle.current?.focus();
                      void state.run({ ...problem, use: 'remote' });
                    }}
                  >
                    {t.remote}
                  </Button>
                </div>
              </>
            )}
            <div className="flex flex-wrap items-center gap-1">
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void state.run()}>
                {t.now}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  state.enable(false);
                  close();
                }}
              >
                {t.stop}
              </Button>
              {state.cursor && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setClear(state.cursor)}>
                  {t.clear}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
