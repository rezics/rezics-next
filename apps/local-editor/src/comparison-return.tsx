import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@rezics/ui/shadcn/dialog';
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

export function restartReview(latest: FileComparison, previous: FileComparison): Review {
  const sameDraft = latest.saved === previous.saved && latest.edits === previous.edits;
  return {
    ...latest,
    restarted: sameDraft ? 'disk' : latest.conflict === previous.conflict ? 'draft' : 'both',
  };
}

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
  onReady: (review: Review | null) => void;
  onCancel: () => void;
}) {
  const [state, setState] = useState<'checking' | 'failed'>('checking');
  const pending = useRef<AbortController | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const opening = useRef(false);

  useEffect(() => {
    if (state !== 'checking') return;
    const check = new AbortController();
    pending.current = check;
    async function read() {
      const current = session.comparison();
      if (!current) return onReady(null);
      const sameDisk = await session.recheck(current, check.signal);
      if (check.signal.aborted) return;
      const latest = session.comparison();
      opening.current = true;
      if (!latest) return onReady(null);
      if (sameDisk && latest.saved === paused.saved && session.isCurrent(paused)) {
        onReady({ ...latest, progress: paused.progress });
      } else {
        onReady(restartReview(latest, paused));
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
            : 'Couldn’t check the file. Check file access and try again.'}
        </p>
        <DialogDescription>Going back keeps your choices. End review discards them.</DialogDescription>
        <DialogFooter>
          <Button ref={cancel} variant="outline" className="ui-control" onClick={dismiss}>
            {state === 'failed' ? 'Back to editor' : 'Cancel check'}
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
