import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { useBlocker } from '@tanstack/react-router';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { importActionClass } from './controls';

type DepartureAction =
  | { onDiscard: () => void; onLeave?: never; leavingLabel?: never }
  | { onDiscard?: never; onLeave: () => Promise<boolean>; leavingLabel: string };

export function ImportDeparture({
  active,
  locked,
  title,
  description,
  stayLabel,
  leaveLabel,
  className = importActionClass,
  onDiscard,
  onLeave,
  leavingLabel,
}: {
  active: boolean;
  locked: boolean;
  title: string;
  description: string;
  stayLabel: string;
  leaveLabel: string;
  className?: string;
} & DepartureAction) {
  const stay = useRef<HTMLButtonElement>(null);
  const [leaving, setLeaving] = useState(false);
  const blocker = useBlocker({ shouldBlockFn: () => active, withResolver: true, enableBeforeUnload: active });
  useEffect(() => {
    if (!active && blocker.status === 'blocked') blocker.proceed?.();
  }, [active, blocker]);
  const open = active && blocker.status === 'blocked';

  function leave(event: MouseEvent<HTMLButtonElement>) {
    if (!onLeave) {
      onDiscard();
      blocker.proceed?.();
      return;
    }
    event.preventDefault();
    setLeaving(true);
    void onLeave()
      .then((allowed) => {
        if (allowed) blocker.proceed?.();
      })
      .finally(() => setLeaving(false));
  }

  return (
    <AlertDialog open={open} onOpenChange={(value) => !value && blocker.reset?.()}>
      {open ? (
        <AlertDialogContent initialFocus={stay}>
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel ref={stay} className={className} onClick={() => blocker.reset?.()}>
              {stayLabel}
            </AlertDialogCancel>
            {!locked ? (
              <AlertDialogAction className={className} disabled={leaving || !active} onClick={leave}>
                {leaving ? leavingLabel : leaveLabel}
              </AlertDialogAction>
            ) : null}
          </AlertDialogFooter>
        </AlertDialogContent>
      ) : null}
    </AlertDialog>
  );
}
