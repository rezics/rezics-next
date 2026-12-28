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

export type JournalStatus = 'Unsaved' | 'Import review' | 'Working' | 'Check journal';
type Exit = () => void;

// Only the installation's editor holds private data. The shell can defer one destination.
export function useJournalDeparture() {
  const current = useRef<JournalStatus | undefined>(undefined);
  const [status, setStatus] = useState<JournalStatus>();
  const [exit, setExit] = useState<Exit | 'archive'>();
  const navigating = useRef(false);
  const restore = useRef(true);
  const stay = useRef<HTMLButtonElement>(null);
  const report = useCallback((next: JournalStatus | undefined) => {
    current.current = next;
    setStatus(next);
    // A finished file operation must never resume a previously blocked departure.
    setExit(undefined);
  }, []);
  const protect = useCallback((leave: Exit) => {
    if (!current.current || navigating.current) return leave();
    restore.current = true;
    setExit((previous) => previous ?? leave);
  }, []);

  function prompt(title: string, review: Exit) {
    if (!status || !exit) return null;
    const archive = exit === 'archive';
    const busy = status === 'Working';
    const importing = status === 'Import review';
    const failed = status === 'Check journal';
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
                    : failed
                      ? 'Leave the journal?'
                      : 'Discard unsaved changes?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              <bdi>{title}</bdi> ·{' '}
              {busy
                ? 'Wait for the journal operation to finish, then try again.'
                : archive
                  ? 'Finish your journal changes or cancel the file review, then choose Archive instance again.'
                  : importing
                    ? 'Leaving closes the file review. Your saved journal stays unchanged.'
                    : failed
                      ? 'The last operation reported a problem. Review it before leaving.'
                      : 'Leaving loses this draft. Return to the journal to review and save it.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col sm:flex-wrap">
            <AlertDialogCancel className="ui-control" ref={stay}>
              Stay
            </AlertDialogCancel>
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
            {!busy && !archive && (
              <AlertDialogAction
                className="ui-control"
                variant="destructive"
                onClick={() => {
                  if (current.current !== status) return;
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
                {importing ? 'Cancel import and leave' : failed ? 'Leave' : 'Discard and leave'}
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
  return { status, protect, report, prompt, beforeArchive, deciding: !!exit };
}
