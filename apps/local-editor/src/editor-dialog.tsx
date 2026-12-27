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
  onCancel,
  onConfirm,
}: {
  action: 'new' | 'open' | 'close';
  name: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <AlertDialogContent initialFocus={cancel}>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {action === 'close'
              ? 'Close without saving?'
              : action === 'new'
                ? 'Start a new manuscript?'
                : 'Open another manuscript?'}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {action === 'open' ? 'If another file opens, unsaved changes to' : 'Unsaved changes to'}{' '}
            <strong className="text-foreground">
              <bdi>{name}</bdi>
            </strong>{' '}
            will be lost.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel ref={cancel} className="ui-control">
            {action === 'close' ? 'Keep Editing' : 'Cancel'}
          </AlertDialogCancel>
          <AlertDialogAction
            variant={action === 'open' ? 'default' : 'destructive'}
            className="ui-control"
            onClick={onConfirm}
          >
            {action === 'close' ? 'Close Without Saving' : action === 'new' ? 'Discard and Start New' : 'Choose File…'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
