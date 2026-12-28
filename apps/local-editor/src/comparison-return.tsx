import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogFooter, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { useEffect, useRef, useState } from 'react';
import type { FileComparison, LocalSession } from './local-session.ts';
import type { ManuscriptChange } from './manuscript-changes.ts';
import type { Choice } from './reviewed-draft.ts';

export type Progress = {
  changes: ManuscriptChange[];
  choices: Map<number, Choice>;
  position: number;
};
export type PausedComparison = FileComparison & { progress: Progress };
export type Review = FileComparison & { progress?: Progress; restarted?: 'draft' | 'disk' | 'both' };

// Do not mount the previous passages or enable a choice until the same
// open file has been checked. Applying still requires its own later check.
export function ComparisonReturn({
  session,
  paused,
  onReady,
  onCancel,
}: {
  session: LocalSession;
  paused: PausedComparison;
  onReady: (review: Review) => void;
  onCancel: () => void;
}) {
  const [state, setState] = useState<'checking' | 'failed' | 'resolved'>('checking');
  const pending = useRef<AbortController | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const opening = useRef(false);

  useEffect(() => {
    if (state !== 'checking') return;
    const check = new AbortController();
    pending.current = check;
    async function read() {
      const current = session.comparison();
      if (!current) return setState('resolved');
      const sameDisk = await session.recheck(current, check.signal);
      if (check.signal.aborted) return;
      const latest = session.comparison();
      if (!latest) return setState('resolved');
      const sameDraft = latest.saved === paused.saved && latest.edits === paused.edits;
      opening.current = true;
      if (sameDisk && sameDraft && session.isCurrent(paused)) {
        onReady({ ...latest, progress: paused.progress });
      } else {
        onReady({ ...latest, restarted: sameDraft ? 'disk' : sameDisk ? 'draft' : 'both' });
      }
    }
    void read().catch(() => {
      if (!check.signal.aborted) setState('failed');
    });
    return () => check.abort();
  }, [state, paused, session, onReady]);

  function dismiss() {
    pending.current?.abort();
    onCancel();
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) dismiss();
      }}
    >
      <DialogContent showCloseButton={false} initialFocus={cancel} finalFocus={() => !opening.current}>
        <DialogTitle>Resume comparison</DialogTitle>
        <p role="status">
          {state === 'checking'
            ? 'Checking the file on disk…'
            : state === 'failed'
              ? 'Couldn’t check the file. Check file access and try again.'
              : 'The file matches the last save again. Your draft is unchanged.'}
        </p>
        {state !== 'resolved' && (
          <p className="text-sm text-muted-foreground">
            Your comparison stays paused if you go back. Choose End review in the editor to discard your choices.
          </p>
        )}
        <DialogFooter>
          <Button ref={cancel} variant="outline" className="ui-control" onClick={dismiss}>
            {state === 'resolved' ? 'Close' : state === 'failed' ? 'Back to editor' : 'Cancel check'}
          </Button>
          {state === 'failed' && (
            <Button
              className="ui-control"
              onClick={() => {
                cancel.current?.focus();
                setState('checking');
              }}
            >
              Try again
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
