import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { createContext, useContext, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { BulkPreparation } from './bulk-preparation';
import type { LibraryBulkOperation } from './bulk-operation-recovery';

export function bulkWorkPending(operation: LibraryBulkOperation) {
  return ['queued', 'discovering', 'expanding', 'applying', 'reconciling'].includes(operation.phase);
}

export const BulkUpdatesVisible = createContext(true);

type Updates = {
  busy: boolean;
  update: () => void;
};

/** Remain mounted during each request. The owner stops on a failure or loss of admission. */
function Updates({
  busy,
  update,
  mode,
  retryAfterMs = 0,
}: Updates & BulkPreparation & { mode: 'preview' | 'first' | 'progress' }) {
  const visible = useContext(BulkUpdatesVisible);
  const [attempt, setAttempt] = useState(0);
  const [paused, setPaused] = useState(false);
  const preview = mode === 'preview';
  const stopped = paused || attempt >= (preview ? 6 : 12);
  const delay = mode === 'first' && attempt === 0 ? 0 : Math.min(15_000, 1_000 * 2 ** Math.max(0, attempt - 1));
  useVisibleRead(attempt, !visible || busy || stopped ? null : Math.max(delay, retryAfterMs), () => {
    setAttempt(attempt + 1);
    update();
  });
  if ((busy && attempt === 0 && preview) || (mode === 'first' && attempt === 0)) return null;
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="ui-control-sm text-muted-foreground"
      onClick={() => {
        setPaused(!stopped);
        if (stopped) setAttempt(0);
      }}
    >
      {stopped ? m.library_bulk_resume_updates() : m.library_bulk_pause_updates()}
    </Button>
  );
}

/** Only a native 202 preparing response authorizes continuing this exact sealed preview. */
export function BulkPreviewUpdates({ phase, ...props }: Updates & BulkPreparation & { phase: string }) {
  return phase === 'preparing' || (phase === 'previewing' && props.busy) ? <Updates {...props} mode="preview" /> : null;
}

/** Read one bounded page, even for an already finished command. Never infer a command receipt here. */
export function BulkResultUpdates({
  operation,
  observed,
  ...props
}: Updates & { operation: LibraryBulkOperation; observed: boolean }) {
  return !observed || bulkWorkPending(operation) ? (
    <Updates key={operation.id} {...props} mode={observed ? 'progress' : 'first'} />
  ) : null;
}
