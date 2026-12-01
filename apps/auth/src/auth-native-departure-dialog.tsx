import { useId, useLayoutEffect, useRef } from 'react';
import { useBlocker } from '@tanstack/react-router';
import {
  AuthDepartureContent,
  authDeparturePanelClass,
  type DepartureChoiceProps,
  type DepartureCopy,
} from './auth-departure-content';

type FocusProps = {
  focusFallback?: () => void;
};

export function AuthNativeDepartureDialog({
  onStay,
  onLeave,
  prepare,
  focusFallback,
  ...copy
}: DepartureChoiceProps & FocusProps & { prepare?: () => boolean }) {
  const id = useId();
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;
  const dialog = useRef<HTMLDialogElement>(null);
  const stay = useRef<HTMLButtonElement>(null);
  const canChoose = useRef(false);

  useLayoutEffect(() => {
    if (prepare && !prepare()) return;
    const modal = dialog.current!;
    const target = modal.ownerDocument.activeElement;
    modal.showModal();
    canChoose.current = true;
    stay.current?.focus();

    return () => {
      canChoose.current = false;
      modal.close();
      if (target instanceof HTMLElement && target.isConnected) target.focus();
      else focusFallback?.();
    };
  }, [prepare, focusFallback]);

  function choose(answer: () => void) {
    if (!canChoose.current) return;
    canChoose.current = false;
    answer();
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className={`fixed inset-0 m-auto max-w-xs rounded-4xl bg-popover p-6 text-popover-foreground ring-1 ring-foreground/5 backdrop:bg-black/80 sm:max-w-md ${authDeparturePanelClass}`}
      onCancel={(event) => {
        event.preventDefault();
        choose(onStay);
      }}
    >
      <div className="grid min-w-0 gap-6">
        <AuthDepartureContent
          {...copy}
          titleId={titleId}
          descriptionId={descriptionId}
          stayRef={stay}
          onStay={() => choose(onStay)}
          onLeave={() => choose(onLeave)}
        />
      </div>
    </dialog>
  );
}

/** The pages supply the current-caller read and own all work retirement. */
export function AuthValidatedDeparture({
  hasWork,
  validate,
  retire,
  ...prompt
}: DepartureCopy &
  FocusProps & {
    hasWork: () => boolean;
    validate: () => Promise<void>;
    retire: () => void;
  }) {
  const blocker = useBlocker({
    shouldBlockFn: async () => {
      await validate();
      return hasWork();
    },
    enableBeforeUnload: hasWork,
    withResolver: true,
  });
  if (blocker.status !== 'blocked') return null;

  return (
    <AuthNativeDepartureDialog
      {...prompt}
      prepare={() => {
        if (hasWork()) return true;
        blocker.proceed();
        return false;
      }}
      onStay={blocker.reset}
      onLeave={() => {
        retire();
        blocker.proceed();
      }}
    />
  );
}
