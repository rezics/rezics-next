import type { ChoiceStart } from './port';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { lazy, Suspense, useState } from 'react';
import { m } from '../../paraglide/messages.js';

const Chooser = lazy(async () => ({ default: (await import('./reader')).BookChoiceReader }));

/** Keep a natural-language draft in the current reader’s tab, away from location and search history. */
export function BookChoiceTrigger({
  start = 'catalogue',
  draft = '',
  onQueueChange,
}: {
  start?: ChoiceStart;
  draft?: string;
  onQueueChange?: (() => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const title = m.book_pick();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            type="button"
            size="sm"
            variant={start === 'catalogue' ? 'ghost' : 'outline'}
            className="ui-touch-target h-auto max-w-full whitespace-normal px-2 py-1.5"
          />
        }
      >
        {title}
      </DialogTrigger>
      {open && (
        <DialogContent className="max-h-[92dvh] min-w-0 gap-3 overflow-y-auto sm:max-w-2xl">
          <DialogTitle className="ui-overlay-heading pe-8">{title}</DialogTitle>
          <Suspense fallback={<p role="status">{m.candidate_loading()}</p>}>
            <Chooser start={start} draft={draft} onQueueChange={onQueueChange} />
          </Suspense>
        </DialogContent>
      )}
    </Dialog>
  );
}
