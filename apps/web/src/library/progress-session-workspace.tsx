import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { BottomSheet } from '@rezics/ui/bottom-sheet';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';

/** Presentation frame for one loaded Progress session. State and navigation decisions stay with its owner. */
export function ProgressSessionWorkspace({
  identity,
  returnControls,
  taskHeading,
  taskStatus,
  taskActions,
  secondary,
  changes,
  units,
  logs,
  editor,
  editing,
  phone,
  alert,
  idempotencyKey,
  taskOpenerRef,
  onEditorOpenChange,
}: {
  identity: ReactNode;
  returnControls: ReactNode;
  taskHeading: ReactNode;
  taskStatus?: ReactNode;
  taskActions: ReactNode;
  secondary?: ReactNode;
  changes: ReactNode;
  units: ReactNode;
  logs?: ReactNode;
  editor: ReactNode;
  editing: boolean;
  phone: boolean;
  alert: string | null;
  idempotencyKey: string;
  taskOpenerRef: { current: HTMLButtonElement | null };
  onEditorOpenChange: (open: boolean) => void;
}) {
  const taskHeadingId = useId();
  const taskHeadingRef = useRef<HTMLHeadingElement>(null);
  const wasEditing = useRef(editing);

  useLayoutEffect(() => {
    if (wasEditing.current && !editing) {
      const opener = taskOpenerRef.current;
      if (opener?.isConnected) opener.focus();
      else taskHeadingRef.current?.focus();
    }
    wasEditing.current = editing;
  }, [editing, taskOpenerRef]);

  return (
    <article className="@container/session mx-auto min-w-0 max-w-6xl space-y-6 text-foreground [overflow-wrap:anywhere]">
      <header className="space-y-4">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-5 border-b pb-3">
          <PageHeading className="text-xl sm:text-2xl">{m.library_progress_heading()}</PageHeading>
          <div className="flex min-w-0 flex-wrap items-center gap-x-4">{returnControls}</div>
        </div>
        {identity}
        <section aria-labelledby={taskHeadingId} className="min-w-0 space-y-3">
          <h2 ref={taskHeadingRef} id={taskHeadingId} tabIndex={-1} className="sr-only focus:not-sr-only">
            {taskHeading}
          </h2>
          {taskStatus}
          <div className="flex min-w-0 flex-wrap items-center gap-2 [&_button]:h-auto [&_button]:min-h-11 [&_button]:max-w-full [&_button]:whitespace-normal">
            {taskActions}
          </div>
        </section>
      </header>

      <div className="grid min-w-0 items-start gap-7 @min-[56rem]/session:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        {secondary ? <section className="min-w-0 space-y-4">{secondary}</section> : null}
        <div className="min-w-0 space-y-5 divide-y border-t pt-4 [&>section+section]:pt-5">
          {changes}
          {units}
        </div>
      </div>
      {logs ? <div className="min-w-0 space-y-5">{logs}</div> : null}

      {editing ? (
        phone ? (
          <BottomSheet open={editing} onOpenChange={onEditorOpenChange} title={m.library_progress_update()}>
            <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
            {alert ? (
              <p role="alert" className="border-s-2 border-destructive ps-3">
                {alert}
              </p>
            ) : null}
            {editor}
          </BottomSheet>
        ) : (
          <Dialog open={editing} onOpenChange={onEditorOpenChange}>
            <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
              <DialogTitle>{m.library_progress_update()}</DialogTitle>
              <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
              {alert ? (
                <p role="alert" className="border-s-2 border-destructive ps-3">
                  {alert}
                </p>
              ) : null}
              {editor}
            </DialogContent>
          </Dialog>
        )
      ) : null}
    </article>
  );
}
