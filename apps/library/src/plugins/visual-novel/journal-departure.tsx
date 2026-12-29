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
import { Button } from '@rezics/ui/shadcn/button';
import { useCallback, useRef, useState } from 'react';

export type JournalStatus = 'Unsaved' | 'Unsaved · Error' | 'Import review' | 'Working' | 'Check journal';
type Exit = () => void;

// Only the installation's editor holds private data. The shell can defer one destination.
export function useJournalDeparture() {
  const protectedStatus = useRef<JournalStatus | undefined>(undefined);
  const [status, setStatus] = useState<JournalStatus>();
  const [exit, setExit] = useState<Exit | 'archive'>();
  const navigating = useRef(false);
  const restore = useRef(true);
  const stay = useRef<HTMLButtonElement>(null);
  const report = useCallback((next: JournalStatus | undefined) => {
    // A failed read or file copy alone has no changes to discard.
    protectedStatus.current = next === 'Check journal' ? undefined : next;
    setStatus(next);
    // A finished file operation must never resume a previously blocked departure.
    setExit(undefined);
  }, []);
  const protect = useCallback((leave: Exit) => {
    if (!protectedStatus.current || navigating.current) return leave();
    restore.current = true;
    setExit((previous) => previous ?? leave);
  }, []);

  function prompt(title: string, review: Exit | undefined) {
    if (!status || !exit) return null;
    const archive = exit === 'archive';
    const busy = status === 'Working';
    const importing = status === 'Import review';
    const failed = status === 'Unsaved · Error';
    return (
      <AlertDialog
        open
        onOpenChange={(open) => {
          if (!open) setExit(undefined);
        }}
      >
        <AlertDialogContent
          className="max-h-[90dvh] grid-cols-[minmax(0,1fr)] overflow-auto wrap-anywhere"
          initialFocus={stay}
          finalFocus={() => restore.current}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              {busy
                ? 'Journal in use'
                : archive
                  ? 'Review the journal before archiving'
                  : importing
                    ? 'Cancel this import?'
                    : 'Discard unsaved changes?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              <bdi className="mb-2 block font-medium text-foreground">{title}</bdi>
              {busy
                ? 'Wait for the journal operation to finish, then try again.'
                : archive
                  ? 'Finish your journal changes or cancel the file review, then choose Archive instance again.'
                  : importing
                    ? 'Leaving closes the file review. Your saved journal stays unchanged.'
                    : failed
                      ? 'The last operation failed. Leaving loses your unsaved draft.'
                      : 'Leaving loses this draft. Save it in the journal to keep your changes.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col sm:flex-wrap">
            <AlertDialogCancel className="ui-control" ref={stay}>
              Stay
            </AlertDialogCancel>
            {review && (
              <Button
                className="ui-control"
                onClick={() => {
                  restore.current = false;
                  setExit(undefined);
                  review();
                }}
              >
                Return to journal
              </Button>
            )}
            {!busy && !archive && (
              <AlertDialogAction
                className="ui-control"
                variant="destructive"
                onClick={() => {
                  if (protectedStatus.current !== status) return;
                  setExit(undefined);
                  restore.current = false;
                  // A shelf action can also switch workspaces. Authorize just this synchronous transition.
                  navigating.current = true;
                  try {
                    exit();
                  } finally {
                    navigating.current = false;
                  }
                }}
              >
                {importing ? 'Cancel import and leave' : 'Discard and leave'}
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }
  function beforeArchive() {
    restore.current = true;
    setExit('archive');
  }
  return {
    status,
    protect,
    report,
    prompt,
    beforeArchive: status && status !== 'Check journal' ? beforeArchive : undefined,
    deciding: !!exit,
  };
}
