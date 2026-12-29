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
import { useRef } from 'react';

export function DiscardDialog({
  action,
  name,
  dirty,
  copy,
  pausedChoices,
  onPreserve,
  onCancel,
  onConfirm,
}: {
  action: 'new' | 'open' | 'close';
  name: string;
  dirty: boolean;
  copy: boolean;
  pausedChoices: number;
  onPreserve: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const save = copy ? 'Save a Copy' : 'Save';
  const preserve = pausedChoices
    ? 'Resume comparison'
    : action === 'close'
      ? save + ' and Close'
      : action === 'new'
        ? save + ' and Start New'
        : save + ' and Open…';
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <AlertDialogContent
        initialFocus={cancel}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto data-[size=default]:sm:max-w-xl"
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            {action === 'close'
              ? 'Close this manuscript?'
              : action === 'new'
                ? 'Start a new manuscript?'
                : 'Open another manuscript?'}
          </AlertDialogTitle>
          <AlertDialogDescription>
            <strong className="wrap-anywhere text-foreground">
              <bdi>{name}</bdi>
            </strong>
            {dirty && ' has unsaved changes.'}
            {!!pausedChoices ? (
              <span className="mt-2 block">
                Leaving discards {pausedChoices === 1 ? 'one comparison choice' : `${pausedChoices} comparison choices`}
                . Resume to review your choices first.
              </span>
            ) : copy ? (
              <span className="mt-2 block">The file on disk needs review. Save your draft under a new name.</span>
            ) : null}
            {action === 'open' && (
              <span className="mt-2 block">Cancelling the file picker keeps this manuscript open.</span>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="sm:flex-wrap">
          <AlertDialogAction variant="destructive" className="ui-control sm:me-auto" onClick={onConfirm}>
            {action === 'close'
              ? dirty
                ? 'Close Without Saving'
                : 'Discard Choices and Close'
              : action === 'new'
                ? 'Discard and Start New'
                : 'Discard and Open…'}
          </AlertDialogAction>
          <AlertDialogCancel ref={cancel} className="ui-control">
            {action === 'close' ? 'Keep Editing' : 'Cancel'}
          </AlertDialogCancel>
          <AlertDialogAction className="ui-control" onClick={onPreserve}>
            {preserve}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
